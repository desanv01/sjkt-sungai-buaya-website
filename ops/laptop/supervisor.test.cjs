'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
const { EventEmitter } = require('node:events')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { recovery } = require('./health.cjs')

// Run the unmodified loop against a private clock, child and network doubles.
// No control channel, real child, data service, private file or live signal.
async function simulate(steps, race) {
  const processDouble = Object.assign(new EventEmitter(), { platform: 'linux', env: {} })
  const records = [], launches = [], stops = []
  let index = -1, now = 0, app, accept
  const replies = []
  let finishRequest
  function requestStop() {
    const cmd = require('node:crypto').createHash('sha256').update('stop-school-service/undefined/3433').digest('hex')
    const socket = Object.assign(new EventEmitter(), {
      setTimeout() {}, end(value) { if (!this.destroyed) replies.push(value) },
      destroy() { this.destroyed = true },
    })
    accept(socket)
    socket.emit('data', cmd + '\n')
    return socket
  }
  function overlap(probe) {
    if (index === race?.index && race.probe === probe) requestStop()
  }
  const timer = async ms => {
    if (finishRequest) {
      finishRequest()
      finishRequest = undefined
    }
    now += ms
    if (now > 500000) throw Error('Supervisor failed to stop')
  }
  const network = {
    createServer: handler => {
      if (handler) accept = handler
      return Object.assign(new EventEmitter(), {
        listen: (...args) => args.at(-1)(), close: done => done?.(),
      })
    },
    createConnection: () => {
      const socket = Object.assign(new EventEmitter(), { setTimeout() {} })
      queueMicrotask(() => socket.emit('close'))
      return socket
    },
  }
  function spawn(exe, args, options) {
    const type = exe === 'node' ? 'app' : 'proxy'
    launches.push(type)
    const child = Object.assign(new EventEmitter(), {
      pid: 100, exitCode: null, signalCode: null, connected: type === 'app',
      stdin: Object.assign(new EventEmitter(), { end() {} }),
      kill() { stops.push(type); child.signalCode = 'SIGTERM'; child.emit('close') },
      send(command) {
        if (command?.type === 'quiesce-school-service') {
          stops.push('request')
          child.emit('message', { type: 'school-quiescent', id: command.id - 1 })
          if (index === race?.index) {
            const busy = () => child.emit('message', { type: 'school-busy', id: command.id })
            if (race.cancelEarly) busy()
            else finishRequest = busy
          } else if (steps[index] !== 'stop-timeout') {
            const type = steps[index] === 'stop-busy' ? 'school-busy' : 'school-quiescent'
            child.emit('message', { type, id: command.id })
          }
          return
        }
        if (command?.type === 'resume-school-service') {
          stops.push('resume')
          return
        }
        if (command === 'quiesce-school-service') {
          stops.push('quiesce')
          child.emit('message', 'school-quiescent')
          return
        }
        assert.equal(command, 'drain-school-service')
        child.kill()
      },
    })
    if (type === 'proxy') assert.notEqual(steps[index], 'preflight')
    if (type === 'app') {
      app = child
      assert.equal(options.env.SCHOOL_HEALTH_PORT, '3434')
      assert.equal(options.env.SCHOOL_PROXY_PORT, '3434')
    }
    return child
  }
  const doubles = {
    'node:net': network, 'node:child_process': { spawn }, 'node:timers/promises': { setTimeout: timer },
    'node:fs': { existsSync: () => true, readFileSync: () => 'fake' },
    './guard.cjs': { guardedConfig: () => 'private-config' },
    './journal.cjs': { append(_src, log, content) {
      if (log !== 'service-health') return
      const data = JSON.parse(content)
      records.push(data)
      if (data.intentional) return
      if (steps[index]?.startsWith('stop-')) {
        const operator = requestStop()
        if (steps[index] === 'stop-overlap') requestStop()
        if (steps[index] === 'stop-lost') operator.destroy()
      } else if (index === steps.length - 1) processDouble.emit('SIGTERM')
    } },
    './health.cjs': {
      recovery, hostMonitor: () => () => ({}),
      dependencies: async () => {
        const step = steps[++index]
        overlap('dependencies')
        if (step === 'crash') app.exitCode = 9
        return ['policy', 'transport'].includes(step)
          ? { ok: false, failed: 'database', temporary: step === 'transport' } : { ok: true }
      },
      heartbeat: async () => {
        overlap('heartbeat')
        return { listening: steps[index] !== 'busy' }
      },
      httpCheck: async (_port, kind) => {
        overlap(kind)
        if (steps[index] === 'guard' && kind === 'proxy') return { ok: false, status: 200 }
        return { ok: steps[index] !== kind, status: steps[index] === kind ? 0 : 200 }
      },
    },
  }
  const context = { process: processDouble, performance: { now: () => now }, module: {}, __dirname,
    setTimeout: (cb, ms) => steps[index] === 'stop-timeout' && ms === 15000
      ? queueMicrotask(cb) : setTimeout(cb, ms),
    clearTimeout, AbortController, require: name => doubles[name] || require(name) }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'service.cjs'), 'utf8'), context)
  await context.module.exports.service({ web: __dirname, src: __dirname, node: 'node', env: {},
    proxy: path.join(__dirname, 'fake'), proxyDigest: require('node:crypto').createHash('sha256').update('fake').digest('hex'),
    guardProxy: true }, 'run')
  assert.equal(records.pop().intentional, true)
  return { records, launches, stops, replies }
}

test('six visitor timeouts, then a busy app and recovery, cause no relaunch', async () => {
  const run = await simulate([...Array(6).fill('home'), 'busy', 'busy', 'good'])
  assert.deepEqual(run.launches, ['app', 'proxy'])
  assert.equal(run.records[5].availabilityFailures, 6)
  assert.equal(run.records[7].app.misses, 2)
  assert.equal(run.records.at(-1).phase, 'ready')
})

test('a listening app cannot open ingress before its first successful render', async () => {
  const run = await simulate(['preflight', 'preflight', 'good', 'transport', 'preflight', 'good'])
  assert.deepEqual(run.launches, ['app', 'proxy', 'proxy'])
  assert.equal(run.records[1].phase, 'degraded availability')
  assert.equal(run.records[1].availabilityFailures, 2)
  assert.equal(run.records[4].preflight.ok, false)
  assert.equal(run.records[4].proxyCheck, undefined)
  assert.equal(run.records.at(-1).phase, 'ready')
  assert.equal(run.records.at(-1).availabilityFailures, 0)
  assert.deepEqual(run.stops, ['proxy', 'quiesce', 'proxy', 'app'])
})

test('three missed Caddy probes replace only the proxy', async () => {
  const run = await simulate(['good', 'proxy', 'proxy', 'proxy', 'good'])
  assert.deepEqual(run.launches, ['app', 'proxy', 'proxy'])
  assert.equal(run.records[3].incident.reason, 'heartbeat')
  assert.equal(run.records.at(-1).proxy.incidents, 1)
  assert.equal(run.records.at(-1).app.incidents, 0)
})

test('confirmed app hang replaces the app and guards the upstream while offline', async () => {
  const run = await simulate(['good', 'busy', 'busy', 'busy', 'good'])
  assert.deepEqual(run.launches, ['app', 'proxy', 'app', 'proxy'])
  assert.deepEqual(run.stops.slice(0, 2), ['proxy', 'app'])
  assert.equal(run.records[3].incident.component, 'app')
})

test('transport failure closes only guarded ingress, policy failure drains both', async () => {
  const run = await simulate(['good', 'transport', 'good', 'policy', 'good'])
  assert.deepEqual(run.launches, ['app', 'proxy', 'proxy', 'app', 'proxy'])
  assert.deepEqual(run.stops.slice(0, 3), ['proxy', 'proxy', 'app'])
  assert.equal(run.records.at(-1).dependencyFailures, 0)
})

test('a flapping process is held on fourth exit despite brief ready samples', async () => {
  const run = await simulate(['good', 'crash', 'good', 'crash', 'good', 'crash', 'good', 'crash'])
  assert.equal(run.launches.filter(type => type === 'app').length, 4)
  assert.equal(run.records.at(-1).phase, 'held app exit')
  assert.equal(run.records.at(-1).incident.exit, 9)
  assert.equal(run.records.at(-1).app.held, true)
})

test('a drain supersedes in-flight transport and health probes even after cancellation', async () => {
  for (const cancelEarly of [false, true]) {
    for (const [probe, misses] of [
      ['dependencies', ['transport']], ['heartbeat', ['busy', 'busy', 'busy']],
      ['proxy', ['proxy', 'proxy', 'proxy']], ['home', ['home']],
    ]) {
      const run = await simulate(['good', ...misses, 'good'], { probe, index: misses.length, cancelEarly })
      assert.deepEqual(run.replies, ['busy'])
      assert.deepEqual(run.launches, ['app', 'proxy'])
      assert.deepEqual(run.stops, ['request', 'resume', 'quiesce', 'proxy', 'app'])
      assert.equal(run.records.length, misses.length + 1)
      assert.equal(run.records.at(-1).phase, 'ready')
    }
  }
})

test('an overlapping stop cannot publish a stale startup or proxy recovery probe', async () => {
  for (const probe of ['heartbeat', 'preflight']) {
    const startup = await simulate(['good', 'good'], { index: 0, probe })
    assert.deepEqual(startup.replies, ['busy'])
    assert.deepEqual(startup.launches, ['app', 'proxy'])
    assert.equal(startup.records.length, 1)
    assert.equal(startup.records[0].phase, 'ready')
  }
  const restart = await simulate(['good', 'transport', 'preflight', 'good'], { index: 2, probe: 'preflight' })
  assert.deepEqual(restart.launches, ['app', 'proxy', 'proxy'])
  assert.deepEqual(restart.replies, ['busy'])
  assert.equal(restart.records.length, 3)
  assert.equal(restart.records.at(-1).availabilityFailures, 0)
})

test('a pending drain cannot defer dependency policy or Host guard closure', async () => {
  for (const [probe, failure] of [['dependencies', 'policy'], ['proxy', 'guard']]) {
    const run = await simulate(['good', failure, 'good'], { probe, index: 1 })
    assert.deepEqual(run.stops.slice(0, 2), ['request', 'proxy'])
    assert.equal(run.records[1].phase, failure === 'policy'
      ? 'unavailable dependencies database policy' : 'unavailable proxy guard')
    assert.equal(run.records.at(-1).phase, 'ready')
  }
})

test('managed stop refuses a timeout or busy writer before either child exits, then retries cleanly', async () => {
  const run = await simulate(['stop-timeout', 'stop-busy', 'stop-ready'])
  assert.deepEqual(run.replies, ['busy', 'busy', 'stopping'])
  assert.deepEqual(run.launches, ['app', 'proxy'])
  assert.deepEqual(run.stops, ['request', 'resume', 'request', 'resume', 'request', 'proxy', 'app'])
})

test('a lost requester cancels the drain and overlapping stop requests cannot own the same handshake', async () => {
  const run = await simulate(['stop-lost', 'stop-overlap'])
  assert.deepEqual(run.replies, ['busy', 'stopping'])
  assert.deepEqual(run.stops, ['request', 'resume', 'request', 'proxy', 'app'])
})

test('independent shutdown remains possible after a refused operator stop', async () => {
  const run = await simulate(['stop-busy', 'good'])
  assert.deepEqual(run.replies, ['busy'])
  assert.deepEqual(run.stops, ['request', 'resume', 'quiesce', 'proxy', 'app'])
})

// Exercise the actual preload and HTTP guard without opening a port or spawning
// a process. A server-side promise can remain pending after the browser leaves.
function preload(handler, guarded = true) {
  const replies = []
  const token = 'd'.repeat(64)
  class Server extends EventEmitter { listen() {} }
  const env = { SCHOOL_HEALTH_PORT: '3434' }
  if (guarded) Object.assign(env, { SCHOOL_PROXY_PORT: '3434', SCHOOL_PROXY_TOKEN: token })
  const proc = Object.assign(new EventEmitter(), {
    env, connected: true, cpuUsage: () => ({}),
    send(message) { replies.push({ type: message.type, id: message.id }) },
  })
  const doubles = {
    'node:http': { Server }, 'node:worker_threads': { isMainThread: true },
    'node:perf_hooks': { monitorEventLoopDelay: () => ({ enable() {} }) },
    './ownership.cjs': { onSupervisorLoss() {} },
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'drain.cjs'), 'utf8'), {
    process: proc, performance: { now: () => 0 }, require: name => doubles[name] || require(name),
  })
  const server = new Server()
  server.on('request', handler)
  server.listen(3434)
  return {
    replies,
    stop: id => proc.emit('message', { type: 'quiesce-school-service', id }),
    resume: id => proc.emit('message', { type: 'resume-school-service', id }),
    request(method) {
      const res = Object.assign(new EventEmitter(), {
        writableFinished: false, statusCode: 200,
        writeHead(code) { this.statusCode = code; return this },
        end() { this.writableFinished = true; this.emit('close') },
      })
      server.emit('request', { method, headers: { 'x-school-proxy': token }, rawHeaders: [] }, res)
      return res
    },
  }
}

test('a disconnected save waits for actual handler completion, with stale cancellations ignored', async () => {
  for (const guarded of [true, false]) {
    let resolve
    const pending = new Promise(done => { resolve = done })
    const app = preload(() => pending, guarded)
    const saving = app.request('POST')
    saving.emit('close')
    app.stop(1)
    assert.deepEqual(app.replies, [])
    assert.equal(app.request('POST').statusCode, 503)
    app.resume(1)
    const reading = app.request('GET')
    assert.equal(reading.statusCode, 200)
    app.stop(2)
    app.resume(1)
    assert.equal(app.request('POST').statusCode, 503)
    assert.deepEqual(app.replies, [])
    resolve()
    await new Promise(done => setImmediate(done))
    // The GET is still open and must also finish before shutdown.
    assert.deepEqual(app.replies, [])
    reading.emit('close')
    assert.deepEqual(app.replies, [{ type: 'school-quiescent', id: 2 }])
  }
})

test('closed write remains active until its promise settles, then drain succeeds', async () => {
  let finish
  const pending = new Promise(done => { finish = done })
  const app = preload(() => pending)
  app.request('PATCH').emit('close')
  app.stop(11)
  assert.deepEqual(app.replies, [])
  finish()
  await new Promise(done => setImmediate(done))
  assert.deepEqual(app.replies, [{ type: 'school-quiescent', id: 11 }])
})

test('ordinary aborted reads clear immediately, ambiguous callback-only write refuses a planned stop', () => {
  const app = preload(() => {})
  for (const method of ['GET', 'HEAD', 'OPTIONS']) app.request(method).emit('close')
  app.request('POST').end()
  app.stop(8)
  assert.deepEqual(app.replies, [{ type: 'school-quiescent', id: 8 }])
  app.resume(8)
  app.request('PUT').emit('close')
  app.stop(9)
  assert.deepEqual(app.replies.at(-1), { type: 'school-busy', id: 9 })
  app.resume(9)
  assert.equal(app.request('GET').statusCode, 200)
})
