'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
const { hash } = require('../../laptop/recovery.cjs')
const offline = require('./restore.cjs')

test('the encrypted copy, selected ID and independent local receipt must agree', () => {
  const info = { id: 'snapshot-' + '1'.repeat(13), dump: '1'.repeat(64), release: '2'.repeat(64),
    verified: '2027-01-01T00:00:00.000Z', tables: 2, objects: 1, files: 1 }
  offline.bindReceipt(info, { ...info }, info.id)
  for (const field of Object.keys(info)) {
    assert.throws(() => offline.bindReceipt({ ...info, [field]: null }, info, info.id))
  }
  assert.throws(() => offline.bindReceipt(info, info, '../invalid'))
  assert.throws(() => offline.sourceFor('not-a-native-directory'))
})

test('a private restore cannot use the release checkout itself', t => {
  const path = require('node:path')
  const checkout = path.resolve(__dirname, '../../..')
  const base = path.dirname(checkout)
  t.mock.method(require('node:fs'), 'realpathSync', file => {
    if (file !== process.cwd()) throw Error('Unexpected private file lookup')
    return base
  })
  t.mock.method(require('../../laptop/backup.cjs'), 'readJson', () => ({ native: path.basename(checkout) }))
  assert.throws(() => offline.binding(checkout), /Private restore path cannot be the release checkout/)
})

test('the internal copy requires the policy directory, D root and distinct physical disks', () => {
  const check = offline.checkInternalDrive
  const fixture = letter => require('node:path').win32.join(letter + ':\\', 'fixture')
  const source = fixture('X')
  const target = fixture('D')
  check(source, target, target, [1, 0])
  for (const disks of [[0,0], [null,0], [1], [0,1,2]]) {
    assert.throws(() => check(source, target, target, disks))
  }
  assert.throws(() => check(source, target, target + '-other', [1, 0]))
  assert.throws(() => check(source, 'D:\\', 'D:\\', [1, 0]))
  assert.throws(() => check(source, 'Z:\\test', 'Z:\\test', [1, 0]))
  assert.throws(() => check(target, target, target, [1, 0]))
})

test('table proof compares every row regardless of order, preserving duplicates', () => {
  const expected = { count: 3, sha256: hash('alpha\nalpha\nதமிழ்') }
  const rows = ['தமிழ்','alpha','alpha'].map(data => ({ data }))
  offline.checkRows(rows, expected)
  assert.throws(() => offline.checkRows(rows.slice(1), expected))
  assert.throws(() => offline.checkRows([{ data: 'other' }, ...rows.slice(1)], expected))
})

test('cross-platform comparison normalizes sort order but retains counts and values', () => {
  const entries = [{ sequencename: 'a_1', last_value: '2' }, { sequencename: 'a2', last_value: '5' }]
  offline.checkSet([...entries].reverse(), entries)
  assert.throws(() => offline.checkSet([...entries, entries[1]], entries))
  assert.throws(() => offline.checkSet([entries[0], { ...entries[1], last_value: '4' }], entries))
})

test('an occupied database aborts before any role or data changes', async () => {
  const commands = []
  class Client {
    async connect() {}
    async end() {}
    async query(sql) {
      commands.push(sql)
      return { rows: [{ db: 'school_v3', relations: 1, roles: 0 }] }
    }
  }
  await assert.rejects(offline.database({}, { Client }, true), { code: 'ERR_ASSERTION' })
  assert.equal(commands.length, 1)
  assert.match(commands[0], /^SELECT /)
})

function mockStore() {
  const data = new Map()
  const sent = []
  class CreateBucketCommand { constructor(input) { this.input = input } }
  class PutObjectCommand { constructor(input) { this.input = input } }
  class GetObjectCommand { constructor(input) { this.input = input } }
  class ListObjectsV2Command { constructor(input) { this.input = input } }
  class S3Client {
    destroy() {}
    async send(command) {
      sent.push(command.constructor.name)
      const { Bucket, Key, Metadata, Body, ContentType } = command.input
      if (command instanceof CreateBucketCommand) {
        if (!data.has(Bucket)) data.set(Bucket, new Map())
      } else if (command instanceof ListObjectsV2Command) {
        return { Contents: [...data.get(Bucket).keys()].map(Key => ({ Key })) }
      } else if (command instanceof PutObjectCommand) {
        data.get(Bucket).set(Key, { Body: { transformToByteArray: async () => Body }, ContentType, Metadata })
      } else return data.get(Bucket).get(Key)
    }
  }
  const sdk = { S3Client, CreateBucketCommand, GetObjectCommand, PutObjectCommand, ListObjectsV2Command }
  const bytes = Buffer.from('fixture')
  const media = ['private','pending'].map(role => ({ role, Key: 'backup/தமிழ்.txt',
    ContentType: 'text/plain', Metadata: { role }, sha256: hash(bytes), bytes: bytes.length }))
  const source = { manifest: { media }, get: () => bytes }
  return { data, source, sent, sdk }
}

test('both bucket inventories, object bytes and metadata are verified on the second read without writes', async () => {
  const { data, source, sent, sdk } = mockStore()
  const checks = []
  const deny = async (bucket, suffix) => checks.push([bucket, suffix])
  await offline.objects(source, { sdk, seed: true, deny })
  sent.length = 0
  assert.deepEqual(await offline.objects(source, { sdk, seed: false, deny }), { private: 1, pending: 1 })
  assert.equal(checks.length, 12)
  assert.ok(sent.every(name => ['ListObjectsV2Command','GetObjectCommand'].includes(name)))
  const item = data.get('school-v3-pending').get('backup/தமிழ்.txt')
  item.Metadata = { wrong: 'value' }
  await assert.rejects(offline.objects(source, { sdk, seed: false, deny }))
  item.Metadata = { role: 'pending' }
  item.Body.transformToByteArray = async () => Buffer.from('damaged')
  await assert.rejects(offline.objects(source, { sdk, seed: false, deny }))
})

test('nonempty or anonymously readable storage aborts before any upload', async () => {
  for (const populated of [true, false]) {
    const { source, data, sent, sdk } = mockStore()
    if (populated) data.set('school-v3-pending', new Map([['old', {}]]))
    const deny = async () => { if (!populated) throw Error('unexpected anonymous access') }
    await assert.rejects(offline.objects(source, { sdk, seed: true, deny }))
    assert.ok(!sent.includes('PutObjectCommand'))
  }
  for (const bad of ['../../outside', 'a/./b', 'a\\b', '/abs']) assert.throws(() => offline.objectPath(bad))
})
