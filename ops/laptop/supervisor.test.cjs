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
async function simulate(steps) {
  const processDouble = Object.assign(new EventEmitter(), { platform: 'linux', env: {} })
  const records = [], launches = [], stops = []
  let index = -1, now = 0, app
  const timer = async ms => {
    now += ms
    if (now > 500000) throw Error('Supervisor failed to stop')
  }
  const network = {
    createServer: () => Object.assign(new EventEmitter(), {
      listen: (...args) => args.at(-1)(), close: done => done?.(),
    }),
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
      send(command) { assert.equal(command, 'drain-school-service'); child.kill() },
    })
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
      if (records.length === steps.length) processDouble.emit('SIGTERM')
    } },
    './health.cjs': {
      recovery, hostMonitor: () => () => ({}),
      dependencies: async () => {
        const step = steps[++index]
        if (step === 'crash') app.exitCode = 9
        return ['policy', 'transport'].includes(step)
          ? { ok: false, failed: 'database', temporary: step === 'transport' } : { ok: true }
      },
      heartbeat: async () => ({ listening: steps[index] !== 'busy' }),
      httpCheck: async (_port, kind) => ({ ok: steps[index] !== kind, status: steps[index] === kind ? 0 : 200 }),
    },
  }
  const context = { process: processDouble, performance: { now: () => now }, module: {}, __dirname,
    setTimeout, clearTimeout, AbortController, require: name => doubles[name] || require(name) }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'service.cjs'), 'utf8'), context)
  await context.module.exports.service({ web: __dirname, src: __dirname, node: 'node', env: {},
    proxy: path.join(__dirname, 'fake'), proxyDigest: require('node:crypto').createHash('sha256').update('fake').digest('hex'),
    guardProxy: true }, 'run')
  assert.equal(records.pop().intentional, true)
  return { records, launches, stops }
}

test('six visitor timeouts, then a busy app and recovery, cause no relaunch', async () => {
  const run = await simulate([...Array(6).fill('home'), 'busy', 'busy', 'good'])
  assert.deepEqual(run.launches, ['app', 'proxy'])
  assert.equal(run.records[5].availabilityFailures, 6)
  assert.equal(run.records[7].app.misses, 2)
  assert.equal(run.records.at(-1).phase, 'ready')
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
