import { createHash } from 'node:crypto'
import { lstat, open, readdir, readFile, realpath } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  archiveBindings, derivativeFile, homeImageBindings, publicImagePath, validateAlternatives, validateArtwork,
} from './curated-projection.mjs'

const annexFile = 'manifest.json'
const archiveFile = 'published-site.json'
const homeFile = 'published-home.json'
const altFile = 'image-alternatives.json'
const artworkFile = 'bound-public-projection.json'
const digestPattern = /^[a-f0-9]{64}$/u
const maxProjection = 16 * 1024 * 1024
const routeContract = new URL('../../web/src/domain/legacy-routes.json', import.meta.url)
const json = bytes => JSON.parse(bytes.toString('utf8'))
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

export class ReleaseError extends Error {}

export function check(condition, message) {
  if (!condition) throw new ReleaseError(message)
}

export function required(env, name) {
  const value = env[name]?.trim()
  check(value, `Set ${name} explicitly.`)
  return value
}

export function absolute(env, name) {
  const path = required(env, name)
  check(isAbsolute(path), `${name} must be an absolute path.`)
  return resolve(path)
}

export async function directory(path, label) {
  try {
    const info = await lstat(path)
    check(info.isDirectory() && await realpath(path) === path, `${label} must be a regular, unlinked directory.`)
  } catch (error) {
    if (error instanceof ReleaseError) throw error
    throw new ReleaseError(`${label} is missing or unreadable.`)
  }
}

export async function regularBytes(path, label, limit = maxProjection) {
  let file
  try {
    const entry = await lstat(path)
    check(entry.isFile() && !entry.isSymbolicLink(), `${label} must be a regular, unlinked file.`)
    file = await open(path)
    const before = await file.stat({ bigint: true })
    check(before.size > 0n && before.size <= BigInt(limit), `${label} has an invalid size.`)
    const body = await file.readFile()
    const after = await file.stat({ bigint: true })
    check(BigInt(body.length) === before.size && after.mtimeNs === before.mtimeNs && after.size === before.size,
      `${label} changed during verification.`)
    return body
  } catch (error) {
    if (error instanceof ReleaseError) throw error
    throw new ReleaseError(`${label} is missing or unreadable.`)
  } finally {
    await file?.close()
  }
}

function projection(bytes, validate, message) {
  try {
    return validate(json(bytes))
  } catch {
    throw new ReleaseError(message)
  }
}

async function checkEntries(dir, expected, label) {
  const actual = new Set(await readdir(dir))
  for (const name of expected) {
    check(actual.has(name), `${label} is incomplete. Restore the approved release.`)
  }
  check(actual.size === expected.length, `${label} contains unapproved files. Restore the approved release.`)
}

function manifestPart(value, name) {
  return value && Object.keys(value).length === 3 && value.name === name &&
    Number.isSafeInteger(value.bytes) && value.bytes > 0 && value.bytes <= maxProjection &&
    digestPattern.test(value.sha256)
}

async function matchingFile(path, part) {
  const label = 'Approved ' + part.name
  const bytes = await regularBytes(path, label, part.bytes)
  check(bytes.length === part.bytes && sha256(bytes) === part.sha256,
    `${label} differs from the reviewed annex.`)
  return bytes
}

function canonicalArchive(archive, expected) {
  const pages = new Map(archive.pages.map(page => [page.pathname, page]))
  check(archive.pages.length === expected.length && pages.size === expected.length &&
    expected.every(({ pathname, parentPathname }) => {
      const page = pages.get(pathname)
      // The archived root-level pages encode the canonical home parent as null.
      return page && (page.parentPathname === parentPathname ||
        (parentPathname === '/' && page.parentPathname === null))
    }),
  'Published archive does not match the canonical school route and parent inventory.')
  const archiveIds = new Set()
  for (const page of pages.values()) {
    check(typeof page.id === 'string' && page.id.trim() && !archiveIds.has(page.id),
      'Every canonical archive page needs a unique rendered source identifier.')
    archiveIds.add(page.id)
    check(typeof page.title === 'string' && page.title.trim() && page.sections.length > 0,
      'A canonical archive page has no approved content.')
    for (const { items } of page.sections) {
      for (const item of items) {
        for (const { image } of item.kind === 'gallery' ? item.slides : [item]) {
          if (!image) continue
          check(Array.isArray(image.variants) && image.variants.every(({ src }) => {
            const name = typeof src === 'string' && src.startsWith(publicImagePath) && src.slice(publicImagePath.length)
            return name && derivativeFile.test(name) && Object.hasOwn(archive.media, name)
          }), 'An archive image variant is outside the approved media allowlist.')
        }
      }
    }
  }
  return [...pages.values()].map(({ pathname, id }) => ({ pathname, id }))
}

export async function verifyMount(env) {
  const archiveDir = absolute(env, 'SCHOOL_PUBLISHED_ARCHIVE_DIR')
  const artPath = absolute(env, 'SCHOOL_PUBLISHED_ARTWORK_FILE')
  const approvedSha = required(env, 'SCHOOL_RELEASE_APPROVED_ANNEX_SHA256').toLowerCase()
  check(digestPattern.test(approvedSha), 'Use the independently recorded SHA-256 of the approved annex manifest.')
  const mount = dirname(archiveDir)
  const artworkDir = join(mount, 'artwork')
  check(archiveDir === join(mount, 'archive') && artPath === join(artworkDir, artworkFile),
    'Configure the archive and artwork paths from the same restored release.')
  await directory(mount, 'Restored release mount')
  const manifestBytes = await regularBytes(join(mount, annexFile), 'Approved annex manifest')
  check(sha256(manifestBytes) === approvedSha, 'Annex manifest SHA-256 differs from the independent school approval.')
  const manifest = projection(manifestBytes, value => value, 'Approved annex manifest is invalid JSON.')
  check(manifest && Object.keys(manifest).length === 4 && manifest.schemaVersion === 1 &&
    manifestPart(manifest.archive, archiveFile) && Array.isArray(manifest.files) &&
    Array.isArray(manifest.homeImages) && manifest.homeImages.length > 0,
  'Approved annex manifest has an invalid shape.')
  const parts = new Map()
  for (const part of manifest.files) {
    const name = part?.name
    check([homeFile, altFile, artworkFile].includes(name) && !parts.has(name) && manifestPart(part, name),
      'Approved annex contains an unknown, duplicate or invalid member.')
    parts.set(name, part)
  }
  check(parts.has(homeFile), 'Approved annex is missing the mounted homepage.')
  await directory(archiveDir, 'Published archive directory')
  await directory(artworkDir, 'Published artwork directory')
  await checkEntries(mount, [annexFile, 'archive', 'artwork'], 'Restored release mount')
  const archiveBytes = await matchingFile(join(archiveDir, archiveFile), manifest.archive)
  const homeBytes = await matchingFile(join(archiveDir, homeFile), parts.get(homeFile))
  const archive = projection(archiveBytes, value => value, 'Published archive is invalid JSON.')
  const bindings = projection(archiveBytes, archiveBindings, 'Published archive projection or media bindings are invalid.')
  const canonical = json(await readFile(routeContract))
  const routes = canonicalArchive(archive, canonical)
  const activityPage = archive.pages.find(page => page.pathname === '/aktiviti')
  const archiveProbe = activityPage.sections.flatMap(section => section.items)
    .find(item => item.kind === 'text' && item.tag === 'p' && typeof item.id === 'string' &&
      typeof item.text === 'string' && item.text.trim())
  const home = projection(homeBytes, value => value, 'Published homepage is invalid JSON.')
  const homeImages = projection(homeBytes, value => homeImageBindings(value, bindings.media),
    'Published homepage or its approved image bindings are invalid.')
  check(JSON.stringify(homeImages) === JSON.stringify(manifest.homeImages),
    'Approved homepage image digests differ from the annex.')

  if (parts.has(altFile)) {
    const bytes = await matchingFile(join(archiveDir, altFile), parts.get(altFile))
    projection(bytes, value => validateAlternatives(value, bindings.alternatives), 'Published image alternatives do not match approved placements.')
  }
  if (parts.has(artworkFile)) {
    const bytes = await matchingFile(artPath, parts.get(artworkFile))
    projection(bytes, value => validateArtwork(value, bindings.artwork), 'Published artwork does not match approved placements.')
  }
  await checkEntries(archiveDir, [archiveFile, homeFile, 'derivatives', ...(parts.has(altFile) ? [altFile] : [])], 'Published archive directory')
  await checkEntries(artworkDir, parts.has(artworkFile) ? [artworkFile] : [], 'Published artwork directory')
  const derivativeDir = join(archiveDir, 'derivatives')
  await directory(derivativeDir, 'Published derivative directory')
  const entries = Object.entries(bindings.media)
  await checkEntries(derivativeDir, entries.map(([name]) => name), 'Published derivative directory')
  for (let start = 0; start < entries.length; start += 8) {
    await Promise.all(entries.slice(start, start + 8).map(async ([name, length]) => {
      const bytes = await regularBytes(join(derivativeDir, name), 'An approved WebP derivative', length)
      check(bytes.length === length && sha256(bytes) + '.webp' === name &&
        bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP',
      'An approved WebP derivative differs from its content-addressed digest.')
    }))
  }
  return {
    annexSha256: approvedSha, archiveSha256: manifest.archive.sha256, homepageSha256: parts.get(homeFile).sha256,
    routes, archiveProbe, home, homeImages, derivativeCount: entries.length, media: bindings.media,
  }
}

async function packageMarker(env) {
  const app = absolute(env, 'SCHOOL_RELEASE_APP_DIR')
  await directory(app, 'Release application directory')
  const schoolMedia = join(app, 'public', 'school-media')
  const staticCopy = await lstat(schoolMedia).catch(error => {
    if (error.code !== 'ENOENT') throw error
  })
  check(!staticCopy, 'Remove bundled public/school-media. Use the approved mounted derivatives and access checks.')
  const build = join(app, '.next')
  await directory(build, 'Production Next build directory')
  const buildId = (await regularBytes(join(build, 'BUILD_ID'), 'Production Next build ID', 128)).toString('utf8').trim()
  check(/^[a-zA-Z0-9_-]+$/u.test(buildId), 'Production Next build ID is invalid.')
  const relative = ['static', buildId, '_buildManifest.js']
  const marker = await regularBytes(join(build, ...relative), 'Production Next build marker')
  return { buildId, path: '/_next/' + relative.join('/'), bytes: marker.length, digest: sha256(marker) }
}

function pilotOrigin(env) {
  let url
  try {
    url = new URL(required(env, 'SCHOOL_RELEASE_PILOT_ORIGIN'))
  } catch (error) {
    if (error instanceof ReleaseError) throw error
  }
  const host = url?.hostname.toLowerCase() ?? ''
  const loopback = host === 'localhost' || host.endsWith('.localhost') || /^127\.(?:\d{1,3}\.){2}\d{1,3}$/u.test(host) ||
    host === '0.0.0.0' || host === '[::]' || host === '[::1]' || host.startsWith('[::ffff:7f')
  check(!loopback && url?.protocol === 'https:' && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash,
    'SCHOOL_RELEASE_PILOT_ORIGIN must be a non-loopback HTTPS origin.')
  return url.origin
}

function privacyProbes(env, origin) {
  const draft = required(env, 'SCHOOL_RELEASE_DRAFT_PROBE_ID')
  const media = required(env, 'SCHOOL_RELEASE_PRIVATE_MEDIA_PROBE_ID')
  const file = required(env, 'SCHOOL_RELEASE_PRIVATE_FILE_PROBE_PATH')
  check([draft, media].every(id => /^[1-9][0-9]{0,14}$/u.test(id)), 'Use known synthetic CMS record IDs for the privacy probes.')
  check(/^\/api\/private-media\/file\/[a-z0-9][a-z0-9._%-]*(?:\?[^#\s\\]+)?$/iu.test(file),
    'Provide the exact private file probe path from the known synthetic media record.')
  const url = new URL(file, origin)
  check(url.origin === origin && url.pathname.startsWith('/api/private-media/file/') &&
    !/%(?:2f|5c|00)/iu.test(url.pathname), 'The private file probe must remain on its protected media route.')
  return {
    staff: ['/staff', '/staff/preview/' + draft],
    private: [
      ['/api/school-content/' + draft + '?draft=true', 'Known draft'],
      ['/api/private-media/' + media, 'Known private media metadata'],
      [url.pathname + url.search, 'Known private media bytes'],
      ['/school-media/authored/' + media, 'Unpublished authored photo'],
    ],
  }
}

async function boundedBody(response, limit, label) {
  const parts = []
  let size = 0
  try {
    for await (const chunk of response.body ?? []) {
      size += chunk.byteLength
      check(size <= limit, label + ' exceeded its expected response size.')
      parts.push(chunk)
    }
  } catch (error) {
    if (error instanceof ReleaseError) throw error
    throw new ReleaseError(label + ' body could not be verified.')
  }
  return Buffer.concat(parts, size)
}

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const decodeEntities = html => html.replace(/&(#x[0-9a-f]+|#[0-9]+|amp|lt|gt|quot|apos|nbsp);/giu, (token, entity) => {
  if (!entity.startsWith('#')) return entities[entity.toLowerCase()] ?? token
  const code = /^#x/iu.test(entity) ? parseInt(entity.slice(2), 16) : Number(entity.slice(1))
  return code <= 0x10ffff ? String.fromCodePoint(code) : token
})
const normalizeCopy = value => value.normalize('NFC').replace(/\s+/gu, ' ').trim()

const renderedHtml = html => html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/giu, '')
const visibleCopy = html => normalizeCopy(decodeEntities(html.replace(/<[^>]*>/gu, ' ')))

function verifyArchiveMarkup(html, pageId, label) {
  const pageIds = [...html.matchAll(/<div\b[^>]*\sdata-source-page="([^"]+)"/giu)]
    .map(match => decodeEntities(match[1]))
  check(pageIds.includes(pageId), label + ' did not render the approved archive page.')
}

function verifyHomeHtml(rendered, result, locale, origin) {
  const visible = visibleCopy(rendered)
  const copy = result.home.home.greeting[locale] ?? result.home.home.greeting.ms
  check(visible.includes(normalizeCopy(result.home.motto)) && visible.includes(normalizeCopy(copy)),
    'Pilot homepage did not render the approved mounted motto and greeting.')
  const approvedImages = result.homeImages.map(image => publicImagePath + image.name)
  let nextImage = 0
  for (const match of rendered.matchAll(/<img\b[^>]*?\s+src="([^"]+)"[^>]*>/giu)) {
    const source = new URL(decodeEntities(match[1]), origin)
    if (source.origin !== origin) continue
    const path = source.pathname === '/_next/image' ? source.searchParams.get('url') : source.pathname
    if (path === approvedImages[nextImage]) nextImage++
  }
  check(nextImage === approvedImages.length,
    'Pilot homepage did not render the approved mounted images in order.')
}

export async function verifyPilot(env, result, fetcher = fetch) {
  const origin = pilotOrigin(env)
  const probes = privacyProbes(env, origin)
  const marker = await packageMarker(env)
  check(result.archiveProbe, 'The approved activity projection needs a rendered archive paragraph for the pilot check.')
  const authorization = required(env, 'SCHOOL_RELEASE_PREVIEW_BASIC')
  check(/^Basic [a-z0-9+/]+={0,2}$/iu.test(authorization),
    'SCHOOL_RELEASE_PREVIEW_BASIC must be a preview gateway Basic authorization value.')
  const headers = { authorization }
  const get = async (path, label, throughGateway = true) => {
    try {
      return await fetcher(new URL(path, origin), {
        method: 'GET', headers: throughGateway ? headers : undefined, redirect: 'manual',
        credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15_000),
      })
    } catch {
      throw new ReleaseError(label + ' could not be reached.')
    }
  }
  const expectStatus = async (path, label, statuses) => {
    const response = await get(path, label)
    const { status } = response
    const location = response.headers.get('location')
    await response.body?.cancel()
    check(statuses.includes(status), `${label} returned HTTP ${status}. Expected ${statuses.join(' or ')}.`)
    return location
  }
  const expectBytes = async (path, label, length, digest, mime) => {
    const response = await get(path, label)
    const valid = response.status === 200 && (!mime || response.headers.get('content-type')?.split(';')[0] === mime)
    if (!valid) {
      await response.body?.cancel()
      throw new ReleaseError(`${label} returned HTTP ${response.status} or an unexpected content type.`)
    }
    const bytes = await boundedBody(response, length, label)
    check(bytes.length === length && sha256(bytes) === digest, label + ' differs from the approved release bytes.')
  }

  // Use an independent request without either gateway access or a staff session.
  const boundary = ['/', '/aktiviti', publicImagePath + result.homeImages[0].name, '/staff']
  for (const [index, path] of boundary.entries()) {
    const label = 'Anonymous preview boundary probe ' + (index + 1)
    const response = await get(path, label, false)
    const challenges = response.headers.get('www-authenticate') ?? ''
    await response.body?.cancel()
    check(response.status === 401 && /(?:^|,\s*)Basic(?:\s|$)/iu.test(challenges),
      `${label} must return HTTP 401 with a Basic challenge. Received HTTP ${response.status}.`)
  }

  const readPage = async (path, label) => {
    const response = await get(path, label)
    if (response.status !== 200) {
      await response.body?.cancel()
      throw new ReleaseError(`${label} returned HTTP ${response.status}.`)
    }
    return renderedHtml((await boundedBody(response, 8 * 1024 * 1024, label)).toString('utf8'))
  }
  await expectBytes(marker.path, 'Pilot Next build marker', marker.bytes, marker.digest)
  const homeId = result.routes.find(route => route.pathname === '/').id
  for (const locale of ['ms', 'ta']) {
    const html = await readPage(locale === 'ms' ? '/' : '/?lang=ta', 'Pilot homepage')
    verifyArchiveMarkup(html, homeId, 'Pilot homepage')
    verifyHomeHtml(html, result, locale, origin)
  }
  for (const [index, { pathname, id }] of result.routes.entries()) {
    if (pathname === '/') continue
    const label = 'Canonical archive page ' + (index + 1)
    const html = await readPage(pathname, label)
    verifyArchiveMarkup(html, id, label)
    if (pathname === '/aktiviti') {
      const sourceIds = new Set([...html.matchAll(/\bdata-source-id="([^"]+)"/gu)].map(match => decodeEntities(match[1])))
      check(sourceIds.has(result.archiveProbe.id) && visibleCopy(html).includes(normalizeCopy(result.archiveProbe.text)),
        'Pilot activity page did not render the approved archive paragraph.')
    }
  }
  const legacy = await expectStatus('/utama', 'Legacy homepage alias', [308])
  check(legacy && new URL(legacy, origin).href === origin + '/', 'Legacy homepage alias did not redirect to the canonical homepage.')
  for (const image of result.homeImages) {
    await expectBytes(publicImagePath + image.name, 'Mounted homepage WebP', image.bytes, image.sha256, 'image/webp')
  }
  const unlisted = '0'.repeat(64) + '.webp'
  check(!Object.hasOwn(result.media, unlisted), 'The unlisted media probe must be outside the approved allowlist.')
  await expectStatus(publicImagePath + unlisted, 'Unlisted archive asset', [404])
  await expectStatus('/admin/login', 'Staff login page', [200])
  await expectStatus('/api/school-staff/first-register', 'Production first-user route', [404])
  for (const path of probes.staff) {
    const location = await expectStatus(path, 'Anonymous staff route', [307, 308])
    const target = location && new URL(location, origin)
    check(target && target.origin === origin && target.pathname === '/admin/login',
      'An anonymous staff route did not redirect to the same-origin login.')
  }
  for (const [path, label] of probes.private) {
    await expectStatus(path, label, [401, 403, 404])
  }
  return { buildId: marker.buildId, pilotRoutes: result.routes.length, boundaryProbes: boundary.length, privacyProbes: probes.staff.length + probes.private.length }
}

async function main() {
  const [mode, ...extra] = process.argv.slice(2)
  check(['mount', 'pilot'].includes(mode) && extra.length === 0,
    'Usage: node ops/release/production-preflight.mjs <mount|pilot>')
  const result = await verifyMount(process.env)
  const pilot = mode === 'pilot' ? await verifyPilot(process.env, result) : undefined
  const { annexSha256, archiveSha256, homepageSha256, routes, homeImages, derivativeCount } = result
  console.log(JSON.stringify({
    result: mode === 'pilot' ? 'pilot-verified' : 'mount-verified',
    annexSha256, archiveSha256, homepageSha256, canonicalPages: routes.length,
    derivatives: derivativeCount, homepageImages: homeImages.length,
    ...pilot,
  }))
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await main()
  } catch (error) {
    const reason = error instanceof ReleaseError ? error.message : 'Could not verify the approved release inputs.'
    console.error('Production release blocked. ' + reason)
    process.exitCode = 1
  }
}
