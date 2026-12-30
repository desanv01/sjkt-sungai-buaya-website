'use strict'

// Decision only. Private JSON inputs:
//   1. server.cjs verify <snapshot> summary (or the retained independent restore proof)
//   2. dedicated/restored.json written after DB, grant, archive and S3 read-back
//   3. observed checks for this exact restore (see acceptance.test.cjs)
// Never grant cutover, switch writers, initiate a restore, or print input data.
const fs = require('node:fs')
const { isDeepStrictEqual: equal } = require('node:util')

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const count = value => Number.isSafeInteger(value) && value >= 0
const time = value => typeof value === 'string' ? Date.parse(value) : NaN
const same = (a, b, fields) => fields.every(name =>
  Object.hasOwn(a, name) && Object.hasOwn(b, name) && equal(a[name], b[name]))

function validStates(states) {
  if (!Array.isArray(states) || !states.length) return false
  const seen = new Set()
  for (const row of states) {
    if (!record(row) || !['draft', 'published'].includes(row._status) || seen.has(row._status) ||
        !count(row.n) || row.n === 0) return false
    seen.add(row._status)
  }
  return states.reduce((total, row) => total + row.n, 0) >= 21
}

function validRestore(receipt) {
  const { space, restored, verified, elapsedSeconds, offDevice } = receipt
  return record(space) && count(space.available) && count(space.required) && space.required > 0 &&
    count(space.reserve) && space.reserve >= 20 * 1024 ** 3 && space.available >= space.required + space.reserve &&
    typeof space.critical === 'boolean' && typeof offDevice === 'boolean' &&
    time(restored) >= time(verified) && Number.isFinite(elapsedSeconds) && elapsedSeconds >= 0
}

function validArchive(archive) {
  // Fixed imported publication projection, separate from editable CMS content.
  const baseline = { pages: 21, galleries: 25, slides: 657, images: 539, inline: 26, background: 23, widgets: 3 }
  return record(archive) && same(archive, baseline, Object.keys(baseline)) &&
    count(archive.derivatives) && archive.derivatives >= archive.images && digest(archive.orderedSlides)
}

function validPermissions(proof) {
  if (!record(proof) || proof.ddl !== false || proof.tables !== true || proof.sequences !== true ||
      proof.defaultGrants !== true || !count(proof.comparedGrants) || proof.comparedGrants === 0 ||
      !Array.isArray(proof.roles) || proof.roles.length !== 3) return false
  const elevated = ['rolsuper', 'rolcreatedb', 'rolcreaterole', 'rolreplication', 'rolbypassrls']
  return ['school_admin', 'school_migrate', 'school_web'].every((name, i) => {
    const role = proof.roles[i]
    return record(role) && role.rolname === name && role.rolcanlogin === true &&
      elevated.every(flag => typeof role[flag] === 'boolean') &&
      (name === 'school_admin' ? role.rolsuper : elevated.every(flag => !role[flag]))
  })
}

function decision(reasons) {
  return { decision: reasons.length ? 'ROLLBACK' : 'ACCEPT_REHEARSAL', reasons,
    keepPreviousRelease: true, cutover: false }
}

function assess(retained, restored, checks) {
  const reasons = []
  const requireEvidence = (ok, code) => { if (!ok) reasons.push(code) }
  if (!record(checks)) return decision(['MISSING_CHECKS'])
  requireEvidence(checks.abandon === false, checks.abandon === true ? 'OPERATOR_ABANDON' : 'MISSING_OPERATOR_DECISION')
  requireEvidence(checks.singleWriter === true, 'WRITER_ISOLATION')
  requireEvidence(checks.rollbackReady === true, 'PREVIOUS_RELEASE_UNCONFIRMED')
  requireEvidence(checks.started === true, 'STARTUP')
  if (!record(retained) || !record(restored)) return decision([...reasons, 'MISSING_RECEIPT'])

  requireEvidence(typeof retained.id === 'string' && /^snapshot-\d{13}$/.test(retained.id) &&
    digest(retained.release) && retained.fonts === 2 &&
    same(retained, restored, ['id', 'release', 'captured', 'verified', 'fonts']) &&
    time(retained.verified) >= time(retained.captured) && validRestore(restored) &&
    restored.project === 'vasu-school-dedicated', 'RESTORE_IDENTITY')
  requireEvidence(same(checks, restored, ['id', 'dump', 'release', 'restored']), 'CHECKS_FOR_DIFFERENT_RESTORE')

  const database = ['tables', 'migrations', 'sequences', 'users', 'versions', 'navigationVersions']
  requireEvidence(digest(retained.dump) && validStates(retained.states) && database.every(name => count(retained[name])) &&
    ['tables', 'migrations', 'sequences', 'users'].every(name => retained[name] > 0) &&
    same(retained, restored, [...database, 'dump', 'states']), 'DATABASE')
  const assets = ['files', 'objects', 'pending', 'mediaBytes', 'fileBytes']
  requireEvidence(assets.every(name => count(retained[name])) && retained.files > 0 &&
    retained.fileBytes > 0 && retained.pending <= retained.objects &&
    same(retained, restored, assets) && checks.photos === true, 'MEDIA')
  requireEvidence(validArchive(retained.archive) && equal(retained.archive, restored.archive), 'ORDERED_PHOTOS')

  // The bare verification summary carries no role list. Its authenticated
  // release hash binds the role/grant comparison made by recovery-target.cjs.
  const priorRestore = ['permissions', 'restored', 'project', 'elapsedSeconds', 'space', 'offDevice']
    .some(name => Object.hasOwn(retained, name))
  if (priorRestore) {
    requireEvidence(validRestore(retained) &&
      ['vasu-school-phase5-restore', 'vasu-school-dedicated'].includes(retained.project) &&
      (retained.project !== restored.project || retained.restored !== restored.restored), 'REUSED_RESTORE')
  }
  requireEvidence(validPermissions(restored.permissions) &&
    (!priorRestore || equal(retained.permissions, restored.permissions)) && checks.permissions === true, 'PERMISSIONS')
  requireEvidence(checks.staff === true, 'STAFF_WORKFLOW')
  requireEvidence(checks.visitor === true, 'VISITOR_WORKFLOW')
  return decision(reasons)
}

function readInputs(files) {
  if (files.length !== 3) throw Error('Expected retained, restored and checks JSON files')
  const seen = new Set()
  return files.map(file => {
    const stat = fs.lstatSync(file, { bigint: true })
    const key = String(stat.dev) + '/' + String(stat.ino)
    if (!stat.isFile() || stat.size > 4194304n || seen.has(key)) throw Error('Invalid evidence')
    seen.add(key)
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  })
}

function evaluate(files) {
  try {
    const result = assess(...readInputs(files))
    return { status: result.reasons.length ? 1 : 0, result }
  } catch {
    return { status: 2, result: decision(['INVALID_EVIDENCE_FILE']) }
  }
}

module.exports = { assess, evaluate }
if (require.main === module) {
  const { status, result } = evaluate(process.argv.slice(2))
  console.log(JSON.stringify(result))
  process.exitCode = status
}
