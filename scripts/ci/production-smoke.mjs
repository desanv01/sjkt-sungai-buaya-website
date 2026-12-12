import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, rename, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'

const app = resolve(process.argv[2] ?? 'web')
const publicOnly = process.argv.includes('--public-only')
const invalidCms = process.argv.includes('--invalid-cms')
const scratch = join(dirname(app), '.school-local')
await mkdir(scratch, { recursive: true })
const fixture = await mkdtemp(join(scratch, 'ci-archive-'))
const derivatives = join(fixture, 'derivatives')
await mkdir(derivatives)

const sharp = createRequire(join(app, 'package.json'))('sharp')
const image = await sharp({
  create: { width: 16, height: 12, channels: 3, background: '#146b67' },
}).webp().toBuffer()
const imageName = createHash('sha256').update(image).digest('hex') + '.webp'
const unpublishedName = createHash('sha256').update('unlisted test image').digest('hex') + '.webp'
await Promise.all([
  writeFile(join(derivatives, imageName), image),
  writeFile(join(derivatives, unpublishedName), image),
])
const archiveTitle = 'Synthetic Eco Archive'
const archiveBody = 'Teks contoh untuk ujian penerbitan'
const imageUrl = '/school-media/archive/' + imageName
const fixtureImage = { src: imageUrl, width: 16, height: 12, variants: [] }
const artworkPath = join(fixture, 'bound-public-projection.json')
const artworkKey = (id) => 'artwork-' + createHash('sha256').update('school-artwork-placement:v1\0' + id).digest('hex')
const alternativeKey = (id) => createHash('sha256').update(id).digest('hex') + ':' + imageUrl
const searchablePassage = 'Synthetic orchid compass'
await Promise.all([
  writeFile(artworkPath, JSON.stringify({ schemaVersion: 1, transcripts: [
    { placementKey: artworkKey('ci-described-photo'), src: imageUrl, partial: true,
      passages: [{ lang: 'ms', role: 'text', text: searchablePassage }, { lang: 'ta', role: 'heading', text: 'மாதிரி உரை' }] },
    { placementKey: artworkKey('ci-photo'), src: '/school-media/archive/' + unpublishedName, partial: false,
      passages: [{ lang: 'ms', role: 'text', text: 'Mismatched fixture lamp' }] },
  ] })),
  writeFile(join(fixture, 'image-alternatives.json'), JSON.stringify({ version: 1, alternatives: {
    [alternativeKey('ci-photo')]: 'Overridden fixture replacement',
    [alternativeKey('ci-described-photo')]: 'Synthetic square with teal surface',
    [alternativeKey('ci-background')]: 'Decorative fixture alternative',
  } })),
])
await writeFile(join(fixture, 'published-site.json'), JSON.stringify({
  version: 1,
  media: { [imageName]: image.length },
  pages: [{
    id: 'ci-page', pathname: '/ekosistem', title: archiveTitle, parentPathname: null,
    sections: [{
      id: 'ci-section', position: 1, anchors: [],
      items: [
        { id: 'ci-text', kind: 'text', order: 1, text: archiveBody, lang: 'ms', tag: 'p' },
        { id: 'ci-photo', kind: 'inline', order: 2, position: 1, alt: 'Imej ujian sintetik', image: fixtureImage },
        { id: 'ci-described-photo', kind: 'inline', order: 3, position: 2, image: fixtureImage },
        { id: 'ci-background', kind: 'background', order: 4, position: 1, image: fixtureImage },
      ],
    }],
  }],
}))

const reservation = createServer().listen(0, '127.0.0.1')
await once(reservation, 'listening')
const { port } = reservation.address()
await new Promise((done, fail) => reservation.close((error) => error ? fail(error) : done()))
const origin = 'http://127.0.0.1:' + port
const server = spawn(process.execPath, [
  join(app, 'node_modules', 'next', 'dist', 'bin', 'next'),
  'start', app, '--hostname', '127.0.0.1', '--port', String(port),
], {
  env: {
    ...process.env,
    NODE_ENV: 'production',
    NEXT_TELEMETRY_DISABLED: '1',
    SCHOOL_CMS_ENABLED: invalidCms ? 'true' : 'false',
    PAYLOAD_SECRET: '',
    SCHOOL_TEACHER_PREVIEW_DEV: invalidCms ? '1' : '0',
    SCHOOL_PUBLISHED_ARCHIVE_DIR: fixture,
    SCHOOL_PUBLISHED_ARTWORK_FILE: artworkPath,
  },
  stdio: ['ignore', 'inherit', 'inherit'],
  windowsHide: true,
})
const exited = once(server, 'exit')
exited.catch(() => {})
const request = (path, options) => fetch(origin + path, {
  redirect: 'manual', signal: AbortSignal.timeout(15_000), ...options,
})

async function verifyNormalSite(homepage) {
  assert.equal(homepage.status, 200, 'homepage')
  const defaultMarkup = await homepage.text()
  assert.match(defaultMarkup, /Sungai Buaya/i)
  assert.match(defaultMarkup, /Pengumuman contoh/)
  assert.ok(!defaultMarkup.includes(encodeURIComponent(imageUrl)), 'fallback has no mounted banner')

  const snapshotImage = { src: imageUrl, width: 16, height: 12, alt: 'Synthetic approved banner' }
  const pendingHome = join(fixture, 'pending-home.json')
  await writeFile(pendingHome, JSON.stringify({
    version: 1,
    motto: 'Synthetic Approved Motto',
    home: {
      locale: 'ms',
      schoolName: { ms: 'Synthetic Approved School', ta: 'மாதிரி பள்ளி' },
      banner: snapshotImage,
      greeting: { ms: 'Synthetic Approved Greeting', ta: 'மாதிரி பள்ளி வரவேற்பு' },
      seasonalGreeting: { ms: 'Synthetic Approved Seasonal Greeting' },
      notices: [{ id: 'ci-home-notice', year: 2026, title: { ms: 'Synthetic Approved Notice' } }],
      shortcuts: [{ href: '/ekosistem', label: { ms: 'Synthetic Approved Shortcut' } }],
      navigation: [{ id: 'ci-nav', href: '/ekosistem', label: { ms: 'Synthetic Approved Navigation' }, children: [] }],
      activity: {
        href: '/aktiviti/karnival-pendidikan',
        title: { ms: 'Synthetic Approved Activity' },
        description: { ms: 'Synthetic Approved Activity Description' },
        date: '2026-01-01',
        photos: [snapshotImage],
      },
    },
  }))
  await rename(pendingHome, join(fixture, 'published-home.json'))

  const mounted = await request('/')
  assert.equal(mounted.status, 200, 'homepage with mounted release')
  const mountedMarkup = await mounted.text()
  assert.match(mountedMarkup, /<title>Synthetic Approved School<\/title>/)
  for (const expected of ['Greeting', 'Seasonal Greeting', 'Motto', 'Navigation', 'Shortcut', 'Notice', 'Activity']) {
    assert.match(mountedMarkup, new RegExp('Synthetic Approved ' + expected))
  }
  const banner = mountedMarkup.match(/<img[^>]*alt="Synthetic approved banner"[^>]*>/)
  assert.ok(banner, 'mounted banner image element')
  assert.ok(banner[0].includes(encodeURIComponent(imageUrl)) || banner[0].includes(imageUrl), 'mounted banner URL')
  assert.doesNotMatch(mountedMarkup, /Pengumuman contoh/)

  const mountedNotices = await request('/pengumuman')
  assert.equal(mountedNotices.status, 200, 'notices with mounted release')
  assert.match(await mountedNotices.text(), /Synthetic Approved Notice/)

  const calendar = await request('/kalendar')
  assert.equal(calendar.status, 200, 'request-time calendar')
  assert.ok(calendar.headers.get('cache-control')?.split(',').some((directive) => directive.trim() === 'no-store'),
    'the calendar must refresh its time on each request')
  const calendarMarkup = await calendar.text()
  assert.match(calendarMarkup, /Akan datang atau sedang berlangsung/)
  assert.match(calendarMarkup, /Acara dan aktiviti terdahulu/)

  const archive = await request('/ekosistem')
  assert.equal(archive.status, 200, 'published archive')
  const markup = await archive.text()
  assert.match(markup, new RegExp(archiveTitle))
  assert.match(markup, new RegExp(archiveBody))
  assert.match(markup, /<img[^>]+alt="Imej ujian sintetik"/, 'source alt takes precedence')
  assert.match(markup, /<a(?=[^>]*aria-label="Synthetic square with teal surface")(?=[^>]*lang="ms")[^>]*>/)
  assert.match(markup, /<img(?=[^>]*alt="Synthetic square with teal surface")(?=[^>]*lang="ms")[^>]*>/)
  assert.match(markup, /<figure class="school-source-image school-source-background"[^>]+><img[^>]+alt=""/)
  assert.match(markup, /<details class="school-artwork-transcript"/)
  assert.match(markup, /<h3 lang="ta"[^>]*>மாதிரி உரை<\/h3>/)
  assert.doesNotMatch(markup, /Mismatched fixture lamp|Overridden fixture replacement|Decorative fixture alternative/)

  const search = await request('/carian?q=Synthetic%20Eco%20Archive')
  assert.equal(search.status, 200, 'public search')
  assert.match(await search.text(), new RegExp(archiveTitle))

  const artworkSearch = await request('/carian?q=orchid%20compass')
  assert.equal(artworkSearch.status, 200)
  const artworkResults = await artworkSearch.text()
  assert.match(artworkResults, /<p class="school-search-count">1 hasil carian<\/p>/)
  assert.match(artworkResults, new RegExp(archiveTitle))
  const mismatchedSearch = await request('/carian?q=mismatched%20fixture%20lamp')
  assert.equal(mismatchedSearch.status, 200)
  assert.doesNotMatch(await mismatchedSearch.text(), /<p class="school-search-count">/)

  const eligible = await request(imageUrl)
  assert.equal(eligible.status, 200, 'allowlisted archive image')
  assert.match(eligible.headers.get('content-type'), /^image\/webp\b/)
  assert.deepEqual(Buffer.from(await eligible.arrayBuffer()), image)
  const unlisted = await request('/school-media/archive/' + unpublishedName)
  assert.equal(unlisted.status, 404, 'unlisted archive image')

  const tamil = await request('/?lang=ta')
  assert.equal(tamil.status, 200, 'Tamil homepage')
  const tamilMarkup = await tamil.text()
  assert.match(tamilMarkup, /lang="ta"/)
  assert.match(tamilMarkup, /மாதிரி பள்ளி வரவேற்பு/)

  const missing = await request('/synthetic-ci-missing-route')
  if (missing.status !== 404) {
    assert.equal(missing.status, 200, 'unrecognized public route')
    assert.match(await missing.text(), /NEXT_HTTP_ERROR_FALLBACK;404|This page could not be found\./)
  }

  if (!publicOnly) {
    for (const path of ['/staff', '/staff/recovery', '/staff/preview/1', '/staff/preview/1/frame', '/admin', '/admin/create-first-user']) {
      const response = await request(path)
      const html = await response.text()
      if (response.status !== 404) {
        assert.equal(response.status, 200, path)
        // Next can stream its not-found boundary once the root layout has started the response.
        assert.match(html, /NEXT_HTTP_ERROR_FALLBACK;404|This page could not be found\./, path)
      }
      assert.doesNotMatch(html, /<form[\s>]|staff-preview-frame|staff-records/, path)
    }

    for (const [method, path] of [
      ['GET', '/api/school-content?draft=true'],
      ['GET', '/api/private-media'],
      ['POST', '/api/school-staff/first-register'],
      ['POST', '/api/school-staff/forgot-password'],
    ]) {
      const response = await request(path, { method })
      assert.equal(response.status, 404, path)
      assert.match(response.headers.get('cache-control'), /(?:^|,\s*)no-store(?:,|$)/, path)
    }
  }

  const replacementArchive = join(fixture, 'replacement-archive.json')
  await writeFile(replacementArchive, JSON.stringify({ version: 1, media: {}, pages: [] }))
  await rename(replacementArchive, join(fixture, 'published-site.json'))
  const retiredSearch = await request('/carian?q=orchid%20compass')
  assert.equal(retiredSearch.status, 200)
  assert.doesNotMatch(await retiredSearch.text(), /<p class="school-search-count">/)
  const retiredArchive = await request('/ekosistem')
  assert.equal(retiredArchive.status, 200)
  assert.doesNotMatch(await retiredArchive.text(), /Synthetic orchid compass/)

  console.log('Production smoke passed: artwork, image descriptions, fallback and mounted homepage, Tamil, archive, search, media allowlist and missing routes.' + (publicOnly ? '' : ' Anonymous staff and CMS gates passed.'))
}

try {
  const deadline = Date.now() + 30_000
  let homepage
  while (!homepage && Date.now() < deadline) {
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error('The production server exited before its health check.')
    }
    homepage = await request('/').catch(() => undefined)
    if (!homepage) await delay(250)
  }
  assert.ok(homepage, 'The production server did not become ready.')
  if (invalidCms) {
    assert.equal(homepage.status, 500, 'opted-in CMS with invalid settings fails closed')
    const archive = await request('/ekosistem')
    assert.equal(archive.status, 500, 'historical archive fallback is unavailable')
    const media = await request(imageUrl)
    assert.equal(media.status, 500, 'historical media allowlist is unavailable')
    assert.doesNotMatch(await homepage.text(), /Pengumuman contoh|Synthetic Approved School/)
    assert.doesNotMatch(await archive.text(), /Synthetic Eco Archive|Teks contoh untuk ujian penerbitan/)
    assert.doesNotMatch(media.headers.get('content-type') ?? '', /^image\//)
    await media.arrayBuffer()
    console.log('Production smoke passed: opted-in CMS with invalid settings cannot serve baseline pages or media.')
  } else {
    await verifyNormalSite(homepage)
  }
} finally {
  if (server.exitCode === null && server.signalCode === null) server.kill()
  await exited
}
