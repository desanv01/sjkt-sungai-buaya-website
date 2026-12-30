'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const { crc32, deflateSync } = require('node:zlib')
const { check, seal, verify, restore } = require('./artwork.cjs')

// Synthetic 1x1 PNGs. No real school files, user directories or credentials.
function png(red, filter = 0) {
  function chunk(name, data) {
    const out = Buffer.alloc(data.length + 12)
    out.writeUInt32BE(data.length)
    out.write(name, 4)
    data.copy(out, 8)
    out.writeUInt32BE(crc32(out.subarray(4, -4)), out.length - 4)
    return out
  }
  const header = Buffer.from('00000001000000010802000000', 'hex')
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.from([filter, red, 40, 100]))), chunk('IEND', Buffer.alloc(0))])
}

function fixture(t) {
  const root = path.join(path.parse(__dirname).root, 'virtual-artwork')
  const source = path.join(root, 'original', 'public')
  const dest = path.join(root, 'target', 'public')
  const device = path.join(root, 'device'), keys = path.join(root, 'keys')
  const bundle = path.join(device, 'artwork.enc'), key = path.join(keys, 'artwork.key')
  const campus = 'school-campus.png', crest = 'school-crest.png'
  const files = new Map([[path.join(source, campus), png(3)], [path.join(source, crest), png(9)]])
  const dirs = new Set([path.parse(root).root, root, path.dirname(source), path.dirname(dest), source, device, keys])
  const links = new Set()
  const stat = (file, options) => {
    if (links.has(file)) return { isDirectory: () => false, isFile: () => false }
    if (dirs.has(file)) return { isDirectory: () => true, isFile: () => false }
    if (files.has(file)) return { isFile: () => true, isDirectory: () => false, size: files.get(file).length, dev: 1, ino: file }
    if (options?.throwIfNoEntry !== false) throw Error('missing')
  }
  t.mock.method(fs, 'lstatSync', stat)
  t.mock.method(fs, 'realpathSync', file => file)
  t.mock.method(fs, 'readdirSync', dir => [...files.keys()].filter(f => path.dirname(f) === dir).map(f => path.basename(f)))
  t.mock.method(fs, 'mkdirSync', dir => { assert.ok(!dirs.has(dir)); dirs.add(dir) })
  t.mock.method(fs, 'openSync', file => file)
  t.mock.method(fs, 'closeSync', () => {})
  t.mock.method(fs, 'fstatSync', stat)
  t.mock.method(fs, 'readFileSync', file => Buffer.from(files.get(file)))
  t.mock.method(fs, 'writeFileSync', (file, data, options) => {
    assert.equal(options.flag, 'wx')
    assert.equal(options.mode, 0o600)
    assert.ok(!files.has(file))
    files.set(file, Buffer.from(data))
  })
  return { source, dest, bundle, key, device, keys, files, dirs, links, campus, crest }
}

test('authenticated round trip retains exact PNG bytes and repeated restore only verifies', t => {
  const { source, dest, bundle, key, files, campus, crest } = fixture(t)
  const result = seal(source, bundle, key)
  assert.deepEqual(result.files, check(source).files)
  assert.equal(files.get(key).length, 32)
  assert.ok(!files.get(bundle).includes(files.get(key)))
  assert.ok(!files.get(bundle).includes(png(3)))
  assert.deepEqual(verify(bundle, key), result)
  assert.deepEqual(restore(bundle, key, dest), { ...result, created: 2 })
  assert.deepEqual(verify(bundle, key, dest), result)
  assert.equal(restore(bundle, key, dest).created, 0)
  assert.equal(fs.writeFileSync.mock.callCount(), 4)
  for (const name of [campus, crest]) assert.deepEqual(files.get(path.join(dest, name)), files.get(path.join(source, name)))
  files.delete(path.join(dest, campus))
  assert.equal(restore(bundle, key, dest).created, 1)
  assert.throws(() => seal(source, bundle, key), { code: 'OUTPUT_EXISTS' })
})

test('invalid authentication, wrong key, corruption and truncation never create the target', t => {
  const { source, dest, bundle, key, files, dirs } = fixture(t)
  seal(source, bundle, key)
  const otherKey = key + '2', otherBundle = bundle + '2'
  seal(source, otherBundle, otherKey)
  assert.notDeepEqual(files.get(key), files.get(otherKey))
  assert.notDeepEqual(files.get(bundle), files.get(otherBundle))
  assert.throws(() => restore(bundle, otherKey, dest))
  const original = files.get(bundle)
  for (const offset of [0, original.length - 1]) {
    const bad = Buffer.from(original)
    bad[offset] ^= 1
    files.set(bundle, bad)
    assert.throws(() => restore(bundle, key, dest))
  }
  files.set(bundle, original.subarray(0, -1))
  assert.throws(() => restore(bundle, key, dest))
  assert.ok(!dirs.has(dest))
})

test('reject mismatching second image before writing the missing first image', t => {
  const { source, dest, bundle, key, files, dirs, campus, crest } = fixture(t)
  seal(source, bundle, key)
  dirs.add(dest)
  files.set(path.join(dest, crest), png(7))
  assert.throws(() => restore(bundle, key, dest), { code: 'ARTWORK_MISMATCH' })
  assert.ok(!files.has(path.join(dest, campus)))
  assert.deepEqual(files.get(path.join(dest, crest)), png(7))
})

test('separate private directories and refuse symlinks including ancestors', t => {
  const { source, dest, bundle, key, device, dirs, links, campus } = fixture(t)
  assert.throws(() => seal(source, bundle, path.join(device, 'other.key')), { code: 'SEPARATE_DIRECTORIES_REQUIRED' })
  dirs.add(path.join(device, 'sub'))
  assert.throws(() => seal(source, bundle, path.join(device, 'sub', 'key')), { code: 'SEPARATE_DIRECTORIES_REQUIRED' })
  assert.throws(() => seal(source, path.join(source, 'image.enc'), key), { code: 'PRIVATE_LOCATION_REQUIRED' })
  for (const file of [path.dirname(source), path.join(source, campus), key, bundle]) {
    links.add(file)
    assert.throws(() => seal(source, bundle, key))
    links.clear()
  }
  seal(source, bundle, key)
  for (const file of [path.dirname(dest), dest, key, bundle]) {
    links.add(file)
    assert.throws(() => restore(bundle, key, dest))
    links.clear()
  }
})

test('only the intended filenames and valid PNGs with CRCs and decodable scanlines qualify', t => {
  const { source, bundle, key, files, campus } = fixture(t)
  const extra = path.join(source, 'other.png')
  files.set(extra, png(5))
  assert.throws(() => seal(source, bundle, key), { code: 'UNEXPECTED_PUBLIC_FILE' })
  files.delete(extra)
  const corrupt = png(10)
  corrupt[25] ^= 1
  for (const bad of [Buffer.from('other'), png(1).subarray(0, 8), corrupt, png(2, 6), png(7).subarray(0, -1)]) {
    files.set(path.join(source, campus), bad)
    assert.throws(() => seal(source, bundle, key))
  }
  files.delete(path.join(source, campus))
  assert.throws(() => check(source))
  assert.equal(fs.writeFileSync.mock.callCount(), 0)
})
