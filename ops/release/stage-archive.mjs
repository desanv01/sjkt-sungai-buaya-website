import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { verifyMount } from './production-preflight.mjs'
import { archiveConnection, imageKey, projectionKey, readProjection } from '../../web/src/lib/public/archive-store.ts'

const require = createRequire(new URL('../../web/package.json', import.meta.url))
const { PutObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3')
const env = process.env
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const root = env.SCHOOL_PUBLISHED_ARCHIVE_DIR
assert(root && env.SCHOOL_PUBLISHED_ARTWORK_FILE, 'Specify the reviewed archive and approved artwork paths.')
const publications = [
  ['archive', 'PUBLISHED_SITE', resolve(root, 'published-site.json')],
  ['home', 'PUBLISHED_HOME', resolve(root, 'published-home.json')],
  ['artwork', 'BOUND_PUBLIC_PROJECTION', env.SCHOOL_PUBLISHED_ARTWORK_FILE],
]
const manifests = await Promise.all(publications.map(async ([name, setting, path]) => {
  const data = await readFile(path)
  assert(data.length > 0 && data.length <= 32 * 1024 * 1024)
  const digest = sha(data)
  return { name, data, key: projectionKey(name, digest), setting: 'SCHOOL_ARCHIVE_' + setting + '_SHA256', digest }
}))
const approved = await verifyMount(env)
const approvedManifest = await readFile(resolve(root, '..', 'manifest.json'))
assert.equal(sha(approvedManifest), approved.annexSha256)
const transcript = JSON.parse(approvedManifest).files.find(item => item.name === 'bound-public-projection.json')
assert.deepEqual(manifests.map(m => m.digest), [approved.archiveSha256, approved.homepageSha256, transcript?.sha256],
  'One or more release files differ from the verified annex.')
const archive = JSON.parse(manifests[0].data)
assert(archive.version === 1 && Array.isArray(archive.pages) && archive.pages.length && archive.media)
assert.equal(JSON.parse(manifests[1].data).version, 1)
assert.equal(JSON.parse(manifests[2].data).schemaVersion, 1)
const entries = Object.entries(archive.media)
const settings = Object.fromEntries(manifests.map(x => [x.setting, x.digest]))
let saved = 0, checked = 0
const apply = process.argv[2] === '--upload'
assert(apply || !process.argv[2], 'Use no argument to validate, or --upload for a private release bucket.')
if (apply) {
  assert.equal(env.SCHOOL_ARCHIVE_CONFIRM_BUCKET, env.SCHOOL_ARCHIVE_BUCKET, 'Confirm the destination bucket.')
  assert(env.SCHOOL_ARCHIVE_BUCKET && env.SCHOOL_ARCHIVE_STORAGE === 's3')
}
const target = apply ? archiveConnection() : null
async function store(key, data, type, canary = false) {
  if (!target) return
  const { client, bucket: Bucket } = target
  const ref = { Bucket, Key: key }
  try {
    await client.send(new PutObjectCommand({ ...ref, Body: data, ContentType: type, IfNoneMatch: '*', CacheControl: 'private, no-store' }))
    if (!canary) saved++
  } catch (e) {
    if (e.$metadata?.httpStatusCode !== 412) throw e
  }
  const result = await client.send(new GetObjectCommand(ref))
  assert.equal(result.ContentLength, data.length)
  assert.equal(result.ContentType, type)
  assert.equal(sha(await result.Body.transformToByteArray()), sha(data), 'Stored object differs from approved bytes.')
  if (!canary) checked++
}
try {
  if (target) {
    const { bucket } = target
    const endpoint = new URL(env.SCHOOL_ARCHIVE_ENDPOINT)
    assert.equal(endpoint.pathname, '/', 'Use a bucket endpoint without a path suffix.')
    if (endpoint.hostname !== '127.0.0.1') {
      assert.equal(env.SCHOOL_PRIVATE_POLICY_REVIEWED_BUCKET, bucket,
        'Review blocked public access, bucket policies and alternate public hostnames before remote staging.')
    }
    async function denied(suffix) {
      const url = new URL('/' + encodeURIComponent(bucket) + suffix, endpoint)
      const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10000) })
      await res.body?.cancel()
      assert([401, 403].includes(res.status), 'Anonymous access must be denied before upload.')
    }
    await denied('?list-type=2')
    const probe = Buffer.from('{"test":"school-private-archive-v1"}')
    const digest = sha(probe)
    const square = await require('sharp')({ create: { width: 1, height: 1, channels: 3, background: '#142443' } }).webp().toBuffer()
    const image = imageKey(sha(square) + '.webp')
    for (const key of [image, ...manifests.map(m => projectionKey(m.name, digest))]) {
      if (key === image) await store(key, square, 'image/webp', true)
      else await store(key, probe, 'application/json', true)
      await denied('/' + key)
    }
  }
  let index = 0
  async function worker() {
    while (index < entries.length) {
      const [file, length] = entries[index++]
      const key = imageKey(file)
      assert(Number.isSafeInteger(length) && length > 0 && length <= 12 * 1024 * 1024)
      const data = await readFile(resolve(root, 'derivatives', file))
      assert.equal(data.length, length)
      assert.equal(sha(data) + '.webp', file)
      await store(key, data, 'image/webp')
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker))
  if (apply) {
    assert.equal(checked, entries.length)
    Object.assign(env, settings)
    for (const m of manifests) {
      await store(m.key, m.data, 'application/json')
      assert.equal(await readProjection(m.name), m.data.toString('utf8'))
    }
  }
  console.log(JSON.stringify({ apply, pages: archive.pages.length, derivatives: entries.length, saved, checked, settings }, null, 2))
} finally {
  target?.client.destroy()
}
