'use strict'
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const readiness = require('./readiness.cjs')
const { inspect } = require('./dependencies.cjs')
const { supervisorState } = require('./service.cjs')
const snapshots = require('./backup.cjs')
const { hash } = require('./recovery.cjs')
const { append } = require('./journal.cjs')

const messages = {
  BUSY: 'Another school operation is running. Wait, then retry.',
  MAINTENANCE: 'Maintenance is paused. Check the active backup or release before ending the pause.',
  STOPPED: 'Stopped by the operator. Run start when ready.',
  NO_HOLD: 'No maintenance pause is active.',
  STOP_FAILED: 'Could not confirm both school listeners are offline. Do not capture or switch builds.',
  RESUME_FAILED: 'Maintenance remains paused. Inspect the build and dependencies, then use maintenance-end.',
  UNREADY: 'Check the database, archive, bucket permissions and school listeners with diagnose.',
  DOCKER: 'Check that Docker Desktop is ready for this account. The watchdog will retry.',
  CONTAINERS: 'Expected exactly two existing school containers. Check the school project before starting.',
  DRIFT: 'Check the school image pins, volumes, ports and restart policy. Automatic startup refused.',
  PAUSED: 'A data container is paused or unavailable. Confirm the operator intended to resume it.',
  CRASH: 'A school container stopped again. Inspect its health before restarting.',
  STARTING: 'Data services are still starting. Check again shortly.',
  TASK: 'Check Windows Task Scheduler access and the existing school task identity.',
  COMMAND: 'Use status, diagnose, plan, schedule-status, install, uninstall, watch, start, stop, restart, maintenance-begin or maintenance-end.',
  CONFIG: 'Check the pinned Windows toolchain, school working directory, private settings and build.',
  BACKUP: 'The backup check failed. Inspect the private verification receipt.',
  INTERNAL: 'School operation failed. Run diagnose and check protected settings.',
}
function safeCode(error) { return Object.hasOwn(messages, error?.code) ? error.code : 'INTERNAL' }

function probe(port, route = '/', headers = {}, method = 'HEAD') {
  return new Promise(resolve => {
    const req = http.request({ hostname: '127.0.0.1', port, path: route, agent: false, headers, method,
      signal: AbortSignal.timeout(9000) }, res => {
      let text = ''
      res.on('error', () => resolve({}))
      res.on('data', part => { if (text.length < 1500000) text += part })
      res.on('end', () => resolve({
        status: res.statusCode,
        private: /private.*no-store/.test(res.headers['cache-control'] || ''),
        school: text.includes('Sungai Buaya') && text.includes('portal-logo'),
        signIn: /^\/staff\/sign-in(\?|$)/.test(res.headers.location || ''),
      }))
    })
    req.on('error', () => resolve({}))
    req.end()
  })
}

async function browserChecks() {
  const [home, app, host, origin, session, dashboard] = await Promise.all([
    probe(3433, '/', {}, 'GET'), probe(3434), probe(3433, '/', { Host: 'invalid.example' }),
    probe(3433, '/', { Origin: 'https://invalid.example' }), probe(3433, '/staff/session', {}, 'GET'),
    probe(3433, '/staff/family', {}, 'GET'),
  ])
  return {
    browser: home.status === 200 && home.school && home.private,
    app: [200, 403].includes(app.status),
    directBlocked: app.status === 403 && app.private,
    hostBlocked: host.status === 421,
    foreignOriginBlocked: origin.status === 403,
    staffPrivate: session.status === 401 && session.private && dashboard.signIn &&
      [302, 303, 307].includes(dashboard.status) && dashboard.private,
  }
}

function localListeners(raw) {
  return Object.fromEntries([3433, 3434, 35466, 38366].map(port => {
    const hosts = raw.split(/\r?\n/).map(line => line.trim().split(/\s+/))
      .filter(([protocol, local, peer]) => protocol === 'TCP' && local.endsWith(':' + port) && peer.endsWith(':0'))
      .map(([, local]) => local)
    return [port, !hosts.length ? 'absent' : hosts.length === 1 && hosts[0] === '127.0.0.1:' + port
      ? '127.0.0.1' : 'unexpected']
  }))
}

async function listeners() {
  const exe = path.join(process.env.SystemRoot, 'System32/netstat.exe')
  const { stdout } = await promisify(execFile)(exe, ['-ano'], { windowsHide: true, timeout: 12000, maxBuffer: 4194304 })
  return localListeners(stdout)
}
function read(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return null }
}

function backup(src) {
  const status = read(path.join(src, snapshots.statusName))
  const receipt = snapshots.latest(src)
  const target = read(path.join(src, snapshots.policyName))?.destination
  const destinationId = target?.approved === true && hash(JSON.stringify([target.directory, target.markerSha256]))
  const lastVerified = receipt ? new Date(receipt.verified).toISOString() : null
  return { lastVerified, overdue: !lastVerified || Date.now() - Date.parse(lastVerified) > 86400000,
    scheduled: ['verified', 'deferred', 'failed', 'current'].includes(status?.state) ? status.state : 'unknown',
    destinationVerified: !!receipt && !!destinationId && destinationId === status?.destinationId && status?.id === receipt.id && status.lastVerified === lastVerified &&
      Date.parse(status.destinationVerified) >= Date.parse(lastVerified) && Date.parse(status.destinationVerified) <= Date.now() }
}
function disk({ blocks, bavail, bsize }) {
  const percent = Math.ceil(1000 * (1 - bavail / blocks)) / 10
  return { freeGiB: Math.floor(bavail * bsize / 1073741824 * 10) / 10, usedPercent: percent, critical: percent >= 90 }
}

function recent(src) {
  const file = path.join(src, 'watchdog.log')
  const lines = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/) : []
  const events = lines.filter(l => /^\S+ (ready|failure [A-Z_]+)$/.test(l) && Date.parse(l.split(' ')[0]) >= Date.now() - 86400000)
  const latest = lines.findLast(l => /^\S+ (ready|maintenance|stopped|failure [A-Z_]+)$/.test(l))
  const at = latest && Date.parse(latest.split(' ')[0])
  const failures24h = events.filter(l => l.includes(' failure ')).length
  return { lastProbe: at ? new Date(at).toISOString() : null, stale: !at || Date.now() - at > 900000,
    probes24h: events.length, failures24h, failurePercent24h: events.length ? Math.round(failures24h * 1000 / events.length) / 10 : null }
}

// Parse only bounded, explicitly typed fields. Never echo raw journal data.
function lastHealth(src) {
  try {
    const file = path.join(src, 'service-health.log')
    if (fs.statSync(file).size > 512 * 1024) return null
    const line = fs.readFileSync(file, 'utf8').trimEnd().split(/\r?\n/).at(-1)
    const at = new Date(line.slice(0, 24)).toISOString()
    const row = JSON.parse(line.slice(25))
    const number = value => Number.isSafeInteger(value) && value >= 0 ? value : null
    return { at, intentionalStop: row.intentional === true, held: row.app?.held === true ? 'app' :
      row.proxy?.held === true ? 'proxy' : null, hostCpuPercent: number(row.host?.cpuPercent),
      freeMiB: number(row.host?.freeMiB), rssMiB: number(row.live?.rssMiB),
      eventLoopP99Ms: number(row.live?.lagP99Ms), heartbeatMs: number(row.live?.ms),
      databaseMs: number(row.dependencies?.databaseMs), bucketsMs: number(row.dependencies?.bucketsMs),
      availabilityMs: number(row.availability?.ms), availabilityStatus: number(row.availability?.status),
      appIncidents: number(row.app?.incidents), proxyIncidents: number(row.proxy?.incidents),
      dependencyFailures: number(row.dependencyFailures), availabilityFailures: number(row.availabilityFailures) }
  } catch { return null }
}

async function diagnose(profile, mode, schedule) {
  const { web, src, env } = profile
  const ok = async action => { try { await action(profile); return true } catch { return false } }
  const checked = await ok(readiness.profile)
  const [database, buckets, archive, httpChecks, ports, services, task, phase] = await Promise.all([
    checked && ok(readiness.database), checked && ok(readiness.buckets), checked && ok(readiness.archive),
    browserChecks(), listeners().catch(() => ({})), inspect().catch(error => ({ error: safeCode(error) })),
    schedule('schedule-status').catch(() => ({ state: 'unknown' })), supervisorState(profile),
  ])
  const checks = { ...httpChecks, profile: checked, database, buckets, archive,
    supervised: phase === 'ready', publicationDisabled: env.SCHOOL_PUBLICATION_SCHEDULING === 'false',
    localOnly: Object.keys(ports).length === 4 && Object.values(ports).every(host => host === '127.0.0.1'),
    containers: !services.error && Object.values(services).every(c => c.state === 'running' && ['healthy', 'none'].includes(c.health)) }
  const failed = Object.keys(checks).filter(key => !checks[key])
  const space = disk(fs.statfsSync(src))
  const snapshotStatus = backup(src)
  const health = lastHealth(src)
  const advice = []
  if (phase?.startsWith('held ')) advice.push('Repeated failures paused recovery. Inspect service-events.log, correct the cause and run a managed restart.')
  if (phase === 'degraded availability') advice.push('App and proxy responded. Inspect slow requests, media and resource use in service-health.log.')
  if (health?.freeMiB !== null && health?.freeMiB < 1536) advice.push('Low available memory. Defer recordings and concurrent load tests.')
  const watchdog = recent(src)
  if (task.state === 'enabled' && watchdog.stale) advice.push('No automatic check in 15 minutes. Check the scheduled task and any active backup before retrying.')
  if (mode !== 'enabled') advice.push(messages[mode === 'stopped' ? 'STOPPED' : 'MAINTENANCE'])
  if (services.error) advice.push(messages[services.error])
  if (failed.length) advice.push('Inspect ' + failed.join(', ') + ' before making changes.')
  if (space.critical) advice.push('Disk usage is critical. Check capacity before large copies.')
  if (snapshotStatus.overdue || snapshotStatus.scheduled === 'failed') advice.push('Review quiet time and last verified backup.')
  if (task.state !== 'enabled') advice.push('Check the automatic sign-in task.')
  else if (!task.running && task.lastCode !== 0 && task.lastCode !== 267011) advice.push('The last automatic check failed. Run diagnose.')
  let build
  try { build = fs.readFileSync(path.join(web, '.next/BUILD_ID'), 'utf8').trim() } catch {}
  return { ready: !failed.length && mode === 'enabled', mode,
    build: /^[a-zA-Z0-9_-]{8,80}$/.test(build) ? build : 'missing', node: process.version,
    checks, failed, ports, containerHealth: services.error || {
      database: services.postgres.health, storage: services.objects.health }, space, backup: snapshotStatus,
    task, watchdog, health, advice }
}

function summary(report) {
  const { ready, mode, failed, space, task, backup, advice } = report
  return [
    'School site ' + (ready ? 'ready' : mode !== 'enabled' ? mode : 'needs attention') +
      (failed.length ? ' (' + failed.join(', ') + ')' : ''),
    'Last verified backup ' + (backup.lastVerified || 'unknown') + ' | Free ' + space.freeGiB + ' GiB | Startup ' + task.state,
    ...advice,
  ].join('\n')
}
function record(src, result) {
  const phase = ['ready', 'maintenance', 'stopped'].includes(result) ? result : 'failure ' + safeCode(result)
  return append(src, 'watchdog', phase)
}
module.exports = { diagnose, browserChecks, probe, summary, messages, safeCode, localListeners, disk, backup, recent, record, lastHealth }
