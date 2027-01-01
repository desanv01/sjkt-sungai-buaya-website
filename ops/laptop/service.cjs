'use strict'
const { spawn } = require('node:child_process')
const { createHash, randomBytes } = require('node:crypto')
const fs = require('node:fs')
const net = require('node:net')
const path = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')
const { guardedConfig } = require('./guard.cjs')
const { append } = require('./journal.cjs')
const { awaitRelease } = require('./ownership.cjs')
const readiness = require('./readiness.cjs')
const { dependencies, heartbeat, hostMonitor, httpCheck, recovery } = require('./health.cjs')

const hash = data => createHash('sha256').update(data).digest('hex')
const loopback = '127.0.0.1'
const proxyDigest = '2622e239c79df700b0eb92cbd950d1edee365e155a7859f358f0e55f002df591'

async function free(port) {
  return new Promise((resolve, reject) => {
    const socket = net.createServer()
    socket.once('error', error => reject(Object.assign(Error('port occupied ' + port), { code: error.code })))
    socket.listen(port, loopback, () => socket.close(resolve))
  })
}

function control(channel, command, timeout = 5000) {
  return new Promise(resolve => {
    const connection = net.createConnection(channel)
    connection.setTimeout(timeout)
    connection.once('connect', () => connection.write(command + '\n'))
    connection.once('data', data => { resolve(data.toString()); connection.destroy() })
    connection.once('error', () => resolve(null))
    connection.once('timeout', () => { connection.destroy(); resolve(null) })
    connection.once('close', () => resolve(null))
  })
}

// Numbered requests are reversible until the operator receives a stop decision.
// The signal-driven emergency path retains its original bounded handshake.
function quiesce(child, timeout = 15000, id) {
  return new Promise(resolve => {
    if (!child?.connected) return resolve(false)
    const timer = setTimeout(failed, timeout)
    function finish(ok) {
      clearTimeout(timer)
      child.off('message', receive)
      child.off('exit', failed)
      child.off('disconnect', failed)
      resolve(ok)
    }
    function receive(message) {
      if (id === undefined) {
        if (message === 'school-quiescent') finish(true)
      } else if (message?.id === id) {
        if (message.type === 'school-quiescent') finish(true)
        if (message.type === 'school-busy') finish(false)
      }
    }
    function failed() { finish(false) }
    child.on('message', receive)
    child.once('exit', failed)
    child.once('disconnect', failed)
    const request = id === undefined ? 'quiesce-school-service' : { type: 'quiesce-school-service', id }
    try { child.send(request, error => { if (error) failed() }) }
    catch { failed() }
  })
}

async function closeChild(child) {
  if (!child?.pid || child.exitCode !== null || child.signalCode) return
  await new Promise(resolve => {
    const timer = setTimeout(() => child.kill('SIGKILL'), child.connected ? 20000 : 3000)
    child.once('close', () => { clearTimeout(timer); resolve() })
    if (child.connected) child.send('drain-school-service', () => {})
    else child.kill()
  })
}

function controlChannel({ env, src, front = 3433, runtime = src }) {
  const id = hash('school-laptop-control/' + env.SCHOOL_PILOT_MAINTENANCE_SECRET + '/' + front)
  const channel = process.platform === 'win32' ? '\\\\.\\pipe\\school-' + id : path.join(runtime, 'service.sock')
  return channel
}

function supervisorState(profile) {
  return control(controlChannel(profile), 'status')
}

async function service(profile, command) {
  const { node, web, src, env, front = 3433, back = 3434, config = path.join(__dirname, 'Caddyfile'),
    check = readiness, app = path.join(web, 'node_modules/next/dist/bin/next') } = profile
  const linux = process.platform === 'linux'
  const proxy = profile.proxy ?? path.join(src, 'tools/caddy.exe')
  const digest = linux ? profile.proxyDigest : proxyDigest
  const channel = controlChannel(profile)
  const stopToken = hash('stop-school-service/' + env.SCHOOL_PILOT_MAINTENANCE_SECRET + '/' + front)
  const status = () => control(channel, 'status')
  const message = value => console.log('School service ' + value + ' on ' + loopback + ':' + front)
  const current = await status()
  if (command === 'status') {
    const responsive = current === 'ready' && (await httpCheck(front, 'home')).ok
    message(current === 'ready' && !responsive ? 'unresponsive' : current || 'not supervised')
    if (!responsive) process.exitCode = 1
    return
  }
  if (command === 'health') {
    await check(profile)
    console.log('Database, archive and private storage ready')
    return
  }
  if (!['start', 'restart', 'stop', 'run'].includes(command)) throw Error('Expected start, restart, stop, health or status')
  if (command === 'restart' || command === 'stop') {
    if (current) {
      const reply = await control(channel, stopToken, 22000)
      if (reply === 'busy') throw Object.assign(Error('Request drain unconfirmed, stop cancelled'), { code: 'BUSY' })
      if (reply !== 'stopping') throw Error('Supervisor did not confirm stop')
      // Allow a pending heartbeat, the 15s request drain and both child exits.
      for (let i = 0; i < 180 && await status(); i++) await delay(250)
      if (await status()) throw Error('Stop timed out')
    }
    if (command === 'stop') return message(current ? 'stopped' : 'not supervised')
  } else if (current) return message(current)
  const verifyProxy = () => {
    if (!proxy || !path.isAbsolute(proxy) || hash(fs.readFileSync(proxy)) !== digest) throw Error('Unverified Caddy')
  }
  verifyProxy()
  if (!fs.existsSync(path.join(web, '.next/BUILD_ID'))) throw Error('Build missing')
  if (process.platform === 'win32') await awaitRelease([front, back], free)
  else await Promise.all([free(front), free(back)])
  if (command !== 'run') {
    await check(profile)
    const supervisor = spawn(node, [profile.entry || process.argv[1], 'run'], {
      cwd: process.cwd(), env: profile.entry ? { ...process.env, SCHOOL_OPS_CHILD: '1' } : process.env,
      detached: true, windowsHide: true, stdio: 'ignore',
    })
    supervisor.on('error', () => { supervisor.failed = true })
    supervisor.unref()
    for (let i = 0; i < 180; i++) {
      await delay(500)
      if (supervisor.failed || supervisor.exitCode !== null) throw Error('Supervisor exited')
      const state = await status()
      if (state === 'ready') return message('ready')
      if (state?.startsWith('held ')) throw Error('Recovery paused')
    }
    throw Error('Startup timed out')
  }
  const token = profile.guardProxy ? randomBytes(32).toString('hex') : undefined
  const privateConfig = token && guardedConfig(fs.readFileSync(config, 'utf8'), front, back, token)
  const appEnv = { ...env, SCHOOL_HEALTH_PORT: String(back),
    ...(token && { SCHOOL_PROXY_PORT: String(back), SCHOOL_PROXY_TOKEN: token }) }
  const shutdown = new AbortController()
  let stopping = false, phase = 'starting', appChild, caddyChild
  const report = next => {
    if (next === phase || (stopping && !['stopping', 'stopped'].includes(next))) return
    phase = next
    append(src, 'service-events', next)
  }
  const stop = () => {
    stopping = true
    report('stopping')
    shutdown.abort()
  }
  let requestingStop = false, confirmedDrain = false, requestId = 0
  async function plannedStop(socket) {
    if (stopping || requestingStop) return socket.end('busy')
    const child = appChild
    if (!child || child.exitCode !== null || child.signalCode) {
      stop()
      return socket.end('stopping')
    }
    requestingStop = true
    const id = ++requestId
    socket.setTimeout(20000)
    try {
      const drained = await quiesce(child, 15000, id)
      if (stopping) return socket.end('stopping') // An independent signal owns shutdown.
      if (!drained || socket.destroyed || child !== appChild || !child.connected) {
        // IPC ordering guarantees that even a delayed request is followed by
        // its own cancellation. Stale replies cannot approve a later stop.
        if (child.connected) {
          try { child.send({ type: 'resume-school-service', id }, () => {}) } catch {}
        }
        append(src, 'service-events', 'warning request drain unconfirmed, stop cancelled')
        return socket.end('busy')
      }
      confirmedDrain = true
      stop()
      socket.end('stopping')
    } finally { requestingStop = false }
  }
  const server = net.createServer(socket => {
    socket.on('error', () => {})
    socket.setTimeout(2000, () => socket.destroy())
    socket.once('data', data => {
      if (data.toString() === stopToken + '\n') {
        void plannedStop(socket).catch(() => socket.destroy())
      } else socket.end(phase)
    })
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(channel, resolve)
  })
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
  const pause = async ms => {
    for (let n = 0; n < ms && !stopping; n += 250) await delay(250)
  }
  const startChild = (exe, args, options) => {
    // Only the supervisor detaches. Its direct children stay in the Windows
    // job owned by Node when the host permits job assignment.
    const child = spawn(exe, args, { ...options, windowsHide: true, detached: false })
    child.on('error', () => { child.failed = true })
    return child
  }
  const dead = child => !child || child.failed || child.exitCode !== null || !!child.signalCode
  const appRecovery = recovery(), proxyRecovery = recovery()
  const resources = hostMonitor(src)
  const wait = async ms => { // Wake early when either child exits.
    for (let n = 0; n < ms && !stopping && !dead(appChild) && !dead(caddyChild); n += 250) await delay(250)
  }
  const closeProxy = async () => { await closeChild(caddyChild); caddyChild = undefined }
  const closeApp = async () => { await closeChild(appChild); appChild = undefined }
  let sample, dependencyFailures = 0, availabilityFailures = 0
  const record = () => {
    append(src, 'service-health', JSON.stringify({ phase, ...sample, host: resources(),
      app: appRecovery.state, proxy: proxyRecovery.state, dependencyFailures, availabilityFailures }))
  }
  const incident = async (component, reason) => {
    const budget = component === 'app' ? appRecovery : proxyRecovery
    budget.incident()
    const child = component === 'app' ? appChild : caddyChild
    sample.incident = { component, reason, exit: child?.exitCode ?? null,
      signalled: !!child?.signalCode, attempt: budget.state.incidents }
    report((budget.state.held ? 'held ' : 'unavailable ') + component + ' ' + reason)
    record()
    await closeProxy()
    if (component === 'app' || budget.state.held) await closeApp()
    await pause(budget.state.retryMs)
  }
  const crash = async () => {
    for (const [component, child] of [['app', appChild], ['proxy', caddyChild]]) {
      if (child && dead(child)) {
        await incident(component, child.failed ? 'spawn' : 'exit')
        return true
      }
    }
    return false
  }
  async function checkReadiness() {
    let cancel
    const cancelled = new Promise(resolve => { cancel = () => resolve(null) })
    shutdown.signal.addEventListener('abort', cancel, { once: true })
    try { return await Promise.race([dependencies(profile, pause, () => stopping), cancelled]) }
    finally { shutdown.signal.removeEventListener('abort', cancel) }
  }
  try {
    while (!stopping) {
      if (requestingStop) { await pause(250); continue }
      if (appRecovery.state.held || proxyRecovery.state.held) {
        await pause(15000)
        continue
      }
      // A planned stop may arrive during any probe, then be cancelled before
      // that probe returns. Discard that cycle rather than act on stale misses
      // or a 503 produced by the drain itself. Policy denials still fail closed.
      const cycle = requestId
      const superseded = () => stopping || requestId !== cycle
      sample = {}
      if (await crash()) continue
      if (stopping) break
      sample.dependencies = await checkReadiness()
      if (stopping) break
      if (superseded() && (sample.dependencies.ok || (token && sample.dependencies.temporary))) continue
      if (await crash()) continue
      if (!sample.dependencies.ok) {
        dependencyFailures++
        report('unavailable dependencies ' + sample.dependencies.failed +
          (sample.dependencies.temporary ? ' transport' : ' policy'))
        record()
        // Remove the visitor route before any retry. A guarded process can
        // safely retain its pool during transport faults. Policy errors,
        // unknown failures and unguarded profiles must fail closed.
        await closeProxy()
        if (!token || !sample.dependencies.temporary) await closeApp()
        await pause(Math.min(15000, 1000 * 2 ** Math.min(4, dependencyFailures - 1)))
        continue
      }
      dependencyFailures = 0
      if (!appChild) {
        try { await free(back) } catch { await incident('app', 'port'); continue }
        if (stopping) break
        report('starting app')
        const start = performance.now()
        appChild = startChild(node, ['--require', path.join(__dirname, 'drain.cjs'), app, 'start',
          '--hostname', loopback, '--port', String(back)],
        { cwd: web, env: appEnv, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] })
        while (!superseded() && !dead(appChild) && performance.now() - start < 60000) {
          sample.live = await heartbeat(appChild)
          if (superseded() || sample.live.listening) break
          await pause(500)
        }
        sample.startupMs = Math.round(performance.now() - start)
        if (superseded()) continue
        if (await crash()) continue
        if (!sample.live?.listening) { await incident('app', 'startup'); continue }
      } else sample.live = await heartbeat(appChild)
      if (superseded()) continue
      if (await crash()) continue
      if (!sample.live.listening) {
        if (appRecovery.failed()) {
          await incident('app', sample.live.ok ? 'listener' : 'heartbeat')
        } else {
          report('degraded app')
          record()
          await pause(5000)
        }
        continue
      }
      appRecovery.healthy(performance.now())
      if (!caddyChild) {
        // A listening socket may still be compiling or waiting on data. Keep
        // the guarded visitor port closed until the owned app renders a page.
        if (token) {
          sample.preflight = await httpCheck(back, 'preflight', shutdown.signal, 12000, { front, token })
          if (superseded()) continue
          if (await crash()) continue
          if (!sample.preflight.ok) {
            availabilityFailures++
            report('degraded availability')
            record()
            await pause(Math.min(15000, 1000 * 2 ** Math.min(4, availabilityFailures - 1)))
            continue
          }
        }
        try { await free(front) } catch {
          if (!superseded()) await incident('proxy', 'port')
          continue
        }
        if (superseded()) continue
        try { verifyProxy() } catch { await incident('proxy', 'integrity'); continue }
        report('starting proxy')
        caddyChild = startChild(proxy, ['run', '--config', token ? '-' : config, '--adapter', 'caddyfile'],
          { cwd: src, env: linux ? { HOME: src, PATH: process.env.PATH } :
            { SystemRoot: process.env.SystemRoot, APPDATA: src, LOCALAPPDATA: src,
              TEMP: src, TMP: src, USERPROFILE: src }, stdio: token ? ['pipe', 'ignore', 'ignore'] : 'ignore' })
        if (token) {
          caddyChild.stdin.on('error', () => {})
          caddyChild.stdin.end(privateConfig)
        }
        await wait(500)
      }
      if (superseded()) continue
      if (await crash()) continue
      sample.proxyCheck = await httpCheck(front, 'proxy', shutdown.signal)
      if (stopping) break
      // An invalid Host accepted by the proxy is a policy failure even during a drain.
      if (superseded() && (sample.proxyCheck.ok || !sample.proxyCheck.status)) continue
      if (await crash()) continue
      if (!sample.proxyCheck.ok) {
        // A response with an unexpected status means Host protection could
        // be absent. Close it immediately instead of waiting for three misses.
        if (sample.proxyCheck.status || proxyRecovery.failed()) {
          await incident('proxy', sample.proxyCheck.status ? 'guard' : 'heartbeat')
        } else {
          report('degraded proxy')
          record()
          await wait(3000)
        }
        continue
      }
      proxyRecovery.healthy(performance.now())
      sample.availability = await httpCheck(front, 'home', shutdown.signal)
      if (superseded()) continue
      if (await crash()) continue
      availabilityFailures = sample.availability.ok ? 0 : availabilityFailures + 1
      report(sample.availability.ok ? 'ready' : 'degraded availability')
      record()
      await wait(15000)
    }
  } finally {
    // A proxy kill on Windows interrupts in-flight responses. For a planned
    // stop first refuse new work and wait for existing responses via IPC.
    let quiescent = confirmedDrain || null
    if (!confirmedDrain && stopping && token && !dead(appChild) && !dead(caddyChild)) {
      quiescent = await quiesce(appChild)
      if (!quiescent) append(src, 'service-events', 'warning request drain unconfirmed')
    }
    await closeProxy()
    await closeApp()
    report('stopped')
    if (stopping) append(src, 'service-health', JSON.stringify({ phase, intentional: true, quiescent }))
    server.close()
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
  }
}

module.exports = { service, supervisorState, free, quiesce }
