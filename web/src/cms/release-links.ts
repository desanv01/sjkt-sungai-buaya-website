import { sectionDesign } from '../domain/page-design'
import { APIError, type PayloadRequest } from 'payload'
import { findPublicPage } from '../lib/public/routes'
import { readPublishedArchive } from '../lib/public/published-archive'
import { safeDestination } from '../domain/section-style'
import { CONTENT } from './access'
import { isSchoolPath } from './fields'
import { WITHDRAWALS } from './withdrawals'
import { lockSchoolReleaseRevision } from './workflow'

type Fields = Record<string, unknown>
const asFields = (input: unknown): Fields => input && typeof input === 'object' ? input as Fields : {}
const rows = (input: unknown) => Array.isArray(input) ? input.map(asFields) : []

export class MissingDestination extends APIError {
  constructor() {
    super('Pautan belum diterbitkan atau tidak lagi tersedia. Semak destinasi dahulu.', 400)
  }
}

export function releaseTargets(doc: Fields) {
  const paths = new Set<string>()
  function target(raw: unknown, button = false) {
    if (!raw && !button) return
    if (typeof raw !== 'string') throw new MissingDestination()
    if (button && !raw.startsWith('/') && safeDestination(raw)) return
    const path = raw.split(/[?#]/u, 1)[0]
    if (!isSchoolPath(path) || !safeDestination(raw) || /^\/(?:staff|admin|api|school-media)(?:\/|$)/u.test(path)) {
      throw new MissingDestination()
    }
    paths.add(path.replace(/\/$/u, '') || '/')
  }
  for (const row of rows(doc.sections)) {
    if (row.layout === 'button') target(row.destination, true)
    for (const marks of Object.values(sectionDesign(row.design).marks ?? {})) {
      for (const mark of marks) if (mark.kind==='link') target(mark.href, true)
    }
  }
  if (doc.kind === 'home') {
    const home = asFields(doc.home)
    for (const row of [...rows(home.notices), ...rows(home.shortcuts)]) target(row.href)
    target(asFields(home.activity).href)
  }
  if (doc.customNavigation === true) for (const row of rows(doc.navigation)) {
    if (row.hidden === true) continue
    target(row.href)
    for (const child of rows(row.children)) if (child.hidden !== true) target(child.href)
  }
  if (doc.customShortcuts === true) for (const row of rows(doc.shortcuts)) if (row.hidden !== true) target(row.href)
  return paths
}

// Check only public paths inside the same transaction as publication. Never run
// the public snapshot here: that would invoke the scheduler recursively.
export async function assertReleaseLinks(req: PayloadRequest, doc: Fields) {
  const paths = releaseTargets(doc)
  if (typeof doc.pathname === 'string') paths.delete(doc.pathname)
  if (!paths.size) return
  await lockSchoolReleaseRevision(req)
  const options = { req, depth: 0, pagination: false, overrideAccess: true, select: { pathname: true } } as const
  const released = await req.payload.find({
    ...options, collection: CONTENT, draft: false,
    where: { and: [{ pathname: { in: [...paths] } }, { _status: { equals: 'published' } }] },
  })
  for (const page of released.docs) if (typeof page.pathname === 'string') paths.delete(page.pathname)
  if (!paths.size) return
  const withdrawn = await req.payload.find({
    ...options, collection: WITHDRAWALS, where: { pathname: { in: [...paths] } }, limit: 1,
  })
  if (withdrawn.docs.length) throw new MissingDestination()
  for (const path of paths) if (path === '/' || findPublicPage(path.slice(1))) paths.delete(path)
  if (!paths.size) return
  const archive = await readPublishedArchive()
  for (const page of archive?.pages ?? []) paths.delete(page.pathname)
  if (paths.size) throw new MissingDestination()
}
