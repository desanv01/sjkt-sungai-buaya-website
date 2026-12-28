import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { readSchoolPublicRoutes, readSchoolPublicSnapshot } from '../../../web/src/cms/published.ts'
import { saveTeacherDraft } from '../../../web/src/cms/author-draft.ts'
import { publicSample } from '../../../web/src/lib/public/content.ts'
import { migrations } from '../../../web/src/migrations/index.ts'
import { openCms } from './cms-runtime.mjs'
import { importPages } from './import-pages.mjs'
import { verifyIntake } from './intake.mjs'
import { activityPath, bodyEdit, bodyKey, captionEdit, fixtureIntake, photoKey, siblingPath } from './fixtures.mjs'

const database = new URL(process.env.DATABASE_URL)
assert.equal(database.hostname, '127.0.0.1', 'Use loopback fixtures')
assert.match(database.pathname, /^\/school_import_fixture_[a-f0-9]{12}$/u, 'Use a new fixture database')
assert.equal(new URL(process.env.S3_ENDPOINT).hostname, '127.0.0.1')
assert.equal(process.env.S3_BUCKET, database.pathname.slice(1).replaceAll('_', '-'))
assert.equal(process.env.SCHOOL_CMS_SCHEMA_PUSH, 'false', 'Apply reviewed migrations without schema push')
const { raw, receipt } = fixtureIntake()
const { pages, inventorySha256 } = verifyIntake(raw, receipt)
const { payload, config, createLocalReq, handleEndpoints, storeFor } = await openCms()
const options = { inventorySha256 }
const password = randomBytes(24).toString('hex')
const origin = process.env.SCHOOL_CMS_ORIGIN
const content = 'school-content'
const staff = 'school-staff'

async function request(path, { token, method = 'GET', data } = {}) {
  const url = new URL(path, origin)
  url.searchParams.set('depth', '0')
  const headers = new Headers({ Origin: origin })
  if (token) headers.set('Cookie', 'vasu-school-token=' + token)
  if (data) headers.set('Content-Type', 'application/json')
  return handleEndpoints({
    config, path: url.pathname,
    request: new Request(url, { headers, method, body: data && JSON.stringify(data) }),
  })
}

async function ok(response, label) {
  const data = await response.json()
  assert.ok(response.ok, label + ' returned HTTP ' + response.status + ' ' + (data.errors?.[0]?.message ?? ''))
  return data
}

const routes = () => readSchoolPublicRoutes(payload, 'ms')

try {
  await payload.db.migrate({ migrations })
  assert.equal((await payload.count({ collection: content })).totalDocs, 0, 'Start with an empty test database')
  const owner = await payload.create({
    collection: staff, data: { email: 'fixture-owner@example.invalid', password, role: 'owner' },
  })
  const ownerUser = { ...owner, collection: staff }
  // A deleted release leaves a withdrawal record. Keep the activity routes pristine for the rollback test.
  const homeOnly = pages.filter(({ pathname }) => pathname === '/')
  const initialStore = await storeFor(owner.id)
  const mounted = {
    ...publicSample,
    activity: { ...publicSample.activity, photos: [{ src: '/fixtures/mounted-photo.jpg', width: 8, height: 8, alt: 'Fixture' }] },
  }
  const noMountedPhotos = { ...mounted, activity: { ...mounted.activity, photos: [] } }
  async function publishedHome(baseline) {
    const { routes } = await readSchoolPublicSnapshot(payload, 'ms', baseline)
    const route = routes.get('/')
    assert.equal(route?.state, 'published')
    return route.home
  }

  for (const initialPublish of [true, false]) {
    const settings = { ...options, initialPublish }
    const imported = await importPages(initialStore, homeOnly, settings)
    assert.deepEqual(imported, { created: 1, staged: 0, unchanged: 0, conflicts: [], processed: 1 })
    const records = await initialStore.listImported()
    const importedHome = records.find(({ pathname }) => pathname === '/')
    const updateHome = (data, draft = false) => payload.update({
      collection: content, id: importedHome.id, depth: 0, user: ownerUser, overrideAccess: false, draft, data,
    })

    if (!initialPublish) {
      const untouched = await payload.findByID({ collection: content, id: importedHome.id, depth: 0, draft: true })
      const mounting = await readSchoolPublicSnapshot(payload, 'ms', mounted)
      assert.notEqual(mounting.routes.get('/')?.state, 'published')
      await updateHome({ home: untouched.home, _status: 'published' })
    }

    assert.deepEqual((await publishedHome(mounted)).activity.photos, mounted.activity.photos)
    assert.deepEqual((await publishedHome(noMountedPhotos)).activity.photos, [])
    assert.deepEqual((await publishedHome(mounted)).notices, mounted.notices)
    const custom = { title: { ms: 'Synthetic notice' }, year: 2026 }
    await updateHome({ home: { notices: [custom] }, _status: 'published' })
    assert.deepEqual((await publishedHome(mounted)).notices.map(row => row.title.ms), [custom.title.ms])
    await updateHome({ home: { notices: [], hideMountedNotices: false }, _status: 'published' })
    assert.deepEqual((await publishedHome(mounted)).notices, [])
    await updateHome({ home: { hideMountedNotices: false }, _status: 'published' })
    assert.deepEqual((await publishedHome(mounted)).notices, mounted.notices)
    await updateHome({ home: { greeting: { ms: 'Ucapan guru' }, activity: { photos: [], hideMountedPhotos: true } },
      _status: 'draft' }, true)
    assert.deepEqual((await publishedHome(mounted)).activity.photos, mounted.activity.photos)
    const cleared = await payload.findByID({ collection: content, id: importedHome.id, depth: 0, draft: true })
    await updateHome({ home: cleared.home, _status: 'published' })
    assert.deepEqual(await importPages(initialStore, homeOnly, settings),
      { created: 0, staged: 0, unchanged: 1, conflicts: [], processed: 1 })
    const published = await publishedHome(mounted)
    assert.deepEqual(published.activity.photos, [])
    assert.equal(published.greeting.ms, 'Ucapan guru')
    await updateHome({ home: { activity: { hideMountedPhotos: false } }, _status: 'published' })
    assert.deepEqual((await publishedHome(mounted)).activity.photos, mounted.activity.photos)

    if (initialPublish) {
      const sharp = createRequire(new URL('../../../web/package.json', import.meta.url))('sharp')
      const data = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#337799' } }).png().toBuffer()
      const photo = await payload.create({
        collection: 'private-media', user: ownerUser, overrideAccess: false,
        data: { record: importedHome.id, alt: 'Gambar latihan' },
        file: { data, name: 'home-fixture.png', mimetype: 'image/png', size: data.length },
      })
      await updateHome({ home: { activity: { photos: [photo.id] } }, _status: 'published' })
      assert.deepEqual((await publishedHome(mounted)).activity.photos, [{
        src: '/school-media/authored/' + photo.id, width: 8, height: 8, alt: 'Gambar latihan',
      }], 'Publishing an explicit, record-owned choice supersedes the inherited photos')
      const removed = await updateHome({ home: { activity: { photos: [] } }, _status: 'published' })
      assert.equal(removed.home.activity.hideMountedPhotos, true)
      await payload.delete({ collection: 'private-media', id: photo.id, user: ownerUser, overrideAccess: false })
      assert.deepEqual((await publishedHome(mounted)).activity.photos, [])
    }

    for (const { id } of records) {
      await payload.delete({ collection: content, id, user: ownerUser, overrideAccess: false })
    }
  }
  const home = await payload.create({
    collection: content, user: ownerUser, overrideAccess: false, depth: 0,
    data: { kind: 'home', pathname: '/', name: 'Curated fixture', title: { ms: 'Laman pilihan' },
      home: { greeting: { ms: 'Ucapan yang telah diterbitkan' } }, _status: 'published' },
  })
  const teacher = await payload.create({
    collection: staff, data: { email: 'fixture-teacher@example.invalid', password, role: 'contributor',
      assignedRecords: [home.id] },
  })
  await payload.update({
    collection: content, user: ownerUser, overrideAccess: false, id: home.id, draft: true,
    data: { home: { greeting: { ms: 'Ucapan untuk semakan' } }, _status: 'draft' },
  })
  const priorHome = (await routes()).get('/')
  assert.equal(priorHome?.state, 'published')
  assert.equal(priorHome.home.greeting.ms, 'Ucapan yang telah diterbitkan')

  const store = await storeFor(owner.id)
  const interrupted = new Error('fixture interruption before commit')
  const failing = {
    ...store,
    withPage: (page, apply) => store.withPage(page, async (transaction) => {
      const result = await apply(transaction)
      if (page.pathname === activityPath) {
        assert.equal(result.action, 'created')
        throw interrupted
      }
      return result
    }),
  }
  await assert.rejects(() => importPages(failing, pages, options), (error) => error === interrupted)
  assert.equal((await payload.count({ collection: content })).totalDocs, 1)
  assert.equal((await store.listImported()).length, 1)

  const resume = await importPages(store, pages, options)
  assert.deepEqual(resume, { created: 2, staged: 0, unchanged: 1, conflicts: [], processed: 3 })
  const repeat = await importPages(store, pages, options)
  assert.deepEqual(repeat, { created: 0, staged: 0, unchanged: 3, conflicts: [], processed: 3 })
  assert.equal((await payload.count({ collection: content })).totalDocs, 3)
  const { docs: [adopted] } = await payload.find({
    collection: content, draft: true, depth: 0, where: { id: { equals: home.id } },
    user: { ...teacher, collection: staff }, overrideAccess: false,
  })
  assert.equal(adopted.id, home.id)
  assert.equal(adopted.author, owner.id)
  assert.equal(adopted.archiveSourceId, pages[0].id)
  assert.equal(adopted.home.greeting.ms, 'Ucapan untuk semakan')
  assert.deepEqual((await routes()).get('/'), priorHome)
  assert.equal((await routes()).has(activityPath), false)

  const { id } = (await store.listImported()).find(({ pathname }) => pathname === activityPath)
  const recordPath = '/api/' + content + '/' + id
  await payload.update({
    collection: staff, id: teacher.id, user: ownerUser, overrideAccess: false,
    data: { assignedRecords: [home.id, id] },
  })
  const publisher = await payload.create({
    collection: staff, data: { email: 'fixture-publisher@example.invalid', password, role: 'publisher',
      assignedRecords: [id] },
  })
  const login = async (email) => {
    const response = await request('/api/' + staff + '/login', {
      method: 'POST', data: { email, password },
    })
    const body = await ok(response, 'Login')
    assert.equal(Object.hasOwn(body, 'token'), false)
    const cookie = response.headers.getSetCookie().find((value) => value.startsWith('vasu-school-token=')) ?? ''
    const token = /^vasu-school-token=([^;]+)/u.exec(cookie)?.[1]
    assert.ok(token, 'Expected the native session cookie.')
    assert.ok(/;\s*HttpOnly(?:=true)?(?:;|$)/iu.test(cookie))
    return token
  }
  const teacherToken = await login(teacher.email)
  const publisherToken = await login(publisher.email)
  const requireWeb = createRequire(new URL('../../../web/package.json', import.meta.url))
  const sharp = requireWeb('sharp')
  const photos = []
  for (const [index, background] of ['#337799', '#884422'].entries()) {
    const data = await sharp({ create: { width: 8, height: 8, channels: 3, background } }).png().toBuffer()
    photos.push(await payload.create({
      collection: 'private-media', user: ownerUser, overrideAccess: false,
      data: { record: id, alt: 'Gambar latihan ' + (index + 1) },
      file: { data, name: 'fixture-' + index + '.png', mimetype: 'image/png', size: data.length },
    }))
  }

  // The staff editor authenticates the session and saves only through the
  // revision-checked workflow. A raw collection write must still be forbidden.
  const initialSections = [
    { text: { ms: 'Perenggan galeri guru' }, photos: photos.map(({ id }) => id) },
    { text: { ms: 'Catatan penerangan guru' }, photos: [] },
  ]
  const rawWrite = await request(recordPath + '?draft=true', {
    method: 'PATCH', token: teacherToken, data: { _status: 'draft', sections: initialSections },
  })
  assert.equal(rawWrite.status, 403, 'A teacher cannot bypass the editor through a raw draft write')
  const readDraft = async () => ok(await request(recordPath + '?draft=true', { token: teacherToken }), 'Read assigned draft')
  const initial = await readDraft()
  const { revisionId } = await ok(await request(recordPath + '/workflow', { token: teacherToken }), 'Read assigned revision')
  async function saveSections(expectedRevision, sections, archiveEdits) {
    const headers = new Headers({ Cookie: 'vasu-school-token=' + teacherToken, Origin: origin })
    const { user } = await payload.auth({ headers })
    assert.equal(user?.id, teacher.id)
    assert.equal(user.role, 'contributor')
    const req = await createLocalReq({ user }, payload)
    return saveTeacherDraft(req, id, {
      expectedRevision, name: initial.name, title: initial.title, date: initial.date ?? '',
      sections, archiveEdits,
    })
  }
  const native = await saveSections(revisionId, initialSections)
  assert.equal(native.status, 'draft')
  const before = await readDraft()
  const reordered = before.sections.toReversed().map(({ id, text, photos }) => ({
    id, text, photos: photos.toReversed(),
  }))
  const edits = before.archiveEdits.map(({ sourceKey, value }) =>
    sourceKey === bodyKey ? bodyEdit : sourceKey === photoKey ? captionEdit : value ?? '')
  await assert.rejects(saveSections(native.revisionId, reordered, edits.slice(1)), { status: 400 })
  await assert.rejects(saveSections(revisionId, reordered, edits), { status: 409 })
  const result = await saveSections(native.revisionId, reordered, edits)
  assert.equal(result.status, 'draft')
  const saved = await readDraft()
  assert.deepEqual(saved.archiveEdits.map(({ id }) => id), before.archiveEdits.map(({ id }) => id))
  assert.deepEqual(saved.sections.map(({ id }) => id), reordered.map(({ id }) => id))
  assert.equal((await routes()).has(activityPath), false)

  async function command(action, token, extra = {}) {
    const endpoint = recordPath + '/workflow'
    const { revisionId } = await ok(await request(endpoint, { token }), 'Read revision')
    return request(endpoint, { method: 'POST', token, data: { action, expectedRevision: revisionId, ...extra } })
  }
  await ok(await command('request-review', teacherToken), 'Request review')
  assert.equal((await command('publish', teacherToken)).status, 403)
  await ok(await command('publish', publisherToken), 'Publish saved editorial changes')
  const published = (await routes()).get(activityPath)
  assert.equal(published.state, 'published')
  const blocks = published.archive.sections[0].items
  assert.equal(blocks[1].text, bodyEdit)
  assert.deepEqual(blocks[2].slides.map(({ id, position, caption }) => [id, position, caption]),
    [['fixture:photo:first', 1, captionEdit], ['fixture:photo:second', 2, '']])

  const safe = structuredClone(pages)
  safe.find(({ pathname }) => pathname === activityPath).sections[0].items[0].text = 'Tajuk sumber disemak'
  const refreshed = await importPages(store, safe, options)
  assert.equal(refreshed.staged, 1)
  assert.deepEqual(refreshed.conflicts, [])
  const teacherDraft = await ok(await request(recordPath + '?draft=true', { token: teacherToken }),
    'Read a teacher draft after an unrelated source update')
  assert.deepEqual(teacherDraft.sections.map(({ id, text, photos }) => ({ id, text, photos })),
    saved.sections.map(({ id, text, photos }) => ({ id, text, photos })))
  assert.deepEqual(teacherDraft.sections[1].photos, photos.map(({ id }) => id).toReversed())
  assert.equal(teacherDraft.archiveEdits.find(({ sourceKey }) => sourceKey === bodyKey).value, bodyEdit)
  assert.equal(teacherDraft.archiveEdits.find(({ sourceKey }) => sourceKey === photoKey).value, captionEdit)
  assert.deepEqual((await routes()).get(activityPath), published)

  const delta = structuredClone(safe)
  delta.find(({ pathname }) => pathname === activityPath).sections[0].items[1].text = 'Perubahan pada sumber'
  delta.find(({ pathname }) => pathname === siblingPath).sections[0].items[0].text = 'Notis sumber seterusnya'
  const changed = await importPages(store, delta, options)
  assert.equal(changed.staged, 1)
  assert.deepEqual(changed.conflicts, [{ pathname: activityPath, kind: 'both-changed', key: bodyKey }])
  assert.deepEqual((await importPages(store, delta, options)).conflicts, changed.conflicts)
  assert.deepEqual((await routes()).get(activityPath), published)
  assert.equal((await routes()).has(siblingPath), false)

  const { docs: [release] } = await payload.findVersions({
    collection: content, depth: 0, limit: 1, sort: '-id',
    where: { and: [{ parent: { equals: id } }, { 'version._status': { equals: 'published' } }] },
  })
  await ok(await command('unpublish', publisherToken), 'Withdraw release')
  assert.deepEqual((await routes()).get(activityPath), { state: 'withdrawn' })
  await ok(await command('restore', publisherToken, { restoreVersion: release.id }), 'Restore release as draft')
  assert.deepEqual((await routes()).get(activityPath), { state: 'withdrawn' })
  await ok(await command('publish', publisherToken), 'Publish reviewed restoration')
  assert.deepEqual((await routes()).get(activityPath), published)
  console.log('Synthetic CMS passed mounted homepage inheritance and removal, guarded adoption, transaction rollback, replay, caption publication, staff block and photo order, source conflict, withdrawal, and restore.')
} finally {
  await payload.destroy()
}
