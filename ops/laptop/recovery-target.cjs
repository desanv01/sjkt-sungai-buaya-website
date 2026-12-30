'use strict'

// Disposable, local-only restore. Deliberately no option to select another project or ports.
const fs = require('node:fs')
const path = require('node:path')
const net = require('node:net')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const { randomBytes } = require('node:crypto')
const { createRequire } = require('node:module')
const { verify, regular, hash, snapshotId, capacity, GiB } = require('./recovery.cjs')
const project = 'vasu-school-phase5-restore'
const host = '127.0.0.1'
const database = 'school_v3'
const endpoint = 'http://127.0.0.1:38368'
const buckets = { private: 'school-v3-private', pending: 'school-v3-pending' }
const web = path.resolve(__dirname, '../../web')
const webRequire = createRequire(path.join(web, 'package.json'))
const save = (file, bytes) => fs.writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 })

function assertState(out) {
  const repo = fs.realpathSync(path.dirname(web))
  const relative = path.relative(repo, fs.realpathSync(path.dirname(out)))
  assert.ok(relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative))
  assert.ok(['phase5-recovery', 'phase5-recovery-rollout'].includes(path.basename(out)))
  if (fs.existsSync(out)) assert.ok(fs.lstatSync(out).isDirectory())
}

function composeText(run = randomBytes(16).toString('hex')) {
  assert.match(run, /^[a-f0-9]{32}$/)
  const yaml = regular(path.join(__dirname, 'compose.yaml')).toString().replaceAll('\r', '')
    .replace('name: vasu-school-v3', 'name: ' + project)
    .replace(/^    image: /gm, '    labels:\n      school.restore.run: "' + run + '"\n    image: ')
    .replace('volumes:\n      - postgres_data:/var/lib/postgresql/data', 'tmpfs:\n      - /var/lib/postgresql/data:size=512m')
    .replace('volumes:\n      - object_data:/data', 'tmpfs:\n      - /data:size=384m')
    .replace('volumes:\n  postgres_data:\n  object_data:\n', '')
    .replace(/restart: .+/g, 'restart: "no"')
    .replace('${SCHOOL_V3_PG_PORT:-35466}', '35468')
    .replace('${SCHOOL_V3_S3_PORT:-38366}', '38368')
    .replace('${SCHOOL_V3_SUBNET:-10.252.226.0/28}', '10.252.226.32/28')
  assert.ok(!/volumes:|35466|38366|external:/.test(yaml))
  assert.ok(yaml.includes('127.0.0.1:35468:5432') && yaml.includes('127.0.0.1:38368:8333'))
  assert.equal(yaml.match(/tmpfs:/g)?.length, 2)
  return yaml
}

let engine
function localEngine() {
  if (!engine) {
    const address = invoke(['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'])
    assert.match(address, /^(?:npipe:\/\/\/\/\.\/pipe\/[\w.-]+|unix:\/\/\/[^\s]+)$/)
    engine = address
  }
  return engine
}

function docker(args, input, extra = {}) {
  return invoke(['--host', localEngine(), ...args], input, extra)
}

function invoke(args, input, extra = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    !/^(?:COMPOSE_|DOCKER_|SCHOOL_|S3_|AWS_|PG[A-Z]|DATABASE_URL|PAYLOAD_)/i.test(name)))
  const res = spawnSync('docker', args, { windowsHide: true, timeout: 150000, maxBuffer: 128 << 20,
    env: { ...env, ...extra }, input })
  if (res.status !== 0) throw Object.assign(Error('Local Docker operation failed'), { code: 'DOCKER_' + args[0] })
  return res.stdout.toString().trim()
}

function stack(out, credentials, ...args) {
  localEngine()
  const file = path.join(out, 'compose.yaml')
  assert.equal(hash(regular(file)), credentials.composeHash)
  docker(['compose', '--env-file', path.join(out, 'empty.env'), '-p', project, '-f', file, ...args], undefined, {
    SCHOOL_V3_PG_PASSWORD: credentials.admin,
    SCHOOL_V3_S3_ID: credentials.storageID, SCHOOL_V3_S3_KEY: credentials.storageKey,
  })
}

function isolation(out) {
  assertState(out)
  const run = JSON.parse(regular(path.join(out, 'test.json'))).run
  assert.match(run, /^[a-f0-9]{32}$/)
  for (const [service, source, mapped] of [['postgres', 5432, '35468'], ['objects', 8333, '38368']]) {
    const name = project + '-' + service + '-1'
    const [container] = JSON.parse(docker(['inspect', name]))
    const labels = container.Config.Labels
    assert.equal(labels['school.restore.run'], run)
    assert.equal(labels['com.docker.compose.project'], project)
    assert.equal(labels['com.docker.compose.service'], service)
    assert.deepEqual(container.NetworkSettings.Ports[source + '/tcp'], [{ HostIp: host, HostPort: mapped }])
    const data = service === 'postgres' ? '/var/lib/postgresql/data' : '/data'
    assert.ok(container.HostConfig.Tmpfs?.[data] ||
      container.HostConfig.Mounts?.some(m => m.Type === 'tmpfs' && m.Target === data) ||
      container.Mounts?.some(m => m.Type === 'tmpfs' && m.Destination === data))
    assert.equal(container.State.Health.Status, 'healthy')
  }
}

async function free(port) {
  await new Promise((resolve, reject) => {
    const socket = net.createServer()
    socket.once('error', reject)
    socket.listen(port, host, () => socket.close(resolve))
  })
}

function client(user, password) {
  const { Client } = webRequire('pg')
  return new Client({ host, port: 35468, database, user, password,
    connectionTimeoutMillis: 5000, statement_timeout: 25000 })
}

async function databaseProof(admin, expected, creds, grantList) {
  await admin.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL timezone = 'UTC'")
  const rows = async sql => (await admin.query(sql)).rows
  const tables = await rows("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY 1")
  assert.equal(tables.length, Object.keys(expected.tables).length)
  for (const { tablename } of tables) {
    assert.match(tablename, /^[a-z_][a-z0-9_]+$/)
    const data = await rows('SELECT to_jsonb(x)::text AS row FROM public."' + tablename + '" x')
    const actual = hash(data.map(x => x.row).sort().join('\n'))
    assert.equal(data.length, expected.tables[tablename].count)
    assert.equal(actual, expected.tables[tablename].sha256)
  }
  assert.deepEqual(await rows('SELECT name FROM payload_migrations ORDER BY id'), expected.migrations)
  assert.deepEqual(await rows("SELECT sequencename, last_value FROM pg_sequences WHERE schemaname='public' ORDER BY 1"), expected.sequences)
  await admin.query('COMMIT')
  const roles = await rows("SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolcanlogin, rolreplication, rolbypassrls FROM pg_roles WHERE rolname IN ('school_admin','school_migrate','school_web') ORDER BY 1")
  assert.equal(roles.length, 3)
  assert.ok(roles.every(role => role.rolcanlogin && (role.rolname === 'school_admin' ? role.rolsuper :
    !(role.rolsuper || role.rolcreatedb || role.rolcreaterole || role.rolreplication || role.rolbypassrls))))
  const app = client('school_web', creds.db)
  const migration = client('school_migrate', creds.migration)
  try {
    await migration.connect()
    await app.connect()
    if (grantList) {
      const restored = await app.query(`SELECT table_name, privilege_type FROM information_schema.role_table_grants
        WHERE grantee='school_web' AND table_schema='public' ORDER BY 1,2`)
      assert.deepEqual(restored.rows, grantList)
    }
    const privileges = await app.query(`SELECT
      has_schema_privilege('public','CREATE') AS ddl,
      NOT EXISTS (SELECT FROM pg_tables WHERE schemaname='public' AND
        (tableowner <> 'school_migrate' OR NOT (has_table_privilege(quote_ident(tablename),'SELECT')
          AND has_table_privilege(quote_ident(tablename),'INSERT') AND has_table_privilege(quote_ident(tablename),'UPDATE')
          AND has_table_privilege(quote_ident(tablename),'DELETE')))) AS tables,
      NOT EXISTS (SELECT FROM pg_sequences WHERE schemaname='public' AND
        (NOT has_sequence_privilege(quote_ident(sequencename),'USAGE') OR NOT has_sequence_privilege(quote_ident(sequencename),'SELECT'))) AS sequences`)
    assert.deepEqual(privileges.rows[0], { ddl: false, tables: true, sequences: true })
    await migration.query('BEGIN; CREATE TABLE public.recovery_grants_probe (id serial PRIMARY KEY)')
    const defaults = await migration.query("SELECT has_table_privilege('school_web','public.recovery_grants_probe','INSERT') AND has_sequence_privilege('school_web','public.recovery_grants_probe_id_seq','USAGE') AS granted")
    assert.equal(defaults.rows[0].granted, true)
    await migration.query('ROLLBACK')
    await app.query('BEGIN; UPDATE school_content SET id=id WHERE false; ROLLBACK')
    return { roles, ...privileges.rows[0], defaultGrants: true, comparedGrants: grantList?.length ?? null }
  } finally { await app.end(); await migration.end() }
}

async function restoreDatabase(source, creds, target) {
  const admin = client('school_admin', creds.admin)
  try {
    await admin.connect()
    const preflight = await admin.query(`SELECT current_database() AS db,
      (SELECT count(*)::int FROM pg_class WHERE relnamespace='public'::regnamespace) AS relations,
      (SELECT count(*)::int FROM pg_roles WHERE rolname IN ('school_migrate','school_web')) AS found`)
    assert.deepEqual(preflight.rows[0], { db: database, relations: 0, found: 0 })
    for (const value of [creds.db, creds.migration]) assert.match(value, /^[0-9a-f]{64}$/)
    await admin.query("CREATE ROLE school_web LOGIN PASSWORD '" + creds.db +
      "'; CREATE ROLE school_migrate LOGIN PASSWORD '" + creds.migration +
      "'; REVOKE CREATE ON SCHEMA public FROM PUBLIC; GRANT CREATE,USAGE ON SCHEMA public TO school_migrate")
    docker(['exec', '-i', target + '-postgres-1', 'pg_restore', '-U', 'school_admin', '-d', database,
      '--no-owner', '--no-acl', '--single-transaction', '--role=school_migrate'], source.dump)
    await admin.query(`GRANT USAGE ON SCHEMA public TO school_web;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO school_web;
      GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO school_web;
      ALTER DEFAULT PRIVILEGES FOR ROLE school_migrate IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO school_web;
      ALTER DEFAULT PRIVILEGES FOR ROLE school_migrate IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO school_web`)
    return await databaseProof(admin, source.manifest.db, creds, source.release?.grants)
  } finally { await admin.end() }
}

async function restoreFiles(source, out, creds) {
  const sdk = webRequire('@aws-sdk/client-s3')
  const s3 = new sdk.S3Client({ endpoint, forcePathStyle: true, region: 'us-east-1', maxAttempts: 2,
    credentials: { accessKeyId: creds.storageID, secretAccessKey: creds.storageKey } })
  const send = command => s3.send(command, { abortSignal: AbortSignal.timeout(20000) })
  const content = path.join(out, 'content')
  fs.mkdirSync(content, { mode: 0o700 })
  try {
    for (const Bucket of Object.values(buckets)) {
      try { await send(new sdk.CreateBucketCommand({ Bucket })) }
      catch (e) { if (e.$metadata?.httpStatusCode !== 409) throw e }
      const list = await send(new sdk.ListObjectsV2Command({ Bucket, MaxKeys: 1 }))
      assert.ok(!list.Contents?.length && !list.IsTruncated)
      const check = await fetch(endpoint + '/' + Bucket + '/?list-type=2', { redirect: 'manual', signal: AbortSignal.timeout(5000) })
      await check.body?.cancel()
      assert.equal(check.status, 403)
    }
    for (const item of source.manifest.assets) {
      const file = path.resolve(content, item.name)
      assert.ok(file.startsWith(content + path.sep))
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
      save(file, source.get(item))
      assert.equal(hash(regular(file)), item.sha256)
    }
    for (const item of source.manifest.media) {
      const { role, Key, ContentType, Metadata } = item
      const Bucket = buckets[role]
      await send(new sdk.PutObjectCommand({ Bucket, Key, ContentType, Metadata, Body: source.get(item) }))
      const result = await send(new sdk.GetObjectCommand({ Bucket, Key }))
      assert.equal(hash(await result.Body.transformToByteArray()), item.sha256)
      assert.equal(result.ContentType, ContentType)
      assert.deepEqual(result.Metadata ?? {}, Metadata ?? {})
    }
    for (const [role, Bucket] of Object.entries(buckets)) {
      const found = []
      for await (const page of sdk.paginateListObjectsV2({ client: s3 }, { Bucket })) {
        found.push(...(page.Contents ?? []).map(item => item.Key))
      }
      assert.deepEqual(found.sort(), source.manifest.media.filter(item => item.role === role).map(item => item.Key).sort())
    }
  } finally { s3.destroy() }
}

async function init(out, dir, keyFile, id, prepare) {
  const started = Date.now()
  assertState(out)
  assert.ok(!fs.existsSync(out))
  const source = verify(dir, keyFile, id, path.basename(out) === 'phase5-recovery-rollout')
  const space = capacity(path.dirname(out), source.summary.fileBytes + GiB)
  assert.ok(source.summary.mediaBytes < 192 * 1024 ** 2)
  for (const port of [35468, 38368, 3467, 3468]) await free(port)
  localEngine()
  assert.equal(docker(['ps', '-aq', '--filter', 'label=com.docker.compose.project=' + project]), '')
  assert.equal(docker(['network', 'ls', '-q', '--filter', 'label=com.docker.compose.project=' + project]), '')
  const run = randomBytes(16).toString('hex')
  const compose = composeText(run)
  const rand = () => randomBytes(32).toString('hex')
  const creds = { run, admin: rand(), db: rand(), migration: rand(), storageID: rand().slice(0, 20),
    storageKey: rand(), maintenance: rand(), payload: rand(), visits: rand(), composeHash: hash(compose) }
  fs.mkdirSync(out, { mode: 0o700 })
  save(path.join(out, 'test.json'), JSON.stringify(creds))
  save(path.join(out, 'compose.yaml'), compose)
  save(path.join(out, 'empty.env'), '')
  if (prepare) prepare(out)
  stack(out, creds, 'up', '-d', '--wait', '--wait-timeout', '100', '--pull', 'never')
  isolation(out)
  return populate(project, out, source, creds, started, space)
}

// The dedicated target has its own fixed project, volume checks and startup.
// Never expose a project argument or a raw import function to callers.
async function initDedicated(out, dir, keyFile, id) {
  const started = Date.now()
  const source = verify(dir, keyFile, id, true)
  const dedicated = require('../portable/storage.cjs')
  const { creds, space } = await dedicated.create(out, source)
  dedicated.inspect(out, true)
  return populate(dedicated.project, out, source, creds, started, space)
}

async function populate(target, out, source, creds, started, space) {
  const permissions = await restoreDatabase(source, creds, target)
  if (source.release) {
    assert.deepEqual(permissions.roles, source.release.roles)
    const fonts = path.join(out, 'fonts')
    fs.mkdirSync(fonts, { mode: 0o700 })
    for (const font of source.release.fonts) {
      const copy = path.join(fonts, font.name)
      save(copy, Buffer.from(font.base64, 'base64'))
      assert.equal(hash(regular(copy)), font.sha256)
    }
  }
  await restoreFiles(source, out, creds)
  const proof = { ...source.summary, project: target, permissions, space, restored: new Date().toISOString(),
    elapsedSeconds: (Date.now() - started) / 1000, offDevice: false }
  save(path.join(out, 'restored.json'), JSON.stringify(proof, null, 2))
  return proof
}

function end(out) {
  assertState(out)
  const creds = JSON.parse(regular(path.join(out, 'test.json')))
  assert.match(creds.run, /^[a-f0-9]{32}$/)
  const ids = docker(['ps', '-aq', '--filter', 'label=com.docker.compose.project=' + project])
  if (!ids) throw Error('No matching drill to end')
  for (const id of ids.split(/\s+/)) {
    assert.match(id, /^[0-9a-f]{12,64}$/)
    assert.equal(docker(['inspect', '--format', '{{ index .Config.Labels "school.restore.run" }}', id]), creds.run)
  }
  stack(out, creds, 'down', '--timeout', '10')
}

module.exports = { init, initDedicated, docker, end, isolation, composeText, localEngine, assertState }

if (require.main === module) (async () => {
  const [action, id] = process.argv.slice(2)
  const state = process.env.SCHOOL_V3_STATE
  assert.ok(state && path.isAbsolute(state))
  const root = fs.realpathSync(state)
  const out = path.join(root, 'phase5-recovery')
  if (action === 'end') return end(out)
  assert.match(id, snapshotId)
  const dir = path.join(process.env.SCHOOL_BACKUP_DIR || path.join(root, 'backups'), id)
  const key = path.join(process.env.SCHOOL_KEYS_DIR || path.join(root, 'recovery-keys'), id + '.key')
  if (action === 'verify') return console.log(verify(dir, key, id).summary)
  assert.equal(action, 'init')
  console.log(await init(out, dir, key, id))
})().catch(e => { console.error('Recovery stopped', e.code || e.name); process.exitCode = 1 })
