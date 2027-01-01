'use strict'
// Local, offline PostgreSQL / SeaweedFS verification. Never starts a web writer.
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { freemem } = require('node:os')
const { verify, regular, capacity, hash, snapshotId, GiB } = require('../../laptop/recovery.cjs')
const backup = require('../../laptop/backup.cjs')
const { host, ports } = require('./profile.cjs')

function bindReceipt(receipt, approved, id) {
  assert.match(id, snapshotId)
  assert.equal(receipt.id, id)
  assert.equal(approved.id, id)
  for (const field of ['dump','release']) {
    assert.match(approved[field], /^[0-9a-f]{64}$/)
    assert.equal(receipt[field], approved[field])
  }
  for (const field of ['verified','tables','files','objects']) assert.equal(receipt[field], approved[field])
}

function checkInternalDrive(sourceRoot, drive, configured, physical) {
  const win = path.win32
  assert.equal(win.parse(drive).root.toLowerCase(), 'd:\\')
  assert.equal(win.normalize(drive).toLowerCase(), win.normalize(configured).toLowerCase())
  assert.notEqual(win.parse(sourceRoot).root.toLowerCase(), 'd:\\')
  assert.notEqual(drive.toLowerCase(), 'd:\\')
  assert.equal(physical.length, 2)
  assert.ok(physical.every(n => Number.isSafeInteger(n) && n >= 0))
  assert.notEqual(physical[0], physical[1])
}

function physicalDisks(shell, src) {
  assert.ok(path.isAbsolute(shell) && path.basename(shell).toLowerCase() === 'pwsh.exe')
  const letter = path.parse(src).root.slice(0,1)
  assert.match(letter, /^[a-z]$/i)
  const command = "$ErrorActionPreference='Stop'; $a=@(Get-Partition -DriveLetter " + letter +
    "); $b=@(Get-Partition -DriveLetter D); if ($a.Count -ne 1 -or $b.Count -ne 1) {throw 'Ambiguous partitions'}; " +
    "ConvertTo-Json -Compress -InputObject @($a[0].DiskNumber,$b[0].DiskNumber)"
  const result = require('node:child_process').execFileSync(shell, ['-NoProfile', '-NonInteractive', '-Command', command],
    { windowsHide: true, encoding: 'utf8', timeout: 30000, stdio: ['ignore','pipe','pipe'] })
  return JSON.parse(result)
}

function binding(root, shell) {
  const base = fs.realpathSync(process.cwd())
  const inside = value => {
    assert.ok(typeof value === 'string' && !path.isAbsolute(value))
    const file = path.resolve(base, value)
    const checkout = path.resolve(__dirname, '../../..')
    assert.notEqual(path.relative(checkout, file), '', 'Private restore path cannot be the release checkout')
    assert.ok(file.startsWith(base + path.sep) && !file.startsWith(checkout + path.sep))
    assert.equal(fs.realpathSync(file), file)
    return file
  }
  const config = backup.readJson(path.join(root, 'restore-profile.json'))
  assert.equal(inside(config.native), root)
  const src = inside(config.state)
  const approved = backup.readJson(inside(config.receipt))
  const { destination } = backup.readJson(path.join(src, backup.policyName))
  const drive = backup.destination(src, destination)
  checkInternalDrive(src, drive, destination.directory, physicalDisks(shell, src))
  return { src, approved, drive }
}

function sourceFor(root, shell) {
  const { src, approved, drive } = binding(root, shell)
  const id = process.env.SCHOOL_NATIVE_RESTORE_ID
  assert.match(id, snapshotId)

  const dir = path.join(drive, id)
  assert.equal(fs.realpathSync(dir), dir)
  const key = backup.locations(src, id).key
  assert.equal(fs.realpathSync(key), key)
  bindReceipt(backup.readJson(path.join(dir, 'verified.json')), approved, id)
  if (freemem() < 2 * GiB) throw Error('Insufficient memory for isolated restore')
  const source = verify(dir, key, id, true)
  assert.deepEqual(source.summary, approved)
  assert.ok(source.summary.mediaBytes < 192 * 1024 ** 2)
  // Keep the percentage advisory distinct from the absolute reserve, as in
  // the laptop recovery helper. Retain twice its default 20 GiB hard floor.
  source.space = capacity(root, source.summary.fileBytes + source.summary.mediaBytes + GiB, 40 * GiB)
  return source
}

function writeContent(dir, source) {
  for (const [folder, items] of [['content', source.manifest.assets], ['fonts', source.release.fonts]]) {
    const root = path.join(dir, folder)
    fs.mkdirSync(root)
    for (const item of items) {
      assert.match(item.name, /^(?:[\w-]+\/)*[\w-]+\.[\w-]+$/)
      const file = path.resolve(root, item.name)
      assert.ok(file.startsWith(root + path.sep))
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, folder === 'content' ? source.get(item) : Buffer.from(item.base64, 'base64'),
        { flag: 'wx', mode: 0o600 })
      assert.equal(hash(regular(file)), item.sha256)
    }
  }
}

// A different OS collation can order equal sets of grants or sequences
// differently. Normalize order only. Compare every value and duplicate.
function checkSet(actual, expected) {
  const ordered = list => list.map(row => JSON.stringify(row, Object.keys(row).sort())).sort()
  assert.deepEqual(ordered(actual), ordered(expected))
}

function checkRows(rows, expected) {
  assert.equal(rows.length, expected.count)
  assert.equal(hash(rows.map(row => row.data).sort().join('\n')), expected.sha256)
}

async function database(source, { Client, admin, migration, web, restore }, seed) {
  const connect = (user, password) => new Client({ user, password, host, port: ports.postgres,
    database: 'school_v3', connectionTimeoutMillis: 5000, statement_timeout: 30000 })
  const db = connect('school_admin', admin)
  const app = connect('school_web', web)
  const migrator = connect('school_migrate', migration)
  const rows = async sql => (await db.query(sql)).rows
  try {
    await db.connect()
    if (seed) {
      const empty = await rows("SELECT current_database() AS db, " +
        "(SELECT count(*)::int FROM pg_class WHERE relnamespace='public'::regnamespace) AS relations, " +
        "(SELECT count(*)::int FROM pg_roles WHERE rolname IN ('school_web','school_migrate')) AS roles")
      assert.deepEqual(empty, [{ db: 'school_v3', relations: 0, roles: 0 }])
      for (const value of [migration, web]) assert.match(value, /^[a-f0-9]{60,64}$/)
      await db.query("CREATE ROLE school_migrate LOGIN PASSWORD '" + migration +
        "'; CREATE ROLE school_web LOGIN PASSWORD '" + web +
        "'; REVOKE CREATE ON SCHEMA public FROM PUBLIC; GRANT CREATE,USAGE ON SCHEMA public TO school_migrate")
      await restore(source.dump)
      await db.query('GRANT USAGE ON SCHEMA public TO school_web; ' +
        'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO school_web; ' +
        'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO school_web; ' +
        'ALTER DEFAULT PRIVILEGES FOR ROLE school_migrate IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO school_web; ' +
        'ALTER DEFAULT PRIVILEGES FOR ROLE school_migrate IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO school_web')
    }
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL timezone = 'UTC'")
    const expected = source.manifest.db
    const tables = await rows("SELECT tablename, tableowner FROM pg_tables WHERE schemaname='public' ORDER BY 1")
    assert.equal(tables.length, Object.keys(expected.tables).length)
    for (const { tablename, tableowner } of tables) {
      assert.match(tablename, /^[a-z_][a-z0-9_]+$/)
      assert.equal(tableowner, 'school_migrate')
      checkRows(await rows('SELECT to_jsonb(x)::text AS data FROM public."' + tablename + '" x'), expected.tables[tablename])
    }
    assert.deepEqual(await rows('SELECT name FROM payload_migrations ORDER BY id'), expected.migrations)
    checkSet(await rows("SELECT sequencename, last_value FROM pg_sequences WHERE schemaname='public' ORDER BY 1"), expected.sequences)
    assert.deepEqual(await rows('SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolcanlogin, rolreplication, rolbypassrls ' +
      "FROM pg_roles WHERE rolname IN ('school_admin','school_migrate','school_web') ORDER BY 1"), source.release.roles)
    await db.query('COMMIT')
    await app.connect()
    await migrator.connect()
    const grants = await app.query("SELECT table_name, privilege_type FROM information_schema.role_table_grants " +
      "WHERE grantee='school_web' AND table_schema='public' ORDER BY 1,2")
    checkSet(grants.rows, source.release.grants)
    const rights = await app.query("SELECT has_schema_privilege('public','CREATE') AS ddl, NOT EXISTS " +
      "(SELECT FROM pg_sequences WHERE schemaname='public' AND NOT (has_sequence_privilege(quote_ident(sequencename), 'USAGE') " +
      "AND has_sequence_privilege(quote_ident(sequencename), 'SELECT'))) AS sequences")
    assert.deepEqual(rights.rows, [{ ddl: false, sequences: true }])
    await migrator.query('BEGIN; CREATE TABLE public.native_grant_probe (id serial PRIMARY KEY)')
    const tableChecks = ['SELECT','INSERT','UPDATE','DELETE']
    const sequenceChecks = ['USAGE','SELECT']
    const predicates = [
      ...tableChecks.map(right => "has_table_privilege('school_web','public.native_grant_probe','" + right + "')"),
      ...sequenceChecks.map(right => "has_sequence_privilege('school_web','public.native_grant_probe_id_seq','" + right + "')"),
    ]
    const defaults = await migrator.query('SELECT ' + predicates.join(' AND ') + ' AS ok')
    await migrator.query('ROLLBACK')
    assert.equal(defaults.rows[0].ok, true)
    const settings = await rows("SELECT current_setting('server_version') AS version, current_setting('TimeZone') AS timezone, " +
      "(SELECT coalesce(datlocale,datcollate) FROM pg_database WHERE datname=current_database()) AS collation, " +
      "current_setting('server_encoding') AS encoding, current_setting('data_checksums') AS checksums")
    return { settings: settings[0], tables: tables.length, sequences: expected.sequences.length, migrations: expected.migrations.length,
      grants: grants.rows.length, roles: source.release.roles.length, ddl: false, defaultGrants: true, defaultChecks: { tables: tableChecks, sequences: sequenceChecks } }
  } finally { await Promise.all([db.end(), app.end(), migrator.end()]) }
}

const buckets = { private: 'school-v3-private', pending: 'school-v3-pending' }
function objectPath(key) {
  assert.equal(typeof key, 'string')
  const segments = key.split('/')
  assert.ok(segments.every(value => value && !['.', '..'].includes(value) && !value.includes('\\')))
  return segments.map(encodeURIComponent).join('/')
}
async function objects(source, { sdk, credentials, seed, deny }) {
  const client = new sdk.S3Client({ endpoint: 'http://' + host + ':' + ports.s3, region: 'us-east-1',
    credentials, forcePathStyle: true, maxAttempts: 1 })
  const send = command => client.send(command, { abortSignal: AbortSignal.timeout(20000) })
  async function keys(Bucket) {
    const found = []
    let token
    do {
      const page = await send(new sdk.ListObjectsV2Command({ Bucket, ContinuationToken: token }))
      for (const item of page.Contents || []) found.push(item.Key)
      assert.ok(found.length <= source.manifest.media.length)
      if (!page.IsTruncated) break
      assert.ok(page.NextContinuationToken && page.NextContinuationToken !== token && page.Contents?.length)
      token = page.NextContinuationToken
    } while (token)
    return found.sort()
  }
  try {
    for (const Bucket of Object.values(buckets)) {
      if (seed) {
        await send(new sdk.CreateBucketCommand({ Bucket }))
        assert.deepEqual(await keys(Bucket), [])
      }
      await deny(Bucket, '?list-type=2')
      await deny(Bucket, 'not-an-object')
    }
    for (const item of source.manifest.media) {
      const { Key, ContentType, Metadata } = item
      const Bucket = buckets[item.role]
      assert.ok(Object.hasOwn(buckets, item.role))
      const suffix = objectPath(Key)
      if (seed) await send(new sdk.PutObjectCommand({ Bucket, Key, ContentType, Metadata, Body: source.get(item) }))
      const result = await send(new sdk.GetObjectCommand({ Bucket, Key }))
      const body = await result.Body.transformToByteArray()
      assert.equal(body.length, item.bytes)
      assert.equal(hash(body), item.sha256)
      assert.equal(result.ContentType, ContentType)
      assert.deepEqual(result.Metadata || {}, Metadata || {})
      await deny(Bucket, suffix)
    }
    const proof = {}
    for (const [role, Bucket] of Object.entries(buckets)) {
      const expected = source.manifest.media.filter(item => item.role === role).map(item => item.Key).sort()
      assert.deepEqual(await keys(Bucket), expected)
      proof[role] = expected.length
    }
    return proof
  } finally { client.destroy() }
}

module.exports = { bindReceipt, checkInternalDrive, binding, sourceFor, writeContent, checkRows, checkSet, database, objects, objectPath }
