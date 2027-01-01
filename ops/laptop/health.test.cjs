'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
const { EventEmitter, once } = require('node:events')
const { spawn } = require('node:child_process')
const http = require('node:http')
const path = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')
const { heartbeat, httpCheck, hostMonitor, dependencies, recovery } = require('./health.cjs')
const readiness = require('./readiness.cjs')
const { quiesce } = require('./service.cjs')

async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server.address().port
}

test('responding proxy is independent of a timed-out, wrong or failed homepage', async t => {
  let mode = 'hang'
  const server = http.createServer((req, res) => {
    if (req.headers.host === 'invalid.example') return res.writeHead(421).end()
    if (mode === 'hang') return
    if (mode === 'failed') return res.writeHead(503).end('private-error')
    if (mode === 'wrong') return res.end('wrong page')
    res.end('Sungai Buaya portal-logo')
  })
  const port = await listen(server)
  t.after(() => { server.closeAllConnections(); server.close() })
  assert.equal((await httpCheck(port, 'home', undefined, 100)).timedOut, true)
  assert.equal((await httpCheck(port, 'proxy')).ok, true)
  mode = 'failed'
  const observation = await httpCheck(port, 'home')
  assert.equal(observation.status, 503)
  assert.equal(observation.ok, false)
  assert.doesNotMatch(JSON.stringify(observation), /private-error/)
  mode = 'wrong'
  assert.equal((await httpCheck(port, 'home')).ok, false)
  mode = 'ok'
  assert.equal((await httpCheck(port, 'home')).ok, true)
  assert.equal((await httpCheck(port, 'home', AbortSignal.abort())).ok, false)
})

test('only matching private IPC heartbeats count, stale replies and arbitrary fields are discarded', async () => {
  const child = new EventEmitter()
  child.connected = true
  child.send = ({ id }) => child.emit('message', { type: 'school-pong', id: id - 1, metrics: { listening: true } })
  assert.equal((await heartbeat(child, 30)).ok, false)
  assert.deepEqual(child.eventNames(), [])
  child.send = ({ id }) => child.emit('message', { type: 'school-pong', id, metrics: {
    listening: true, secret: 'private-error', requests: { count: 2, failed: 'private-error' },
  } })
  const pong = await heartbeat(child)
  assert.equal(pong.listening, true)
  assert.equal(pong.requests.count, 2)
  assert.doesNotMatch(JSON.stringify(pong), /private-error/)
  child.connected = false
  assert.equal((await heartbeat(child)).ok, false)
  assert.deepEqual(child.eventNames(), [])
})

test('real preload measures guarded requests and media, denies direct access and drains', { timeout: 15000 }, async t => {
  const probe = http.createServer()
  const port = await listen(probe)
  await new Promise(resolve => probe.close(resolve))
  const token = 'a'.repeat(64)
  const app = spawn(process.execPath, ['--require', path.join(__dirname, 'drain.cjs'), '-e', `
    const server = require('node:http').createServer((req, res) => {
      if (req.headers['x-school-proxy'] || req.rawHeaders.includes('${token}') || process.env.SCHOOL_PROXY_TOKEN) {
        return res.writeHead(401).end()
      }
      res.writeHead(503).end('private-error')
    })
    process.on('SIGTERM', () => server.close(() => process.exit(0)))
    server.listen(${port}, '127.0.0.1')
  `], { windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'], env: {
    SystemRoot: process.env.SystemRoot, SCHOOL_HEALTH_PORT: String(port),
    SCHOOL_PROXY_PORT: String(port), SCHOOL_PROXY_TOKEN: token,
  } })
  t.after(() => { if (app.exitCode === null && !app.signalCode) app.kill() })
  let live
  for (let i = 0; i < 20; i++) {
    live = await heartbeat(app)
    if (live.listening) break
    await delay(100)
  }
  assert.ok(live.listening)
  const url = 'http://127.0.0.1:' + port + '/school-media/archive/private-url?secret=private-query'
  const request = async headers => {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(2000) })
    await response.arrayBuffer()
    return response.status
  }
  assert.equal(await request({}), 403)
  assert.equal(await request({ 'X-School-Proxy': token }), 503)
  const sample = await heartbeat(app)
  assert.ok(sample.rssMiB > 0)
  assert.equal(sample.media.count, 1)
  assert.equal(sample.media.failed, 1)
  assert.equal(sample.requests.count, 0)
  assert.doesNotMatch(JSON.stringify(sample), /private-|aaaaa/)
  assert.equal((await heartbeat(app)).media.count, 0)
  const exited = once(app, 'exit')
  app.send('drain-school-service')
  assert.equal((await exited)[0], 0)
})

test('preflight goes only to the local upstream and never records its credential', async t => {
  const token = 'b'.repeat(64)
  const server = http.createServer((req, res) => {
    if (req.headers.host !== '127.0.0.1:12345' || req.headers['x-school-proxy'] !== token) {
      return res.writeHead(403).end()
    }
    res.end('Sungai Buaya portal-logo')
  })
  const port = await listen(server)
  t.after(() => server.close())
  assert.equal((await httpCheck(port, 'home')).status, 403)
  const sample = await httpCheck(port, 'preflight', undefined, 3000, { front: 12345, token })
  assert.ok(sample.ok)
  assert.equal(JSON.stringify(sample).includes(token), false)
})

test('quiesce ignores stale pongs, times out and cleans up after a disconnected child', async () => {
  const child = Object.assign(new EventEmitter(), { connected: true })
  child.send = () => child.emit('message', { type: 'school-pong' })
  assert.equal(await quiesce(child, 10), false)
  assert.deepEqual(child.eventNames(), [])
  child.send = () => child.emit('disconnect')
  assert.equal(await quiesce(child), false)
  assert.deepEqual(child.eventNames(), [])
})

test('planned stop refuses new writes and waits for a pending response', { timeout: 15000 }, async t => {
  const fixture = http.createServer()
  const port = await listen(fixture)
  await new Promise(resolve => fixture.close(resolve))
  const token = 'c'.repeat(64)
  const child = spawn(process.execPath, ['--require', path.join(__dirname, 'drain.cjs'), '-e', `
    const server = require('node:http').createServer((req, res) => {
      if (req.url !== '/pending') return res.writeHead(201).end()
      res.writeHead(200)
      res.flushHeaders()
      process.on('message', message => { if (message === 'finish') res.end('saved') })
    })
    process.on('SIGTERM', () => server.close(() => process.exit(0)))
    server.listen(${port}, '127.0.0.1', () => process.send('ready'))
  `], { windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'], env: {
    SystemRoot: process.env.SystemRoot, SCHOOL_HEALTH_PORT: String(port),
    SCHOOL_PROXY_PORT: String(port), SCHOOL_PROXY_TOKEN: token,
  } })
  t.after(() => { if (child.exitCode === null && !child.signalCode) child.kill() })
  assert.equal((await once(child, 'message'))[0], 'ready')
  const send = route => fetch('http://127.0.0.1:' + port + route, {
    method: 'POST', headers: { 'X-School-Proxy': token }, signal: AbortSignal.timeout(5000),
  })
  const saving = await send('/pending')
  let done = false
  const drained = quiesce(child, 7000).then(result => { done = true; return result })
  // IPC is ordered. A pong after the quiesce command confirms it was handled.
  assert.ok((await heartbeat(child)).ok)
  const refused = await send('/new')
  assert.equal(refused.status, 503)
  assert.equal(refused.headers.get('retry-after'), '30')
  assert.equal(done, false)
  child.send('finish')
  assert.equal(await saving.text(), 'saved')
  assert.equal(await drained, true)
  const exited = once(child, 'exit')
  child.send('drain-school-service')
  assert.equal((await exited)[0], 0)
})

test('independent child budgets distinguish misses from incidents and latch crash loops', () => {
  const app = recovery(), proxy = recovery()
  assert.equal(proxy.failed(), false)
  assert.equal(proxy.failed(), false)
  proxy.healthy(0)
  assert.equal(proxy.failed(), false)
  assert.equal(proxy.failed(), false)
  assert.equal(proxy.failed(), true)
  for (const ms of [1000, 4000, 16000, 0]) {
    proxy.incident()
    assert.equal(proxy.state.retryMs, ms)
    proxy.healthy(5000)
  }
  proxy.healthy(500000)
  assert.equal(proxy.state.held, true)
  assert.equal(app.state.incidents, 0)
  app.incident()
  app.healthy(0)
  app.healthy(119999)
  assert.equal(app.state.incidents, 1)
  app.healthy(120000)
  assert.equal(app.state.incidents, 0)
})

test('dependency failures preserve the fail-closed default and isolate transport retries', async () => {
  for (const [code, expected] of [['ECONNREFUSED', true], ['ETIMEDOUT', true], ['AccessDenied', false], ['42501', false]]) {
    const check = () => { throw Object.assign(Error('private-error'), { code }) }
    const sample = await dependencies({ check }, async () => {}, () => false)
    assert.equal(sample.ok, false)
    assert.equal(sample.temporary, expected)
    assert.equal(sample.attempts, code === 'ETIMEDOUT' ? 2 : 1)
    assert.doesNotMatch(JSON.stringify(sample), /private-error/)
  }
})

test('default readiness times each gate, stops at a privilege failure and never serializes the exception', async t => {
  const calls = []
  for (const name of ['profile', 'archive', 'database', 'buckets']) {
    t.mock.method(readiness, name, () => { calls.push(name) })
  }
  const probe = () => dependencies({}, async () => {}, () => false)
  const pass = await probe()
  assert.equal(pass.ok, true)
  assert.deepEqual(calls, ['profile', 'archive', 'database', 'buckets'])
  assert.ok(calls.every(name => pass[name + 'Ms'] >= 0))
  readiness.database.mock.mockImplementation(() => { throw Error('private-error') })
  const result = await probe()
  assert.equal(result.failed, 'database')
  assert.equal(result.temporary, false)
  assert.equal(result.bucketsMs, undefined)
  assert.doesNotMatch(JSON.stringify(result), /private-error/)
})

test('host metrics are numeric, local disk errors are nonfatal', () => {
  const monitor = hostMonitor(__dirname)
  assert.equal(monitor().cpuPercent, null)
  assert.ok(monitor().freeMiB >= 0)
  assert.equal(hostMonitor(path.join(__dirname, 'no-such-disk'))().freeDiskMiB, null)
})
