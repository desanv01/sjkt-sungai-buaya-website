import assert from 'node:assert/strict'
import { isApprovedArtworkText, sha256, transcriptPlacementKey } from '../../scripts/migration/artwork/project-transcripts.mjs'

export const derivativeFile = /^[a-f0-9]{64}\.webp$/u
export const publicImagePath = '/school-media/archive/'
const contactOrSecret = /https?:|www\.|@|[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]|\b\d{6,}\b|(?:\+?\d[\d ()-]{7,}\d)|\b(?:file|mailto|gdrive|sourceId|access code|pairing code|device code|kod akses|kod peranti|kata laluan|password|api key|secret|credential|token)\s*[:=]/iu

function fields(value, required, optional = []) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value), 'Expected a public projection object.')
  assert.ok(required.every(key => Object.hasOwn(value, key)) &&
    Object.keys(value).every(key => required.includes(key) || optional.includes(key)), 'Unexpected public projection fields.')
}

function safeText(value, limit) {
  assert.ok(typeof value === 'string' && value.trim() && value.length <= limit &&
    !contactOrSecret.test(value), 'Invalid, private, or unapproved projection text.')
}

function localized(value) {
  fields(value, ['ms'], ['ta'])
  safeText(value.ms, 16_000)
  if (value.ta !== undefined) safeText(value.ta, 16_000)
}

function internalLink(value) {
  assert.ok(typeof value === 'string' && value.length <= 240 &&
    /^\/(?!\/)[a-z0-9/-]*(?:\?[a-z0-9=&-]+)?(?:#[a-z0-9-]+)?$/iu.test(value), 'Expected an internal school link.')
}

function date(value) {
  assert.ok(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(value), 'Expected a calendar day.')
  const parsed = new Date(value + 'T00:00:00Z')
  assert.ok(Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value, 'Invalid calendar day.')
}

function navigation(value, depth = 0) {
  assert.ok(depth <= 8 && Array.isArray(value) && value.length <= 100, 'Invalid school navigation.')
  for (const item of value) {
    fields(item, ['id', 'label', 'children'], ['href'])
    safeText(item.id, 120)
    localized(item.label)
    if (item.href !== undefined) internalLink(item.href)
    navigation(item.children, depth + 1)
  }
}

function mediaName(src, media) {
  assert.ok(typeof src === 'string' && src.startsWith(publicImagePath), 'Expected an approved archive derivative.')
  const name = src.slice(publicImagePath.length)
  assert.ok(derivativeFile.test(name) && Object.hasOwn(media, name), 'Image is outside the archive allowlist.')
  return name
}

export function archiveBindings(archive) {
  assert.ok(archive?.version === 1 && Array.isArray(archive.pages) && archive.pages.length > 0 &&
    archive.media && typeof archive.media === 'object' && !Array.isArray(archive.media), 'Invalid published archive projection.')
  for (const [name, size] of Object.entries(archive.media)) {
    assert.ok(derivativeFile.test(name) && Number.isSafeInteger(size) && size > 12 && size <= 64 * 1024 * 1024,
      'Invalid derivative filename or size in the archive allowlist.')
  }
  const artwork = new Map()
  const alternatives = new Set()
  for (const page of archive.pages) {
    for (const section of page.sections) {
      for (const item of section.items) {
        const placements = item.kind === 'gallery' ? item.slides : [item]
        for (const placement of placements) {
          if (!placement.image) continue
          const { src } = placement.image
          mediaName(src, archive.media)
          const key = transcriptPlacementKey(placement.id)
          assert.ok(!artwork.has(key), 'Duplicate image placement in the archive.')
          artwork.set(key, src)
          alternatives.add(sha256(placement.id) + ':' + src)
        }
      }
    }
  }

  return { media: archive.media, artwork, alternatives }
}

export function homeImageBindings(projection, media) {
  fields(projection, ['version', 'motto', 'home'])
  assert.equal(projection.version, 1, 'Unsupported homepage projection.')
  safeText(projection.motto, 300)
  const { home } = projection
  fields(home, ['locale', 'schoolName', 'banner', 'greeting', 'seasonalGreeting', 'notices', 'shortcuts', 'activity', 'navigation'])
  assert.ok(home.locale === 'ms' || home.locale === 'ta', 'Invalid homepage language.')
  for (const copy of [home.schoolName, home.greeting, home.seasonalGreeting]) localized(copy)
  assert.ok(Array.isArray(home.notices) && home.notices.length <= 100, 'Invalid homepage notices.')
  for (const item of home.notices) {
    fields(item, ['id', 'title', 'year'], ['date', 'href'])
    safeText(item.id, 120)
    localized(item.title)
    assert.ok(Number.isSafeInteger(item.year) && item.year >= 1900 && item.year <= 2200)
    if (item.date !== undefined) date(item.date)
    if (item.href !== undefined) internalLink(item.href)
  }
  assert.ok(Array.isArray(home.shortcuts) && home.shortcuts.length <= 100, 'Invalid homepage shortcuts.')
  for (const item of home.shortcuts) {
    fields(item, ['label', 'href'])
    localized(item.label)
    internalLink(item.href)
  }
  navigation(home.navigation)
  fields(home.activity, ['title', 'description', 'href', 'date', 'photos'])
  localized(home.activity.title)
  localized(home.activity.description)
  internalLink(home.activity.href)
  date(home.activity.date)
  assert.ok(Array.isArray(home.activity.photos) && home.activity.photos.length === 3, 'Expected three approved activity photos.')
  const views = [home.banner, ...home.activity.photos].map(image => {
    fields(image, ['src', 'width', 'height', 'alt'], ['caption'])
    const name = mediaName(image.src, media)
    safeText(image.alt, 420)
    if (image.caption !== undefined) localized(image.caption)
    for (const value of [image.width, image.height]) {
      assert.ok(Number.isSafeInteger(value) && value > 0 && value <= 30_000, 'Invalid homepage image dimensions.')
    }
    return { name, sha256: name.slice(0, -5), bytes: media[name], width: image.width, height: image.height }
  })
  assert.ok(new Set(views.map(image => image.name)).size === 4, 'Expected four distinct approved homepage assets.')
  return views
}

export function validateArtwork(document, approved) {
  fields(document, ['schemaVersion', 'transcripts'])
  assert.equal(document.schemaVersion, 1)
  assert.ok(Array.isArray(document.transcripts))
  const seen = new Set()
  for (const entry of document.transcripts) {
    fields(entry, ['placementKey', 'partial', 'passages', 'src'])
    assert.ok(!seen.has(entry.placementKey) && typeof entry.src === 'string' &&
      approved.get(entry.placementKey) === entry.src, 'Artwork transcript is outside its approved placement.')
    seen.add(entry.placementKey)
    assert.ok(typeof entry.partial === 'boolean' && Array.isArray(entry.passages) && entry.passages.length > 0)
    for (const passage of entry.passages) {
      fields(passage, ['lang', 'role', 'text'])
      assert.ok(['ms', 'ta', 'ta-Latn'].includes(passage.lang) && ['heading', 'text'].includes(passage.role))
      assert.ok(isApprovedArtworkText(passage.text), 'An artwork passage contains unapproved content.')
      safeText(passage.text, 16_000)
    }
  }
  return document.transcripts.length
}

export function validateAlternatives(document, approved) {
  fields(document, ['version', 'alternatives'])
  assert.equal(document.version, 1)
  assert.ok(document.alternatives && typeof document.alternatives === 'object' && !Array.isArray(document.alternatives))
  for (const [key, value] of Object.entries(document.alternatives)) {
    assert.ok(approved.has(key), 'Image alternative is outside its approved placement.')
    safeText(value, 420)
  }
  return Object.keys(document.alternatives).length
}
