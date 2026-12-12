import type { Payload, PayloadRequest, TypedUser } from 'payload'
import type { Localized, Locale, PublicHomeData, PublicImage } from '../domain/public'
import { isCalendarDay } from '../domain/publication'
import { publicSample } from '../lib/public/content'
import { MEDIA, relationshipId } from './access'
import { schoolImageTypes } from './author-photo'
import { isSchoolPath } from './fields'

type Row = Record<string, unknown>

function row(value: unknown): Row {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {}
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined
}

function localized(value: unknown, fallback: Localized): Localized {
  const { ms, ta } = row(value)
  return { ms: text(ms) ?? fallback.ms, ta: text(ta) ?? fallback.ta }
}

function path(value: unknown): string | undefined {
  return isSchoolPath(value) ? value : undefined
}

function day(value: unknown): string | undefined {
  return typeof value === 'string' && isCalendarDay(value) ? value : undefined
}

export function privateImage(doc: Row, origin: string): PublicImage | undefined {
  const { url, alt, width, height, mimeType } = doc
  if (!schoolImageTypes.some((type) => type === mimeType) || typeof url !== 'string' ||
      typeof alt !== 'string' || typeof width !== 'number' || typeof height !== 'number' ||
      !Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) return
  const fileURL = URL.parse(url, origin)
  if (!fileURL || fileURL.origin !== origin || !fileURL.pathname.startsWith(`/api/${MEDIA}/file/`) ||
      fileURL.username || fileURL.password || fileURL.hash) return
  return { src: fileURL.pathname + fileURL.search, alt, width, height }
}

export const homeProjectionSelection = {
  schoolName: true,
  greeting: true,
  seasonalGreeting: true,
  banner: true,
  notices: true,
  hideMountedNotices: true,
  shortcuts: true,
  activity: { title: true, description: true, href: true, date: true, photos: true, hideMountedPhotos: true },
} as const

export function homeMediaIds(doc: Row) {
  const home = row(doc.home)
  const activity = row(home.activity)
  const photoIds = Array.isArray(activity.photos) ? activity.photos.map(relationshipId) : []
  return [...new Set([relationshipId(home.banner), ...photoIds].filter((id) => id !== undefined))]
}

export function publishedHomeImage(doc: Row, origin: string): PublicImage | undefined {
  const id = relationshipId(doc.id)
  const filename = doc.filename
  if (id === undefined || typeof filename !== 'string' || !filename) return
  const image = privateImage(doc, origin)
  if (!image || URL.parse(image.src, origin)?.pathname !== `/api/${MEDIA}/file/${encodeURIComponent(filename)}`) return
  return { ...image, src: `/school-media/authored/${id}` }
}

async function homeImages(
  payload: Payload, doc: Row, context: { user: TypedUser } | { req: PayloadRequest },
) {
  const images = new Map<string, PublicImage>()
  const ids = homeMediaIds(doc)
  const recordId = relationshipId(doc.id)
  if (!ids.length || recordId === undefined) return images
  const release = 'req' in context
  const { docs } = await payload.find({
    collection: MEDIA,
    where: { and: [{ id: { in: ids } }, { record: { equals: recordId } }] },
    depth: 0,
    pagination: false,
    ...context,
    overrideAccess: release,
  })
  for (const file of docs) {
    const image = release ? publishedHomeImage(file, payload.config.serverURL) : privateImage(file, payload.config.serverURL)
    if (image) images.set(String(file.id), image)
  }
  return images
}

export async function projectHomeDraft(
  payload: Payload, user: TypedUser, doc: Row, locale: Locale, baseline?: PublicHomeData,
): Promise<PublicHomeData> {
  return projectHomeFields(doc, locale, await homeImages(payload, doc, { user }), baseline)
}

export async function projectHomeRelease(
  payload: Payload, req: PayloadRequest, doc: Row, locale: Locale, baseline?: PublicHomeData,
): Promise<PublicHomeData> {
  return projectHomeFields(doc, locale, await homeImages(payload, doc, { req }), baseline)
}

export function projectHomeFields(
  doc: Row, locale: Locale, images = new Map<string, PublicImage>(), baseline: PublicHomeData = publicSample,
): PublicHomeData {
  const home = row(doc.home)
  const activity = row(home.activity)
  const savedPhotos = Array.isArray(activity.photos) ? activity.photos : undefined
  const selectedPhotos = savedPhotos?.flatMap((photo) => {
    const image = images.get(String(relationshipId(photo)))
    return image ? [image] : []
  }) ?? []
  // Empty upload arrays are also how Payload represents a first publish with no selected media.
  const inheritedPhotos = activity.hideMountedPhotos === true ? [] : baseline.activity.photos
  // An untouched imported array and an emptied list both hydrate as [].
  // A saved list always replaces the mount, even when it has only one row.
  const importedHome = doc.kind === 'home' && doc.pathname === '/' && Boolean(text(doc.archiveSourceId))
  const inheritNotices = home.hideMountedNotices !== true &&
    (!Array.isArray(home.notices) || (importedHome && home.notices.length === 0))

  return {
    ...baseline,
    locale,
    schoolName: localized(home.schoolName, baseline.schoolName),
    greeting: localized(home.greeting, baseline.greeting),
    seasonalGreeting: localized(home.seasonalGreeting, baseline.seasonalGreeting),
    banner: images.get(String(relationshipId(home.banner))) ?? baseline.banner,
    notices: inheritNotices ? baseline.notices : Array.isArray(home.notices) ? home.notices.flatMap((item, index) => {
      const notice = row(item)
      const title = localized(notice.title, { ms: '' })
      const date = day(notice.date)
      const year = date ? Number(date.slice(0, 4)) : notice.year
      return title.ms && typeof year === 'number' && Number.isInteger(year) ? [{
        id: `pengumuman-${index + 1}`, title, year, date, href: path(notice.href),
      }] : []
    }) : [],
    shortcuts: Array.isArray(home.shortcuts) ? home.shortcuts.flatMap((item) => {
      const shortcut = row(item)
      const href = path(shortcut.href)
      const label = localized(shortcut.label, { ms: '' })
      return href && label.ms ? [{ href, label }] : []
    }) : baseline.shortcuts,
    activity: {
      title: localized(activity.title, baseline.activity.title),
      description: localized(activity.description, baseline.activity.description),
      href: path(activity.href) ?? baseline.activity.href,
      date: day(activity.date) ?? baseline.activity.date,
      photos: selectedPhotos.length > 0 ? selectedPhotos : inheritedPhotos,
    },
  }
}
