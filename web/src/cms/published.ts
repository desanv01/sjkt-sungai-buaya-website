import type { PageDesign } from '../domain/page-design'
import { cache } from 'react'
import { createLocalReq, type Payload } from 'payload'
import type { Locale, Localized, PublicHomeData } from '../domain/public'
import { isCalendarDay } from '../domain/publication'
import { eventCalendarDay, type PublicEvent } from '../domain/event'
import { projectEvent } from './event-projection'
import { projectPublicProfile, releasedProfileUpdates, type PublicProfile } from '../domain/profile'
import type { ArchivePage } from '../lib/public/published-archive'
import { CONTENT } from './access'
import { authorBlockProjection, type AuthorBlock } from './author-projection'
import { projectReleasedArchive } from './archive-projection'
import { managedSchoolPath } from './fields'
import { homeProjectionSelection, projectHomeRelease } from './home-preview'
import { readSchoolPublicRevision as readStoredPublicRevision } from './release-revision'
import { runDuePublicationSchedules } from './scheduling/service'
import { WITHDRAWALS } from './withdrawals'
import { readPublishedSiteLinks, type SiteLinkOverrides } from './site-links'

const kinds = ['home', 'page', 'notice', 'activity', 'event', 'profile'] as const

export type SchoolPublicContent = {
  hideFromNavigation?:boolean
  parentPathname?:string
  pathname: string
  kind: typeof kinds[number]
  title: Localized
  date?: string
  sections: Localized[]
  authorBlocks?: AuthorBlock[]
  event?: PublicEvent
  profile?: PublicProfile
}

export type SchoolPublicRoute =
  | { state: 'published'; entry: SchoolPublicContent; home?: PublicHomeData; archive?: ArchivePage }
  | { state: 'withdrawn' }

export type SchoolPublicRoutes = ReadonlyMap<string, SchoolPublicRoute>

function text(value: unknown): Localized | undefined {
  if (!value || typeof value !== 'object' || !('ms' in value) ||
      typeof value.ms !== 'string' || !value.ms.trim()) return
  return {
    ms: value.ms,
    ta: 'ta' in value && typeof value.ta === 'string' && value.ta.trim() ? value.ta : undefined,
  }
}

export function projectPublicContent(doc: Record<string, unknown>, pathname: string): SchoolPublicContent | undefined {
  const kind = kinds.find((candidate) => candidate === doc.kind)
  const title = text(doc.title)
  const design = doc.pageDesign as PageDesign | undefined
  if (!kind || !title || (pathname === '/' && kind !== 'home')) return
  const event = kind === 'event' ? projectEvent(doc.event, doc.date) : undefined
  return {
    pathname,
    kind,
    title: design?.en ? {...title,en:design.en} : title,
    ...(design?.hideFromNavigation ? {hideFromNavigation:true} : {}),
    ...(design?.parentPath ? {parentPathname:design.parentPath} : {}),
    ...(event ? { event } : {}),
    ...(kind === 'profile' ? { profile: projectPublicProfile(doc.profile) } : {}),
    date: kind === 'event'
      ? (event && eventCalendarDay(event.timing))
      : typeof doc.date === 'string' && isCalendarDay(doc.date) ? doc.date : undefined,
    sections: Array.isArray(doc.sections) ? doc.sections.flatMap((section) => {
      const body = text(section?.text)
      return body ? [section.design?.en ? {...body,en:section.design.en} : body] : []
    }) : [],
  }
}

export async function readSchoolPublicRevision(payload: Payload) {
  await runDuePublicationSchedules(payload)
  return readStoredPublicRevision(payload)
}

export const readSchoolPublicSnapshot = cache(async (
  payload: Payload, locale: Locale, baseline?: PublicHomeData,
): Promise<{ revision: number; routes: SchoolPublicRoutes; siteLinks: SiteLinkOverrides; releasedUpdatesById: ReadonlyMap<string, SchoolPublicContent> }> => {
  await runDuePublicationSchedules(payload)
  const db = payload.db
  const transactionID = await db.beginTransaction({ isolationLevel: 'repeatable read', accessMode: 'read only' })
  if (transactionID == null) throw new Error('The public route snapshot could not start.')

  try {
    const req = await createLocalReq({ req: { transactionID } }, payload)
    const revision = await readStoredPublicRevision(payload, req)
    const siteLinks = await readPublishedSiteLinks(payload, req)
    const { docs: withdrawals } = await payload.find({
      collection: WITHDRAWALS, req, overrideAccess: true, depth: 0, pagination: false,
      select: { pathname: true },
    })
    const { docs: released } = await payload.find({
      collection: CONTENT, req, overrideAccess: true, draft: false, depth: 0, pagination: false,
      where: { and: [{ pathname: { exists: true } }, { _status: { equals: 'published' } }] },
      select: {
        id: true, pathname: true, kind: true, title: true, date: true, sections: { text: true, photos: true, design:true, layout: true, destination: true }, home: homeProjectionSelection, event: true, profile: true,
        pageDesign: true, archiveSourceId: true, archiveSource: true, archiveEdits: true,
      },
    })
    const projectBlocks = await authorBlockProjection(payload, released, 'published', req)
    const routes = new Map<string, SchoolPublicRoute>()
    const releasedUpdatesById = new Map<string, SchoolPublicContent>()
    const profiles: Array<{ profile: PublicProfile; fields: unknown }> = []
    for (const { pathname: value } of withdrawals) {
      const pathname = managedSchoolPath(value)
      if (pathname) routes.set(pathname, { state: 'withdrawn' })
    }
    for (const doc of released) {
      const pathname = managedSchoolPath(doc.pathname)
      if (!pathname) continue
      const entry = projectPublicContent(doc, pathname)
      const archive = doc.archiveSourceId ? projectReleasedArchive(doc, pathname, locale, projectBlocks.pictures(doc)) : undefined
      if (!entry || (entry.kind === 'event' && !entry.event) || (doc.archiveSourceId && !archive)) {
        routes.set(pathname, { state: 'withdrawn' })
        continue
      }
      const blocks = projectBlocks(doc)
      if (blocks.length) entry.authorBlocks = blocks
      const projectedEntry = archive && entry.kind !== 'home'
        ? { ...entry, title: { ...entry.title, ms: archive.title }, date: archive.date ?? entry.date }
        : entry
      const home = pathname === '/' && entry.kind === 'home' ? await projectHomeRelease(payload, req, doc, locale, baseline) : undefined
      routes.set(pathname, { state: 'published', entry: projectedEntry, home, archive })
      if (projectedEntry.kind === 'notice' || projectedEntry.kind === 'activity') {
        releasedUpdatesById.set(String(doc.id), projectedEntry)
      }
      if (projectedEntry.profile) profiles.push({ profile: projectedEntry.profile, fields: doc.profile })
    }
    for (const { profile, fields } of profiles) profile.updates = releasedProfileUpdates(fields, releasedUpdatesById)
    await db.commitTransaction(transactionID)
    return { revision, routes, siteLinks, releasedUpdatesById }
  } catch (error) {
    await db.rollbackTransaction(transactionID)
    throw error
  }
})

export async function readSchoolPublicRoutes(payload: Payload, locale: Locale): Promise<SchoolPublicRoutes> {
  return (await readSchoolPublicSnapshot(payload, locale)).routes
}

export async function readPublishedSchoolContent(payload: Payload, pathname: string) {
  const canonical = managedSchoolPath(pathname)
  if (!canonical) return
  const route = (await readSchoolPublicRoutes(payload, 'ms')).get(canonical)
  if (route?.state === 'published') return route.entry
}

export async function readPublishedHome(payload: Payload, locale: Locale) {
  const route = (await readSchoolPublicRoutes(payload, locale)).get('/')
  if (route?.state === 'published') return route.home
}

export type ArchiveRelease = { state: 'released'; page: ArchivePage } | { state: 'withheld' }

export async function readArchiveReleases(payload: Payload): Promise<ReadonlyMap<string, ArchiveRelease>> {
  const routes = await readSchoolPublicRoutes(payload, 'ms')
  const archive = new Map<string, ArchiveRelease>()
  for (const [path, route] of routes) {
    if (route.state === 'published' && route.archive) archive.set(path, { state: 'released', page: route.archive })
    else archive.set(path, { state: 'withheld' })
  }
  return archive
}
