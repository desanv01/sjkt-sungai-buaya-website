'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
const fs = require('node:fs')
const { assess, evaluate } = require('./acceptance.cjs')

// Synthetic equivalents of recovery.verify(...).summary, restored.json and
// the operator's independent observations. Never read an actual school set.
function example() {
  const retained = {
    id: 'snapshot-1796000000000', verified: '2026-11-30T01:00:00.000Z', captured: '2026-11-30T00:58:00.000Z',
    tables: 110, files: 2022, objects: 7, dump: 'a'.repeat(64), release: 'b'.repeat(64),
    archive: { pages: 21, galleries: 25, slides: 657, images: 539, inline: 26, background: 23,
      widgets: 3, derivatives: 2016, orderedSlides: 'c'.repeat(64) },
    states: [{ _status: 'draft', n: 3 }, { _status: 'published', n: 23 }],
    migrations: 18, sequences: 72, users: 5, versions: 43, navigationVersions: 6,
    pending: 2, mediaBytes: 39000, fileBytes: 97000000, fonts: 2,
  }
  const roles = ['school_admin', 'school_migrate', 'school_web'].map((rolname, i) =>
    ({ rolname, rolsuper: !i, rolcreatedb: !i, rolcreaterole: !i, rolcanlogin: true, rolreplication: !i, rolbypassrls: !i }))
  const restored = { ...structuredClone(retained), project: 'vasu-school-dedicated',
    permissions: { roles, ddl: false, tables: true, sequences: true, defaultGrants: true, comparedGrants: 440 },
    space: { available: 40000000000, required: 4000000000, reserve: 21474836480, critical: false },
    restored: '2026-11-30T01:11:30.000Z', elapsedSeconds: 42.8, offDevice: false }
  const checks = { id: restored.id, dump: restored.dump, release: restored.release, restored: restored.restored,
    started: true, staff: true, visitor: true, photos: true, permissions: true, singleWriter: true,
    rollbackReady: true, abandon: false }
  return [retained, restored, checks]
}

function refuse(args, reason) {
  const result = assess(...args)
  assert.equal(result.decision, 'ROLLBACK')
  assert.ok(result.reasons.includes(reason), reason)
  assert.equal(result.keepPreviousRelease, true)
  assert.equal(result.cutover, false)
}

test('verified data and observed smoke checks qualify only a private rehearsal', () => {
  const args = example()
  const before = structuredClone(args)
  assert.deepEqual(assess(...args), { decision: 'ACCEPT_REHEARSAL', reasons: [], keepPreviousRelease: true, cutover: false })
  assert.deepEqual(args, before)
  // Empty object storage and version histories are valid for an unused installation.
  for (const receipt of args.slice(0, 2)) {
    Object.assign(receipt, { pending: 0, objects: 0, mediaBytes: 0, versions: 0, navigationVersions: 0 })
  }
  assert.equal(assess(...args).decision, 'ACCEPT_REHEARSAL')
})

test('all six rollback scenarios preserve the previous release and deny cutover', () => {
  for (const [change, reason] of [
    [(_, c) => { c.started = false }, 'STARTUP'],
    [r => { r.dump = '0'.repeat(64) }, 'DATABASE'],
    [(_, c) => { c.photos = false }, 'MEDIA'],
    [r => { r.permissions.roles[2].rolbypassrls = true }, 'PERMISSIONS'],
    [(_, c) => { c.staff = false }, 'STAFF_WORKFLOW'],
    [(_, c) => { c.abandon = true }, 'OPERATOR_ABANDON'],
  ]) {
    const args = example()
    change(args[1], args[2])
    refuse(args, reason)
  }
})

test('equal counts cannot hide slide reordering, CMS state changes, pending objects or missing grants', () => {
  for (const [change, reason] of [
    [r => { r.archive.orderedSlides = 'd'.repeat(64) }, 'ORDERED_PHOTOS'],
    [r => { r.archive.derivatives++ }, 'ORDERED_PHOTOS'],
    [r => { r.states[0].n-- }, 'DATABASE'],
    [r => { r.pending-- }, 'MEDIA'],
    [r => { r.permissions.comparedGrants = null }, 'PERMISSIONS'],
    [r => { r.permissions.roles.reverse() }, 'PERMISSIONS'],
    [r => { r.permissions.defaultGrants = false }, 'PERMISSIONS'],
    [r => { r.permissions.ddl = true }, 'PERMISSIONS'],
    [r => { r.project = 'vasu-school-phase5-restore' }, 'RESTORE_IDENTITY'],
    [r => { r.restored = 'invalid' }, 'RESTORE_IDENTITY'],
  ]) {
    const args = example()
    change(args[1])
    refuse(args, reason)
  }
  for (const name of ['tables', 'sequences', 'migrations', 'users', 'versions', 'navigationVersions']) {
    const args = example()
    args[1][name]++
    refuse(args, 'DATABASE')
  }
})

test('missing or malformed publication states cannot pass through equality on both sides', () => {
  for (const states of [undefined, null, [], {}, ['published'], [{ _status: 'draft' }],
    [{ _status: 'draft', n: 1 }], [{ _status: 'published', n: '21' }],
    [{ _status: 'published', n: 20 }, { _status: 'published', n: 1 }],
    [{ _status: 'draft', n: 1 }, { _status: 'unknown', n: 20 }]]) {
    const args = example()
    for (const receipt of args.slice(0, 2)) {
      if (states === undefined) delete receipt.states
      else receipt.states = states
    }
    refuse(args, 'DATABASE')
  }
  const args = example()
  for (const receipt of args.slice(0, 2)) receipt.states = [{ _status: 'published', n: 21 }]
  assert.equal(assess(...args).decision, 'ACCEPT_REHEARSAL')
})

test('every receipt and check field is required, including capacity and role flags', () => {
  const fixture = example()
  for (const [index, item] of fixture.entries()) {
    for (const name of Object.keys(item)) {
      const args = example()
      delete args[index][name]
      assert.equal(assess(...args).decision, 'ROLLBACK', index + '.' + name)
    }
  }
  for (const name of Object.keys(fixture[0])) {
    const args = example()
    delete args[0][name]
    delete args[1][name]
    assert.equal(assess(...args).decision, 'ROLLBACK', name)
  }
  for (const select of [r => r.archive, r => r.space, r => r.permissions, r => r.permissions.roles[0],
    r => r.permissions.roles[1], r => r.permissions.roles[2]]) {
    for (const name of Object.keys(select(fixture[1]))) {
      const args = example()
      delete select(args[1])[name]
      assert.equal(assess(...args).decision, 'ROLLBACK', name)
    }
  }
})

test('compare an independent prior restore with exact role and grant proof', () => {
  const [, restored, checks] = example()
  const prior = structuredClone(restored)
  refuse([prior, restored, checks], 'REUSED_RESTORE')
  prior.restored = '2026-11-30T01:07:30.000Z'
  assert.equal(assess(prior, restored, checks).decision, 'ACCEPT_REHEARSAL')
  prior.permissions.comparedGrants++
  refuse([prior, restored, checks], 'PERMISSIONS')
  delete prior.permissions
  refuse([prior, restored, checks], 'PERMISSIONS')
})

test('require affirmative current checks, a recoverable previous release and exactly one writer', () => {
  for (const [field, reason] of Object.entries({ singleWriter: 'WRITER_ISOLATION', rollbackReady: 'PREVIOUS_RELEASE_UNCONFIRMED',
    abandon: 'MISSING_OPERATOR_DECISION', permissions: 'PERMISSIONS', visitor: 'VISITOR_WORKFLOW', staff: 'STAFF_WORKFLOW',
    photos: 'MEDIA', started: 'STARTUP', restored: 'CHECKS_FOR_DIFFERENT_RESTORE', release: 'CHECKS_FOR_DIFFERENT_RESTORE',
    dump: 'CHECKS_FOR_DIFFERENT_RESTORE', id: 'CHECKS_FOR_DIFFERENT_RESTORE' })) {
    const args = example()
    args[2][field] = 'true'
    refuse(args, reason)
    delete args[2][field]
    refuse(args, reason)
  }
  const [retained, , checks] = example()
  refuse([retained, null, { ...checks, started: false }], 'STARTUP')
  refuse([retained, null, { ...checks, abandon: true }], 'OPERATOR_ABANDON')
  refuse([{}, {}, {}], 'DATABASE')
  refuse([null, null, null], 'MISSING_CHECKS')
})

test('CLI file adapter rejects malformed, oversized, aliased or unreadable evidence without leaking inputs', t => {
  const names = ['retained', 'restored', 'checks']
  const args = example()
  t.mock.method(fs, 'lstatSync', name => ({ isFile: () => name !== 'link', dev: 1n,
    ino: BigInt(names.indexOf(name)), size: name === 'large' ? 4194305n : 512n }))
  t.mock.method(fs, 'readFileSync', name => {
    if (name === 'broken') return 'private-detail'
    if (!names.includes(name)) throw Error('private-detail')
    return '\uFEFF' + JSON.stringify(args[names.indexOf(name)])
  })
  assert.equal(evaluate(names).status, 0)
  args[2].abandon = true
  assert.equal(evaluate(names).status, 1)
  for (const files of [[], ['restored', 'restored', 'checks'],
    ...['link', 'large', 'broken', 'private-detail'].map(name => ['retained', name, 'checks'])]) {
    const output = evaluate(files)
    assert.equal(output.status, 2)
    assert.equal(output.result.decision, 'ROLLBACK')
    assert.doesNotMatch(JSON.stringify(output), /private-detail|snapshot-|roles|dump/)
  }
})
