'use strict'
const http = require('node:http')
const { monitorEventLoopDelay } = require('node:perf_hooks')

const supervised = process.send && process.env.SCHOOL_HEALTH_PORT && require('node:worker_threads').isMainThread
if (supervised) require('./ownership.cjs').onSupervisorLoss(process)
else {
  // Keep the independent recovery launcher on its existing drain protocol.
  process.on('message', message => {
    if (message === 'drain-school-service') process.emit('SIGTERM', 'SIGTERM')
  })
}

let quiescing = false
const guarded = !!process.env.SCHOOL_PROXY_PORT
if (guarded) {
  require('./guard.cjs').protectServer(http, Number(process.env.SCHOOL_PROXY_PORT), process.env.SCHOOL_PROXY_TOKEN, () => quiescing)
  delete process.env.SCHOOL_PROXY_TOKEN
  delete process.env.SCHOOL_PROXY_PORT
}

// Opt in only in the supervised process. The standalone Linux recovery launcher
// already has its own listening handshake and must not receive an unsolicited ping.
if (supervised) {
  const port = Number(process.env.SCHOOL_HEALTH_PORT)
  delete process.env.SCHOOL_HEALTH_PORT
  const lag = monitorEventLoopDelay({ resolution: 50 })
  lag.enable()
  let server, cpu = process.cpuUsage(), at = performance.now()
  const empty = () => ({ count: 0, failed: 0, aborted: 0, slow: 0, maxMs: 0 })
  let requests = empty(), media = empty()
  let active = 0, pendingWrites = 0, uncertainWrite = false, drainId
  const tracked = new WeakSet()
  function acknowledge() {
    if (!quiescing || !process.connected) return
    if (drainId === undefined) {
      if (!active) process.send('school-quiescent', () => {})
    } else if (uncertainWrite || (!active && !pendingWrites)) {
      process.send({ type: uncertainWrite ? 'school-busy' : 'school-quiescent', id: drainId }, () => {})
    }
  }
  process.on('message', message => {
    if (message?.type === 'resume-school-service' && Number.isSafeInteger(message.id) && message.id === drainId) {
      quiescing = false
      drainId = undefined
      return
    }
    if (message === 'quiesce-school-service') drainId = undefined
    else if (message?.type === 'quiesce-school-service' && Number.isSafeInteger(message.id)) drainId = message.id
    else return
    quiescing = true
    acknowledge()
  })
  const readOnly = req => ['GET', 'HEAD', 'OPTIONS'].includes(req.method)
  // next start attaches a single async request listener. Its promise may outlive
  // the client connection. Track both the response and that handler for writes.
  function trackHandler(server) {
    const listeners = server.rawListeners('request')
    if (listeners.length !== 1 || listeners[0].listener) return
    const handler = listeners[0]
    server.off('request', handler)
    server.on('request', function (req, res) {
      if (readOnly(req)) return handler.call(this, req, res)
      const result = handler.call(this, req, res)
      if (!result || typeof result.then !== 'function') return result
      tracked.add(res)
      pendingWrites++
      return Promise.resolve(result).finally(() => {
        pendingWrites--
        acknowledge()
      })
    })
  }
  function observe(req, res) {
    active++
    const start = performance.now()
    const isMedia = req.url?.startsWith('/school-media/')
    res.once('close', () => {
      active--
      // A callback-only handler leaves no completion proof after disconnect.
      // Refuse later planned stops rather than guess when that work finished.
      if (!res.writableFinished && !readOnly(req) && !tracked.has(res)) uncertainWrite = true
      acknowledge()
      const sample = isMedia ? media : requests
      const ms = Math.round(performance.now() - start)
      sample.count++
      if (res.statusCode >= 500) sample.failed++
      if (!res.writableFinished) sample.aborted++
      if (ms >= 2000) sample.slow++
      sample.maxMs = Math.max(sample.maxMs, ms)
    })
  }
  const listen = http.Server.prototype.listen
  http.Server.prototype.listen = function (...args) {
    if (Number(args[0]?.port ?? args[0]) === port) {
      server = this
      trackHandler(server)
      if (!guarded) {
        const emit = server.emit
        const { refuseDuringDrain } = require('./guard.cjs')
        server.emit = function (event, ...args) {
          if (quiescing && ['request', 'upgrade', 'connect', 'checkContinue', 'checkExpectation'].includes(event)) {
            return refuseDuringDrain(event, args[1])
          }
          return emit.call(this, event, ...args)
        }
      }
      server.prependListener('request', observe)
      http.Server.prototype.listen = listen
    }
    return listen.apply(this, args)
  }
  process.on('message', message => {
    if (message?.type !== 'school-ping' || !Number.isSafeInteger(message.id) || !process.connected) return
    const address = server?.address()
    const usage = process.cpuUsage(cpu)
    const now = performance.now()
    const metrics = {
      listening: address?.address === '127.0.0.1' && address.port === port,
      rssMiB: Math.round(process.memoryUsage.rss() / 1048576),
      cpuPercent: Math.round((usage.system + usage.user) / Math.max(1, now - at) / 10),
      lagP99Ms: Math.round(lag.percentile(99) / 1e6), lagMaxMs: Math.round(lag.max / 1e6),
      requests, media,
    }
    cpu = process.cpuUsage()
    at = now
    lag.reset()
    requests = empty()
    media = empty()
    process.send({ type: 'school-pong', id: message.id, metrics }, () => {})
  })
}
