import { notFound } from 'next/navigation'
import { APIError, createLocalReq } from 'payload'
import { CONTENT, relationshipId } from '@/cms/access'
import { canEditAuthorDraft } from '@/cms/author-draft'
import { managedSchoolPath, schoolDraftPreviewPath } from '@/cms/fields'
import { SCHEDULES } from '@/cms/scheduling/collection'
import { requireStaff } from '@/cms/session'
import { readWorkflowRecord } from '@/cms/workflow'
import { StaffHeader } from '@/components/staff/StaffHeader'
import { EditorialForm } from './EditorialForm'
import { StaffLink, StaffText } from '@/components/staff/StaffHeader'
import '@/components/staff/staff.css'

export const metadata = { title: 'Sunting kandungan' }

export const dynamic = 'force-dynamic'

export default async function EditorialPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ result?: string; revision?:string }>
}) {
  const [{ id: rawId }, { result,revision }] = await Promise.all([params, searchParams])
  const id = relationshipId(rawId)
  if (id === undefined) notFound()

  const { payload, user, staff } = await requireStaff('/staff/content/' + id)
  const req = await createLocalReq({ user }, payload)
  const { doc, revisionId } = await readWorkflowRecord(req, id).catch((error: unknown) => {
    if (error instanceof APIError && (error.status === 403 || error.status === 404)) notFound()
    throw error
  })
  const canRelease = staff.role !== 'contributor'
  const canSchedule = canRelease && payload.collections[SCHEDULES] &&
    'pathname' in doc && managedSchoolPath(doc.pathname)
  const { docs: versions } = canRelease
    ? await payload.findVersions({
      collection: CONTENT, where: { parent: { equals: id } }, sort: '-id', depth: 0,
      limit: 15, req, overrideAccess: false,
    })
    : { docs: [] }

  const title = doc.title ?? {}
  const { docs:live } = canRelease ? await payload.find({
    collection:CONTENT, where:{and:[{id:{equals:id}},{_status:{equals:'published'}}]},
    req, overrideAccess:false, depth:0, limit:1, draft:false, select:{id:true}
  }) : {docs:[]}
  return (
    <div className="staff-workspace">
      <StaffHeader title={['Semakan dan sejarah versi','Review and version history','மீளாய்வும் பதிப்பு வரலாறும்']} />
      <main className="staff-main staff-editor">
        <div className="staff-preview-heading">
          <div>
            <h2>{doc.name}</h2>
            <p>{title.ms} · #{revisionId}</p>
          </div>
          <nav aria-label="Pilihan suntingan">
            {canEditAuthorDraft(doc.kind) && <StaffLink href={`/staff?id=${id}`}><StaffText>{['Sunting halaman dan gambar','Edit page and photos','பக்கத்தையும் படங்களையும் திருத்து']}</StaffText></StaffLink>}
            <StaffLink href={`/staff/media/${id}`}><StaffText>{['Media persendirian','Private media','தனிப்பட்ட ஊடகம்']}</StaffText></StaffLink>
            {schoolDraftPreviewPath(doc) && <StaffLink href={`/staff/preview/${id}`}><StaffText>{['Pratonton','Preview','முன்னோட்டம்']}</StaffText></StaffLink>}
            {canSchedule ? <StaffLink href={'/staff/schedule/' + id}><StaffText>{['Jadual penerbitan','Schedule publication','வெளியீட்டைத் திட்டமிடு']}</StaffText></StaffLink>
              : canRelease && <StaffText>{['Penjadualan penerbitan tidak tersedia.','Publication scheduling is unavailable.','வெளியீட்டைத் திட்டமிட முடியாது.']}</StaffText>}
          </nav>
        </div>
        <EditorialForm key={revisionId} id={id} revision={Number(revisionId)} saved={result==='saved'&&revision===String(revisionId)}
          homeReview={process.env.SCHOOL_V3_FAMILY==='true' && doc.kind==='home'}
          initialError={result&&['invalid','locked','conflict'].includes(result)?result:''}
          initial={{name:doc.name, titleMs:title.ms??'', titleTa:title.ta??'', titleEn:doc.pageDesign?.en??''}}
          reviewing={doc.review==='requested'} published={doc._status==='published'} canRelease={canRelease}
          live={Boolean(live.length)} versions={versions.filter(row=>row.id!==revisionId).map(row=>{
            const snapshot=row.version as {title?:{ms?:string};name?:string;_status?:string}
            return {id:Number(row.id), date:row.createdAt, title:snapshot.title?.ms??snapshot.name??'', published:snapshot._status==='published'}
          })}/>
      </main>
    </div>
  )
}
