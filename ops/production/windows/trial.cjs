'use strict'
// Synthetic by default. The separate, explicit internal restore mode checks
// its authenticated input and always creates new ACL-restricted local state.
const { spawn, execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { randomBytes, createHash } = require('node:crypto')
const { setTimeout: delay } = require('node:timers/promises')
const { once } = require('node:events')
const assert = require('node:assert/strict')
const { host, ports, verifyRuntime, weedArgs, postgresConf, checkFree, verifyListeners } = require('./profile.cjs')
const requireWeb = require('node:module').createRequire(path.resolve(__dirname, '../../../web/package.json'))
const { Client } = requireWeb('pg')
const offline = require('./restore.cjs')
const transport = require('./transport.cjs')
const { S3Client, CreateBucketCommand, GetObjectCommand, PutObjectCommand, ListObjectsV2Command } = requireWeb('@aws-sdk/client-s3')

const root = fs.realpathSync(process.argv[2])
assert.ok(process.argv.length === 4 || (process.argv.length === 5 && process.argv[4] === '--restore-internal'))
const restoring = process.argv[4] === '--restore-internal'
const runtime = path.join(root, 'runtime')
const bin = name => path.join(runtime, 'pgsql/bin', name + '.exe')
const system = name => path.join(process.env.SystemRoot, 'System32', name + '.exe')
const secret = () => randomBytes(30).toString('hex')
const admin = secret(), migration = secret(), web = secret()
const credentials = { accessKeyId: secret().slice(0, 20), secretAccessKey: secret() }
const signing = Object.fromEntries(['SIGNING', 'SIGNING_READ', 'FILER_SIGNING', 'FILER_SIGNING_READ',
  'FILER_SIGNING_SUBSCRIBE'].map(name => ['WEED_JWT_' + name + '_KEY', secret()]))
signing.WEED_S3_SSE_KEK_PASSPHRASE = secret()
const endpoint = 'http://' + host + ':' + ports.s3
const buckets = ['school-v3-private', 'school-v3-pending']
const Key = 'trial/தமிழ்-சோதனை.txt'
const Body = Buffer.from('Synthetic data only. தமிழ் • Bahasa Melayu')
const evidence = { started: new Date().toISOString(), synthetic: !restoring, restarts: [] }
let dir, database, objects, pg, weed, options, step = 'preflight'
function mark(value) {
  step = value
  const free = Math.floor(require('node:os').freemem() / 1048576)
  evidence.minSampleFreeMiB = Math.min(evidence.minSampleFreeMiB ?? free, free)
  console.log(value, free + ' MiB available')
  if (restoring && free < 2048) throw Error('Resource hold')
}
function run(file, args, extra = {}) {
  return execFileSync(file, args, { ...options, timeout: 120000, stdio: ['ignore','pipe','pipe'], ...extra })
}
function start(file, args, name, env) {
  const fd = fs.openSync(path.join(dir, name + '.log'), 'a')
  try {
    const child = spawn(file, args, { ...options, env, stdio: name === 'weed' ? 'ignore' : ['ignore', fd, fd] })
    child.once('error', () => { child.failed = true })
    return child
  } finally { fs.closeSync(fd) }
}
const alive = child => child?.pid && child.exitCode === null && child.signalCode === null && !child.failed
async function stop() {
  if (alive(pg)) {
    try { run(bin('pg_ctl'), ['-D', database, 'stop', '-m', 'fast', '-w', '-t', '20']) }
    finally {
      if (alive(pg)) await once(pg, 'exit', { signal: AbortSignal.timeout(5000) })
    }
  }
}
async function stopBoth() {
  try { await stop() } finally {
    if (alive(weed)) {
      const exit = once(weed, 'exit', { signal: AbortSignal.timeout(10000) })
      weed.kill()
      await exit
    }
  }
  await checkFree()
}

async function query(user, password, sql, params = [], db = 'school_v3') {
  const client = new Client({ user, password, host, port: ports.postgres, database: db,
    connectionTimeoutMillis: 2000, query_timeout: 5000 })
  try { await client.connect(); return (await client.query(sql, params)).rows }
  finally { await client.end() }
}
const asWeb = (sql, params) => query('school_web', web, sql, params)
const asAdmin = (sql, db) => query('school_admin', admin, sql, [], db)
async function boot() {
  await checkFree()
  const started = performance.now()
  pg = start(bin('postgres'), ['-D', database], 'postgres', options.env)
  weed = start(path.join(runtime, 'weed.exe'), weedArgs(objects), 'weed', { ...options.env, ...signing,
    GOMAXPROCS: '2', GOMEMLIMIT: '192MiB', AWS_ACCESS_KEY_ID: credentials.accessKeyId,
    AWS_SECRET_ACCESS_KEY: credentials.secretAccessKey })
  let sqlMs, storageMs
  while (performance.now() - started < 45000) {
    if (!alive(pg)) throw Error('database exited')
    if (!alive(weed)) throw Error('storage exited')
    if (!sqlMs) {
      try { await asAdmin('SELECT 1', 'postgres'); sqlMs = Math.ceil(performance.now() - started) } catch {}
    }
    if (!storageMs) {
      try {
        const status = await fetch(endpoint + '/status', { redirect: 'manual', signal: AbortSignal.timeout(1200) })
        await status.body?.cancel()
        if (status.ok) storageMs = Math.ceil(performance.now() - started)
      } catch {}
    }
    if (sqlMs && storageMs) break
    await delay(350)
  }
  assert.ok(sqlMs && storageMs, 'health deadline')
  const table = run(system('netstat'), ['-ano']).toString()
  const listeners = [
    ...verifyListeners(table, pg.pid, [ports.postgres]),
    ...verifyListeners(table, weed.pid, Object.values(ports).filter(p => p !== ports.postgres)),
  ]
  mark('verify auxiliary mutual TLS')
  const authenticatedPorts = await transport.verifyTransport(dir)
  evidence.restarts.push({ sqlMs, storageMs, listeners, authenticatedPorts })
}

async function testSQL() {
  await asAdmin('CREATE DATABASE school_v3', 'postgres')
  await asAdmin("CREATE ROLE school_migrate LOGIN PASSWORD '" + migration +
    "'; CREATE ROLE school_web LOGIN PASSWORD '" + web +
    "'; REVOKE CREATE ON SCHEMA public FROM PUBLIC; GRANT USAGE, CREATE ON SCHEMA public TO school_migrate")
  await query('school_migrate', migration, 'CREATE TABLE public.trial (id serial PRIMARY KEY, label text NOT NULL);' +
    'GRANT SELECT, INSERT, UPDATE, DELETE ON public.trial TO school_web; GRANT USAGE, SELECT ON trial_id_seq TO school_web')
  await assert.rejects(asWeb('CREATE TABLE denied (id int)'), { code: '42501' })
  await assert.rejects(query('school_web', secret(), 'SELECT 1'), { code: '28P01' })
  await asWeb("INSERT INTO trial(label) VALUES ('before'),('remove')")
  await asWeb('UPDATE trial SET label = $1 WHERE id = 1', [Key])
  await asWeb('DELETE FROM trial WHERE id = 2')
  evidence.db = (await asWeb("SELECT current_setting('server_version') AS version, current_setting('TimeZone') AS timezone," +
    "(SELECT coalesce(datlocale, datcollate) FROM pg_database WHERE datname=current_database()) AS collation, " +
    "current_setting('server_encoding') AS encoding, " +
    "current_setting('data_checksums') AS checksums, has_schema_privilege('public', 'CREATE') AS ddl"))[0]
  evidence.db.wrongPasswordDenied = true
  evidence.db.ddlDenied = true
}
async function checkSQL() {
  const rows = await asWeb('SELECT id,label FROM trial ORDER BY id')
  assert.ok(rows.length === 1 && rows[0].id === 1 && rows[0].label === Key)
}
async function testLogicalTransfer() {
  const args = ['-h', host, '-p', String(ports.postgres), '-U', 'school_admin', '--no-password']
  const env = { ...options.env, PGPASSWORD: admin }
  const dump = run(bin('pg_dump'), [...args, '-Fc', '-d', 'school_v3'], { env })
  await asAdmin('CREATE DATABASE trial_recovery', 'postgres')
  await asAdmin('REVOKE CREATE ON SCHEMA public FROM PUBLIC; GRANT CREATE,USAGE ON SCHEMA public TO school_migrate', 'trial_recovery')
  run(bin('pg_restore'), [...args, '-d', 'trial_recovery', '--no-owner', '--no-acl', '--single-transaction',
    '--role=school_migrate'], { env, stdio: ['pipe','pipe','pipe'], input: dump })
  const rows = await asAdmin("SELECT label, (SELECT last_value FROM trial_id_seq) AS n FROM trial", 'trial_recovery')
  assert.ok(rows.length === 1 && rows[0].label === Key && rows[0].n === '2')
  evidence.logicalTransfer = { bytes: dump.length, sequence: 2, tamil: true, via: 'pg_dump -Fc + pg_restore' }
}

async function testObjects(seed) {
  const s3 = new S3Client({ endpoint, credentials, region: 'us-east-1', forcePathStyle: true, maxAttempts: 1 })
  const send = command => {
    mark((seed ? 'initial ' : 'restart ') + command.constructor.name)
    return s3.send(command, { abortSignal: AbortSignal.timeout(12000) })
  }
  const checks = []
  try {
    for (const Bucket of buckets) {
      if (seed) {
        await send(new CreateBucketCommand({ Bucket }))
        await send(new PutObjectCommand({ Bucket, Key, Body, ContentType: 'text/plain', Metadata: { kind: 'trial' } }))
      }
      const listing = await send(new ListObjectsV2Command({ Bucket }))
      assert.ok(listing.Contents.length === 1 && listing.Contents[0].Key === Key)
      const result = await send(new GetObjectCommand({ Bucket, Key }))
      const data = Buffer.from(await result.Body.transformToByteArray())
      assert.ok(data.equals(Body) && result.Metadata.kind === 'trial' && result.ContentType === 'text/plain')
      const denied = []
      for (const suffix of ['?list-type=2', Key.split('/').map(encodeURIComponent).join('/')]) {
        const response = await fetch(endpoint + '/' + Bucket + '/' + suffix,
          { redirect: 'manual', signal: AbortSignal.timeout(3000) })
        await response.body?.cancel()
        denied.push(response.status)
      }
      assert.deepEqual(denied, [403, 403])
      checks.push({ Bucket, denied, bytes: data.length, sha256: createHash('sha256').update(data).digest('hex'), metadata: true })
    }
  } finally { s3.destroy() }
  evidence.restarts.at(-1).objects = checks
}
async function recoverSQL(source, seed) {
  if (seed) await asAdmin('CREATE DATABASE school_v3', 'postgres')
  const restore = input => run(bin('pg_restore'), ['-h', host, '-p', String(ports.postgres),
    '-U', 'school_admin', '--no-password', '-d', 'school_v3', '--no-owner', '--no-acl',
    '--single-transaction', '--role=school_migrate'],
  { env: { ...options.env, PGPASSWORD: admin }, input, stdio: ['pipe','pipe','pipe'] })
  evidence.restarts.at(-1).proof = await offline.database(source, { Client, admin, migration, web, restore }, seed)
}

async function recoverObjects(source, seed) {
  const deny = async (bucket, suffix) => {
    const result = await fetch(endpoint + '/' + bucket + '/' + suffix,
      { redirect: 'manual', signal: AbortSignal.timeout(5000) })
    await result.body?.cancel()
    assert.equal(result.status, 403)
  }
  evidence.restarts.at(-1).objects = await offline.objects(source,
    { sdk: requireWeb('@aws-sdk/client-s3'), credentials, seed, deny })
}

async function trial({ selectSource = offline.sourceFor, beforeShutdown } = {}) {
  assert.equal(process.platform, 'win32')
  verifyRuntime(runtime)
  await checkFree()
  const source = restoring ? selectSource(root, process.argv[3]) : null
  mark('verified source and free ports')
  dir = fs.mkdtempSync(path.join(root, restoring ? 'restore-' : 'trial-'))
  console.log(path.basename(dir))
  database = path.join(dir, 'db')
  objects = path.join(dir, 'objects')
  options = { windowsHide: true, cwd: dir, env: {
    SystemRoot: process.env.SystemRoot, SystemDrive: process.env.SystemDrive, ComSpec: system('cmd'),
    PATH: path.dirname(system('cmd')) + ';' + path.dirname(bin('postgres')),
    TEMP: dir, TMP: dir, HOME: dir, APPDATA: dir, LOCALAPPDATA: dir, USERPROFILE: dir,
  } }
  mark('restrict fresh trial state')
  const sid = run(system('whoami'), ['/user', '/fo', 'csv', '/nh']).toString().match(/S-1-[\d-]+/)[0]
  run(system('icacls'), [dir, '/inheritance:r', '/grant:r', '*' + sid + ':(OI)(CI)F'])
  fs.mkdirSync(objects)
  mark('prepare isolated transport')
  transport.prepare(dir, run, process.argv[3])
  mark('initialize database')
  const pw = path.join(dir, 'one-time')
  fs.writeFileSync(pw, admin + '\n', { flag: 'wx', mode: 0o600 })
  try {
    run(bin('initdb'), ['-D', database, '-U', 'school_admin', '--auth=scram-sha-256',
      '--encoding=UTF8', '--locale-provider=builtin', '--builtin-locale=C.UTF-8',
      '--data-checksums', '--pwfile=' + pw])
  } finally { fs.unlinkSync(pw) }
  fs.appendFileSync(path.join(database, 'postgresql.conf'), '\n' + postgresConf)
  fs.writeFileSync(path.join(database, 'pg_hba.conf'), 'host all all 127.0.0.1/32 scram-sha-256\n')
  try {
    mark('first boot')
    await boot()
    if (source) {
      evidence.snapshot = source.summary.id
      evidence.space = source.space
      evidence.verified = source.summary.verified
      evidence.archive = source.summary.archive
      evidence.objects = source.summary.objects
      evidence.mediaBytes = source.summary.mediaBytes
      evidence.archiveBytes = source.summary.fileBytes
      mark('verify private buckets and copy authenticated bytes')
      await recoverObjects(source, true)
      mark('restore data and compare all tables, roles and grants')
      await recoverSQL(source, true)
      mark('verify archive and fonts')
      offline.writeContent(dir, source)
      evidence.files = source.summary.files
      evidence.fonts = source.summary.fonts
    } else {
      mark('CRUD and grants')
      await testSQL()
      await checkSQL()
      mark('synthetic logical database restore')
      await testLogicalTransfer()
      mark('private objects')
      await testObjects(true)
    }
    mark('database shutdown and isolated storage process termination')
    await stopBoth()
    mark('restart')
    await boot()
    mark('persistence')
    if (source) await recoverSQL(source, false)
    else await checkSQL()
    // S3 /status responds before a restarted volume has necessarily rejoined.
    // Retry bounded reads only, never repeat writes or relax a policy check.
    const started = performance.now()
    for (let attempt = 1; ; attempt++) {
      try {
        if (source) await recoverObjects(source, false)
        else await testObjects(false)
        Object.assign(evidence.restarts.at(-1), { readsAttempt: attempt, readbackMs: Math.ceil(performance.now() - started) })
        break
      } catch (error) {
        if (attempt >= 3 || !(['AbortError', 'TimeoutError'].includes(error.name) ||
            [500,502,503,504].includes(error.$metadata?.httpStatusCode))) throw error
        await delay(1000 * attempt)
      }
    }
    // Optional in-process qualification callback, never selected by a CLI path.
    // Keep the existing shutdown and port verification around the entire callback.
    if (source && beforeShutdown) {
      mark('isolated native qualification')
      const dump = snapshot => {
        assert.match(snapshot, /^[0-9A-F-]+$/i)
        return run(bin('pg_dump'), ['-h', host, '-p', String(ports.postgres), '-U', 'school_admin',
          '--no-password', '-Fc', '--snapshot=' + snapshot, '-d', 'school_v3'],
          { env: { ...options.env, PGPASSWORD: admin }, maxBuffer: 96 * 1024 ** 2 })
      }
      await beforeShutdown({ dir, source, Client, host, ports, credentials, buckets, web, admin, dump })
    }
  } finally { await stopBoth() }
  evidence.stopped = new Date().toISOString()
  evidence.portsReleased = true
  fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify(evidence, null, 2))
  if (require.main === module) console.log(JSON.stringify(evidence))
  return evidence
}
module.exports = { trial }
if (require.main === module) trial().catch(error => {
  console.error('Native trial did not pass at', step, error.code || error.name,
    error.status ?? error.$metadata?.httpStatusCode ?? '', error.stack?.split('\n').find(s => s.includes('trial.cjs:'))?.trim())
  if (!restoring && ['initialize database', 'prepare isolated transport'].includes(step) && error.stderr) console.error(error.stderr.toString().slice(-700))
  if (step.includes('boot') && error.code === 'ERR_ASSERTION') console.error(error.actual, error.expected)
  process.exitCode = 1
})
