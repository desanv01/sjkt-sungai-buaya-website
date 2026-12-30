'use strict'

// Private supplement, independent of the database snapshot and its key.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { crc32, inflateSync } = require('node:zlib')

const names = ['school-campus.png', 'school-crest.png']
const header = Buffer.from('school-public-artwork-v1\0' + names.join('\0') + '\0')
const signature = Buffer.from('89504e470d0a1a0a', 'hex')
const limit = 16 * 1024 ** 2
const release = path.resolve(__dirname, '../..')
const hash = data => crypto.createHash('sha256').update(data).digest('hex')
const create = (file, data) => fs.writeFileSync(file, data, { flag: 'wx', mode: 0o600, flush: true })

function requireThat(ok, code) {
  if (!ok) throw Object.assign(Error(code), { code })
}

function absolute(value) {
  requireThat(typeof value === 'string' && path.isAbsolute(value) &&
    !value.split(path.sep).includes('..'), 'ABSOLUTE_PATH_REQUIRED')
  return path.resolve(value)
}

function directory(dir) {
  const parent = path.dirname(dir)
  if (parent !== dir) directory(parent)
  requireThat(fs.lstatSync(dir).isDirectory(), 'UNSAFE_DIRECTORY')
}

function inside(parent, child) {
  const rel = path.relative(parent, child)
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel)
}

function privatePaths(bundle, key, publicDir) {
  const dirs = [bundle, key].map(file => {
    const dir = path.dirname(file)
    directory(dir)
    const real = fs.realpathSync(dir)
    requireThat(!inside(release, real) && (!publicDir || (!inside(publicDir, real) && !inside(real, publicDir))),
      'PRIVATE_LOCATION_REQUIRED')
    return real
  })
  requireThat(!inside(dirs[0], dirs[1]) && !inside(dirs[1], dirs[0]), 'SEPARATE_DIRECTORIES_REQUIRED')
}

function read(file, max) {
  const stat = fs.lstatSync(file)
  requireThat(stat.isFile() && stat.size > 0 && stat.size <= max, 'UNSAFE_FILE')
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0))
  try {
    const opened = fs.fstatSync(fd)
    requireThat(opened.isFile() && opened.dev === stat.dev && opened.ino === stat.ino && opened.size === stat.size,
      'FILE_CHANGED')
    const bytes = fs.readFileSync(fd)
    requireThat(bytes.length === stat.size, 'FILE_CHANGED')
    return bytes
  } finally { fs.closeSync(fd) }
}

// Check the PNG container, chunk CRCs and decoded scanline structure without
// resizing, transcoding or substituting artwork. Supports Adam7 interlacing.
function png(data) {
  const valid = ok => requireThat(ok, 'INVALID_PNG')
  valid(data.length <= limit && data.subarray(0, 8).equals(signature))
  let width, height, depth, color, channels, interlace, palette = false, ended = false, complete = false
  const chunks = []
  for (let offset = 8; offset < data.length;) {
    valid(offset + 12 <= data.length && !complete)
    const length = data.readUInt32BE(offset), end = offset + 8 + length
    valid(end + 4 <= data.length)
    const type = data.toString('latin1', offset + 4, offset + 8)
    valid(/^[a-zA-Z]{4}$/.test(type) && crc32(data.subarray(offset + 4, end)) === data.readUInt32BE(end))
    const body = data.subarray(offset + 8, end)
    valid(offset !== 8 || type === 'IHDR')
    if (chunks.length && type !== 'IDAT') ended = true
    if (type === 'IHDR') {
      valid(offset === 8 && length === 13)
      width = body.readUInt32BE(0)
      height = body.readUInt32BE(4)
      depth = body[8]
      color = body[9]
      channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[color]
      interlace = body[12]
      valid(width && height && width * height <= 32 * 1024 ** 2 &&
        channels && [1, 2, 4, 8, 16].includes(depth) && (color === 0 || color === 3 || depth >= 8) &&
        (color !== 3 || depth <= 8) && body[10] === 0 && body[11] === 0 && interlace <= 1)
    } else if (type === 'PLTE') {
      valid(!palette && !chunks.length && length >= 3 && length % 3 === 0 && length <= 768 &&
        color !== 0 && color !== 4 && (color !== 3 || length / 3 <= 2 ** depth))
      palette = true
    } else if (type === 'IDAT') {
      valid(!ended && (color !== 3 || palette))
      chunks.push(body)
    } else if (type === 'IEND') {
      valid(!length && chunks.length > 0)
      complete = true
    } else valid(/^[a-z]/.test(type))
    offset = end + 4
  }
  valid(complete)
  const passes = interlace ? [[0,0,8,8], [4,0,8,8], [0,4,4,8], [2,0,4,4], [0,2,2,4], [1,0,2,2], [0,1,1,2]] : [[0,0,1,1]]
  const rows = []
  let expected = 0
  for (const [x,y,dx,dy] of passes) {
    if (width <= x || height <= y) continue
    const size = 1 + Math.ceil(Math.ceil((width - x) / dx) * channels * depth / 8)
    const count = Math.ceil((height - y) / dy)
    rows.push({ size, count })
    expected += size * count
  }
  valid(expected > 0 && expected <= 128 * 1024 ** 2)
  const compressed = Buffer.concat(chunks)
  const decoded = inflateSync(compressed, { maxOutputLength: expected, info: true })
  valid(decoded.buffer.length === expected && decoded.engine.bytesWritten === compressed.length)
  let pos = 0
  for (const { size, count } of rows) {
    for (let i = 0; i < count; i++, pos += size) valid(decoded.buffer[pos] <= 4)
  }
  return { width, height, bytes: data.length, sha256: hash(data) }
}

function metadata(images) {
  return { files: images.map((bytes, i) => ({ name: names[i], ...png(bytes) })) }
}

function publicFiles(dir, allowMissing = false) {
  directory(path.dirname(dir))
  if (!fs.lstatSync(dir, { throwIfNoEntry: false }) && allowMissing) return [null, null]
  directory(dir)
  const entries = fs.readdirSync(dir)
  requireThat(entries.every(name => names.includes(name)), 'UNEXPECTED_PUBLIC_FILE')
  return names.map(name => {
    if (allowMissing && !entries.includes(name)) return null
    return read(path.join(dir, name), limit)
  })
}

function check(publicDir) {
  return metadata(publicFiles(absolute(publicDir)))
}

function seal(source, bundle, keyFile) {
  const dir = absolute(source), target = absolute(bundle), key = absolute(keyFile)
  privatePaths(target, key, dir)
  for (const file of [target, key]) requireThat(!fs.lstatSync(file, { throwIfNoEntry: false }), 'OUTPUT_EXISTS')
  const images = publicFiles(dir)
  metadata(images)
  const material = crypto.randomBytes(32), iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', material, iv)
  cipher.setAAD(header)
  const sizes = Buffer.alloc(8)
  images.forEach((bytes, i) => sizes.writeUInt32BE(bytes.length, i * 4))
  const encrypted = Buffer.concat([cipher.update(Buffer.concat([sizes, ...images])), cipher.final()])
  create(key, material)
  create(target, Buffer.concat([header, iv, cipher.getAuthTag(), encrypted]))
  return verify(target, key, dir)
}

function unpack(bundle, keyFile, dir) {
  const target = absolute(bundle), key = absolute(keyFile)
  privatePaths(target, key, dir)
  const bytes = read(target, 2 * limit + header.length + 36)
  const material = read(key, 32)
  const n = header.length
  requireThat(material.length === 32 && bytes.length > n + 36 && bytes.subarray(0, n).equals(header), 'INVALID_BUNDLE')
  const decipher = crypto.createDecipheriv('aes-256-gcm', material, bytes.subarray(n, n + 12))
  decipher.setAAD(header)
  decipher.setAuthTag(bytes.subarray(n + 12, n + 28))
  const payload = Buffer.concat([decipher.update(bytes.subarray(n + 28)), decipher.final()])
  const split = 8 + payload.readUInt32BE(0)
  requireThat(split + payload.readUInt32BE(4) === payload.length, 'INVALID_BUNDLE')
  const images = [payload.subarray(8, split), payload.subarray(split)]
  return { images, result: { ...metadata(images), bundleSha256: hash(bytes) } }
}

function verify(bundle, keyFile, publicDir) {
  const dir = publicDir === undefined ? undefined : absolute(publicDir)
  const { images, result } = unpack(bundle, keyFile, dir)
  if (dir) publicFiles(dir).forEach((bytes, i) => requireThat(bytes.equals(images[i]), 'ARTWORK_MISMATCH'))
  return result
}

function restore(bundle, keyFile, target) {
  const dir = absolute(target)
  const { images, result } = unpack(bundle, keyFile, dir)
  const existing = publicFiles(dir, true)
  // Check both destinations before creating either file.
  existing.forEach((bytes, i) => requireThat(!bytes || bytes.equals(images[i]), 'ARTWORK_MISMATCH'))
  if (!fs.lstatSync(dir, { throwIfNoEntry: false })) fs.mkdirSync(dir, { mode: 0o700 })
  directory(dir)
  names.forEach((name, i) => { if (!existing[i]) create(path.join(dir, name), images[i]) })
  publicFiles(dir).forEach((bytes, i) => requireThat(bytes.equals(images[i]), 'ARTWORK_MISMATCH'))
  return { ...result, created: existing.filter(bytes => !bytes).length }
}

module.exports = { check, seal, verify, restore }
if (require.main === module) {
  try {
    const [action, ...args] = process.argv.slice(2)
    requireThat(({ check: [1], seal: [3], verify: [2, 3], restore: [3] })[action]?.includes(args.length), 'INVALID_ARGUMENTS')
    console.log(JSON.stringify(module.exports[action](...args)))
  } catch (error) {
    console.error('Artwork operation blocked', error.code || error.name)
    process.exitCode = 1
  }
}
