import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, rmdir, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { archiveBindings, homeImageBindings, validateAlternatives, validateArtwork } from './curated-projection.mjs'

const root = await realpath(fileURLToPath(new URL('../../', import.meta.url)))
const homeFile = 'published-home.json'
const altFile = 'image-alternatives.json'
const artFile = 'bound-public-projection.json'
const approvedFiles = [homeFile, altFile, artFile]
const archiveFile = 'published-site.json'

function confined(path) {
  const resolved = resolve(path)
  const child = relative(root, resolved)
  assert.ok(child && child !== '..' && !child.startsWith('..' + sep) && !isAbsolute(child),
    'Curated release paths must remain inside the school checkout.')
  return resolved
}

async function checkPath(path, kind) {
  const requested = confined(path)
  const actual = await realpath(requested)
  confined(actual)
  assert.equal(relative(requested, actual), '', 'Symbolic or redirected paths are not allowed.')
  const stat = await lstat(actual)
  assert.ok(kind === 'file' ? stat.isFile() : stat.isDirectory(), 'Expected a regular school file or directory.')
  return actual
}

async function bytesAt(path, maxBytes = 16 * 1024 * 1024) {
  const verified = await checkPath(path, 'file')
  const stat = await lstat(verified)
  assert.ok(stat.size > 0 && stat.size <= maxBytes, 'Curated file exceeds its expected size.')
  const bytes = await readFile(verified)
  assert.equal(bytes.length, stat.size, 'Curated file changed while it was read.')
  return bytes
}

async function optionalBytes(path) {
  try {
    return await bytesAt(path)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    // An absent optional input is valid. A dangling link at that path is not.
    const present = await lstat(path).catch(err => {
      if (err.code !== 'ENOENT') throw err
      return null
    })
    assert.ok(!present, 'Invalid optional projection path.')
  }
}

const decode = bytes => JSON.parse(bytes.toString('utf8'))
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const record = (name, bytes) => ({ name, bytes: bytes.length, sha256: digest(bytes) })
const equalValue = (a, b, message) => assert.ok(JSON.stringify(a) === JSON.stringify(b), message)

async function readArchive(directory) {
  directory = await checkPath(directory, 'directory')
  const bytes = await bytesAt(resolve(directory, archiveFile))
  return { directory, bytes, digest: record(archiveFile, bytes), bindings: archiveBindings(decode(bytes)) }
}

function inspectAnnex(files, archive) {
  const images = homeImageBindings(decode(files.get(homeFile)), archive.bindings.media)
  const alternatives = files.has(altFile) ? validateAlternatives(decode(files.get(altFile)), archive.bindings.alternatives) : 0
  const transcripts = files.has(artFile) ? validateArtwork(decode(files.get(artFile)), archive.bindings.artwork) : 0
  return { images, alternatives, transcripts }
}

async function derivativeBytes(archive, name, bytes) {
  let source
  try {
    source = await bytesAt(resolve(archive.directory, 'derivatives', name), bytes)
  } catch (error) {
    if (error.code !== 'ENOENT' || archive.base?.bindings.media[name] !== bytes) throw error
    source = await bytesAt(resolve(archive.base.directory, 'derivatives', name), bytes)
  }
  assert.ok(source.length === bytes && digest(source) + '.webp' === name &&
    source.toString('ascii', 0, 4) === 'RIFF' && source.toString('ascii', 8, 12) === 'WEBP',
  'A derivative does not match the approved archive bytes.')
  return source
}

async function checkAbsent(path) {
  try {
    await lstat(path)
  } catch (error) {
    if (error.code === 'ENOENT') return
    throw error
  }
  throw new Error('Use a new release directory. An existing release was preserved.')
}

async function assertSeparateOutput(output, input) {
  const base = await checkPath(input, 'directory')
  const target = confined(output)
  await checkPath(dirname(target), 'directory')
  const remainder = relative(base, target)
  assert.ok(remainder === '..' || remainder.startsWith('..' + sep) || isAbsolute(remainder),
    'Use a release output outside of its input directories.')
}

async function publishDirectory(output, build) {
  const destination = confined(output)
  const parent = await checkPath(dirname(destination), 'directory')
  const lock = confined(resolve(parent, '.' + basename(destination) + '.curated-lock'))
  await mkdir(lock)
  let stage
  try {
    await checkAbsent(destination)
    stage = await mkdtemp(resolve(parent, '.' + basename(destination) + '.curated-pending-'))
    await checkPath(stage, 'directory')
    const result = await build(stage)
    await checkAbsent(destination)
    await rename(stage, destination)
    stage = undefined
    return result
  } finally {
    try {
      if (stage) {
        assert.equal(dirname(await checkPath(stage, 'directory')), parent)
        await rm(stage, { recursive: true, force: true })
      }
    } finally {
      await rmdir(lock)
    }
  }
}

async function writeBundle(archive, files, output, priorHomeImages) {
  const contents = inspectAnnex(files, archive)
  if (priorHomeImages) equalValue(contents.images, priorHomeImages, 'The approved homepage image bindings changed.')
  const imageFiles = new Map(contents.images.map(({ name, bytes }) => [name, bytes]))
  for (const [name, bytes] of imageFiles) await derivativeBytes(archive, name, bytes)
  return publishDirectory(output, async stage => {
    const parts = []
    for (const [name, bytes] of files) {
      await writeFile(resolve(stage, name), bytes, { flag: 'wx' })
      parts.push(record(name, bytes))
    }
    await writeFile(resolve(stage, 'manifest.json'), JSON.stringify({
      schemaVersion: 1, archive: archive.digest, files: parts, homeImages: contents.images,
    }, null, 2) + '\n', { flag: 'wx' })
    return contents
  })
}

async function pack(archive, artworkFile, output) {
  const files = new Map([[homeFile, await bytesAt(resolve(archive.directory, homeFile))]])
  const candidates = await Promise.all([
    optionalBytes(resolve(archive.directory, altFile)),
    optionalBytes(confined(artworkFile)),
  ])
  if (candidates[0]) files.set(altFile, candidates[0])
  if (candidates[1]) files.set(artFile, candidates[1])
  return writeBundle(archive, files, output)
}

async function readBundle(bundle) {
  bundle = await checkPath(bundle, 'directory')
  const manifestBytes = await bytesAt(resolve(bundle, 'manifest.json'))
  const manifest = decode(manifestBytes)
  assert.ok(manifest?.schemaVersion === 1 && Object.keys(manifest).length === 4 && Object.hasOwn(manifest, 'archive') && Array.isArray(manifest.homeImages) && manifest.homeImages.length > 0 && Array.isArray(manifest.files) &&
    manifest.files.length > 0 && manifest.files.length <= approvedFiles.length, 'Invalid curated bundle manifest.')
  assert.ok(manifest.archive?.name === archiveFile && /^[a-f0-9]{64}$/u.test(manifest.archive.sha256) && Number.isSafeInteger(manifest.archive.bytes) && manifest.archive.bytes > 0 &&
    Object.keys(manifest.archive).length === 3, 'Invalid bound archive checksum.')
  const members = manifest.files.map(part => part.name)
  assert.ok(members.includes(homeFile) && new Set(members).size === members.length &&
    members.every(name => approvedFiles.includes(name)), 'Unknown or duplicate curated bundle member.')
  const onDisk = await readdir(bundle)
  equalValue(onDisk.sort(), [...members, 'manifest.json'].sort(), 'The annex contains unexpected files.')
  const files = new Map()
  for (const part of manifest.files) {
    const bytes = await bytesAt(resolve(bundle, part.name))
    equalValue(record(part.name, bytes), part, 'A curated projection failed its checksum.')
    files.set(part.name, bytes)
  }
  return { manifest, manifestBytes, files }
}

async function rebind(archive, bundle, output) {
  await assertSeparateOutput(output, bundle)
  const { manifest, files } = await readBundle(bundle)
  if (archive.base) equalValue(manifest.archive, archive.base.digest, 'The incremental base differs from the bundle revision.')
  return writeBundle(archive, files, output, manifest.homeImages)
}

async function restore(archive, bundle, output) {
  await assertSeparateOutput(output, bundle)
  const { manifest, manifestBytes, files } = await readBundle(bundle)
  equalValue(manifest.archive, archive.digest, 'The archive is a different approved revision.')
  const contents = inspectAnnex(files, archive)
  equalValue(contents.images, manifest.homeImages, 'The homepage assets do not match the annex.')
  return publishDirectory(output, async stage => {
    const assembled = resolve(stage, 'archive')
    await mkdir(resolve(assembled, 'derivatives'), { recursive: true })
    await mkdir(resolve(stage, 'artwork'))
    await writeFile(resolve(assembled, archiveFile), archive.bytes, { flag: 'wx' })
    for (const [name, bytes] of files) {
      const directory = name === artFile ? resolve(stage, 'artwork') : assembled
      await writeFile(resolve(directory, name), bytes, { flag: 'wx' })
    }
    const entries = Object.entries(archive.bindings.media)
    for (let offset = 0; offset < entries.length; offset += 12) {
      // Drain the full batch on failure before cleaning the unpublished staging directory.
      const results = await Promise.allSettled(entries.slice(offset, offset + 12).map(async ([name, length]) => {
        const bytes = await derivativeBytes(archive, name, length)
        await writeFile(resolve(assembled, 'derivatives', name), bytes, { flag: 'wx' })
      }))
      const failure = results.find(result => result.status === 'rejected')
      if (failure) throw failure.reason
    }
    await writeFile(resolve(stage, 'manifest.json'), manifestBytes, { flag: 'wx' })
    return { ...contents, derivatives: entries.length }
  })
}

const [action, dir, other, output, option, baseDirectory, ...unexpected] = process.argv.slice(2)
const badOption = option !== undefined && (option !== '--base' || !baseDirectory)
if (!['pack', 'rebind', 'restore'].includes(action) || !dir || !other || !output || unexpected.length || badOption) {
  throw new Error('Usage: node ops/release/curated-public.mjs pack <archive-dir> <artwork-file> <new-bundle-dir>\n' +
    '       node ops/release/curated-public.mjs rebind <new-archive-dir> <verified-bundle-dir> <new-bundle-dir>\n' +
    '       node ops/release/curated-public.mjs restore <rebuilt-archive-dir> <bundle-dir> <new-runtime-dir>\n' +
    '       Add --base <rebuilt-predecessor-dir> when the new archive contains only incremental derivatives.')
}
const archive = await readArchive(dir)
await assertSeparateOutput(output, archive.directory)
if (baseDirectory) {
  archive.base = await readArchive(baseDirectory)
  await assertSeparateOutput(output, archive.base.directory)
}
const actions = { pack, rebind, restore }
const result = await actions[action](archive, other, output)
console.log(JSON.stringify({
  action, archiveSha256: archive.digest.sha256, homeImages: result.images.length,
  artworkPlacements: result.transcripts, alternatives: result.alternatives, derivatives: result.derivatives,
  baseArchiveSha256: archive.base?.digest.sha256,
}, null, 2))
