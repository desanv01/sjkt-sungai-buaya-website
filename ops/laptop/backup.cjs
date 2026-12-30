'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { randomBytes, randomUUID } = require('node:crypto')
const { isDeepStrictEqual } = require('node:util')
const { verify, regular, hash, encrypt, capacity, snapshotId } = require('./recovery.cjs')
const now = () => new Date().toISOString()
const fail = code => { throw Object.assign(Error(code), { code }) }
const save = (name, data) => fs.writeFileSync(name, data, { mode: 0o600, flag: 'wx', flush: true })
const policyName = 'phase5-backup-policy.json'
const statusName = 'phase5-backup-status.json'

function readJson(file) {
  if (!fs.existsSync(file)) return null
  return JSON.parse(regular(file))
}

function locations(src, id) {
  assert.match(id, snapshotId)
  return { dir: path.join(src, 'backups', id), key: path.join(src, 'recovery-keys', id + '.key') }
}

function latest(src) {
  const folder = path.join(src, 'backups')
  if (!fs.existsSync(folder)) return null
  for (const id of fs.readdirSync(folder).filter(name => snapshotId.test(name)).sort().reverse()) {
    const { dir, key } = locations(src, id)
    try {
      const receipt = readJson(path.join(dir, 'verified.json'))
      if (receipt?.id === id && /^[0-9a-f]{64}$/.test(receipt.dump) && Date.parse(receipt.verified) <= Date.now() &&
        fs.lstatSync(key).size === 32 && ['database.enc', 'manifest.enc', ...(receipt.release ? ['release.enc'] : [])]
          .every(name => fs.lstatSync(path.join(dir, name)).isFile())) return receipt
    } catch { /* A partial set cannot displace an older receipt. */ }
  }
  return null
}

function decision(policy, last, time = Date.now()) {
  if (policy?.approved !== true || policy.window !== '02:00-05:00' ||
      policy.timeZone !== 'Asia/Kuala_Lumpur') return 'NO_APPROVED_WINDOW'
  // Malaysia observes UTC+8. Leave ten minutes before the end for verification and resume.
  const minutes = Math.floor(time / 60000 + 480) % 1440
  const start = Math.floor((time + 8 * 3600000) / 86400000) * 86400000 - 6 * 3600000
  const previous = Date.parse(last?.verified)
  if (previous >= start && previous <= time) return 'CURRENT'
  if (minutes < 120 || minutes >= 290) return 'OUTSIDE_WINDOW'
  return 'DUE'
}

function releaseInfo(web) {
  const repo = path.dirname(web)
  const file = name => regular(path.join(repo, name))
  const fonts = ['manrope.woff2', 'notosanstamil.woff2', 'manrope-OFL.txt', 'notosanstamil-OFL.txt'].map(name => {
    const contents = file('web/src/fonts/' + name)
    return { name, sha256: hash(contents), base64: contents.toString('base64') }
  })
  const files = ['web/package.json', 'web/package-lock.json', 'web/next.config.mjs', 'web/src/migrations/index.ts',
    'ops/laptop/compose.yaml', 'ops/laptop/Caddyfile']
  const { packageManager, dependencies } = JSON.parse(file('web/package.json'))
  const images = [...file('ops/laptop/compose.yaml').toString().matchAll(/^\s*image: (\S+@sha256:[a-f0-9]{64})$/gm)].map(match => match[1])
  assert.equal(images.length, 2)
  return {
    node: process.version, packageManager, dependencies, images, fonts, build: file('web/.next/BUILD_ID').toString().trim(),
    resolved: Object.fromEntries(files.map(name => [name, hash(file(name))])),
  }
}

async function withDb(profile, run) {
  const { Client } = require(path.join(profile.web, 'node_modules/pg'))
  const db = new Client({ connectionString: profile.env.DATABASE_URL, connectionTimeoutMillis: 4000, query_timeout: 15000 })
  try {
    await db.connect()
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    const result = await run(db)
    await db.query('COMMIT')
    return result
  } finally { await db.end() }
}

async function idle(db, offline, supervised = false) {
  // No login, recent edit, unsaved lock, unfinished upload, migration, or other active client.
  const state = (await db.query(`SELECT
    EXISTS(SELECT FROM school_staff_sessions s JOIN school_staff u ON u.id = s._parent_id
           WHERE u.active AND s.expires_at > now())
      OR EXISTS(SELECT FROM school_google_staff_session s JOIN school_staff u ON u.id = s.staff_id
           WHERE u.active AND s.created_at > now() - interval '4 hours' AND s.touched_at > now() - interval '30 minutes')
      OR EXISTS(SELECT FROM school_google_auth_flow WHERE expires_at > now())
      OR EXISTS(SELECT FROM payload_locked_documents WHERE updated_at > now() - interval '30 minutes')
      OR EXISTS(SELECT FROM school_content WHERE updated_at > now() - interval '30 minutes')
      OR EXISTS(SELECT FROM school_home_editions WHERE created_at > now() - interval '30 minutes')
      OR EXISTS(SELECT FROM school_pending_staff_uploads WHERE cleaned_at IS NULL AND expires_at > now()
        AND media_id IS NULL AND NOT rejected) AS staff,
    EXISTS(SELECT FROM pg_stat_activity WHERE pid <> pg_backend_pid() AND datname = current_database()
      AND (backend_type = 'client backend' OR (backend_type IS NULL AND usename IS NOT NULL))
      AND ($1 OR usename <> 'school_web' OR state IS DISTINCT FROM 'idle')) AS busy,
    pg_database_size(current_database()) AS bytes`, [offline])).rows[0]
  if (state.staff && !supervised) fail('STAFF_ACTIVE')
  if (state.busy) fail('WRITER_ACTIVE')
  return Number(state.bytes)
}

async function preflight(profile, snapshot, supervised = false) {
  const { env, src } = profile
  const url = new URL(env.DATABASE_URL)
  assert.equal(url.host, '127.0.0.1:35466')
  assert.equal(url.username, 'school_web')
  assert.equal(url.pathname, '/school_v3')
  assert.equal(env.S3_ENDPOINT, 'http://127.0.0.1:38366')
  assert.equal(env.S3_BUCKET, 'school-v3-private')
  assert.equal(env.SCHOOL_PENDING_UPLOAD_BUCKET ?? 'school-v3-pending', 'school-v3-pending')
  assert.equal(env.SCHOOL_PUBLISHED_ARCHIVE_DIR, path.join(src, 'published/archive'))
  for (const name of ['SCHOOL_CMS_SCHEMA_PUSH', 'SCHOOL_DIRECT_UPLOADS', 'SCHOOL_PUBLICATION_SCHEDULING']) {
    assert.equal(env[name], 'false')
  }
  const dbBytes = await withDb(profile, db => idle(db, supervised, supervised))
  const root = path.dirname(env.SCHOOL_PUBLISHED_ARCHIVE_DIR)
  let bytes = dbBytes * 2
  for (const name of fs.readdirSync(root, { recursive: true })) {
    const stat = fs.lstatSync(path.join(root, name))
    assert.ok(stat.isDirectory() || stat.isFile())
    if (stat.isFile()) bytes += stat.size + 4096
  }
  const sdk = require(path.join(profile.web, 'node_modules/@aws-sdk/client-s3'))
  const client = snapshot.s3(env)
  try {
    for (const Bucket of [env.S3_BUCKET, 'school-v3-pending']) {
      for await (const page of sdk.paginateListObjectsV2({ client }, { Bucket }, { abortSignal: AbortSignal.timeout(15000) })) {
        for (const item of page.Contents ?? []) bytes += Number(item.Size) + 4096
      }
    }
  } finally { client.destroy() }
  const space = capacity(src, Math.ceil(bytes * 1.25) + 256 * 1024 ** 2)
  // A staff member may have signed in while hundreds of object keys were listed.
  await withDb(profile, db => idle(db, supervised, supervised))
  return space
}

async function capture(profile, snapshot, id, offline, supervised = false) {
  const { env, web, src } = profile
  const { dir, key } = locations(src, id)
  const stage = dir + '.pending'
  await offline()
  await withDb(profile, db => idle(db, true, supervised))
  const material = randomBytes(32)
  fs.mkdirSync(path.dirname(key), { recursive: true, mode: 0o700 })
  fs.mkdirSync(path.dirname(dir), { recursive: true, mode: 0o700 })
  fs.mkdirSync(stage, { mode: 0o700 })
  save(key, material)
  await snapshot.capture(env, stage, material, false)
  const manifest = JSON.parse(snapshot.read(stage, 'manifest.enc', material))
  const { db, database, assets, media } = manifest
  const release = await withDb(profile, async client => {
    await idle(client, true, supervised)
    assert.ok(isDeepStrictEqual(await snapshot.inventory(client), db))
    const roles = (await client.query(`SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolcanlogin, rolreplication, rolbypassrls
      FROM pg_roles WHERE rolname IN ('school_admin','school_web','school_migrate') ORDER BY 1`)).rows
    assert.equal(roles.length, 3)
    const grants = (await client.query(`SELECT table_name, privilege_type FROM information_schema.role_table_grants
      WHERE grantee='school_web' AND table_schema='public' ORDER BY 1,2`)).rows
    return { id, database, ...releaseInfo(web), roles, grants }
  })
  assert.ok(isDeepStrictEqual(JSON.parse(JSON.stringify(await snapshot.objects(env))), media))
  assert.ok(isDeepStrictEqual(snapshot.files(path.dirname(env.SCHOOL_PUBLISHED_ARCHIVE_DIR)), assets))
  const supplement = Buffer.from(JSON.stringify(release))
  save(path.join(stage, 'release.enc'), encrypt('release.enc', supplement, material))
  // Bind the supplement inside the authenticated manifest. A removed receipt field cannot downgrade a set.
  const amended = { ...manifest, release: hash(supplement), id }
  const nextManifest = path.join(stage, 'manifest.next')
  save(nextManifest, encrypt('manifest.enc', Buffer.from(JSON.stringify(amended)), material))
  fs.renameSync(nextManifest, path.join(stage, 'manifest.enc'))
  const receipt = { id, verified: now(), tables: Object.keys(db.tables).length, files: assets.length,
    objects: media.length, dump: database, release: hash(supplement) }
  save(path.join(stage, 'verified.json'), JSON.stringify(receipt))
  verify(stage, key, id, true)
  await offline()
  await withDb(profile, async client => {
    await idle(client, true, supervised)
    assert.ok(isDeepStrictEqual(await snapshot.inventory(client), db))
  })
  assert.ok(!fs.existsSync(dir))
  fs.renameSync(stage, dir)
  return receipt
}

function destination(src, target) {
  // A device must be provisioned separately. A drive letter alone is not an identity.
  if (!target?.approved || target.approved !== true || !path.isAbsolute(target.directory) ||
    !/^[a-f0-9]{64}$/.test(target.markerSha256)) fail('DESTINATION_NOT_APPROVED')
  const root = fs.realpathSync(target.directory)
  if (fs.statSync(root).dev === fs.statSync(src).dev || root === path.parse(root).root) fail('SAME_DEVICE')
  if (hash(regular(path.join(root, '.school-backup-device'))) !== target.markerSha256) fail('WRONG_DESTINATION')
  return root
}

function copyVerified(src, target, id) {
  const root = destination(src, target)
  const { dir, key } = locations(src, id)
  const { manifest, summary } = verify(dir, key, id)
  const output = path.join(root, id)
  if (!fs.existsSync(output)) {
    const names = new Set(['database.enc', 'manifest.enc', ...(summary.release ? ['release.enc'] : []),
      ...manifest.assets.map(x => x.sha256), ...manifest.media.map(x => x.sha256), 'verified.json'])
    const bytes = [...names].reduce((sum, name) => sum + fs.statSync(path.join(dir, name)).size + 4096, 0)
    // Reserve the same 20 GiB on independent storage as on the source.
    capacity(root, bytes)
    const temp = output + '.pending-' + randomUUID()
    fs.mkdirSync(temp, { mode: 0o700 })
    for (const name of names) save(path.join(temp, name), regular(path.join(dir, name)))
    assert.ok(isDeepStrictEqual(verify(temp, key, id).summary, summary))
    assert.equal(destination(src, target), root)
    fs.renameSync(temp, output)
  } else {
    assert.ok(isDeepStrictEqual(verify(output, key, id).summary, summary))
  }
  return now()
}

module.exports = { save, fail, now, locations, readJson, latest, decision, releaseInfo, idle,
  preflight, capture, destination, copyVerified, policyName, statusName }

if (require.main === module) {
  if (process.argv[2] !== 'inventory') fail('EXPECTED_INVENTORY')
  const release = releaseInfo(path.resolve(__dirname, '../../web'))
  release.fonts = release.fonts.map(({ name, sha256 }) => ({ name, sha256 }))
  console.log(JSON.stringify(release, null, 2))
}
