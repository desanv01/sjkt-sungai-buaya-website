import type { Payload, TypedUser } from 'payload'
import type { Localized, Locale, PublicHomeData, PublicImage } from '../domain/public'
import { isCalendarDay } from '../domain/publication'
import { publicSample } from '../lib/public/content'
import { MEDIA, relationshipId } from './access'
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

function privateImage(doc: Row, origin: string): PublicImage | undefined {
  const { url, alt, width, height } = doc
  if (typeof url !== 'string' ||
      typeof alt !== 'string' || typeof width !== 'number' || typeof height !== 'number' ||
      !Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) return
  const fileURL = URL.parse(url, origin)
  if (!fileURL || fileURL.origin !== origin || !fileURL.pathname.startsWith(`/api/${MEDIA}/file/`) ||
      fileURL.username || fileURL.password || fileURL.hash) return
  return { src: fileURL.pathname + fileURL.search, alt, width, height }
}

export async function projectHomeDraft(
  payload: Payload, user: TypedUser, doc: Row, locale: Locale, baseline = publicSample,
): Promise<PublicHomeData> {
  const home = row(doc.home)
  const activity = row(home.activity)
  const savedPhotos = Array.isArray(activity.photos) ? activity.photos : undefined
  const photoIds = savedPhotos?.map(relationshipId) ?? []
  const ids = [...new Set([relationshipId(home.banner), ...photoIds].filter((id) => id !== undefined))]
  const images = new Map<string, PublicImage>()

  if (ids.length > 0) {
    const { docs } = await payload.find({
      collection: MEDIA,
      where: { and: [{ id: { in: ids } }, { record: { equals: doc.id } }] },
      depth: 0,
      pagination: false,
      user,
      overrideAccess: false,
    })
    for (const media of docs) {
      const image = privateImage(media, payload.config.serverURL)
      if (image) images.set(String(media.id), image)
    }
  }

  return projectHomeFields(doc, locale, images, baseline)
}

export function projectHomeFields(doc: Row, locale: Locale, images = new Map<string, PublicImage>(), baseline = publicSample): PublicHomeData {
  const home = row(doc.home)
  const activity = row(home.activity)
  const savedPhotos = Array.isArray(activity.photos) ? activity.photos : undefined
  const selectedPhotos = savedPhotos?.flatMap((photo) => {
    const image = images.get(String(relationshipId(photo)))
    return image ? [image] : []
  }) ?? []
  // Payload loads unselected upload relationships as []. Store removal intent separately.
  const activityPhotos = activity.hideMountedPhotos === true ? [] : baseline.activity.photos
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
      photos: selectedPhotos.length > 0 ? selectedPhotos : activityPhotos,
    },
  }
}
