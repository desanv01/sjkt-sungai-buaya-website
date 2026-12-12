import assert from 'node:assert/strict'
import { test } from 'node:test'
import { authorBlockProjection } from './author-projection.ts'
import { authorizePhotoAfterScheduling, hasSectionPhoto } from './author-photo.ts'

const origin = 'https://example.invalid'
const image = (id, record, filename, mimeType = 'image/webp') => ({
  id, record, filename, mimeType, alt: 'Imej ujian',
  width: 640, height: 480, url: '/api/private-media/file/' + filename,
})

test('authoring projections retain placement order and record-bound image access', async () => {
  const documents = [
    image(11, 5, 'fixture.webp'), image(12, 6, 'other.webp'),
    image(13, 5, 'fixture.pdf', 'application/pdf'), image(14, 5, 'legacy.jpg', 'image/jpeg'),
  ]
  const options = []
  const payload = {
    config: { serverURL: origin },
    find: async (filter) => { options.push(filter); return { docs: documents } },
  }
  const req = { user: { id: 9 } }
  const record = { id: 5, sections: [{ text: { ms: 'Aktiviti contoh' }, photos: [14, 12, 13, 11] }] }
  const draft = await authorBlockProjection(payload, [record], 'draft', req)
  const released = await authorBlockProjection(payload, [record], 'published', req)

  assert.deepEqual(draft(record)[0].photos.map(({ src }) => src), [
    '/api/private-media/file/legacy.jpg', '/api/private-media/file/fixture.webp',
  ])
  assert.deepEqual(released(record)[0].photos.map(({ src }) => src), [
    '/school-media/authored/14', '/school-media/authored/11',
  ])
  assert.equal(options[0].overrideAccess, false)
  assert.equal(options[0].req, req)
  assert.equal(options[1].overrideAccess, true)
  assert.equal(hasSectionPhoto(record, 11), true)
  assert.equal(hasSectionPhoto({ sections: [{ text: { ms: ' ' }, photos: [11] }] }, 11), false)
})

test('the first direct photo read after expiry settles the withdrawal before authorizing storage', async () => {
  let lookup = 0
  let published = true
  const findPublishedPhoto = async () => {
    lookup++
    return published ? { id: 42 } : undefined
  }

  assert.deepEqual(await authorizePhotoAfterScheduling(async () => {}, findPublishedPhoto), { id: 42 })
  assert.equal(await authorizePhotoAfterScheduling(async () => { published = false }, findPublishedPhoto), undefined)
  assert.equal(lookup, 2)

  published = true
  const failed = async () => { throw new Error('Synthetic scheduler failure') }
  assert.equal(await authorizePhotoAfterScheduling(failed, findPublishedPhoto), undefined)
  assert.equal(lookup, 2, 'a failed scheduler must not query or authorize a stale release')
})
