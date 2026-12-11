import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { homeImageBindings } from './curated-projection.mjs'
import { sha256, verifyMount, verifyPilot } from './production-preflight.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const scratch = resolve(root, '.school-local/staging-test')
const script = resolve(root, 'ops/release/production-preflight.mjs')
const routeInventory = JSON.parse(await readFile(resolve(root, 'web/src/domain/legacy-routes.json'), 'utf8'))
const archiveFile = 'published-site.json'
const homeFile = 'published-home.json'
const buildId = 'synthetic-build-marker'
const buildMarker = 'synthetic compiled manifest bytes'
const copy = text => ({ ms: text, ta: 'சோதனை வாழ்த்து' })

function member(name, bytes) {
  return { name, bytes: Buffer.byteLength(bytes), sha256: sha256(bytes) }
}

async function fixture(t, photoIndexes = [1, 2, 3]) {
  await mkdir(scratch, { recursive: true })
  const runtime = await mkdtemp(join(scratch, 'release-preflight-'))
  t.after(() => rm(runtime, { recursive: true, force: true }))
  const archiveDir = join(runtime, 'archive')
  const artwork = join(runtime, 'artwork')
  const derivativeDir = join(archiveDir, 'derivatives')
  await mkdir(derivativeDir, { recursive: true })
  await mkdir(artwork)
  const media = new Map()
  const images = []
  for (let index = 0; index < 4; index++) {
    const bytes = Buffer.from('RIFF0000WEBPfixture' + index)
    const name = sha256(bytes) + '.webp'
    media.set(name, bytes)
    images.push({ src: '/school-media/archive/' + name, width: 320, height: 160, alt: 'Synthetic test image' })
    await writeFile(join(derivativeDir, name), bytes)
  }
  const archive = {
    version: 1,
    pages: routeInventory.map(({ pathname, parentPathname }, index) => ({
      pathname, parentPathname: parentPathname === '/' ? null : parentPathname,
      id: String(index), title: 'Synthetic page',
      sections: [{ id: 'section', position: 1, anchors: [], items: [
        { kind: 'text', id: 'copy', order: 1, text: 'Synthetic test content', lang: 'ms', tag: 'p' },
      ] }],
    })),
    media: Object.fromEntries([...media].map(([name, bytes]) => [name, bytes.length])),
  }
  archive.pages[0].sections[0].items.push({
    kind: 'inline', id: 'image', order: 2, position: 1, image: { ...images[0], variants: [] },
  })
  const home = {
    version: 1, motto: 'Synthetic approval test motto',
    home: {
      locale: 'ms', schoolName: copy('Synthetic school'), greeting: copy('Ujian Selamat'),
      seasonalGreeting: copy('Ujian'), banner: images[0], notices: [], shortcuts: [], navigation: [],
      activity: { href: '/aktiviti', title: copy('Ujian'), description: copy('Ujian'), photos: photoIndexes.map(index => images[index]), date: '2026-01-05' },
    },
  }
  const env = {
    SCHOOL_PUBLISHED_ARCHIVE_DIR: archiveDir,
    SCHOOL_PUBLISHED_ARTWORK_FILE: join(artwork, 'bound-public-projection.json'),
    SCHOOL_RELEASE_DRAFT_PROBE_ID: '106',
    SCHOOL_RELEASE_PRIVATE_MEDIA_PROBE_ID: '107',
    SCHOOL_RELEASE_PRIVATE_FILE_PROBE_PATH: '/api/private-media/file/synthetic-probe.webp?prefix=school-media%2Fprivate-media',
    SCHOOL_RELEASE_PILOT_ORIGIN: 'https://school-test.invalid',
    SCHOOL_RELEASE_PREVIEW_BASIC: 'Basic ' + Buffer.from('fixture-user:fixture-password').toString('base64'),
    SCHOOL_RELEASE_APP_DIR: runtime + '-app',
  }
  t.after(() => rm(env.SCHOOL_RELEASE_APP_DIR, { recursive: true, force: true }))
  const manifest = async (homeImages = homeImageBindings(home, archive.media)) => {
    const [archiveBytes, homeBytes] = [archive, home].map(value => Buffer.from(JSON.stringify(value)))
    await writeFile(join(archiveDir, archiveFile), archiveBytes)
    await writeFile(join(archiveDir, homeFile), homeBytes)
    const annex = JSON.stringify({
      schemaVersion: 1, archive: member(archiveFile, archiveBytes),
      files: [member(homeFile, homeBytes)], homeImages,
    })
    await writeFile(join(runtime, 'manifest.json'), annex)
    env.SCHOOL_RELEASE_APPROVED_ANNEX_SHA256 = sha256(annex)
  }
  await manifest()
  const next = join(env.SCHOOL_RELEASE_APP_DIR, '.next')
  await mkdir(join(next, 'static', buildId), { recursive: true })
  await writeFile(join(next, 'BUILD_ID'), buildId)
  await writeFile(join(next, 'static', buildId, '_buildManifest.js'), buildMarker)
  return { env, archive, home, archiveDir, derivativeDir, manifest, media }
}

test('standalone mount gate verifies an independently pinned annex and canonical projection', async t => {
  const staged = await fixture(t)
  const result = await verifyMount(staged.env)
  assert.equal(result.routes.length, routeInventory.length)
  assert.equal(result.homeImages.length, 4)
  assert.equal(result.derivativeCount, 4)
  await assert.rejects(verifyMount({ ...staged.env, SCHOOL_RELEASE_APPROVED_ANNEX_SHA256: '1'.repeat(64) }),
    /independent school approval/)
  await assert.rejects(verifyMount({ ...staged.env, SCHOOL_PUBLISHED_ARTWORK_FILE: join(staged.archiveDir, 'wrong.json') }),
    /same restored release/)
})

test('mount gate rejects missing or replaced projections and derivatives', async t => {
  const staged = await fixture(t)
  const home = join(staged.archiveDir, homeFile)
  const archive = join(staged.archiveDir, archiveFile)
  const [key, bytes] = staged.media.entries().next().value
  const derivative = join(staged.derivativeDir, key)
  const originalHome = await readFile(home)

  await rm(home)
  await assert.rejects(verifyMount(staged.env), /published-home\.json is missing/)
  await writeFile(home, Buffer.alloc(originalHome.length, 65))
  await assert.rejects(verifyMount(staged.env), /published-home\.json differs/)
  await writeFile(home, originalHome)

  await rm(derivative)
  await assert.rejects(verifyMount(staged.env), /derivative directory is incomplete/)
  await writeFile(derivative, Buffer.alloc(bytes.length, 65))
  await assert.rejects(verifyMount(staged.env), /content-addressed digest/)
  await writeFile(derivative, bytes)

  const extra = join(staged.derivativeDir, 'synthetic-extra.webp')
  await writeFile(extra, bytes)
  await assert.rejects(verifyMount(staged.env), /unapproved files/)
  await rm(extra)

  await rm(archive)
  await assert.rejects(verifyMount(staged.env), /published-site\.json is missing/)
  staged.archive.pages.pop()
  await staged.manifest()
  await assert.rejects(verifyMount(staged.env), /canonical school route/)
  staged.archive.pages[0].sections[0].items[1].image.variants.push({
    src: '/api/private-media/file/fixture.webp', width: 320, height: 160,
  })
  staged.archive.pages.push({
    pathname: routeInventory.at(-1).pathname, parentPathname: routeInventory.at(-1).parentPathname,
    id: 'restored-fixture-page', title: 'Synthetic restored test page', sections: [{ items: [] }],
  })
  await staged.manifest()
  await assert.rejects(verifyMount(staged.env), /outside the approved media allowlist/)
})

test('CLI blocks fallback configuration without echoing an input', () => {
  const env = {
    SystemRoot: process.env.SystemRoot, HOME: process.env.HOME,
    SCHOOL_RELEASE_APPROVED_ANNEX_SHA256: 'private-probe-value-do-not-display',
  }
  const run = spawnSync(process.execPath, [script, 'mount'], { cwd: root, env, encoding: 'utf8' })
  assert.equal(run.status, 1)
  assert.match(run.stderr, /Set SCHOOL_PUBLISHED_ARCHIVE_DIR explicitly/)
  assert.doesNotMatch(run.stderr + run.stdout, /private-probe-value-do-not-display/)
})

function pilotFixture(staged, result, scenario = '') {
  const paths = []
  const requests = []
  const response = (status, text = null, headers) => new Response(text, { status, headers })
  const fetcher = async (url, options) => {
    assert.equal(url.origin, staged.env.SCHOOL_RELEASE_PILOT_ORIGIN)
    assert.equal(options.method, 'GET')
    assert.equal(options.redirect, 'manual')
    assert.equal(options.credentials, 'omit')
    assert.equal(Object.hasOwn(options.headers ?? {}, 'cookie'), false)
    const path = url.pathname
    paths.push(path)
    const hasGatewayAccess = Boolean(options.headers?.authorization)
    requests.push({ path, hasGatewayAccess })
    if (!hasGatewayAccess) {
      if (scenario === 'public-pilot' || (scenario === 'public-media' && path.startsWith('/school-media/archive/'))) {
        return response(200, '<h1>Public response</h1>')
      }
      return response(401, null, scenario === 'wrong-challenge' ? undefined : { 'www-authenticate': 'Basic realm="Fixture"' })
    }
    assert.equal(options.headers.authorization, staged.env.SCHOOL_RELEASE_PREVIEW_BASIC)
    const route = result.routes.find(({ pathname }) => pathname === path)
    const archiveMarkup = (sourceId, body = '') => '<div class="school-source-archive" data-source-page="' +
      sourceId + '">' + body + '</div>'
    if (path === '/_next/static/' + buildId + '/_buildManifest.js') {
      return response(200, scenario === 'old-build' ? 'different deployed build' : buildMarker)
    }
    if (path === '/') {
      const locale = url.searchParams.get('lang') === 'ta' ? 'ta' : 'ms'
      const bindings = scenario === 'wrong-order' ? [...result.homeImages].reverse()
        : scenario === 'missing-repeat' ? [...new Map(result.homeImages.map(image => [image.name, image])).values()]
          : result.homeImages
      const images = scenario === 'fallback' ? ['<img src="/school-media/school-banner.png">'] :
        bindings.map(image => '<img src="/_next/image?url=' +
          encodeURIComponent('/school-media/archive/' + image.name) + '&amp;w=640">')
      return response(200, '<h1>' + result.home.motto + '</h1><p>' + result.home.home.greeting[locale] +
        '</p>' + images.join('') + archiveMarkup(route.id))
    }
    if (path === '/aktiviti') {
      return response(200, archiveMarkup(route.id, scenario === 'archive-fallback'
        ? '<p>Fallback link</p>'
        : '<p data-source-id="' + result.archiveProbe.id + '">' + result.archiveProbe.text + '</p>'))
    }
    if (route && path === '/sejarah') {
      if (scenario === 'generic-200') return response(200, '<h1>Generic school page</h1>')
      if (scenario === 'soft-404') {
        return response(200, '<h1>Page not found</h1><script>self.__next_f.push(' +
          JSON.stringify([1, archiveMarkup(route.id)]) + ')</script>')
      }
      if (scenario === 'wrong-page') return response(200, archiveMarkup(result.routes[0].id))
    }
    if (route) return response(200, archiveMarkup(route.id))
    if (path === '/api/school-staff/first-register') return response(404)
    if (path === '/utama') return response(308, null, { location: '/' })
    if (path.startsWith('/school-media/archive/')) {
      const bytes = staged.media.get(path.split('/').at(-1))
      if (!bytes) return response(404)
      return response(200, scenario === 'wrong-media' ? Buffer.alloc(bytes.length) : bytes, { 'content-type': 'image/webp' })
    }
    if (path === '/staff' || path.startsWith('/staff/preview/')) {
      return response(307, null, { location: scenario === 'redirect' ? 'https://external.invalid/admin/login' : '/admin/login' })
    }
    if (path.startsWith('/api/') || path.startsWith('/school-media/authored/')) {
      return response(scenario === 'exposed' ? 200 : 403)
    }
    return response(200)
  }
  return { fetcher, paths, requests }
}

test('pilot gate verifies live responses without staff credentials or writes', async t => {
  const staged = await fixture(t)
  const mounted = await verifyMount(staged.env)
  const { fetcher, paths, requests } = pilotFixture(staged, mounted)
  const result = await verifyPilot(staged.env, mounted, fetcher)
  assert.equal(result.buildId, buildId)
  assert.equal(result.pilotRoutes, routeInventory.length)
  assert.equal(result.boundaryProbes, 4)
  assert.equal(result.privacyProbes, 6)
  assert.deepEqual(requests.slice(0, 4).map(({ hasGatewayAccess }) => hasGatewayAccess), [false, false, false, false])
  assert.ok(requests.slice(4).every(({ hasGatewayAccess }) => hasGatewayAccess))
  assert.ok(paths.includes('/api/private-media/file/synthetic-probe.webp'))
  assert.ok(paths.includes('/school-media/authored/107'))
})

test('pilot gate rejects fallback markup, wrong deployed bytes, exposed routes and static media', async t => {
  const staged = await fixture(t)
  const mounted = await verifyMount(staged.env)
  for (const [scenario, reason] of [
    ['fallback', /approved mounted images/],
    ['wrong-order', /mounted images in order/],
    ['archive-fallback', /approved archive paragraph/],
    ['generic-200', /did not render the approved archive page/],
    ['soft-404', /did not render the approved archive page/],
    ['wrong-page', /did not render the approved archive page/],
    ['old-build', /Pilot Next build marker/],
    ['wrong-media', /Mounted homepage WebP differs/],
    ['redirect', /same-origin login/],
    ['exposed', /Known draft returned HTTP 200/],
  ]) {
    await assert.rejects(verifyPilot(staged.env, mounted, pilotFixture(staged, mounted, scenario).fetcher), reason)
  }
  await mkdir(join(staged.env.SCHOOL_RELEASE_APP_DIR, 'public', 'school-media'), { recursive: true })
  await assert.rejects(verifyPilot(staged.env, mounted, pilotFixture(staged, mounted).fetcher), /Remove bundled public\/school-media/)
})

test('pilot gate rejects a public boundary or an unsupported challenge before requesting approved access', async t => {
  const staged = await fixture(t)
  const mounted = await verifyMount(staged.env)
  for (const scenario of ['public-pilot', 'public-media', 'wrong-challenge']) {
    const { fetcher, requests } = pilotFixture(staged, mounted, scenario)
    await assert.rejects(verifyPilot(staged.env, mounted, fetcher), /Anonymous preview boundary probe/)
    assert.ok(requests.length > 0 && requests.every(({ hasGatewayAccess }) => !hasGatewayAccess))
  }
  const missing = { ...staged.env, SCHOOL_RELEASE_PREVIEW_BASIC: undefined }
  await assert.rejects(verifyPilot(missing, mounted, async () => assert.fail('unexpected network call')),
    /Set SCHOOL_RELEASE_PREVIEW_BASIC explicitly/)
})

test('approved ordered homepage placements accept empty, shorter, and reused activity photos', async t => {
  for (const indexes of [[], [2], [2, 0, 2, 3]]) {
    const staged = await fixture(t, indexes)
    const mounted = await verifyMount(staged.env)
    assert.equal(mounted.homeImages.length, 1 + indexes.length)
    assert.deepEqual(mounted.homeImages.map(({ name }) => name), [
      staged.home.home.banner.src.split('/').at(-1),
      ...staged.home.home.activity.photos.map(({ src }) => src.split('/').at(-1)),
    ])
    await verifyPilot(staged.env, mounted, pilotFixture(staged, mounted).fetcher)

    if (indexes.length > 1) {
      await assert.rejects(verifyPilot(staged.env, mounted, pilotFixture(staged, mounted, 'missing-repeat').fetcher),
        /mounted images in order/)
      await staged.manifest([...mounted.homeImages].reverse())
      await assert.rejects(verifyMount(staged.env), /digests differ from the annex/)
    }
  }
})

test('the local editable pilot on port 3374 cannot enter hosted pilot verification', async t => {
  const staged = await fixture(t)
  for (const origin of ['http://127.0.0.1:3374', 'https://127.0.0.1:3374', 'https://localhost:3374', 'https://[::1]:3374']) {
    const env = { ...staged.env, SCHOOL_RELEASE_PILOT_ORIGIN: origin }
    const mounted = await verifyMount(env)
    await assert.rejects(verifyPilot(env, mounted, async () => assert.fail('unexpected network call')),
      /non-loopback HTTPS origin/)
  }
})
