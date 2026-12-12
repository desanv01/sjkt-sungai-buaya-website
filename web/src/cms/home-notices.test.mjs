import assert from 'node:assert/strict'
import test from 'node:test'
import { SchoolContent } from './content.ts'
import { projectHomeDraft, projectHomeFields } from './home-preview.ts'
import { publicSample } from '../lib/public/content.ts'

const imported = { kind: 'home', pathname: '/', archiveSourceId: 'fixture:home' }
const mounted = { ...publicSample, notices: [
  { id: 'one', title: { ms: 'Pertama' }, year: 2026 },
  { id: 'two', title: { ms: 'Kedua' }, year: 2026 },
] }
const user = { id: 1, collection: 'school-staff', active: true, role: 'publisher' }

async function checkBoth(doc, expected) {
  const preview = await projectHomeDraft({}, user, doc, 'ms', mounted)
  const release = projectHomeFields(doc, 'ms', undefined, mounted)
  assert.deepEqual(preview.notices, release.notices)
  assert.deepEqual(preview.notices.map(row => row.title.ms), expected)
}

test('only an untouched imported empty list inherits the mount in preview and release', async () => {
  await checkBoth({ ...imported, home: { notices: [] } }, ['Pertama', 'Kedua'])
  await checkBoth({ ...imported, home: { notices: [], hideMountedNotices: true } }, [])
  await checkBoth({ ...imported, archiveSourceId: null, home: { notices: [] } }, [])
})

test('one row, a full replacement and invalid saved rows never append mounted notices', async () => {
  const one = { title: { ms: 'A' }, year: 2026 }
  const two = { title: { ms: 'B' }, date: '2026-01-02' }
  await checkBoth({ ...imported, home: { notices: [one] } }, ['A'])
  await checkBoth({ ...imported, home: { notices: [two, one], hideMountedNotices: true } }, ['B', 'A'])
  await checkBoth({ ...imported, home: { notices: [{}] } }, [])
})

test('removing the last saved notice hides defaults until explicitly re-enabled', async () => {
  const originalDoc = { ...imported, home: { notices: mounted.notices } }
  const data = { _status: 'draft', home: { notices: [], hideMountedNotices: false } }
  for (const hook of SchoolContent.hooks.beforeChange) {
    await hook({ data, operation: 'update', originalDoc, req: { context: {}, user } })
  }
  assert.equal(data.home.hideMountedNotices, true)
  await checkBoth({ ...imported, ...data }, [])
  await checkBoth({ ...imported, home: { ...data.home, hideMountedNotices: false } }, ['Pertama', 'Kedua'])
})
