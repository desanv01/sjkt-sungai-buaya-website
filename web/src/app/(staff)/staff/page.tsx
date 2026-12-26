import { StaffAccess } from '@/components/staff/StaffAccess'
import { SCHEDULES } from '@/cms/scheduling/collection'
import { notFound, redirect } from 'next/navigation'
import { createLocalReq } from 'payload'
import { CONTENT, MEDIA, relationshipId } from '@/cms/access'
import { requireStaff } from '@/cms/session'
import { readWorkflowRecord } from '@/cms/workflow'
import { managedSchoolPath, schoolDraftPreviewPath } from '@/cms/fields'
import { privateMediaImages } from '@/cms/media'
import { projectHomeDraft } from '@/cms/home-preview'
import { readPublishedHome } from '@/lib/public/published-home'
import type { CanvasDraft, Row } from '@/components/staff/studio/model'
import { Studio } from '@/components/staff/studio/Studio'
import '@/components/staff/studio/studio.css'

export const metadata = { title: 'Penyunting laman' }

export const dynamic = 'force-dynamic'
const pair = (t?: { ms?: string; ta?: string | null }) => ({ ms: t?.ms || '', ta: t?.ta || '' })

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ id?: string; pages?: string }> }) {
  const query = await searchParams
  const { payload, staff, user } = await requireStaff(query.id ? '/staff?id=' + relationshipId(query.id) : '/staff')
  if (staff.role !== 'owner' && !staff.assignedRecordIds.size) {
    return <StaffAccess role={staff.role} canCreate={staff.mayCreateDrafts} next="/staff" />
  }
  if (process.env.SCHOOL_V3_FAMILY === 'true' && !query.id && query.pages !== '1') redirect('/staff/family')
  const req = await createLocalReq({ user }, payload)
  const opts = { req, overrideAccess: false, depth: 0 } as const
  const canCreate = staff.role === 'owner' || !!staff.mayCreateDrafts
  const { docs } = await payload.find({
    ...opts, collection: CONTENT, draft: true, pagination: false, sort: 'name',
    select: { name: true, title: true, kind: true, parent: true, pathname: true, review: true, _status: true },
  })
  const published = await payload.find({
    ...opts, collection: CONTENT, draft: false, pagination: false, where: { _status: { equals: 'published' } },
    select: { pathname: true, kind: true },
  })
  const paths = new Map(published.docs.map(row => [row.id, managedSchoolPath(row.pathname)]))
  const pages: Row[] = docs.map(doc => ({
    id: Number(doc.id), name: String(doc.name), parent: relationshipId(doc.parent),
    path: schoolDraftPreviewPath(doc) ?? '', publicPath: paths.get(doc.id), kind: String(doc.kind),
    state: doc.review === 'requested' ? 'Semakan' : doc._status === 'published' ? 'Diterbitkan' : 'Draf',
  }))
  const current = query.id ? pages.find(p => p.id === relationshipId(query.id))
    : pages.find(p => p.kind === 'home') ?? pages.find(p => p.path)
  if (query.id && !current) notFound()
  if (!current) return <StaffAccess role={staff.role} canCreate={canCreate} next="/staff" />
  const { id } = current
  const { doc, revisionId } = await readWorkflowRecord(req, id)
  const sections = doc.sections ?? []
  const photoIds = sections.flatMap(row => (row.photos ?? []).map(relationshipId).filter(x => x !== undefined))
  const photos = photoIds.length ? (await payload.find({ ...opts, collection: MEDIA, pagination: false,
    where: { and: [{ id: { in: photoIds } }, { record: { equals: id } }, privateMediaImages] }, select: { alt: true },
  })).docs : []
  const home = current.kind === 'home'
    ? await projectHomeDraft(payload, user, doc, 'ms', (await readPublishedHome()).home) : undefined
  const draft: CanvasDraft = {
    ...current, revision: Number(revisionId), title: pair(doc.title), date: doc.date || '',
    sections: sections.map((row, i) => ({
      layout: (row as {layout?:string}).layout || 'plain', destination: (row as {destination?:string}).destination || '',
      id: row.id ?? undefined, key: row.id || String(i), text: pair(row.text),
      photos: (row.photos ?? []).flatMap(value => {
        const id = relationshipId(value)
        return id ? [{ id, alt: String(photos.find(p => Number(p.id) === id)?.alt || 'Gambar') }] : []
      }),
    })),
    notices: (home?.notices ?? []).map(n => ({ title: pair(n.title), year: n.year, date: n.date || '', href: n.href || '' })),
    archive: (doc.archiveEdits ?? []).map(row => ({ label: row.label, value: row.value ?? '' })),
    canUpload: staff.role === 'owner' || staff.assignedRecordIds.has(String(id)), canPreview: !!current.path,
  }
  const history = (await payload.findVersions({ ...opts, collection: CONTENT,
    where: { parent: { equals: id } }, limit: 50, sort: '-id',
  })).docs.map(v => ({ id: Number(v.id), time: String(v.createdAt), published: v.version?._status === 'published' }))
  return <Studio key={id} initial={draft} pages={pages} history={history} role={staff.role}
    family={process.env.SCHOOL_V3_FAMILY === 'true'} canSchedule={Boolean(payload.collections[SCHEDULES] && managedSchoolPath(doc.pathname))}
    label={staff.role === 'owner' ? 'Pentadbir' : staff.role === 'publisher' ? 'Penerbit' : 'Guru'} canCreate={canCreate} />
}
