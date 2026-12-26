import assert from 'node:assert/strict'
import { test } from 'node:test'
import { authorBlockProjection } from './author-projection.ts'
import { authorizePhotoAfterScheduling, hasSectionPhoto } from './author-photo.ts'
import { staffLoginDestination, staffSignInPath } from './staff-routing.ts'
import { recordScope, protectContentOperation, staffScope } from './access.ts'
import { restoreHomeFields } from './staff-revisions.ts'
import { assertReleaseLinks, MissingDestination, releaseTargets } from './release-links.ts'
import { photoTarget } from '../components/staff/studio/model.ts'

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


test('staff returns preserve only known destinations, even when the pilot changes the default', () => {
  for (const target of ['/staff', '/staff/author?new=notice', '/staff?id=3', '/staff/invitations',
    '/staff/preview/3', '/staff/content/4', '/staff/schedule/1', '/staff/media/16?page=3', '/staff/site-links',
    '/staff/records?q=abc&status=draft']) {
    assert.equal(staffLoginDestination(target, true), target)
    assert.equal(new URL(staffSignInPath(target), origin).searchParams.get('next'), target)
  }
  for (const target of [undefined, [], '//remote.invalid', '/staff/../admin', '/staff/%2f', '/staff/author/upload',
    '/staff/sign-in', '/staff/content/1/frame', '/staff/maintenance/pilot', 'https://remote.invalid/staff']) {
    assert.equal(staffLoginDestination(target, false), '/staff')
    assert.equal(staffLoginDestination(target, true), '/staff/family')
  }
  assert.equal(staffLoginDestination('/staff?url=evil&id=7', true), '/staff?id=7')
  assert.equal(staffLoginDestination('/staff/family', false), '/staff')
  assert.equal(staffLoginDestination('/staff/family', true), '/staff/family')
})

test('non-owners cannot bypass the workflow or restore a whole homepage through a raw CMS operation', () => {
  for (const role of ['contributor', 'publisher']) {
    const user = { active: true, role, collection: 'school-staff', id: 1 }
    assert.equal(recordScope(staffScope(user), 'id'), false)
    const req = { user: { ...user, assignedRecords: [3] }, context: {} }
    assert.deepEqual(recordScope(staffScope(req.user), 'id'), { id: { in: ['3'] } })
    for (const operation of ['create', 'update', 'restoreVersion', 'delete']) {
      assert.throws(() => protectContentOperation({ operation, req, args: { draft: true }, overrideAccess: false }), { status: 403 })
    }
    req.context.schoolEditorialAction = 'save'
    const args = { draft: true, data: { _status: 'draft' } }
    assert.equal(protectContentOperation({ operation: 'update', req, args, overrideAccess: false }), args)
    assert.throws(() => protectContentOperation({ operation: 'restoreVersion', req, args, overrideAccess: false }), { status: 403 })
  }
})

test('publisher restores notices without changing current school identity, navigation, or activity', () => {
  const current = { banner: 4, schoolName: { ms: 'Now' }, shortcuts: [{ href: '/kalendar' }], activity: { photos: [7] } }
  const past = { banner: 9, schoolName: { ms: 'Before' }, shortcuts: [], notices: [{ href: '/berita' }] }
  assert.deepEqual(restoreHomeFields(current, past, 'publisher'), { ...current, notices: past.notices, hideMountedNotices: false })
  assert.deepEqual(restoreHomeFields(current, past, 'owner'), past)
})

test('release targets must exist and a withdrawal overrides a built-in fallback', async () => {
  const req = { transactionID: 1, payload: {
    db: { sessions: { 1: { db: { execute: async () => {} } } } },
    find: async options => {
      assert.equal(options.req, req)
      if (options.collection === 'school-public-withdrawals') {
        return { docs: options.where.pathname.in.includes('/berita') ? [{ pathname: '/berita' }] : [] }
      }
      assert.equal(options.draft, false)
      assert.deepEqual(options.where.and[1], { _status: { equals: 'published' } })
      return { docs: [{ pathname: '/known' }] }
    },
  } }
  const home = href => ({ kind: 'home', home: { notices: [{ href }] } })
  await assertReleaseLinks(req, home('/known/'))
  await assertReleaseLinks(req, home('/kalendar'))
  await assert.rejects(assertReleaseLinks(req, home('/berita')), MissingDestination)
  assert.throws(() => releaseTargets(home('/staff')), MissingDestination)
  assert.throws(() => releaseTargets({ sections: [{ layout: 'button', destination: '//other.invalid' }] }), MissingDestination)
  assert.deepEqual([...releaseTargets({ customNavigation: true, navigation: [{ children: [{ href: '/known/' }] }] })], ['/known'])
  assert.deepEqual([...releaseTargets({ sections: [{ layout: 'button', destination: '/known?lang=ta' }] })], ['/known'])
})

test('a delayed upload resolves by stable key after move, removal, undo, and retry', () => {
  const first = { key: 'a', photos: [] }, second = { key: 'b', photos: [{ id: 1 }] }
  const photo = { id: 2, alt: 'sample' }
  assert.equal(photoTarget([second, first], 'a', photo), first)
  assert.equal(photoTarget([second], 'a', photo), 'removed')
  const restored = structuredClone(first)
  assert.equal(photoTarget([restored, second], 'a', photo), restored)
  restored.photos.push(photo)
  assert.equal(photoTarget([restored, second], 'a', photo), 'duplicate')
  assert.deepEqual(second.photos, [{ id: 1 }])
})
