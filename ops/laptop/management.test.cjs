'use strict'
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const test = require('node:test')
const { controls, exclusive } = require('./control.cjs')
const { recover, expected, fail } = require('./dependencies.cjs')
const { command } = require('./management.cjs')
const { disk, backup, localListeners, recent, record } = require('./diagnostics.cjs')

function folder(t) {
  const root = path.resolve(process.cwd(), '.school-local')
  fs.mkdirSync(root, { recursive: true })
  const dir = fs.mkdtempSync(path.join(root, 'ops-test-'))
  t.after(() => {
    const target = fs.realpathSync(dir)
    assert.equal(path.dirname(target), fs.realpathSync(root))
    assert.match(path.basename(target), /^ops-test-[a-zA-Z0-9]+$/)
    fs.rmSync(target, { recursive: true })
  })
  return dir
}

function fixture(t) {
  const src = folder(t)
  const state = { running: true, src, calls: [] }
  const actions = {
    src, prepare: async () => { state.calls.push('prepare'); if (state.badDocker) fail('DOCKER') },
    start: async () => { if (!state.running) state.calls.push('start'); state.running = true },
    stop: async () => { state.calls.push('stop'); state.running = false },
    offline: async () => { if (state.listener) fail('PORT'); assert.equal(state.running, false) },
    ready: async () => state.running,
  }
  const api = { controller: controls(actions), record: value => record(src, value),
    backup: async () => { state.calls.push('scheduled') } }
  return Object.assign(state, { api, actions, run: action => command(action, api, () => {}) })
}

test('one named pipe owner at a time, even in separate controller instances', async t => {
  const h = fixture(t)
  await exclusive(h.src, async () => {
    await assert.rejects(controls(h.actions).run('start'), { code: 'BUSY' })
    await h.run('watch')
  })
  assert.deepEqual(h.calls, [])
  await h.run('watch')
  assert.deepEqual(h.calls, ['prepare', 'scheduled'])
})

test('persistent stop, repeatable stop, start and restart leave no second writer', async t => {
  const h = fixture(t)
  await h.run('stop')
  await h.run('stop')
  await controls(h.actions).run('watch')
  assert.equal(h.running, false)
  await assert.rejects(h.api.controller.withMaintenance(() => assert.fail()), { code: 'STOPPED' })
  h.badDocker = true
  await assert.rejects(h.run('start'), { code: 'DOCKER' })
  assert.equal(h.api.controller.state(), 'stopped')
  h.badDocker = false
  await h.run('start')
  await h.run('start')
  await h.run('restart')
  assert.equal(h.calls.filter(s => s === 'start').length, 2)
  assert.equal(h.running, true)
})

test('watch never stops a running writer or runs a scheduled export under a pause', async t => {
  const h = fixture(t)
  await h.run('maintenance-begin')
  await h.run('watch')
  await assert.rejects(h.run('restart'), { code: 'MAINTENANCE' })
  assert.deepEqual(h.calls, [])
  await h.run('maintenance-end')
  assert.equal(h.api.controller.state(), 'enabled')
  h.running = false
  await h.run('watch')
  await h.run('watch')
  assert.deepEqual(h.calls, ['prepare', 'prepare', 'start', 'scheduled', 'prepare', 'scheduled'])
})

test('maintenance-end drains a new writer on launch or readback failure and retains the hold', async t => {
  for (const mode of ['timeout', 'readback']) {
    const h = fixture(t)
    await h.run('maintenance-begin')
    assert.equal(h.running, true)
    h.running = false // the supervised release drained both listeners
    const retry = controls({
      ...h.actions,
      start: async () => {
        await h.actions.start()
        if (mode === 'timeout') fail('TIMEOUT')
      },
      ready: async () => false,
    })
    await assert.rejects(retry.run('maintenance-end'), { code: mode === 'timeout' ? 'TIMEOUT' : 'UNREADY' })
    assert.deepEqual(h.calls, ['prepare', 'start', 'stop'])
    assert.equal(h.running, false)
    assert.equal(controls(h.actions).state(), 'maintenance')
    await h.run('watch')
    assert.equal(h.running, false)
    await h.run('maintenance-end')
    assert.equal(h.running, true)
    assert.equal(retry.state(), 'enabled')
  }
})

test('maintenance-end never launches or drains when a listener is already present', async t => {
  for (const running of [true, false]) {
    const h = fixture(t)
    await h.run('maintenance-begin')
    h.running = running
    h.listener = true
    const controller = controls({
      ...h.actions,
      start: async () => assert.fail('An occupied listener cannot prove a fresh launch'),
      ready: async () => false,
    })
    await assert.rejects(controller.run('maintenance-end'), { code: 'UNREADY' })
    assert.equal(h.running, running)
    assert.equal(controller.state(), 'maintenance')
    assert.deepEqual(h.calls, ['prepare'])
  }
})

test('maintenance-end retains the hold if a new writer cannot be confirmed offline', async t => {
  const h = fixture(t)
  await h.run('maintenance-begin')
  h.running = false
  const controller = controls({
    ...h.actions,
    start: async () => { await h.actions.start(); h.listener = true },
    ready: async () => false,
  })
  await assert.rejects(controller.run('maintenance-end'), { code: 'STOP_FAILED' })
  assert.equal(controller.state(), 'maintenance')
  assert.deepEqual(h.calls, ['prepare', 'start', 'stop'])
})

test('maintenance-end drains a fresh writer when the durable hold cannot be cleared', async t => {
  const h = fixture(t)
  await h.run('maintenance-begin')
  h.running = false
  const unlink = t.mock.method(fs, 'unlinkSync', file => {
    assert.equal(file, path.join(h.src, 'phase5-maintenance'))
    fail('HOLD_ERROR')
  })
  try {
    await assert.rejects(h.run('maintenance-end'), { code: 'HOLD_ERROR' })
  } finally {
    unlink.mock.restore()
  }
  assert.equal(h.api.controller.state(), 'maintenance')
  assert.equal(h.running, false)
  assert.deepEqual(h.calls, ['prepare', 'start', 'stop'])
})

test('recheck runs inside the lock before stop and may defer without interruption', async t => {
  const h = fixture(t)
  await assert.rejects(h.api.controller.withMaintenance(() => assert.fail(), async () => {
    await assert.rejects(h.run('stop'), { code: 'BUSY' })
    return false
  }), { code: 'DEFERRED' })
  assert.deepEqual(h.calls, [])
})

test('backup exceptions still resume and release the lock after the offline check', async t => {
  const h = fixture(t)
  await assert.rejects(h.api.controller.withMaintenance(async () => {
    assert.equal(h.running, false)
    await h.run('watch')
    assert.deepEqual(h.calls, ['stop'])
    fail('EXPORT_FAILED')
  }), { code: 'EXPORT_FAILED' })
  assert.equal(h.running, true)
  assert.equal(h.api.controller.state(), 'enabled')
  h.listener = true
  await assert.rejects(h.api.controller.withMaintenance(() => assert.fail()), { code: 'STOP_FAILED' })
})

test('unconfirmed resume holds the site for operator intervention across controller restarts', async t => {
  const h = fixture(t)
  await assert.rejects(h.api.controller.withMaintenance(async () => { h.badDocker = true }), { code: 'RESUME_FAILED' })
  assert.equal(controls(h.actions).state(), 'maintenance')
  await h.run('watch')
  assert.equal(h.running, false)
  h.badDocker = false
  await h.run('maintenance-end')
  assert.equal(h.running, true)
})

function dockerDouble() {
  const ids = ['1'.repeat(64), '2'.repeat(64)]
  const events = { starts: [], waits: [], late: 0, states: ['running', 'running'] }
  const lines = Object.entries(expected).map(([service, [image, volume, dest, inside, outside]], index) =>
    [ids[index], '/vasu-school-v3-' + service + '-1', image,
      { [inside]: [{ HostIp: '127.0.0.1', HostPort: outside }] },
      [{ Type: 'volume', Name: 'vasu-school-v3_' + volume, Destination: dest, RW: true }],
      'vasu-school-v3_default', 'running', { Name: 'on-failure', MaximumRetryCount: 5 },
      index === 0 ? 'healthy' : 'none', false])
  async function call(args) {
    if (args[0] === 'ps') {
      if (events.late-- > 0) fail('DOCKER')
      return ids.join('\n')
    }
    if (args[0] === 'inspect') return lines.map((row, i) => {
      row[6] = events.states[i]
      return row.map((field, k) => k === 8 ? field : JSON.stringify(field)).join('|')
    }).join('\n')
    assert.equal(args[0], 'start')
    const i = ids.indexOf(args[1])
    assert.ok(i >= 0)
    events.starts.push(i)
    if (!events.crash) events.states[i] = 'running'
  }
  return Object.assign(events, { lines, ids, recover: (check = async () => {}) =>
    recover(check, call, async ms => { events.waits.push(ms) }) })
}

test('late Docker and late buckets recover with bounded backoff and exact stopped IDs only', async () => {
  const d = dockerDouble()
  d.late = 2
  d.states[1] = 'exited'
  let attempts = 0
  await d.recover(() => { if (++attempts < 2) fail('BUCKET') })
  assert.deepEqual(d.starts, [1])
  assert.deepEqual(d.waits, [1500, 3000, 6000, 12000])
})

test('drift, duplicate services, paused containers and repeated failure are never repaired destructively', async () => {
  for (const mutate of [
    d => { d.lines[1][2] += 'changed' },
    d => { d.lines[0][3]['5432/tcp'][0].HostIp = '0.0.0.0' },
    d => { d.lines[0][4][0].Name += '-other' },
    d => { d.ids.push('3'.repeat(64)) },
    d => { d.states[1] = 'paused' },
  ]) {
    const d = dockerDouble()
    d.states[0] = 'exited'
    mutate(d)
    await assert.rejects(d.recover(), /DRIFT|CONTAINERS|PAUSED/)
    assert.deepEqual(d.starts, [])
  }
  const d = dockerDouble()
  d.crash = true
  d.states[0] = 'exited'
  await assert.rejects(d.recover(), { code: 'CRASH' })
  assert.deepEqual(d.starts, [0])
})

test('permanent outage and missing archive do not cause endless retries', async () => {
  const d = dockerDouble()
  d.late = 10
  await assert.rejects(d.recover(), { code: 'DOCKER' })
  assert.equal(d.waits.length, 5)
  d.late = 0
  await assert.rejects(d.recover(() => fail('ARCHIVE')), { code: 'UNREADY' })
  assert.deepEqual(d.starts, [])
})

test('critical capacity, wildcard IPv6 and duplicate bindings are detected', () => {
  assert.equal(disk({ blocks: 1000, bavail: 100, bsize: 4096 }).critical, true)
  assert.equal(disk({ blocks: 1000, bavail: 101, bsize: 4096 }).critical, false)
  assert.deepEqual(localListeners(' TCP 127.0.0.1:3433 0.0.0.0:0 LISTENING 1\n TCP [::]:3433 [::]:0 LISTENING 2\n' +
    ' TCP 127.0.0.1:3434 0.0.0.0:0 LISTENING 3\n TCP 0.0.0.0:35466 0.0.0.0:0 LISTENING 4'),
  { 3433: 'unexpected', 3434: '127.0.0.1', 35466: 'unexpected', 38366: 'absent' })
})

test('watchdog journal rotates and omits exception bodies and arbitrary codes', async t => {
  const h = fixture(t)
  const file = path.join(h.src, 'watchdog.log')
  fs.writeFileSync(file, 'x'.repeat(256 * 1024))
  record(h.src, Object.assign(Error('test-credential'), { code: 'test-credential' }))
  h.badDocker = true
  await assert.rejects(h.run('watch'), { code: 'DOCKER' })
  assert.ok(fs.existsSync(file + '.1'))
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /test-credential/)
  assert.equal(recent(h.src).stale, false)
  assert.equal(recent(h.src).probes24h, 2)
  assert.equal(recent(h.src).failurePercent24h, 100)
  fs.writeFileSync(file, new Date(Date.now() - 901000).toISOString() + ' ready\n')
  assert.equal(recent(h.src).stale, true)
})

test('a receipt without the matching encrypted backup and key is never a verified set', t => {
  const src = folder(t)
  const id = 'snapshot-1798474522468'
  const dest = path.join(src, 'backups', id)
  fs.mkdirSync(dest, { recursive: true })
  const verified = new Date(Date.now() - 86500000).toISOString()
  fs.writeFileSync(path.join(dest, 'verified.json'), JSON.stringify({ id, verified, dump: 'a'.repeat(64) }))
  assert.equal(backup(src).lastVerified, null)
  for (const f of ['database.enc', 'manifest.enc']) fs.writeFileSync(path.join(dest, f), 'test')
  fs.mkdirSync(path.join(src, 'recovery-keys'))
  fs.writeFileSync(path.join(src, 'recovery-keys', id + '.key'), Buffer.alloc(32))
  assert.equal(backup(src).lastVerified, verified)
  assert.equal(backup(src).overdue, true)
  const destination = { approved: true, directory: 'test', markerSha256: 'b'.repeat(64) }
  const destinationId = require('./recovery.cjs').hash(JSON.stringify([destination.directory, destination.markerSha256]))
  fs.writeFileSync(path.join(src, 'phase5-backup-policy.json'), JSON.stringify({ destination }))
  const schedule = { state: 'verified', id, destinationId, lastVerified: verified, destinationVerified: new Date().toISOString() }
  const receipt = path.join(src, 'phase5-backup-status.json')
  fs.writeFileSync(receipt, JSON.stringify(schedule))
  assert.equal(backup(src).destinationVerified, true)
  fs.writeFileSync(receipt, JSON.stringify({ ...schedule, destinationId: 'different' }))
  assert.equal(backup(src).destinationVerified, false)
  fs.writeFileSync(receipt, JSON.stringify({ ...schedule, id: 'other' }))
  assert.equal(backup(src).destinationVerified, false)
  fs.writeFileSync(path.join(dest, 'verified.json'), JSON.stringify({ id, verified, dump: 'a'.repeat(64), release: true }))
  assert.equal(backup(src).lastVerified, null)
  fs.writeFileSync(path.join(dest, 'release.enc'), 'test')
  assert.equal(backup(src).lastVerified, verified)
  fs.writeFileSync(path.join(src, 'recovery-keys', id + '.key'), 'short')
  assert.equal(backup(src).lastVerified, null)
})

test('management CLI never treats an unknown action or a disabled task as success', async () => {
  const api = { schedule: async () => ({ state: 'disabled' }) }
  await assert.rejects(command('install', api, () => {}), { code: 'TASK' })
  await assert.rejects(command('typo', api), { code: 'COMMAND' })
})

test('hidden launcher forwards the watch action and exact exit code', { skip: process.platform !== 'win32' }, t => {
  const src = folder(t)
  const fake = path.join(src, 'entry point.cjs')
  fs.writeFileSync(fake, "process.exitCode = process.argv[2] === 'watch' ? 7 : 1")
  const result = require('node:child_process').spawnSync(path.join(process.env.SystemRoot, 'System32/cscript.exe'),
    ['//NoLogo', path.join(__dirname, 'watchdog.wsf'), process.execPath, fake],
    { cwd: process.cwd(), windowsHide: true, timeout: 20000 })
  if (/CScript Error: Loading your settings failed. \(Access is denied/.test(String(result.stdout) + result.stderr)) {
    return t.skip('Windows Script Host settings inaccessible in sandbox. Repeat in the Windows user session.')
  }
  assert.equal(result.status, 7)
})

test('failed readiness after manual start stops the late supervisor before returning', async t => {
  const h = fixture(t)
  await h.run('stop')
  const retry = controls({ ...h.actions, ready: async () => false })
  await assert.rejects(retry.run('start'), { code: 'UNREADY' })
  assert.equal(retry.state(), 'stopped')
  assert.equal(h.running, false)
})

test('backup resume stops a late writer on launch timeout or failed guarded readback', async t => {
  for (const mode of ['timeout', 'readback']) {
    const h = fixture(t)
    let firstRead = true
    const controller = controls({
      ...h.actions,
      ready: async () => {
        if (!firstRead) return false
        firstRead = false
        return true
      },
      start: async () => {
        await h.actions.start()
        if (mode === 'timeout') fail('TIMEOUT')
      },
    })
    await assert.rejects(controller.withMaintenance(async () => assert.equal(h.running, false)),
      { code: 'RESUME_FAILED' })
    assert.deepEqual(h.calls, ['stop', 'prepare', 'start', 'stop'])
    assert.equal(h.running, false)
    assert.equal(controller.state(), 'maintenance')
    await h.run('watch')
    assert.equal(h.running, false)
    await h.run('maintenance-end')
    assert.equal(h.running, true)
    assert.equal(controller.state(), 'enabled')
  }
})
