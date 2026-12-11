import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

export const sourceScope = 'published-anonymous'
export const hash = (value) => createHash('sha256').update(value).digest('hex')
const imagePath = /^\/school-media\/archive\/([a-f0-9]{64}\.webp)$/u
const schoolPath = /^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*\/?)?$/u

function exact(value, message) {
  assert.equal(typeof value, 'string', message)
  return value
}

function optional(value, message) {
  return value === undefined ? undefined : exact(value, message)
}

function stableId(value) {
  assert.ok(typeof value === 'string' && value.length > 0 && value.length <= 500, 'Invalid source ID')
  return value
}

function ordinal(value) {
  assert.ok(Number.isSafeInteger(value) && value >= 0, 'Invalid source order')
  return value
}

function link(value) {
  assert.ok(typeof value === 'string' && !/[\u0000-\u0020\u007f\\]/u.test(value), 'Invalid projected link')
  if (value.startsWith('/') && !value.startsWith('//')) return value
  const url = URL.parse(value)
  assert.ok(url && !url.username && !url.password &&
    ['https:', 'http:', 'mailto:', 'tel:'].includes(url.protocol), 'Invalid projected link')
  return value
}

function imageVariant({ src, width, height }, media) {
  const name = imagePath.exec(src)?.[1]
  assert.ok(name && Object.hasOwn(media, name) && Number.isSafeInteger(media[name]) && media[name] > 0,
    'Image is outside the published derivative allowlist')
  assert.ok(Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0,
    'Invalid approved derivative dimensions')
  return { src, width, height }
}

function placement(source, media) {
  assert.ok(source.image && source.image.variants.length > 0, 'Unresolved image placement')
  return {
    id: stableId(source.id), kind: source.kind, position: ordinal(source.position),
    image: {
      ...imageVariant(source.image, media),
      variants: source.image.variants.map((variant) => imageVariant(variant, media)),
    },
    alt: optional(source.alt, 'Invalid photo alternative'),
    caption: optional(source.caption, 'Invalid photo caption'),
  }
}

function projectItem(source, media) {
  const base = { id: stableId(source.id), kind: source.kind, order: ordinal(source.order) }
  switch (source.kind) {
    case 'inline':
    case 'background':
      return { ...placement(source, media), ...base }
    case 'gallery':
      return { ...base, slides: source.slides.map((slide) => {
        assert.equal(slide.kind, 'slide', 'Unexpected gallery placement kind')
        return placement(slide, media)
      }) }
    case 'text':
      assert.match(source.tag, /^(?:h[1-6]|p|div|li|span|small|blockquote|pre)$/u)
      assert.match(source.lang, /^(?:ms|ta|en)$/u)
      return { ...base, text: exact(source.text, 'Invalid body text'), tag: source.tag, lang: source.lang }
    case 'marquee':
    case 'countdown':
      return {
        ...base, text: exact(source.text, 'Invalid widget text'),
        at: optional(source.at, 'Invalid timestamp'), sourceTime: optional(source.sourceTime, 'Invalid source time'),
      }
    case 'link':
      return { ...base, href: link(source.href), text: exact(source.text, 'Invalid link label') }
    default:
      throw new Error('Unexpected source item kind')
  }
}

export function readPages(projection) {
  assert.equal(projection.version, 1, 'Unsupported published projection')
  assert.ok(Array.isArray(projection.pages) && projection.pages.length && projection.media, 'Missing pages or media')
  const pages = projection.pages.map((page) => {
    assert.ok(schoolPath.test(page.pathname) && page.pathname.length <= 240, 'Invalid school pathname')
    assert.ok(page.title.length > 0 && page.title.length <= 240, 'Invalid source page title length')
    const approved = {
      id: stableId(page.id), pathname: page.pathname, title: exact(page.title, 'Invalid page title'),
      parentPathname: page.parentPathname, headlineId: page.headlineId === undefined ? undefined : stableId(page.headlineId),
      date: optional(page.date, 'Invalid projected date'),
      sections: page.sections.map((section) => ({
        id: stableId(section.id), position: ordinal(section.position),
        anchors: section.anchors.map((anchor) => ({
          id: stableId(anchor.id), anchor: exact(anchor.anchor, 'Invalid section anchor'), href: link(anchor.href),
        })),
        items: section.items.map((item) => projectItem(item, projection.media)),
      })),
    }
    // Reject duplicate editable source keys before making any writes.
    editableRows(approved)
    return approved
  })
  const byPath = new Map(pages.map((page) => [page.pathname, page]))
  assert.equal(byPath.size, pages.length, 'Duplicate school pathname')
  assert.equal(new Set(pages.map(({ id }) => id)).size, pages.length, 'Duplicate page source identity')
  assert.equal(byPath.get('/')?.parentPathname, null, 'Missing root archive page')

  // Resolve and validate parent edges before processing children, regardless of input order.
  const ordered = new Set()
  function visit(page, visiting) {
    if (ordered.has(page)) return
    assert.ok(!visiting.has(page), 'Cyclic archive page hierarchy')
    if (page.parentPathname !== null) {
      const parent = byPath.get(page.parentPathname)
      assert.ok(parent, 'Unknown archive page parent')
      visit(parent, new Set([...visiting, page]))
    }
    ordered.add(page)
  }
  for (const page of pages) visit(page, new Set())
  return [...ordered]
}

export function editableRows(page) {
  const rows = new Map()
  function add(kind, sourceId, value, label) {
    const sourceKey = kind + ':' + sourceId
    assert.ok(!rows.has(sourceKey), 'Duplicate editable source key')
    rows.set(sourceKey, {
      id: hash(page.id + '\0' + sourceKey).slice(0, 24),
      sourceKey, label, value: value ?? '',
    })
  }
  if (!page.headlineId) add('title', page.id, page.title, 'Tajuk halaman')
  for (const section of page.sections) {
    const label = 'Bahagian ' + section.position
    for (const item of section.items) {
      const itemLabel = label + ' · ' + item.order
      if ('text' in item) add('text', item.id, item.text, itemLabel + ' · ' + (item.lang ?? 'Teks'))
      else if (item.kind === 'gallery') {
        for (const slide of item.slides) {
          add('caption', slide.id, slide.caption, itemLabel + ' · Galeri · Gambar ' + slide.position)
        }
      } else add('caption', item.id, item.caption, itemLabel + ' · Kapsyen gambar')
    }
  }
  return [...rows.values()]
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, entry]) => [key, canonical(entry)]))
  }
  return value
}

export const pageFingerprint = (page) => hash(JSON.stringify(canonical(page)))

export function mergePage(document, source) {
  const previous = document.archiveSource.page
  const baseline = new Map(editableRows(previous).map(({ sourceKey, value }) => [sourceKey, value]))
  const staff = new Map(document.archiveEdits.map(({ sourceKey, value }) => [sourceKey, value ?? '']))
  const incoming = editableRows(source)
  const incomingKeys = new Set(incoming.map(({ sourceKey }) => sourceKey))
  const conflicts = []
  for (const [key, old] of baseline) {
    if (!staff.has(key)) conflicts.push({ kind: 'missing-editorial-row', key })
    else if (!incomingKeys.has(key) && staff.get(key) !== old) conflicts.push({ kind: 'edited-row-removed', key })
  }
  const archiveEdits = incoming.map((row) => {
    const old = baseline.get(row.sourceKey)
    const current = staff.get(row.sourceKey)
    if (old === undefined || current === undefined || current === old) return row
    if (row.value !== old && row.value !== current) conflicts.push({ kind: 'both-changed', key: row.sourceKey })
    return { ...row, value: current }
  })
  return { archiveEdits, conflicts }
}
