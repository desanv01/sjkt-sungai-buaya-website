'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { EventEmitter, once } = require('node:events')
const { spawn } = require('node:child_process')
const { awaitRelease, onSupervisorLoss } = require('./ownership.cjs')
const { free } = require('./service.cjs')
const preload = path.join(__dirname, 'drain.cjs')
const env = { SystemRoot: process.env.SystemRoot }

test('disconnect is private, idempotent and bounded, including overlap with a normal drain', () => {
  for (const regular of [true, false]) {
    const proc = Object.assign(new EventEmitter(), { connected: true })
    const events = []
    proc.exit = code => events.push(code)
    proc.on('SIGTERM', signal => events.push(signal))
    let force
    onSupervisorLoss(proc, (fn, ms) => {
      assert.equal(ms, 20000)
      force = fn
      return { unref() {} }
    })
    proc.emit('message', 'disconnect')
    proc.emit('message', { type: 'school-ping' })
    assert.deepEqual(events, [])
    if (regular) proc.emit('message', 'drain-school-service')
    proc.emit('disconnect')
    proc.emit('disconnect')
    proc.emit('message', 'drain-school-service')
    assert.deepEqual(events, ['SIGTERM'])
    force()
    assert.deepEqual(events, ['SIGTERM', 1])
  }
})

test('orphan before Next has a drain handler exits without starting a listener', () => {
  const proc = Object.assign(new EventEmitter(), { connected: false, exit: code => { proc.code = code } })
  onSupervisorLoss(proc, () => ({ unref() {} }))
  assert.equal(proc.code, 1)
})

test('brief port overlap retries both bindings, persistent or unknown interference blocks launch', async () => {
  const occupied = Object.assign(Error('busy'), { code: 'EADDRINUSE' })
  const ports = [10001, 10002], calls = []
  let waits = 0
  const wait = async ms => { assert.equal(ms, 250); waits++ }
  await awaitRelease(ports, async port => {
    calls.push(port)
    if (waits < 2 && port === ports[1]) throw occupied
  }, wait)
  assert.deepEqual(calls, [...ports, ...ports, ...ports])
  waits = 0
  await assert.rejects(awaitRelease(ports, async () => { throw occupied }, wait), { code: 'EADDRINUSE' })
  assert.equal(waits, 12)
  await assert.rejects(awaitRelease(ports, async () => { throw Error('unexpected') }, wait), /unexpected/)
  assert.equal(waits, 12)
})

test('real private channel loss lets the owned app complete a pending drain', { timeout: 10000 }, async () => {
  const app = spawn(process.execPath, ['--require', preload, '-e', `
    setTimeout(() => process.exit(8), 5000)
    process.once('SIGTERM', () => setTimeout(() => process.exit(0), 100))
    process.send('started')
  `], { detached: false, windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    env: { ...env, SCHOOL_HEALTH_PORT: '0' } })
  const exit = once(app, 'exit')
  const [msg] = await Promise.race([once(app, 'message'), exit])
  assert.equal(msg, 'started')
  app.disconnect()
  assert.equal((await exit)[0], 0)
})

// The fixture has no school configuration, data, fixed ports or live process IDs.
// Both children expire on their own after ten seconds if the OS fails to reap
// them. The fixture parent exits with code 77 without sending a drain message.
test('Windows parent crash releases both synthetic listeners before re-entry', {
  skip: process.platform !== 'win32', timeout: 20000,
}, async () => {
  const listener = `
    const server = require('node:net').createServer(socket => socket.destroy())
    process.once('SIGTERM', () => server.close(() => process.exit(0)))
    setTimeout(() => process.exit(8), 10000)
    server.listen(0, '127.0.0.1', () => console.log(server.address().port))
  `
  const supervisor = spawn(process.execPath, ['-e', `
    const spawn = require('node:child_process').spawn
    const listener = ${JSON.stringify(listener)}
    function fixture(app) {
      const args = app ? ['--require', ${JSON.stringify(preload)}, '-e', listener] : ['-e', listener]
      const child = spawn(process.execPath, args, { windowsHide: true, detached: false,
        stdio: app ? ['ignore', 'pipe', 'ignore', 'ipc'] : ['pipe', 'pipe', 'ignore'],
        env: app ? { ...process.env, SCHOOL_HEALTH_PORT: '0' } : process.env })
      return new Promise(resolve => child.stdout.once('data', bytes => resolve(Number(bytes.toString()))))
    }
    setTimeout(() => process.exit(9), 5000)
    Promise.all([fixture(true), fixture(false)]).then(ports => {
      process.stdout.write(JSON.stringify(ports), () => process.exit(77))
    })
  `], { windowsHide: true, detached: true, stdio: ['ignore', 'pipe', 'ignore'], env })
  let result = ''
  supervisor.stdout.on('data', chunk => { result += chunk })
  assert.equal((await once(supervisor, 'close'))[0], 77)
  const ports = JSON.parse(result)
  assert.equal(new Set(ports).size, 2)
  assert.ok(ports.every(p => Number.isInteger(p) && p > 0 && p <= 65535))
  await awaitRelease(ports, free)
})
