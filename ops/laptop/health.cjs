'use strict'
const os = require('node:os')
const fs = require('node:fs')
const http = require('node:http')
const readiness = require('./readiness.cjs')
const { recheckConnection } = require('./connection-check.cjs')

const elapsed = start => Math.round(performance.now() - start)
const integer = value => Number.isSafeInteger(value) && value >= 0 ? value : null
const fields = (values, keys) => Object.fromEntries(keys.map(key => [key, integer(values?.[key])]))
const requests = stats => fields(stats, ['count', 'failed', 'aborted', 'slow', 'maxMs'])

// No HTTP route or credentials. Ignore unsolicited or stale replies and retain
// only the known numeric counters, even if a child sends additional properties.
let sequence = 0
function heartbeat(child, timeout = 3000) {
  const id = ++sequence, start = performance.now()
  return new Promise(resolve => {
    let finished = false
    function finish(metrics) {
      if (finished) return
      finished = true
      clearTimeout(timer)
      child.off('message', receive)
      child.off('exit', disconnected)
      child.off('disconnect', disconnected)
      resolve({ ok: !!metrics, ms: elapsed(start), listening: metrics?.listening === true,
        ...fields(metrics, ['rssMiB', 'cpuPercent', 'lagP99Ms', 'lagMaxMs']),
        requests: requests(metrics?.requests), media: requests(metrics?.media) })
    }
    const disconnected = () => finish()
    const receive = msg => {
      if (msg?.type === 'school-pong' && msg.id === id && typeof msg.metrics?.listening === 'boolean') finish(msg.metrics)
    }
    const timer = setTimeout(disconnected, timeout)
    if (!child.connected) return disconnected()
    child.on('message', receive)
    child.once('exit', disconnected)
    child.once('disconnect', disconnected)
    try { child.send({ type: 'school-ping', id }, error => { if (error) disconnected() }) }
    catch { disconnected() }
  })
}

// An invalid Host is answered by Caddy before reverse_proxy. Use node:http so
// Host is sent exactly. The separate visitor probe reads a bounded HTML sample.
function httpCheck(port, kind, signal, timeout = kind === 'proxy' ? 2500 : 12000, upstream) {
  const start = performance.now()
  const proxy = kind === 'proxy'
  const deadline = AbortSignal.timeout(timeout)
  return new Promise(resolve => {
    const done = (status, ok) => resolve({ status, ok, ms: elapsed(start), timedOut: deadline.aborted })
    const headers = proxy ? { Host: 'invalid.example' } : {}
    if (upstream) {
      headers.Host = '127.0.0.1:' + upstream.front
      headers['X-School-Proxy'] = upstream.token
    }
    const req = http.request({ hostname: '127.0.0.1', port, agent: false, path: '/',
      method: proxy ? 'HEAD' : 'GET', headers,
      signal: signal ? AbortSignal.any([deadline, signal]) : deadline }, res => {
      let sample = ''
      res.setEncoding('utf8')
      res.on('data', chunk => { if (sample.length < 1500000) sample += chunk })
      res.on('error', () => done(0, false))
      res.once('end', () => done(res.statusCode, proxy ? res.statusCode === 421 :
        res.statusCode === 200 && sample.includes('Sungai Buaya') && sample.includes('portal-logo')))
    })
    req.on('error', () => done(0, false))
    req.end()
  })
}

function temporary(error) {
  const code = error?.code || error?.cause?.code
  return ['ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'EPIPE', 'UND_ERR_CONNECT_TIMEOUT', '57P01', '57P02', '57P03',
    '08006', '08001', '53300'].includes(code) ||
    ['TimeoutError', 'AbortError'].includes(error?.name) ||
    ['timeout expired', 'Query read timeout', 'timeout exceeded when trying to connect',
      'Connection terminated unexpectedly'].includes(error?.message)
}

async function dependencies(profile, pause, stopped) {
  const start = performance.now()
  const check = profile.check || readiness
  const result = { ok: true, attempts: 0, ms: 0 }
  // Keep custom profiles' complete policy, including any rehearsal-only gates.
  const parts = check === readiness ? ['profile', 'archive', 'database', 'buckets'] : ['combined']
  let current
  try {
    await recheckConnection(async () => {
      result.attempts++
      for (current of parts) {
        const mark = performance.now()
        try {
          if (current === 'combined') await check(profile)
          else await check[current](profile)
        } finally { result[current + 'Ms'] = elapsed(mark) }
      }
    }, pause, stopped)
  } catch (error) {
    result.ok = false
    result.failed = current
    result.temporary = !['profile', 'archive'].includes(current) && temporary(error)
  }
  result.ms = elapsed(start)
  return result
}

function hostMonitor(src) {
  let previous
  return () => {
    const result = { cpuPercent: null, freeMiB: null, freeDiskMiB: null }
    try {
      const sample = os.cpus().reduce((acc, { times }) => {
        acc.idle += times.idle
        acc.total += Object.values(times).reduce((sum, n) => sum + n, 0)
        return acc
      }, { idle: 0, total: 0 })
      if (previous && sample.total > previous.total) {
        result.cpuPercent = Math.round(100 * (1 - (sample.idle - previous.idle) / (sample.total - previous.total)))
      }
      previous = sample
      result.freeMiB = Math.floor(os.freemem() / 1048576)
      const disk = fs.statfsSync(src)
      result.freeDiskMiB = Math.floor(disk.bavail * disk.bsize / 1048576)
    } catch {} // An unavailable metric must never terminate supervision.
    return result
  }
}

// Per-child budget. A single successful sample cannot erase a crash loop.
// A held circuit remains supervised, preventing watchdog relaunches until the
// operator inspects the fault and deliberately restarts the supervisor.
function recovery() {
  const state = { misses: 0, incidents: 0, held: false, retryMs: 0 }
  let healthySince
  function healthy(now) {
    state.misses = 0
    healthySince ??= now
    if (!state.held && now - healthySince >= 120000) state.incidents = state.retryMs = 0
  }
  function failed() {
    healthySince = undefined
    return ++state.misses >= 3
  }
  function incident() {
    healthySince = undefined
    state.misses = 0
    state.incidents++
    state.retryMs = [1000, 4000, 16000][state.incidents - 1] || 0
    state.held = state.retryMs === 0
  }
  return { state, healthy, failed, incident }
}

module.exports = { heartbeat, httpCheck, hostMonitor, dependencies, recovery }
