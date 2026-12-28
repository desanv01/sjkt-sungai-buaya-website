import { applyArchiveDesign, type PageDesign } from '../domain/page-design'
import type { Locale, PublicImage } from '../domain/public'
import type { ArchiveImage, ArchiveItem, ArchivePage, ArchivePlacement, ArchiveSection } from '../lib/public/published-archive'
import { isCalendarDay } from '../domain/publication'
import { isSchoolPath } from './fields'

type Row = Record<string, unknown>

function object(value: unknown): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid archive object')
  return value as Row
}

function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error('Invalid archive list')
  return value
}

function text(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Invalid archive text')
  return value
}

function optionalText(value: unknown) {
  return value == null ? undefined : text(value)
}

function id(value: unknown) {
  const result = text(value)
  if (!result || result.length > 500) throw new Error('Invalid archive identifier')
  return result
}

function order(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error('Invalid archive order')
  return value
}

function link(value: unknown) {
  const href = text(value)
  if (href.includes('\\') || [...href].some((character) => {
    const code = character.charCodeAt(0)
    return code <= 32 || code === 127
  })) throw new Error('Invalid archive link')
  if (href.startsWith('/') && !href.startsWith('//')) return href
  const url = URL.parse(href)
  if (url && !url.username && !url.password && ['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol)) return href
  throw new Error('Invalid archive link protocol')
}

function variant(value: unknown): Omit<ArchiveImage, 'variants'> {
  const data = object(value)
  const src = text(data.src)
  const width = order(data.width)
  const height = order(data.height)
  if (!/^\/school-media\/archive\/[a-f0-9]{64}\.webp$/u.test(src) || !width || !height) {
    throw new Error('Invalid archive derivative')
  }
  return { src, width, height }
}

function image(value: unknown): ArchiveImage | null {
  if (value === null) return null
  const variants = list(object(value).variants).map(variant)
  if (!variants.length) throw new Error('Missing archive variants')
  return { ...variant(value), variants }
}

function placement(value: unknown, read: ReadEdit): ArchivePlacement {
  const data = object(value)
  const sourceId = id(data.id)
  return {
    id: sourceId, position: order(data.position), image: image(data.image),
    alt: optionalText(data.alt), caption: read(`caption:${sourceId}`, optionalText(data.caption)),
  }
}

type ReadEdit = <T extends string | undefined>(key: string, original: T) => T | string

function item(value: unknown, read: ReadEdit): ArchiveItem {
  const data = object(value)
  const base = { id: id(data.id), order: order(data.order) }
  switch (data.kind) {
    case 'inline':
    case 'background':
      return { ...placement(data, read), ...base, kind: data.kind }
    case 'gallery':
      return { ...base, kind: data.kind, slides: list(data.slides).map((slide) => placement(slide, read)) }
    case 'text': {
      const lang = text(data.lang)
      const tag = text(data.tag)
      if (!/^(?:ms|ta|en)$/u.test(lang) || !/^(?:h[1-6]|p|div|li|span|small|blockquote|pre)$/u.test(tag)) {
        throw new Error('Invalid archive text metadata')
      }
      return { ...base, kind: data.kind, lang, tag, text: read(`text:${base.id}`, text(data.text)) }
    }
    case 'link':
      return { ...base, kind: data.kind, href: link(data.href), text: read(`text:${base.id}`, text(data.text)) }
    case 'countdown':
    case 'marquee':
      return {
        ...base, kind: data.kind, text: read(`text:${base.id}`, text(data.text)),
        at: optionalText(data.at), sourceTime: optionalText(data.sourceTime),
      }
    default:
      throw new Error('Invalid archive item')
  }
}

function section(value: unknown, read: ReadEdit): ArchiveSection {
  const data = object(value)
  return {
    id: id(data.id), position: order(data.position),
    anchors: list(data.anchors).map((value) => {
      const anchor = object(value)
      return { id: id(anchor.id), anchor: text(anchor.anchor), href: link(anchor.href) }
    }),
    items: list(data.items).map((value) => item(value, read)),
  }
}

export function projectReleasedArchive(doc: Row, pathname: string, locale: Locale = 'ms', images?: ReadonlyMap<number,PublicImage>): ArchivePage | undefined {
  try {
    const source = object(doc.archiveSource)
    const page = object(source.page)
    const sourceId = id(page.id)
    if (source.version !== 1 || source.scope !== 'published-anonymous' ||
        sourceId !== doc.archiveSourceId || !isSchoolPath(page.pathname) ||
        (page.parentPathname !== null && !isSchoolPath(page.parentPathname))) return

    const values = new Map<string, string>()
    for (const value of list(doc.archiveEdits)) {
      const edit = object(value)
      const key = id(edit.sourceKey)
      if (values.has(key)) return
      values.set(key, optionalText(edit.value) ?? '')
    }
    const read: ReadEdit = (key, original) => values.get(key) ?? original
    const headlineId = optionalText(page.headlineId)
    return applyArchiveDesign({
      id: sourceId, pathname, parentPathname: page.parentPathname,
      title: read(headlineId ? `text:${headlineId}` : `title:${sourceId}`, text(page.title)),
      headlineId, date: typeof page.date === 'string' && isCalendarDay(page.date) ? page.date : undefined,
      sections: list(page.sections).map((value) => section(value, read)),
    }, (doc.pageDesign ?? {}) as PageDesign, locale, images)
  } catch {
    return undefined
  }
}
