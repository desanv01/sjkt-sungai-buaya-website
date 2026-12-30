'use strict'
const fs = require('node:fs')
const net = require('node:net')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { fail } = require('./dependencies.cjs')

async function exclusive(src, action) {
  // An OS-owned pipe cannot outlive a crash. The separate durable hold file
  // keeps a half-finished maintenance operation offline after a power loss.
  const digest = createHash('sha256').update(fs.realpathSync(src).toLowerCase()).digest('hex')
  const pipe = process.platform === 'win32' ? '\\\\.\\pipe\\school-ops-' + digest : path.join(src, 'ops.sock')
  const lock = net.createServer(socket => socket.destroy())
  await new Promise((resolve, reject) => {
    lock.once('error', () => reject(Object.assign(Error('BUSY'), { code: 'BUSY' })))
    lock.listen(pipe, resolve)
  })
  try { return await action() } finally { await new Promise(resolve => lock.close(resolve)) }
}

function controls({ src, stop, start, ready, offline, prepare }) {
  const manual = path.join(src, 'phase5-manual-stop')
  const hold = path.join(src, 'phase5-maintenance')
  const mark = (file, mode) => fs.writeFileSync(file, mode + ' ' + new Date().toISOString(), { flag: 'wx', mode: 0o600 })
  const state = () => fs.existsSync(hold) ? 'maintenance' : fs.existsSync(manual) ? 'stopped' : 'enabled'
  const stopOffline = async () => {
    try { await stop(); await offline() } catch { fail('STOP_FAILED') }
  }
  const resume = async ({ restart = false, restoreOffline = false, endMaintenance = false } = {}) => {
    await prepare()
    if (restart) await stopOffline()
    // An operator hold only suspends the watchdog. The release may have
    // drained both listeners, or the original writer may still be serving.
    let launch = true
    if (endMaintenance) {
      try {
        await offline()
        restoreOffline = true
      } catch {
        // Never start or tear down a writer when listener ownership is unclear.
        launch = false
      }
    }
    try {
      if (launch) await start()
      if (!await ready()) fail('UNREADY')
      if (endMaintenance) fs.unlinkSync(hold)
    } catch (error) {
      // A failed fresh launch must not leave a writer behind a durable hold.
      if (restoreOffline) await stopOffline()
      throw error
    }
  }
  const withMaintenance = (work, recheck = async () => true) => exclusive(src, async () => {
    if (state() === 'maintenance') fail('MAINTENANCE')
    if (state() === 'stopped') fail('STOPPED')
    if (!await ready()) fail('UNREADY')
    if (await recheck() === false) fail('DEFERRED')
    mark(hold, 'backup')
    let drained = false
    try {
      await stopOffline()
      drained = true
      return await work()
    } finally {
      // Only a confirmed drain permits cleanup of a late, failed launch.
      // Keep the hold if shutdown, startup or readback cannot be confirmed.
      try {
        await resume({ restoreOffline: drained })
        fs.unlinkSync(hold)
      } catch { fail('RESUME_FAILED') }
    }
  })
  const run = action => exclusive(src, async () => {
    const mode = state()
    if (action === 'watch' && mode !== 'enabled') return mode
    if (action === 'maintenance-end') {
      if (mode !== 'maintenance') fail('NO_HOLD')
      await resume({ endMaintenance: true })
      return 'ready'
    }
    if (mode === 'maintenance') fail('MAINTENANCE')
    if (action === 'maintenance-begin') {
      if (mode === 'stopped') fail('STOPPED')
      mark(hold, 'operator')
      return 'maintenance'
    }
    if (action === 'stop') {
      if (mode !== 'stopped') mark(manual, 'manual')
      await stopOffline()
      return 'stopped'
    }
    if (!['watch', 'start', 'restart'].includes(action)) fail('COMMAND')
    await resume({ restart: action === 'restart', restoreOffline: mode === 'stopped' })
    if (mode === 'stopped') fs.unlinkSync(manual)
    return 'ready'
  })
  return { state, run, withMaintenance }
}
module.exports = { controls, exclusive }
