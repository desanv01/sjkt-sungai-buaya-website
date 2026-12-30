import { archiveOutline, type PageDesign } from '@/domain/page-design'
import { projectReleasedArchive } from '@/cms/archive-projection'
import { releaseTargets } from '@/cms/release-links'
import { contentLocale } from '@/lib/public/release-routing'
import { StaffAccess } from '@/components/staff/StaffAccess'
import { readLatestSchedule } from '@/cms/scheduling/service'
import { SCHEDULES } from '@/cms/scheduling/collection'
import { notFound, redirect } from 'next/navigation'
import { createLocalReq } from 'payload'
import { CONTENT, MEDIA, relationshipId } from '@/cms/access'
import { requireStaff } from '@/cms/session'
import { staffLanguages } from '@/cms/staff-routing'
import { readWorkflowRecord } from '@/cms/workflow'
import { managedSchoolPath, schoolDraftPreviewPath } from '@/cms/fields'
import { privateMediaImages } from '@/cms/media'
import { heldHomeMedia } from '@/cms/home-photo-consent'
import { projectHomeDraft } from '@/cms/home-preview'
import { readPublishedHome } from '@/lib/public/published-home'
import type { CanvasDraft, Row } from '@/components/staff/studio/model'
import { historyDetail } from '@/components/staff/studio/history'
import { Studio } from '@/components/staff/studio/Studio'
import '@/components/staff/studio/studio.css'

export const metadata = { title: 'Penyunting laman' }

export const dynamic = 'force-dynamic'
const pair = (t?: { ms?: string; ta?: string | null }) => ({ ms: t?.ms || '', ta: t?.ta || '' })

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ id?: string; pages?: string; field?:string; lang?:string; ui?:string }> }) {
  const query = await searchParams
  const params = new URLSearchParams()
  for(const [k,v] of Object.entries(query))if(typeof v==='string')params.set(k,v)
  const { payload, staff, user } = await requireStaff('/staff'+(params.size?'?'+params:''))
  if (staff.role !== 'owner' && !staff.assignedRecordIds.size) {
    return <StaffAccess role={staff.role} canCreate={staff.mayCreateDrafts} next="/staff" />
  }
  if (process.env.SCHOOL_V3_FAMILY === 'true' && !query.id && query.pages !== '1') {
    const languages = staffLanguages(query)
    redirect('/staff/family'+(languages ? '?'+languages : ''))
  }
  const req = await createLocalReq({ user }, payload)
  const opts = { req, overrideAccess: false, depth: 0 } as const
  const canCreate = staff.role === 'owner' || !!staff.mayCreateDrafts
  const [{ docs }, published] = await Promise.all([
    payload.find({
      ...opts, collection: CONTENT, draft: true, pagination: false, sort: 'name',
      select: { name: true, kind: true, parent: true, pathname: true, review: true, _status: true,
        pageDesign:true, sections:{layout:true,destination:true,design:true},home:{notices:true,shortcuts:true,activity:{href:true}} },
    }),
    payload.find({
      ...opts, collection: CONTENT, draft: false, pagination: false, where: { _status: { equals: 'published' } },
      select: { pathname: true },
    }),
  ])
  const paths = new Map(published.docs.map(row => [row.id, managedSchoolPath(row.pathname)]))
  const references=new Map<string,string[]>()
  for(const source of docs){
    try{
      for(const path of releaseTargets(source))references.set(path,[...references.get(path)??[],String(source.name)])
    }catch { /* An unfinished link cannot resolve to a page yet. */ }
  }
  const pages: Row[] = docs.map(doc => ({
    archived:(doc.pageDesign as PageDesign|undefined)?.archived===true, inbound:references.get(String(doc.pathname)),
    id: Number(doc.id), name: String(doc.name), parent: relationshipId(doc.parent),
    path: schoolDraftPreviewPath(doc) ?? '', publicPath: paths.get(doc.id), kind: String(doc.kind),
    state: doc.review === 'requested' ? 'Semakan' : doc._status === 'published' ? 'Diterbitkan' : 'Draf',
  }))
  const current = query.id ? pages.find(p => p.id === relationshipId(query.id))
    : pages.find(p => p.kind === 'home') ?? pages.find(p => p.path)
  if (query.id && !current) notFound()
  if (!current) return <StaffAccess role={staff.role} canCreate={canCreate} next="/staff" />
  const { id } = current
  // Only start record-specific reads after the access-filtered index has
  // identified this page. All reads stay inside the signed-in request.
  const schedulingEnabled=Boolean(payload.collections[SCHEDULES])
  const [{ doc, revisionId }, { docs: photos }, latest, held] = await Promise.all([
    readWorkflowRecord(req, id),
    payload.find({ ...opts, collection: MEDIA, pagination: false,
      where: { and: [{ record: { equals: id } }, privateMediaImages] }, select: { alt: true, filename:true },
    }),
    staff.role!=='contributor' && schedulingEnabled ? readLatestSchedule(payload,id,req) : undefined,
    current.kind==='home' && process.env.SCHOOL_V3_FAMILY==='true' ? heldHomeMedia(payload.db.pool,id) : undefined,
  ])
  const sections = doc.sections ?? []
  const library=photos.filter(p=>!held?.has(Number(p.id))).map(p=>({
    id:Number(p.id), alt:String(p.alt??'Gambar'),
    src:typeof p.filename==='string'&&p.filename?'/api/'+MEDIA+'/file/'+encodeURIComponent(p.filename):undefined,
  }))
  const schedule=latest && (latest.state==='pending'||latest.state==='awaiting-expiry')
    ? { dueAt:latest.dueAt, withdraw:latest.action==='unpublish'||latest.state==='awaiting-expiry' } : undefined
  const source=doc.archiveSourceId?projectReleasedArchive({...doc,pageDesign:undefined},current.path):undefined
  const design:PageDesign=doc.pageDesign??{}
  const noticeRows=Array.isArray(doc.home?.notices)?doc.home.notices:[]
  const headline=source && (source.headlineId?'text:'+source.headlineId:'title:'+source.id)
  const home = current.kind === 'home'
    ? await projectHomeDraft(payload, user, doc, 'ms', (await readPublishedHome()).home) : undefined
  const draft: CanvasDraft = {
    ...current, revision: Number(revisionId), title: {...pair(doc.title),ms:current.kind!=='home'&&source?.title||doc.title?.ms||'',en:design.en??''},
    date: design.date||doc.date||source?.date||'', design, outline:archiveOutline(source), headline,
    sections: sections.map((row, i) => ({
      layout: (row as {layout?:string}).layout || 'plain', destination: (row as {destination?:string}).destination || '',
      id: row.id ?? undefined, key: row.id || String(i), design:row.design??{},text: {...pair(row.text),en:row.design?.en??''},
      photos: (row.photos ?? []).flatMap(value => {
        const id = relationshipId(value)
        return id ? [library.find(p=>p.id===id)??{id,alt:'Gambar'}] : []
      }),
    })),
    notices: (home?.notices ?? []).map((n,i) => ({ key:noticeRows[i]?.id??n.id, title: pair(n.title), year: n.year, date: n.date || '', href: n.href || '' })),
    archive: (doc.archiveEdits ?? []).map(row => ({ key:row.sourceKey, label: row.label, value: row.value ?? '' })),
    canUpload: staff.role === 'owner' || staff.assignedRecordIds.has(String(id)), canPreview: !!current.path,
  }
  const history = (await payload.findVersions({ ...opts, collection: CONTENT,
    where: { parent: { equals: id } }, limit: 50, sort: '-id',
  })).docs.map((v,i,versions) => ({ id: Number(v.id), time: String(v.createdAt), published: v.version?._status === 'published',
    title:v.version?.title?.ms || v.version?.name || '', count:v.version?.sections?.length??0,
    ...historyDetail(v.version,versions[i+1]?.version),
  }))
  return <Studio key={id} initial={draft} language={contentLocale(query.lang)} editorLanguage={contentLocale(query.ui)} field={typeof query.field==='string'?query.field:query.pages==='1'?'pages':undefined}
    library={library} schedulingEnabled={schedulingEnabled} schedule={schedule} pages={pages} history={history} role={staff.role}
    family={process.env.SCHOOL_V3_FAMILY === 'true'} canSchedule={Boolean(payload.collections[SCHEDULES] && managedSchoolPath(doc.pathname))}
    label={staff.role === 'owner' ? 'Pentadbir' : staff.role === 'publisher' ? 'Penerbit' : 'Guru'} canCreate={canCreate} />
}
