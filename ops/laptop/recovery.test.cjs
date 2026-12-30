'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
const fs = require('node:fs')
const path = require('node:path')
const { randomBytes } = require('node:crypto')
const { decision, destination, idle, locations, copyVerified, capture } = require('./backup.cjs')
const { verify, capacity, encrypt, hash, GiB } = require('./recovery.cjs')
const { composeText, assertState } = require('./recovery-target.cjs')
const { drillEnv } = require('./recovery-web.cjs')

const policy = { approved: true, window: '02:00-05:00', timeZone: 'Asia/Kuala_Lumpur' }
const id = 'snapshot-1796000000000'
const time = value => Date.parse('2026-12-29T' + value + ':00+08:00')
test('catch up during an approved quiet window only, once per local day', () => {
  const previous = { verified: '2026-12-28T04:45:00+08:00' }
  assert.equal(decision(null, null, time('02:30')), 'NO_APPROVED_WINDOW')
  assert.equal(decision(policy, previous, time('01:59')), 'OUTSIDE_WINDOW')
  assert.equal(decision(policy, previous, time('02:00')), 'DUE')
  assert.equal(decision(policy, previous, time('04:49')), 'DUE')
  assert.equal(decision(policy, null, time('04:50')), 'OUTSIDE_WINDOW')
  assert.equal(decision(policy, null, time('12:00')), 'OUTSIDE_WINDOW')
  assert.equal(decision(policy, { verified: new Date(time('02:30')) }, time('03:00')), 'CURRENT')
})

test('staff and upload guard is bounded by session and pending upload lifecycle', async () => {
  const db = (staff, busy) => ({ query: async (sql, args) => {
    assert.match(sql, /s\.expires_at > now\(\)/)
    assert.match(sql, /s\.created_at > now\(\) - interval '4 hours' AND s\.touched_at > now\(\) - interval '30 minutes'/)
    assert.match(sql, /cleaned_at IS NULL AND expires_at > now\(\)/)
    assert.match(sql, /media_id IS NULL AND NOT rejected/)
    assert.match(sql, /updated_at > now\(\) - interval '30 minutes'/)
    assert.equal(args.length, 1)
    return { rows: [{ staff, busy, bytes: '512' }] }
  } })
  await assert.rejects(idle(db(true, false), false), { code: 'STAFF_ACTIVE' })
  await assert.rejects(idle(db(true, false), true), { code: 'STAFF_ACTIVE' })
  await assert.rejects(idle(db(false, true), true, true), { code: 'WRITER_ACTIVE' })
  assert.equal(await idle(db(true, false), true, true), 512)
  assert.equal(await idle(db(false, false), false), 512)
})

test('capacity uses free bytes after the planned copy and preserves the reserve', t => {
  t.mock.method(fs, 'statfsSync', () => ({ bsize: GiB, blocks: 1000, bavail: 21 }))
  assert.equal(capacity('virtual', GiB).critical, true)
  assert.throws(() => capacity('virtual', GiB + 1), { code: 'LOW_SPACE' })
  assert.throws(() => capacity('virtual', NaN), { code: 'LOW_SPACE' })
})

test('isolated restore disallows the live project, live ports and persistent volumes', () => {
  const yaml = composeText()
  assert.match(yaml, /^name: vasu-school-phase5-restore/)
  assert.match(yaml, /127\.0\.0\.1:35468:5432/)
  assert.match(yaml, /127\.0\.0\.1:38368:8333/)
  assert.doesNotMatch(yaml, /35466|38366|volumes:|vasu-school-v3/)
  assert.equal(yaml.match(/school\.restore\.run: "[a-f0-9]{32}"/g).length, 2)
  assert.notEqual(composeText(), yaml)
  assert.throws(() => assertState(path.join(__dirname, 'phase5-recovery')))
  assert.throws(() => locations('state', '../snapshot-1796000000000'))
})

test('Linux test app receives only test endpoints, no admin login and no external jobs', () => {
  const secret = 'a'.repeat(64)
  const env = drillEnv('mock-state', { db: secret, payload: secret, visits: secret,
    storageKey: secret, maintenance: secret, storageID: 'a'.repeat(20), admin: 'admin-secret',
    migration: 'migration-secret' }, secret)
  assert.equal(new URL(env.DATABASE_URL).host, '127.0.0.1:35468')
  assert.equal(env.S3_ENDPOINT, 'http://127.0.0.1:38368')
  assert.equal(env.SCHOOL_CMS_ORIGIN, 'http://127.0.0.1:3467')
  assert.equal(env.SCHOOL_PUBLICATION_SCHEDULING, 'false')
  assert.equal(env.SCHOOL_STAFF_GOOGLE_ENABLED, 'false')
  assert.ok(!Object.keys(env).some(name => name.includes('SMTP')))
  assert.doesNotMatch(JSON.stringify(env), /admin-secret|migration-secret/)
})

// A tiny synthetic authenticated set. No local credentials, files, Docker or network.
function fixture(t) {
  const root = path.resolve('mock-state')
  const { dir, key } = locations(root, id)
  const device = path.resolve('mock-device')
  const target = { approved: true, directory: device, markerSha256: hash('device') }
  const secret = randomBytes(32)
  const files = new Map([[key, secret], [path.join(device, '.school-backup-device'), Buffer.from('device')]])
  const put = (name, data) => files.set(path.join(dir, name), data)
  const seal = (name, data) => put(name, encrypt(name, data, secret))
  const assets = [], media = [], blocks = new Map()
  const asset = (name, data) => {
    const sha256 = hash(data)
    assets.push({ name, bytes: data.length, sha256 })
    blocks.set(sha256, data)
    seal(sha256, data)
  }
  const mediaMap = {}
  const images = Array.from({ length: 539 }, (_, i) => {
    const data = Buffer.from('picture' + i), name = hash(data) + '.webp'
    asset('archive/derivatives/' + name, data)
    mediaMap[name] = data.length
    return { src: '/school-media/archive/' + name, variants: [] }
  })
  const items = Array.from({ length: 25 }, () => ({ kind: 'gallery', slides: [] }))
  for (let i = 0; i < 657; i++) items[i % 25].slides.push({ image: images[i % images.length] })
  for (let i = 0; i < 49; i++) items.push({ kind: i < 23 ? 'background' : 'inline', image: images[i] })
  items.push({ kind: 'marquee' }, { kind: 'countdown' }, { kind: 'countdown' })
  const pages = Array.from({ length: 21 }, (_, i) => ({ sections: i ? [] : [{ items }] }))
  asset('archive/published-site.json', Buffer.from(JSON.stringify({ pages, media: mediaMap })))
  for (const name of ['manifest.json', 'archive/published-home.json', 'archive/image-alternatives.json', 'artwork/bound-public-projection.json']) {
    asset(name, Buffer.from('{}'))
  }
  const dump = Buffer.from('PGDMP-sample')
  seal('database.enc', dump)
  const db = { migrations: [1], sequences: [2], tables: { school_staff: { count: 1 }, school_content: { count: 21 },
    _school_content_v: { count: 42 }, _school_site_links_v: { count: 4 } } }
  const fonts = ['manrope.woff2', 'notosanstamil.woff2', 'manrope-OFL.txt', 'notosanstamil-OFL.txt'].map(name =>
    ({ name, sha256: hash('font'), base64: Buffer.from('font').toString('base64') }))
  const release = JSON.stringify({ id, database: hash(dump), fonts })
  seal('release.enc', Buffer.from(release))
  const captured = '2000-01-01T02:30:00+08:00'
  const manifest = { id, db, assets, media, captured, database: hash(dump), release: hash(release) }
  seal('manifest.enc', Buffer.from(JSON.stringify(manifest)))
  const receipt = { id, dump: hash(dump), tables: 4, objects: 0, files: assets.length, verified: captured, release: hash(release) }
  put('verified.json', Buffer.from(JSON.stringify(receipt)))
  const dirs = new Set([root, dir, device])
  t.mock.method(fs, 'readFileSync', file => { assert.ok(files.has(file)); return files.get(file) })
  t.mock.method(fs, 'lstatSync', file => ({ isDirectory: () => dirs.has(file), isFile: () => files.has(file) }))
  t.mock.method(fs, 'statSync', file => ({ dev: file.startsWith(device) ? 2 : 1, size: files.get(file)?.length }))
  t.mock.method(fs, 'realpathSync', file => file)
  t.mock.method(fs, 'statfsSync', () => ({ blocks: 50, bavail: 40, bsize: GiB }))
  t.mock.method(fs, 'existsSync', file => files.has(file) || dirs.has(file))
  t.mock.method(fs, 'mkdirSync', file => dirs.add(file))
  t.mock.method(fs, 'writeFileSync', (file, bytes) => { assert.ok(!files.has(file)); files.set(file, bytes) })
  t.mock.method(fs, 'renameSync', (from, to) => {
    dirs.add(to)
    for (const [file, bytes] of files) if (file.startsWith(from)) files.set(file.replace(from, to), bytes)
  })
  return { root, dir, key, target, files, seal, manifest, receipt, put, blocks, dump }
}

test('refuse damaged encrypted objects, missing supplemental fonts and wrong keys', t => {
  const { dir, key, files, receipt, put, manifest } = fixture(t)
  assert.equal(verify(dir, key, id).summary.fonts, 2)
  const asset = path.join(dir, manifest.assets[0].sha256)
  files.get(asset)[28] ^= 1
  assert.throws(() => verify(dir, key, id))
  files.get(asset)[28] ^= 1
  files.get(key)[0] ^= 1
  assert.throws(() => verify(dir, key, id))
  files.get(key)[0] ^= 1
  delete receipt.release
  put('verified.json', Buffer.from(JSON.stringify(receipt)))
  files.delete(path.join(dir, 'release.enc'))
  assert.throws(() => verify(dir, key, id))
})

test('refuse unsafe paths and incomplete manifests before restore', t => {
  const { dir, key, files, seal, manifest } = fixture(t)
  manifest.assets[0].name = '../leak'
  seal('manifest.enc', Buffer.from(JSON.stringify(manifest)))
  assert.throws(() => verify(dir, key, id))
  files.delete(path.join(dir, 'verified.json'))
  assert.throws(() => verify(dir, key, id))
})

test('full export with supervised stop and simulated PostgreSQL promotes only a stable verified set', async t => {
  const web = path.resolve(__dirname, '../../web')
  const modulePath = path.join(web, 'node_modules/pg')
  if (!fs.existsSync(modulePath)) return t.skip('Install the lockfile dependencies to exercise the exporter')
  const pg = require(modulePath)
  const client = class {
    async connect() {}
    async end() {}
    async query(sql) {
      if (sql.includes('pg_database_size')) return { rows: [{ bytes: '10', staff: true, busy: false }] }
      if (sql.includes('FROM pg_roles')) return { rows: [{}, {}, {}] }
      if (sql.includes('FROM information_schema')) return { rows: [{ table_name: 'school_content', privilege_type: 'UPDATE' }] }
      return { rows: [] }
    }
  }
  for (const method of ['connect', 'query', 'end']) t.mock.method(pg.Client.prototype, method, client.prototype[method])
  const { root, files, blocks, dump, manifest } = fixture(t)
  const data = { db: manifest.db, assets: manifest.assets, media: manifest.media, captured: manifest.captured, database: hash(dump) }
  const ops = path.resolve(web, '../ops/laptop')
  for (const file of ['.next/BUILD_ID', 'package-lock.json', 'next.config.mjs', 'src/migrations/index.ts',
    'src/fonts/manrope.woff2', 'src/fonts/notosanstamil.woff2', 'src/fonts/manrope-OFL.txt', 'src/fonts/notosanstamil-OFL.txt']) {
    files.set(path.join(web, file), Buffer.from(file))
  }
  files.set(path.join(web, 'package.json'), Buffer.from('{}'))
  files.set(path.join(ops, 'Caddyfile'), Buffer.from('private'))
  files.set(path.join(ops, 'compose.yaml'), Buffer.from(('  image: example@sha256:' + hash('image') + '\n').repeat(2)))
  const snapshot = {
    async capture(env, stage, key) {
      for (const [name, bytes] of blocks) files.set(path.join(stage, name), encrypt(name, bytes, key))
      files.set(path.join(stage, 'database.enc'), encrypt('database.enc', dump, key))
    },
    read() { return JSON.stringify(data) },
    async inventory() { return manifest.db },
    files() { return manifest.assets },
    async objects() { return manifest.media },
  }
  const profile = { web, src: root, env: { SCHOOL_PUBLISHED_ARCHIVE_DIR: path.join(root, 'published/archive') } }
  let offlineChecks = 0
  const offline = async () => { offlineChecks++ }
  const first = 'snapshot-1796000000001'
  const second = 'snapshot-1796000000002'
  await assert.rejects(capture(profile, snapshot, first, offline), { code: 'STAFF_ACTIVE' })
  const receipt = await capture(profile, snapshot, first, offline, true)
  assert.equal(receipt.id, first)
  const target = locations(root, first)
  assert.equal(verify(target.dir, target.key, first, true).summary.fonts, 2)
  assert.equal(offlineChecks, 3)
  snapshot.inventory = async () => ({ changed: true })
  await assert.rejects(capture(profile, snapshot, second, offline, true))
  assert.equal(fs.existsSync(locations(root, second).dir), false)
})

test('independent copy leaves 20 GiB free and refuses before staging even one byte below it', t => {
  const { root, dir, files, target } = fixture(t)
  const bytes = [...files.entries()].filter(([name]) => path.dirname(name) === dir)
    .reduce((sum, [, data]) => sum + data.length + 4096, 0)
  let available = 20 * GiB + bytes - 1
  fs.statfsSync.mock.mockImplementation(device => {
    assert.equal(device, target.directory)
    return { bsize: 1, blocks: 50 * GiB, bavail: available }
  })
  assert.throws(() => copyVerified(root, target, id), { code: 'LOW_SPACE' })
  assert.equal(fs.mkdirSync.mock.callCount(), 0)
  assert.equal(fs.writeFileSync.mock.callCount(), 0)
  available++
  copyVerified(root, target, id)
  assert.ok(files.has(path.join(target.directory, id, 'verified.json')))
})

test('copy only authenticated files to an approved device, reverify there without copying keys', t => {
  const { root, dir, files, target } = fixture(t)
  assert.throws(() => destination(root, null), { code: 'DESTINATION_NOT_APPROVED' })
  assert.throws(() => destination(root, { ...target, directory: root }), { code: 'SAME_DEVICE' })
  assert.throws(() => destination(root, { ...target, markerSha256: hash('other') }), { code: 'WRONG_DESTINATION' })
  files.set(path.join(dir, 'unrelated.txt'), Buffer.from('redacted'))
  copyVerified(root, target, id)
  const output = path.join(target.directory, id)
  assert.ok(files.has(path.join(output, 'release.enc')))
  assert.ok(![...files.keys()].some(file => file.startsWith(target.directory) && /\.key$|unrelated/.test(file)))
  files.delete(path.join(output, 'database.enc'))
  assert.throws(() => copyVerified(root, target, id))
})
