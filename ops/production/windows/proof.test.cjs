'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
const { checkReceipt } = require('./proof.cjs')
const { GiB } = require('../../laptop/recovery.cjs')

const approved = { id: 'snapshot-' + '1'.repeat(13), verified: '2027-01-01T01:00:00Z', files: 9, fonts: 2,
  objects: 3, pending: 1, fileBytes: 400, mediaBytes: 90, tables: 4, sequences: 5, migrations: 2,
  archive: { pages: 3, galleries: 2, slides: 1, orderedSlides: 'a'.repeat(64) } }
function example() {
  const stage = { listeners: [35473,38373,38474,38375,38376,48373,48474,48375,48376].map(p => '127.0.0.1:' + p),
    authenticatedPorts: [38474,38375,38376,48373,48474,48375,48376], sqlMs: 3, storageMs: 9,
    objects: { private: 2, pending: 1 }, proof: { tables: 4, sequences: 5, migrations: 2, roles: 3,
      grants: 16, defaultGrants: true, ddl: false, settings: { version: '17.12', encoding: 'UTF8',
        checksums: 'on', collation: 'C.UTF-8', timezone: 'Asia/Kuala_Lumpur' } } }
  return { snapshot: approved.id, verified: approved.verified, synthetic: false, started: '2027-01-01T01:00:30Z',
    stopped: '2027-01-01T01:01:30Z', minSampleFreeMiB: 4000, portsReleased: true,
    space: { required: GiB + 490, reserve: 40 * GiB, available: 75 * GiB, critical: true },
    archive: { ...approved.archive }, archiveBytes: 400, files: 9, fonts: 2, objects: 3, mediaBytes: 90,
    restarts: [stage, { ...structuredClone(stage), readsAttempt: 2, readbackMs: 12432 }] }
}
test('a complete local receipt reports the disk advisory and duration', () => {
  assert.deepEqual(checkReceipt(example(), approved), { verified: true, checks: 2, fullDefaultChecks: false, diskAdvisory: true, durationMs: 60000 })
})
test('only two complete future grant probes qualify for the stronger proof', () => {
  const input = example()
  for (const stage of input.restarts) stage.proof.defaultChecks = {
    tables: ['SELECT','INSERT','UPDATE','DELETE'], sequences: ['USAGE','SELECT'],
  }
  assert.equal(checkReceipt(input, approved).fullDefaultChecks, true)
  input.restarts[1].proof.defaultChecks.sequences.pop()
  assert.throws(() => checkReceipt(input, approved))
})
test('partial, unrelated, synthetic, stale and resource-constrained receipts are rejected', () => {
  for (const change of [
    item => { item.synthetic = true }, item => { item.snapshot = 'snapshot-' + '9'.repeat(13) },
    item => { item.stopped = item.started }, item => { item.portsReleased = false },
    item => { item.minSampleFreeMiB = 1300 }, item => { item.space.available = 40 * GiB },
    item => { item.archive.orderedSlides = 'b'.repeat(64) }, item => { item.restarts.pop() },
    item => { item.restarts[1].readsAttempt = 4 }, item => { delete item.restarts[1].readbackMs },
  ]) {
    const copy = example()
    change(copy)
    assert.throws(() => checkReceipt(copy, approved))
  }
})
test('either pass fails on a public listener, missing transport proof, object loss or grant changes', () => {
  for (const i of [0,1]) {
    for (const change of [
      row => { row.listeners[0] = '0.0.0.0:35473' }, row => { row.authenticatedPorts.pop() },
      row => { row.objects.pending = 0 }, row => { row.proof.settings.checksums = 'off' },
      row => { row.proof.grants-- }, row => { row.proof.ddl = true }, row => { row.proof.sequences-- },
      row => { row.proof.tables-- }, row => { row.proof.migrations-- },
    ]) {
      const copy = example()
      change(copy.restarts[i])
      assert.throws(() => checkReceipt(copy, approved))
    }
  }
})
