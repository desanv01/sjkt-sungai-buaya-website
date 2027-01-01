'use strict'
// Offline receipt consistency check. No sockets, daemon launches or credentials.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { ports, host } = require('./profile.cjs')
const { snapshotId, GiB } = require('../../laptop/recovery.cjs')

function checkReceipt(receipt, approved) {
  assert.equal(receipt.synthetic, false)
  assert.match(receipt.snapshot, snapshotId)
  assert.equal(receipt.snapshot, approved.id)
  assert.equal(receipt.verified, approved.verified)
  assert.ok(Date.parse(receipt.started) >= Date.parse(receipt.verified))
  assert.ok(Date.parse(receipt.stopped) > Date.parse(receipt.started))
  assert.equal(receipt.portsReleased, true)
  assert.ok(Number.isInteger(receipt.minSampleFreeMiB) && receipt.minSampleFreeMiB >= 2048)
  const { required, reserve, available } = receipt.space
  assert.equal(required, GiB + approved.mediaBytes + approved.fileBytes)
  assert.ok(reserve >= 40 * GiB && available >= required + reserve)
  assert.deepEqual(receipt.archive, approved.archive)
  assert.equal(receipt.archiveBytes, approved.fileBytes)
  for (const key of ['objects','files','fonts','mediaBytes']) assert.equal(receipt[key], approved[key])
  const expected = Object.values(ports)
  const internal = expected.filter(port => ![ports.s3, ports.postgres].includes(port))
  assert.equal(receipt.restarts.length, 2)
  for (const stage of receipt.restarts) {
    for (const ms of [stage.sqlMs,stage.storageMs]) assert.ok(Number.isInteger(ms) && ms > 0)
    assert.deepEqual([...stage.listeners].sort(), expected.map(p => host + ':' + p).sort())
    assert.deepEqual([...stage.authenticatedPorts].sort(), [...internal].sort())
    assert.deepEqual(stage.objects, { private: approved.objects - approved.pending, pending: approved.pending })
    const { proof } = stage
    assert.deepEqual(proof.settings, { version: '17.12', timezone: 'Asia/Kuala_Lumpur',
      collation: 'C.UTF-8', encoding: 'UTF8', checksums: 'on' })
    assert.equal(proof.roles, 3)
    for (const key of ['tables','migrations','sequences']) assert.equal(proof[key], approved[key])
    assert.equal(proof.grants, 4 * proof.tables)
    assert.equal(proof.ddl, false)
    assert.equal(proof.defaultGrants, true)
    if (proof.defaultChecks) assert.deepEqual(proof.defaultChecks, {
      tables: ['SELECT','INSERT','UPDATE','DELETE'], sequences: ['USAGE','SELECT'],
    })
  }
  const last = receipt.restarts[1]
  assert.ok([1,2,3].includes(last.readsAttempt) && Number.isInteger(last.readbackMs) && last.readbackMs > 0)
  const fullDefaultChecks = receipt.restarts.every(stage => !!stage.proof.defaultChecks)
  return { verified: true, checks: receipt.restarts.length, fullDefaultChecks, diskAdvisory: receipt.space.critical === true,
    durationMs: Date.parse(receipt.stopped) - Date.parse(receipt.started) }
}

if (require.main === module) {
  try {
    assert.equal(process.argv.length, 4)
    const read = file => JSON.parse(fs.readFileSync(file, 'utf8'))
    console.log(JSON.stringify(checkReceipt(read(process.argv[2]), read(process.argv[3]))))
  } catch {
    console.error('Receipt mismatch or missing proof. Inspect the private evidence.')
    process.exitCode = 1
  }
}
module.exports = { checkReceipt }
