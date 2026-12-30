import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { createLocalReq, getPayload, handleEndpoints } from 'payload'
import { CONTENT, MEDIA, STAFF } from './access.ts'
import { projectHomeDraft, projectHomeFields } from './home-preview.ts'
import { AUDIT } from './audit.ts'
import { SITE_LINKS, readOwnerSiteLinksDraft } from './site-links.ts'
import { homeWithSiteLinks } from '../lib/public/site-links.ts'
import { publicSample } from '../lib/public/content.ts'
import { adoptArchiveHome } from './archive-fields.ts'
import { managedSchoolPath } from './fields.ts'
import { WITHDRAWALS } from './withdrawals.ts'
import {
  readArchiveReleases, readPublishedHome, readPublishedSchoolContent, readSchoolPublicRevision,
  readSchoolPublicRoutes, readSchoolPublicSnapshot,
} from './published.ts'

const sessionCookie = process.env.SCHOOL_V3_FAMILY === 'true' ? 'vasu-v3-token' : 'vasu-school-token'
const baseDatabase = new URL(process.env.DATABASE_URL)
const origin = new URL(process.env.SCHOOL_CMS_ORIGIN)
const objects = new URL(process.env.S3_ENDPOINT)
for (const url of [baseDatabase, origin, objects]) {
  assert.equal(url.hostname, '127.0.0.1', 'Run only on the isolated loopback school stack.')
}
assert.equal(process.env.S3_BUCKET, 'vasu-school-private')
process.env.NODE_ENV = 'development'
const applyMigrations = process.env.CMS_TEST_APPLY_MIGRATIONS === 'true'
process.env.SCHOOL_CMS_SCHEMA_PUSH = applyMigrations ? 'false' : 'true'
const fixture = randomUUID().replaceAll('-', '')
const databaseName = `cms_test_${fixture}`
const admin = new Client({ connectionString: baseDatabase.href, connectionTimeoutMillis: 5000 })
await admin.connect()
let payload
let config
const uploaded = []
const pw = randomBytes(24).toString('hex')

try {
  await admin.query(`CREATE DATABASE "${databaseName}"`)
  baseDatabase.pathname = `/${databaseName}`
  process.env.DATABASE_URL = baseDatabase.href
  config = (await import('../payload.config.ts')).default
  payload = await getPayload({ config })
  if (applyMigrations) {
    const { migrations } = await import('../migrations/index.ts')
    await payload.db.migrate({ migrations })
  }
  const request = (path, { token, method = 'GET', data, headers } = {}) => {
    const requestHeaders = new Headers(headers)
    requestHeaders.set('Origin', origin.origin)
    if (token) requestHeaders.set('Cookie', `${sessionCookie}=${token}`)
    if (data) requestHeaders.set('Content-Type', 'application/json')
    const url = new URL(path, origin)
    url.searchParams.set('depth', '0')
    return handleEndpoints({
      config, path: url.pathname,
      request: new Request(url, { method, headers: requestHeaders, body: data && JSON.stringify(data) }),
    })
  }
  const ok = async (response, label) => {
    const body = await response.json()
    assert.ok(response.ok, `${label} returned ${response.status} ${JSON.stringify(body.errors)}`)
    return body
  }
  const denied = (response, label) =>
    assert.ok([401, 403, 404].includes(response.status), `${label} returned ${response.status}`)

  const sessionToken = (response) => {
    const cookie = response.headers.getSetCookie().find((value) => value.startsWith(sessionCookie + '=')) ?? ''
    const token = cookie.slice(sessionCookie.length + 1).split(';')[0]
    assert.ok(token, 'Authentication must return a session cookie')
    assert.ok(/;\s*HttpOnly(?:=true)?(?:;|$)/iu.test(cookie), 'Session cookie must be HttpOnly')
    return token
  }
  const login = async (email) => {
    const response = await request(`/api/${STAFF}/login`, {
      method: 'POST', data: { email, password: pw },
    })
    const body = await ok(response, 'Staff login')
    assert.equal(Object.hasOwn(body, 'token'), false)
    return sessionToken(response)
  }
  const ownerResponse = await request('/api/' + STAFF + '/first-register', {
    method: 'POST', data: { email: 'owner@example.invalid', password: pw, role: 'contributor' },
  })
  const owner = await ok(ownerResponse, 'First account')
  assert.equal(owner.user.role, 'owner')
  const ownerToken = await login('owner@example.invalid')

  const contributor = await ok(await request(`/api/${STAFF}`, {
    token: ownerToken, method: 'POST',
    data: { email: 'contributor@example.invalid', password: pw, role: 'contributor' },
  }), 'Owner creates a contributor')
  const publisher = await ok(await request(`/api/${STAFF}`, {
    token: ownerToken, method: 'POST',
    data: { email: 'publisher@example.invalid', password: pw, role: 'publisher' },
  }), 'Owner creates a publisher')
  const contributorToken = await login('contributor@example.invalid')
  const publisherToken = await login('publisher@example.invalid')

  const siteLinksPath = `/api/globals/${SITE_LINKS}`
  const links = {
    customNavigation: true,
    customShortcuts: true,
    navigation: [{
      label: { ms: 'Menu ujian' },
      children: [
        { label: { ms: 'Kalendar ujian', ta: 'நாட்காட்டி' }, href: '/kalendar/' },
        { label: { ms: 'Draf persendirian' }, href: '/unpublished-fixture' },
        { label: { ms: 'Halaman ditarik' }, href: '/berita' },
      ],
    }],
    shortcuts: [{ label: { ms: 'Pautan ujian' }, href: '/kalendar' }],
  }
  const liveSiteLinks = async () => (await readSchoolPublicSnapshot(payload, 'ms')).siteLinks
  const ownerSession = (await payload.auth({
    headers: new Headers({
      Cookie: `${sessionCookie}=${ownerToken}`,
      Origin: origin.origin,
      'Sec-Fetch-Site': 'same-origin',
    }),
  })).user
  assert.equal(ownerSession?.role, 'owner', 'Owner preview uses an authenticated staff session')
  const ownerWrite = (data, draft = false) => request(`${siteLinksPath}?draft=${draft}`, {
    token: ownerToken, method: 'POST', data,
  })
  assert.deepEqual(await liveSiteLinks(), {})
  const defaultHome = homeWithSiteLinks(new Map(), publicSample, await liveSiteLinks())
  assert.deepEqual(defaultHome.shortcuts, publicSample.shortcuts)
  assert.ok(defaultHome.navigation.length)
  for (const token of [undefined, contributorToken, publisherToken]) {
    denied(await request(`${siteLinksPath}?draft=true`, { token }), 'Only the owner reads site-link drafts')
    denied(await request(`${siteLinksPath}/versions`, { token }), 'Only the owner reads site-link versions')
    denied(await request(siteLinksPath, { token, method: 'POST', data: links }), 'Only the owner publishes site links')
  }
  for (const href of ['/staff/synthetic', '/admin', '/api/private-media/file/test.webp', '/school-media/archive', '//external.invalid']) {
    const invalid = await ownerWrite({ ...links, shortcuts: [{ label: { ms: 'Pautan ditolak' }, href }] })
    assert.equal(invalid.status, 400, `Private/nonlocal link ${href} is rejected`)
  }
  await ok(await ownerWrite(links, true), 'Owner saves site links privately')
  assert.deepEqual(await liveSiteLinks(), {})
  const previewLinks = await readOwnerSiteLinksDraft(payload, ownerSession)
  const withdrawnRoutes = new Map([['/berita', { state: 'withdrawn' }]])
  const edited = homeWithSiteLinks(withdrawnRoutes, publicSample, previewLinks)
  assert.deepEqual(edited.navigation[0].children.map(({ href }) => href), ['/kalendar'])
  assert.equal(edited.navigation[0].children[0].label.ta, 'நாட்காட்டி')
  assert.match(edited.shortcuts[0].id, /^shortcut-.+/)
  assert.deepEqual(edited.shortcuts.map(({label,href})=>({label,href})), links.shortcuts)
  const menuText = ({ navigation, shortcuts }) => ({
    navigation: navigation.map(({ label, href, children }) => ({
      label, href, children: children.map(({ label, href }) => ({ label, href })),
    })),
    shortcuts: shortcuts.map(({label,href})=>({label,href})),
  })
  assert.equal((await ownerWrite({ ...links, _status: 'published' })).status, 400, 'Missing pages block publication')
  const validLinks = { ...links, navigation: links.navigation.map(row => ({
    ...row, children: row.children.filter(child => child.href !== '/unpublished-fixture'),
  })) }
  await ok(await ownerWrite({ ...validLinks, _status: 'published' }), 'Owner publishes nested menu and homepage links')
  const releasedLinks = menuText(homeWithSiteLinks(withdrawnRoutes, publicSample, await liveSiteLinks()))
  assert.deepEqual(releasedLinks, menuText(edited))
  const changed = { customNavigation: true, customShortcuts: true, navigation: [], shortcuts: [] }
  await ok(await ownerWrite(changed, true), 'Owner saves a later private menu change')
  assert.deepEqual(menuText(homeWithSiteLinks(withdrawnRoutes, publicSample, await liveSiteLinks())), releasedLinks)
  const emptyPreview = homeWithSiteLinks(withdrawnRoutes, publicSample, await readOwnerSiteLinksDraft(payload, ownerSession))
  assert.deepEqual(emptyPreview.navigation, [])
  assert.deepEqual(emptyPreview.shortcuts, [])
  await ok(await ownerWrite({ ...changed, _status: 'published' }), 'Owner publishes intentionally empty link lists')
  assert.deepEqual(homeWithSiteLinks(withdrawnRoutes, publicSample, await liveSiteLinks()), emptyPreview)
  await ok(await ownerWrite({ customNavigation: false, customShortcuts: false, _status: 'published' }), 'Owner restores default site links')
  assert.deepEqual(homeWithSiteLinks(new Map(), publicSample, await liveSiteLinks()), defaultHome)

  const draftData = {
    name: 'Synthetic home', title: { ms: 'Synthetic home' }, kind: 'home',
    home: { greeting: { ms: 'Draft text for an authorized teacher', ta: 'தமிழ் சோதனை' } },
  }
  const collectionPath = `/api/${CONTENT}`
  denied(await request(collectionPath, { token: contributorToken, method: 'POST', data: draftData }),
    'Contributor cannot create a public revision')
  denied(await request(collectionPath + '?draft=true', {
    token: contributorToken, method: 'POST', data: draftData,
  }), 'Contributor cannot create a second homepage through the raw CMS')
  const { doc: draft } = await ok(await request(collectionPath + '?draft=true', {
    token: ownerToken, method: 'POST', data: draftData,
  }), 'Owner creates a private homepage')
  assert.equal(draft._status, 'draft')
  assert.equal(draft.author, owner.user.id)
  await ok(await request('/api/' + STAFF + '/' + contributor.doc.id, {
    token: ownerToken, method: 'PATCH', data: { assignedRecords: [draft.id] },
  }), 'Owner grants permission to edit the test record')
  const docPath = `${collectionPath}/${draft.id}`
  denied(await request(`${docPath}?draft=true`), 'Anonymous direct draft')
  denied(await request(`${docPath}?draft=true`, { token: publisherToken }), 'Unassigned publisher direct draft')
  await ok(await request(`${docPath}?draft=true`, { token: ownerToken }), 'Owner reads contributor draft')
  denied(await request(docPath, {
    token: contributorToken, method: 'PATCH', data: { _status: 'published' },
  }), 'Contributor cannot publish')
  denied(await request(`${docPath}?draft=true`, {
    token: contributorToken, method: 'PATCH', data: { _status: 'published' },
  }), 'Contributor cannot publish through the draft route')
  denied(await request(`/api/${STAFF}/${contributor.doc.id}`, {
    token: contributorToken, method: 'PATCH', data: { role: 'owner' },
  }), 'Contributor cannot elevate role')
  const command = async (token, action, patch = {}) => {
    const path = docPath + '/workflow'
    const { revisionId } = await ok(await request(path, { token }), 'Read assigned revision')
    return request(path, { token, method: 'POST', data: { action, expectedRevision: revisionId,
      ...(action==='publish' ? {companion:draft.id+'.0.0'} : {}), ...patch } })
  }
  await ok(await command(contributorToken, 'request-review'), 'Contributor requests review')

  const versions = await ok(await request(`${collectionPath}/versions?where[parent][equals]=${draft.id}`, {
    token: contributorToken,
  }), 'Contributor reads own history')
  assert.ok(versions.docs.length >= 2)
  const original = versions.docs.at(-1)
  denied(await request(`${collectionPath}/versions/${original.id}`, {
    token: contributorToken, method: 'POST',
  }), 'Contributor cannot restore history')

  const grant = async (ids) => ok(await request(`/api/${STAFF}/${publisher.doc.id}`, {
    token: ownerToken, method: 'PATCH', data: { assignedRecords: ids },
  }), 'Owner changes publisher scope')
  await grant([draft.id])
  await ok(await request(`${docPath}?draft=true`, { token: publisherToken }), 'Assigned publisher sees draft using existing session')

  denied(await request(docPath, { token: publisherToken, method: 'PATCH',
    data: { _status: 'published', home: { schoolName: { ms: 'Changed identity' } } } }),
    'A raw publisher request cannot replace the school identity')
  const publishing = await ok(await command(publisherToken, 'publish'), 'Assigned publisher publishes')
  assert.equal(publishing.status, 'published')
  await ok(await command(contributorToken, 'save', { name: 'A later private revision', titleMs: 'Draft' }),
    'Contributor revises a published record privately')
  const liveRecord = await ok(await request(docPath, { token: ownerToken }), 'Owner reads the published revision')
  assert.equal(liveRecord.name, 'Synthetic home')
  denied(await request(collectionPath + '/versions/' + original.id), 'Anonymous direct version')
  const unpublishing = await ok(await command(publisherToken, 'unpublish'), 'Assigned publisher unpublishes')
  assert.equal(unpublishing.status, 'draft')
  denied(await request(collectionPath + '/versions/' + original.id, {
    token: publisherToken, method: 'POST',
  }), 'A publisher cannot bypass the notice-only homepage restore')
  const result = await ok(await command(publisherToken, 'restore', { restoreVersion: original.id }),
    'Assigned publisher restores into a private draft')
  assert.equal(result.status, 'draft')

  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/1uoAAAAASUVORK5CYII=', 'base64')
  const loginForFile = await payload.login({
    collection: STAFF, data: { email: 'contributor@example.invalid', password: pw },
  })
  const media = await payload.create({
    collection: MEDIA, data: { alt: 'Synthetic image', record: draft.id },
    user: loginForFile.user, overrideAccess: false,
    file: { data: png, name: `${fixture}.png`, mimetype: 'image/png', size: png.length },
  })
  uploaded.push(media.id)
  const filePath = new URL(media.url, origin)
  const directPath = filePath.pathname + filePath.search
  denied(await request(`/api/${MEDIA}/${media.id}`), 'Anonymous private media metadata')
  denied(await request(directPath), 'Anonymous direct private file')
  const authorizedFile = await request(directPath, { token: publisherToken })
  assert.equal(authorizedFile.status, 200)
  assert.equal(authorizedFile.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(Buffer.from(await authorizedFile.arrayBuffer()), png)
  const preview = await projectHomeDraft(payload, loginForFile.user, {
    ...draft, home: { ...draft.home, banner: media.id },
  }, 'ta')
  assert.equal(preview.locale, 'ta')
  assert.equal(preview.banner.src, directPath)
  assert.equal(preview.greeting.ms, draftData.home.greeting.ms)

  await grant([])
  denied(await request(`${docPath}?draft=true`, { token: publisherToken }), 'Revoked publisher draft')
  denied(await request(directPath, { token: publisherToken }), 'Revoked publisher private file')
  await ok(await request(`/api/${STAFF}/${contributor.doc.id}`, {
    token: ownerToken, method: 'PATCH', data: { assignedRecords: [] },
  }), 'Owner removes original creator grant')
  denied(await request(docPath + '?draft=true', { token: contributorToken }), 'Historical author draft')
  denied(await request(collectionPath + '/versions/' + original.id, { token: contributorToken }), 'Historical author version')
  denied(await request(directPath, { token: contributorToken }), 'Historical author file')
  const ownerFile = await request(directPath, { token: ownerToken })
  assert.equal(ownerFile.status, 200)
  await ownerFile.arrayBuffer()

  const { doc: release } = await ok(await request(`${collectionPath}?draft=true`, {
    token: ownerToken, method: 'POST',
    data: {
      ...draftData,
      pathname: '/',
      sections: [{ text: { ms: 'Synthetic public section' } }],
    },
  }), 'Owner reserves canonical homepage')
  const ownerForFile = await payload.login({ collection: STAFF, data: { email: 'owner@example.invalid', password: pw } })
  const releasePhoto = await payload.create({
    collection: MEDIA, data: { alt: 'Synthetic homepage image', record: release.id },
    user: ownerForFile.user, overrideAccess: false,
    file: { data: png, name: fixture + '-release.png', mimetype: 'image/png', size: png.length },
  })
  uploaded.push(releasePhoto.id)
  await ok(await request(collectionPath + '/' + release.id + '?draft=true', {
    token: ownerToken, method: 'PATCH', data: {
      sections: [{ text: { ms: 'Synthetic public section' }, photos: [releasePhoto.id] }],
      home: { ...draftData.home, banner: releasePhoto.id, activity: { photos: [releasePhoto.id] } },
    },
  }), 'Owner places an image uploaded to the canonical homepage')
  await grant([release.id])
  await ok(await request(`/api/${STAFF}/${contributor.doc.id}`, {
    token: ownerToken, method: 'PATCH', data: { assignedRecords: [release.id] },
  }), 'Owner assigns the canonical homepage to the contributor')
  assert.equal(await readPublishedHome(payload, 'ms'), undefined)

  const workflowPath = `${collectionPath}/${release.id}/workflow`
  const getRevision = async (token) =>
    (await ok(await request(workflowPath, { token }), 'Read editorial revision')).revisionId
  // This synthetic, newly created Home has no initialized board or releases.
  const submit = (token, action, expectedRevision, data = {}) =>
    request(workflowPath, { token, method: 'POST', data: { action, expectedRevision,
      ...(action==='publish' ? {companion:release.id+'.0.0'} : {}), ...data } })

  denied(await request(workflowPath), 'Anonymous workflow state')
  const secondContributorSession = await login('contributor@example.invalid')
  const initial = await getRevision(contributorToken)
  const concurrentSaves = await Promise.all([
    submit(contributorToken, 'save', initial, { name: 'Session A', titleMs: 'Title A' }),
    submit(secondContributorSession, 'save', initial, { name: 'Session B', titleMs: 'Title B' }),
  ])
  assert.deepEqual(concurrentSaves.map((response) => response.status).sort(), [200, 409])
  const winningTitle = concurrentSaves[0].ok ? 'Title A' : 'Title B'
  const nextRevision = await getRevision(contributorToken)
  denied(await submit(contributorToken, 'publish', nextRevision), 'Contributor cannot publish through workflow')
  await ok(await submit(contributorToken, 'request-review', nextRevision), 'Contributor requests review through workflow')
  if (process.env.SCHOOL_V3_FAMILY === 'true') {
    const revision=await getRevision(publisherToken)
    assert.equal((await submit(publisherToken,'publish',revision,{companion:release.id+'.1.1'})).status,409)
    assert.equal(await getRevision(publisherToken),revision)
  }
  const { revisionId: publishedRevision } = await ok(
    await submit(publisherToken, 'publish', await getRevision(publisherToken)), 'Publisher publishes saved revision',
  )
  const released = await readPublishedSchoolContent(payload, '/')
  const releasedImage = {
    src: '/school-media/authored/' + releasePhoto.id, alt: releasePhoto.alt, width: 1, height: 1,
  }
  assert.deepEqual(released, {
    pathname: '/', kind: 'home', title: { ms: winningTitle, ta: undefined }, date: undefined,
    sections: [{ ms: 'Synthetic public section', ta: undefined }],
    authorBlocks: [{ design: {}, layout: 'plain', destination: '',
      text: { ms: 'Synthetic public section', en: undefined, ta: undefined }, photos: [releasedImage] }],
  })
  const fallbackSrc = '/school-media/archive/' + 'b'.repeat(64) + '.webp'
  const syntheticHome = { ...publicSample, banner: { ...publicSample.banner, src: fallbackSrc } }
  const publishedHome = (await readSchoolPublicSnapshot(payload, 'ta', syntheticHome)).routes.get('/')?.home
  assert.equal(publishedHome.locale, 'ta')
  assert.deepEqual(publishedHome.banner, releasedImage)
  assert.deepEqual(publishedHome.activity.photos, [releasedImage])
  const photoFallback = { ...syntheticHome, activity: { ...syntheticHome.activity, photos: [syntheticHome.banner] } }
  const emptyPhotos = projectHomeFields({ home: { activity: { photos: [] } } }, 'ms', undefined, photoFallback)
  assert.deepEqual(emptyPhotos.activity.photos, photoFallback.activity.photos, 'An untouched imported relationship inherits mounted photos')
  const hidden = projectHomeFields({ home: { activity: { photos: [], hideMountedPhotos: true } } }, 'ms', undefined, photoFallback)
  assert.deepEqual(hidden.activity.photos, [], 'An editor can explicitly hide mounted photos')
  assert.deepEqual(projectHomeFields({}, 'ms', undefined, photoFallback).activity.photos, photoFallback.activity.photos)
  assert.ok(publishedHome.activity.photos.every((photo) => photo.src.startsWith('/school-media/')))
  assert.equal(publishedHome.greeting.ms, draftData.home.greeting.ms)

  const updated = await ok(await submit(publisherToken, 'save', publishedRevision, {
    name: 'Unreleased replacement', titleMs: 'Changed title',
  }), 'Publisher saves a private update')
  assert.equal((await readPublishedSchoolContent(payload, '/')).title.ms, winningTitle)
  const unpublished = await ok(await submit(publisherToken, 'unpublish', updated.revisionId), 'Publisher withdraws the release')
  assert.equal(await readPublishedSchoolContent(payload, '/'), undefined)
  assert.deepEqual((await readSchoolPublicRoutes(payload, 'ms')).get('/'), { state: 'withdrawn' })
  const durableHomeWithdrawal = await payload.find({
    collection: WITHDRAWALS, where: { pathname: { equals: '/' } }, overrideAccess: true, depth: 0,
  })
  assert.equal(durableHomeWithdrawal.totalDocs, 1, 'Workflow unpublish stores a durable canonical withdrawal')
  await ok(await submit(publisherToken, 'restore', unpublished.revisionId, {
    restoreVersion: publishedRevision,
  }), 'Publisher restores the released revision into a private draft')
  assert.equal(await readPublishedSchoolContent(payload, '/'), undefined)
  let restoredReview = {}
  if (process.env.SCHOOL_V3_FAMILY === 'true') {
    // Reuse the same private_media.id on both editing surfaces. Even a
    // restored, previously published page must honor a newer permission hold.
    const { filePrefix, originalBoard } = await import('../domain/family.ts')
    const { heldHomeMedia } = await import('./home-photo-consent.ts')
    const key = randomUUID()
    const src = filePrefix + key + '.webp'
    const db = payload.db.pool
    await db.query(`INSERT INTO school_home_files(file_key,media_id,record_id,staff_id,is_pdf)
      VALUES ($1,$2,$3,$4,false)`, [key,releasePhoto.id,release.id,owner.user.id])
    const append = async (document, state='draft') => (await db.query(`
      INSERT INTO school_home_editions(record_id,staff_id,state,document)
      VALUES ($1,$2,$3,$4::jsonb) RETURNING revision`, [release.id,owner.user.id,state,JSON.stringify(document)])).rows[0].revision
    const live = await append(originalBoard,'published')
    const title = {ms:'Ujian',en:'Test',ta:'சோதனை'}
    await append({...originalBoard, stories:[{id:randomUUID(),category:'news',title,body:title,date:'2026-09-14',until:'',pdf:'',
      photos:[{id:randomUUID(),src,alt:title,consent:'pending'}]}]})
    const removed = await append(originalBoard)
    assert.deepEqual(await heldHomeMedia(db,release.id),new Set([releasePhoto.id]))
    const restored = await getRevision(publisherToken)
    const blocked = await submit(publisherToken,'publish',restored,{companion:[release.id,removed,live].join('.')})
    assert.equal(blocked.status,400,'Removing a pending placement must not authorize a restored page')
    assert.match((await blocked.json()).errors[0].message,/Kebenaran gambar/)
    assert.equal(await getRevision(publisherToken),restored)
    assert.equal(await readPublishedSchoolContent(payload, '/'),undefined)
    const approved = await append({...originalBoard,approvedPhoto:src})
    assert.equal((await heldHomeMedia(db,release.id)).size,0)
    restoredReview = {companion:[release.id,approved,live].join('.')}
  }
  await ok(await submit(publisherToken, 'publish', await getRevision(publisherToken), restoredReview), 'Explicitly publish restored draft')
  assert.equal((await readPublishedSchoolContent(payload, '/')).title.ms, winningTitle)

  denied(await request(`/api/${AUDIT}`, { token: contributorToken }), 'Contributor cannot read audit records')
  const audit = await ok(await request(`/api/${AUDIT}?where[recordId][equals]=${release.id}&sort=id`, {
    token: ownerToken,
  }), 'Owner reads workflow audit')
  assert.deepEqual(audit.docs.map(({ action, actorId }) => [action, actorId]), [
    ['create', owner.user.id], ['save', owner.user.id], ['save', contributor.doc.id],
    ['request-review', contributor.doc.id],
    ['publish', publisher.doc.id], ['save', publisher.doc.id], ['unpublish', publisher.doc.id],
    ['restore', publisher.doc.id], ['publish', publisher.doc.id],
  ])
  denied(await request(`/api/${AUDIT}/${audit.docs[0].id}`, {
    token: ownerToken, method: 'PATCH', data: { action: 'publish' },
  }), 'Audit cannot be changed by staff')
  for (const path of ['/carian', '/utama/', '/takwim', '/hubungi', '/admin/news', '/staff', '/api/test', '/school-media/asset']) {
    assert.equal(managedSchoolPath(path), undefined)
    const invalid = await request(`${collectionPath}?draft=true`, {
      token: ownerToken, method: 'POST', data: { ...draftData, kind: 'page', pathname: path },
    })
    assert.equal(invalid.status, 400, path)
  }
  assert.equal(managedSchoolPath('/'), '/')
  assert.equal(managedSchoolPath('/berita/aktiviti/'), '/berita/aktiviti')
  const otherRoot = await request(`${collectionPath}?draft=true`, {
    token: ownerToken, method: 'POST', data: { ...draftData, kind: 'page', pathname: '/' },
  })
  assert.equal(otherRoot.status, 400)

  const variant = { src: `/school-media/archive/${'a'.repeat(64)}.webp`, width: 120, height: 60 }
  const oldPath = '/berita/arkib-asal'
  const newPath = '/berita/arkib-baharu'
  const makeArchive = (id, pathname, parentPathname) => ({
    archiveSourceId: id,
    archiveSource: {
      version: 1, scope: 'published-anonymous', fingerprint: 'PRIVATE-FINGERPRINT',
      inventorySha256: 'PRIVATE-INVENTORY',
      page: {
        id, pathname, parentPathname, headlineId: 'headline', title: 'Published source headline',
        sections: [{
          id: 'section', position: 0, anchors: [], items: [
            { id: 'headline', kind: 'text', order: 0, lang: 'ms', tag: 'h2', text: 'Published source headline' },
            { id: 'photo', kind: 'inline', order: 1, position: 0, caption: '', image: { ...variant, variants: [variant] } },
          ],
        }],
      },
    },
    archiveEdits: [
      { sourceKey: 'text:headline', label: 'Tajuk', value: 'Released archive edit' },
      { sourceKey: 'caption:photo', label: 'Kapsyen', value: 'Released empty-slot caption' },
    ],
  })
  const createArchive = async () => {
    const req = await createLocalReq({ context: { schoolArchiveImport: true } }, payload)
    return payload.create({
      collection: CONTENT, req, overrideAccess: true, draft: true, depth: 0,
      data: { ...draftData, kind: 'activity', pathname: oldPath + '/', ...makeArchive('source-inner', oldPath, '/') },
    })
  }
  const beforeArchive = await readSchoolPublicRevision(payload)
  const imported = await createArchive()
  assert.equal(imported.pathname, oldPath)
  const duplicate = await request(`${collectionPath}?draft=true`, {
    token: ownerToken, method: 'POST', data: { ...draftData, kind: 'page', pathname: oldPath },
  })
  assert.equal(duplicate.status, 400, 'Canonical archive pathname is unique')
  assert.equal((await readSchoolPublicRoutes(payload, 'ms')).has(oldPath), false)
  assert.equal((await readArchiveReleases(payload)).has(oldPath), false)
  assert.equal(await readSchoolPublicRevision(payload), beforeArchive)
  const archivePath = `${collectionPath}/${imported.id}`
  const nativeWrite = (path, data, draft = false) => request(path + (draft ? '?draft=true' : ''), {
    token: ownerToken, method: 'PATCH', data,
  })
  const { doc: publicArchive } = await ok(await nativeWrite(archivePath, { _status: 'published' }), 'Publish imported archive')
  const firstArchive = await readSchoolPublicSnapshot(payload, 'ms')
  assert.ok(firstArchive.revision > beforeArchive)
  assert.equal(await readSchoolPublicRevision(payload), firstArchive.revision)
  const firstPage = firstArchive.routes.get(oldPath)?.archive
  assert.equal(firstPage.title, 'Released archive edit')
  assert.equal(firstArchive.routes.get(oldPath)?.entry.title.ms, firstPage.title)
  assert.equal(firstPage.sections[0].items[1].caption, 'Released empty-slot caption')
  assert.equal(firstPage.sections[0].items[1].image.src, variant.src)
  assert.doesNotMatch(JSON.stringify(firstPage), /PRIVATE-|archiveSource|sourceKey|email/)
  assert.equal((await readArchiveReleases(payload)).get(oldPath)?.state, 'released')

  await ok(await nativeWrite(archivePath, {
    pathname: newPath + '/', archiveEdits: publicArchive.archiveEdits.map((row, i) =>
      i === 0 ? { ...row, value: 'Renamed archive headline' } : row),
  }, true), 'Save a renamed imported draft')
  assert.equal((await readSchoolPublicRoutes(payload, 'ms')).get(oldPath)?.archive?.title, 'Released archive edit')
  assert.equal((await readSchoolPublicRoutes(payload, 'ms')).has(newPath), false)
  assert.equal(await readSchoolPublicRevision(payload), firstArchive.revision)

  const originalFind = payload.find
  let interleaved = false
  let cutover
  payload.find = async function (options) {
    if (!interleaved && options.collection === WITHDRAWALS && options.req?.transactionID) {
      interleaved = true
      cutover = await nativeWrite(archivePath, { _status: 'published' })
    }
    return originalFind.call(this, options)
  }
  let concurrent
  try {
    concurrent = await readSchoolPublicSnapshot(payload, 'ms')
  } finally {
    payload.find = originalFind
  }
  await ok(cutover, 'Publish rename between snapshot queries')
  assert.deepEqual(concurrent.routes.get(oldPath), firstArchive.routes.get(oldPath))
  assert.equal(concurrent.routes.has(newPath), false)
  assert.equal(concurrent.revision, firstArchive.revision)
  const renamed = await readSchoolPublicSnapshot(payload, 'ms')
  assert.ok(renamed.revision > concurrent.revision)
  assert.deepEqual(renamed.routes.get(oldPath), { state: 'withdrawn' })
  assert.equal(renamed.routes.get(newPath)?.archive?.title, 'Renamed archive headline')
  assert.equal(renamed.routes.get(newPath)?.entry.title.ms, 'Renamed archive headline')
  assert.equal(renamed.routes.get(newPath)?.archive?.pathname, newPath)
  assert.deepEqual((await readArchiveReleases(payload)).get(oldPath), { state: 'withheld' })

  const getArchiveRevision = async () => (await ok(await request(`${archivePath}/workflow`, {
    token: ownerToken,
  }), 'Read archive workflow revision')).revisionId
  const publishedArchiveRevision = await getArchiveRevision()
  await ok(await nativeWrite(archivePath, { _status: 'draft' }), 'Withdraw renamed archive')
  const withdrawn = await readSchoolPublicSnapshot(payload, 'ms')
  assert.ok(withdrawn.revision > renamed.revision)
  assert.deepEqual(withdrawn.routes.get(newPath), { state: 'withdrawn' })
  await ok(await request(`${archivePath}/workflow`, {
    token: ownerToken, method: 'POST',
    data: { action: 'restore', expectedRevision: await getArchiveRevision(), restoreVersion: publishedArchiveRevision },
  }), 'Restore released archive version')
  assert.deepEqual((await readSchoolPublicSnapshot(payload, 'ms')).routes.get(newPath), { state: 'withdrawn' })
  await ok(await request(archivePath + '/workflow', {
    token: ownerToken, method: 'POST',
    data: { action: 'publish', expectedRevision: await getArchiveRevision() },
  }), 'Explicitly publish restored archive')
  const restored = await readSchoolPublicSnapshot(payload, 'ms')
  assert.ok(restored.revision > withdrawn.revision)
  assert.equal(restored.routes.get(newPath)?.archive?.title, 'Renamed archive headline')
  await ok(await request(archivePath, { token: ownerToken, method: 'DELETE' }), 'Delete published archive')
  const deleted = await readSchoolPublicSnapshot(payload, 'ms')
  assert.ok(deleted.revision > restored.revision)
  assert.deepEqual(deleted.routes.get(newPath), { state: 'withdrawn' })
  assert.deepEqual(deleted.routes.get(oldPath), { state: 'withdrawn' })

  const adopt = async (expectedRevision) => {
    const transactionID = await payload.db.beginTransaction()
    try {
      const req = await createLocalReq({ context: { schoolArchiveImport: true }, req: { transactionID } }, payload)
      const result = await adoptArchiveHome(req, release.id, expectedRevision, makeArchive('source-home', '/', null))
      await payload.db.commitTransaction(transactionID)
      return result
    } catch (error) {
      await payload.db.rollbackTransaction(transactionID)
      throw error
    }
  }
  const homeRevision = await getRevision(ownerToken)
  await assert.rejects(adopt(homeRevision - 1), { status: 409 })
  const adopted = await adopt(homeRevision)
  assert.equal(adopted.author, owner.user.id)
  assert.equal(adopted.title.ms, winningTitle)
  assert.equal(adopted.archiveSourceId, 'source-home')
  assert.equal((await readSchoolPublicRoutes(payload, 'ms')).get('/')?.archive, undefined)
  assert.equal(await readSchoolPublicRevision(payload), deleted.revision)
  await ok(await nativeWrite(`${collectionPath}/${release.id}`, { _status: 'published' }), 'Publish canonical home adoption')
  const adoptedRelease = await readSchoolPublicSnapshot(payload, 'ms')
  assert.ok(adoptedRelease.revision > deleted.revision)
  assert.equal(adoptedRelease.routes.get('/')?.archive?.id, 'source-home')
  assert.equal(adoptedRelease.routes.get('/')?.home?.greeting.ms, draftData.home.greeting.ms)

  console.log('Passed route policy, archive draft fallback, repeatable-read rename, durable withdrawals, revision watermark, and guarded home adoption.')

  console.log('Passed concurrent saves (200/409), published projection and rollback, and attributed audit entries.')

  console.log('Passed first-owner, scoped accounts, drafts, review, publish, unpublish, restore, draft projection, private metadata and file delivery.')
} finally {
  try {
    if (payload) {
      try {
        for (const id of uploaded) await payload.delete({ collection: MEDIA, id })
      } finally {
        await payload.db.pool.end()
        await payload.destroy()
      }
    }
  } finally {
    try {
      await admin.query(`DROP DATABASE IF EXISTS "${databaseName}" `)
    } finally {
      await admin.end()
    }
  }
}
