import assert from 'node:assert/strict'
import { test } from 'node:test'
import { editableRows, mergePage, pageFingerprint, readPages } from './archive-model.mjs'
import { activityPath, bodyEdit, bodyKey, fixtureIntake, photoKey } from './fixtures.mjs'
import { verifyIntake } from './intake.mjs'

test('validates a complete, matching receipt before importing any pages', () => {
  const { raw, receipt } = fixtureIntake()
  assert.equal(verifyIntake(raw, receipt).pages.length, 3)
  assert.throws(() => verifyIntake(raw, { ...receipt, projectionSha256: 'wrong' }), /different runs/u)
  assert.throws(() => verifyIntake(raw, { ...receipt, verifiedImageReferences: 0 }), /Unverified/u)
  assert.throws(() => verifyIntake(raw, { ...receipt, missingImagePlacements: ['missing'] }), /unresolved/u)
  assert.throws(() => verifyIntake(raw, { ...receipt, counts: { pages: 2 } }), /page count/u)
})

test('preserves ordered source strings and validates page hierarchy and photo eligibility', () => {
  const { projection } = fixtureIntake()
  const pages = readPages({ ...projection, pages: projection.pages.toReversed() })
  assert.equal(pages[0].pathname, '/')
  const event = pages.find(({ pathname }) => pathname === activityPath)
  const gallery = event.sections[0].items.find(({ kind }) => kind === 'gallery')
  assert.deepEqual(gallery.slides.map(({ position, caption }) => [position, caption]), [[1, 'Gambar pertama'], [2, undefined]])
  assert.ok(editableRows(event).some(({ value }) => value === 'பயிற்சி'))
  assert.equal(pageFingerprint(event), pageFingerprint(JSON.parse(JSON.stringify(event))))
  assert.throws(() => readPages({ ...projection, media: {} }), /allowlist/u)
  assert.throws(() => readPages({ ...projection, pages: [...projection.pages, event] }), /Duplicate school pathname/u)
  const cyclic = structuredClone(projection)
  cyclic.pages[1].parentPathname = cyclic.pages[2].pathname
  cyclic.pages[2].parentPathname = cyclic.pages[1].pathname
  assert.throws(() => readPages(cyclic), /Cyclic/u)
})

test('keeps teacher edits when different source rows advance and flags edited removals', () => {
  const { projection } = fixtureIntake()
  const page = readPages(projection).find(({ pathname }) => pathname === activityPath)
  const rows = editableRows(page)
  rows.find(({ sourceKey }) => sourceKey === bodyKey).value = bodyEdit
  rows.find(({ sourceKey }) => sourceKey === photoKey).value = 'Kapsyen guru'
  const current = { archiveSource: { page }, archiveEdits: rows }
  const updated = structuredClone(page)
  updated.sections[0].items[0].text = 'Tajuk sumber seterusnya'
  const merged = mergePage(current, updated)
  assert.deepEqual(merged.conflicts, [])
  assert.equal(merged.archiveEdits.find(({ sourceKey }) => sourceKey === bodyKey).value, bodyEdit)
  assert.equal(merged.archiveEdits.find(({ sourceKey }) => sourceKey === photoKey).value, 'Kapsyen guru')
  assert.deepEqual(merged.archiveEdits.map(({ id }) => id), rows.map(({ id }) => id))
  updated.sections[0].items[2].slides.shift()
  assert.deepEqual(mergePage(current, updated).conflicts, [{ kind: 'edited-row-removed', key: photoKey }])
})
