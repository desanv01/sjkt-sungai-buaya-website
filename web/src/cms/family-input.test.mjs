import assert from 'node:assert/strict'
import test from 'node:test'
import { boardFiles, filePrefix, originalBoard, words } from '../domain/family.ts'
import { EditionError, validateBoard } from './family-input.ts'

const key = n => 'a31cd26c-ca2b-4c07-83e3-' + String(n).padStart(12, '0')
const image = filePrefix + key(1) + '.webp'
const mobile = filePrefix + key(2) + '.webp'
const document = filePrefix + key(3) + '.pdf'
const text = { ms: 'Hari sekolah', en: 'School day', ta: 'பள்ளி நாள்' }
const photo = { id: key(4), src: image, alt: text }
const banner = { ...photo, id: key(5), mobile, href: '/galeri' }
const story = {
  id: key(6), category: 'news', date: '2028-02-29', until: '2028-03-03',
  title: text, body: text, photos: [photo], pdf: document,
}
const withStory = changes => ({ ...originalBoard, stories: [{ ...story, ...changes }] })
const withSlide = changes => ({ ...originalBoard, slides: [{ ...banner, ...changes }] })
const rejects = (board, complete = false) => assert.throws(
  () => validateBoard(board, complete), error => error instanceof EditionError && error.status === 400,
)

test('review preserves original artwork, translated text, photo order and reused media', () => {
  assert.deepEqual(validateBoard(originalBoard, true), originalBoard)
  assert.equal(boardFiles(originalBoard).size, 0)
  const board = {
    ...withStory({ photos: [{ ...photo, id: key(8), src: mobile }, photo] }),
    slides: [banner, ...originalBoard.slides],
  }
  const approved = validateBoard({ ...board, status: 'published', role: 'owner' }, true)
  assert.deepEqual(approved, board)
  assert.deepEqual(boardFiles(approved), new Set([image, mobile, document]))
  assert.equal(words(approved.stories[0].body, 'ta'), text.ta)
  assert.equal(words({ ...text, ta: '' }, 'ta'), text.ms)
})

test('draft-only incomplete fields must be fixed before submission', () => {
  const empty = { ...text, ms: '  ' }
  for (const draft of [
    withSlide({ src: '' }), withSlide({ alt: empty }),
    withStory({ title: empty }), withStory({ body: empty }), withStory({ date: '' }),
    withStory({ until: '2028-02-28' }), withStory({ category: 'gallery', photos: [] }),
  ]) {
    assert.deepEqual(validateBoard(draft), draft)
    rejects(draft, true)
  }
})

test('placement keys are unique across slides, stories and nested photos', () => {
  rejects(withStory({ id: 'welcome' }))
  rejects(withStory({ id: photo.id }))
  rejects(withStory({ photos: [photo, photo] }))
  rejects({ ...withStory({ id: banner.id }), slides: [banner] })
  rejects({ ...originalBoard, slides: [...originalBoard.slides, ...originalBoard.slides] })
})

test('only edition paths with the correct media type enter the board', () => {
  for (const src of ['https://example.org/test.webp', image + '?v=1', document, 'original', '']) {
    rejects(withStory({ photos: [{ ...photo, src }] }))
  }
  rejects(withStory({ pdf: image }))
  rejects(withSlide({ src: document }))
  rejects(withSlide({ mobile: 'original' }))
})

test('review accepts school paths and HTTPS links and rejects invalid destinations', () => {
  for (const href of ['https://example.org/test', '/galeri', '']) {
    assert.equal(validateBoard(withSlide({ href }), true).slides[0].href, href)
  }
  for (const href of ['http://example.org', '//example.org', 'https://example.org/a b', '/a\nb']) {
    rejects(withSlide({ href }), true)
  }
})

test('invalid dates, missing translations, incorrect types and oversized drafts fail cleanly', () => {
  for (const board of [
    null, [], { ...originalBoard, slides: [] }, withStory({ date: '2027-02-29' }),
    withStory({ category: 'other' }), withStory({ title: { ms: 'Hari' } }),
    withStory({ body: { ...text, ta: 'அ'.repeat(10001) } }),
    withStory({ title: { ...text, en: 'a\0b' } }),
    withSlide({ alt: { ...text, ms: 'A'.repeat(301) } }),
    { ...originalBoard, motion: 'spin' },
  ]) rejects(board)
  for (const seconds of [2, 16, '7', NaN, Infinity]) rejects({ ...originalBoard, seconds })
  for (const seconds of [3, 15]) assert.equal(validateBoard({ ...originalBoard, seconds }, true).seconds, seconds)
})
