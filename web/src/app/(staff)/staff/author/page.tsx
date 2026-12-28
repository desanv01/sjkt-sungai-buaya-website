import { privateMediaImages } from '@/cms/media'
import { StaffAccess } from '@/components/staff/StaffAccess'
import { notFound } from 'next/navigation'
import { APIError, createLocalReq } from 'payload'
import { CONTENT, MEDIA, relationshipId } from '@/cms/access'
import { canEditAuthorDraft } from '@/cms/author-draft'
import { requireStaff } from '@/cms/session'
import { readWorkflowRecord } from '@/cms/workflow'
import { StaffHeader, StaffLink, StaffText } from '@/components/staff/StaffHeader'
import { PreviewFrame } from '@/components/staff/PreviewFrame'
import { DraftEditor, NewDraft } from '@/components/staff/author/DraftEditor'
import { PageTree } from '@/components/staff/author/PageTree'
import type { Bilingual, DraftForm, Photo } from '@/components/staff/author/AuthorTypes'
import '@/components/staff/staff.css'
import '@/components/staff/author/author.css'

export const metadata = { title: 'Cipta kandungan' }

export const dynamic = 'force-dynamic'

function bilingual(raw: unknown): Bilingual {
  const values = raw && typeof raw === 'object' ? raw as Partial<Bilingual> : {}
  return { ms: values.ms ?? '', ta: values.ta ?? '' }
}

export default async function AuthorPage({ searchParams }: {
  searchParams: Promise<{ id?: string; new?: string; saved?: string; created?: string }>
}) {
  const query = await searchParams
  const id = relationshipId(query.id)
  if (query.id && id === undefined) notFound()
  const next = id ? '/staff/author?id=' + id : query.new ? '/staff/author?new=' + encodeURIComponent(query.new) : '/staff/author'
  const { payload, user, staff } = await requireStaff(next)
  const req = await createLocalReq({ user }, payload)
  const mayCreate = staff.role === 'owner' || staff.mayCreateDrafts
  const newKind = query.new === 'notice' || query.new === 'activity' ? query.new : undefined
  const noPages = staff.role !== 'owner' && !staff.assignedRecordIds.size
  if (noPages && !(newKind && mayCreate)) return <StaffAccess role={staff.role} canCreate={mayCreate} next={next} />
  if (newKind && !mayCreate) notFound()

  const { docs } = noPages ? { docs: [] } : await payload.find({
    collection: CONTENT, req, overrideAccess: false, draft: true, depth: 0, pagination: false, sort: 'name',
    where: { kind: { in: ['home', 'page', 'notice', 'activity'] } },
    select: { name: true, parent: true, kind: true },
  })
  const rows = docs.flatMap((doc) => {
    const key = relationshipId(doc.id)
    return key ? [{ id: key, name: String(doc.name), kind: String(doc.kind), parent: relationshipId(doc.parent) }] : []
  })
  let draft: DraftForm | undefined
  let saved = false
  if (id !== undefined) {
    const { doc, revisionId } = await readWorkflowRecord(req, id).catch((error: unknown) => {
      if (error instanceof APIError && (error.status === 403 || error.status === 404)) notFound()
      throw error
    })
    if (!canEditAuthorDraft(doc.kind)) notFound()
    const sections: { id?: string; text?: unknown; photos?: unknown[]; design?:{en?:string} }[] = Array.isArray(doc.sections) ? doc.sections : []
    const ids = [...new Set(sections.flatMap((row) =>
      (row.photos ?? []).map(relationshipId).filter((id) => id !== undefined),
    ))]
    const media = ids.length ? await payload.find({
      collection: MEDIA, req, overrideAccess: false, depth: 0, pagination: false,
      where: { and: [{ id: { in: ids } }, { record: { equals: id } }, privateMediaImages] },
      select: { id: true, alt: true, filename:true },
    }) : { docs: [] }
    const photos = new Map<number, Photo>(media.docs.map((photo) => [
      Number(photo.id), { id: Number(photo.id), alt: String(photo.alt),src:typeof photo.filename==='string'?'/api/'+MEDIA+'/file/'+encodeURIComponent(photo.filename):undefined },
    ]))
    draft = {
      id, revision: Number(revisionId), name: doc.name, title: {...bilingual(doc.title), en: doc.pageDesign?.en ?? ''},
      date: typeof doc.date === 'string' ? doc.date : '',
      sections: sections.map((row, position) => ({
        id: row.id, key: row.id ?? `saved-${position}`, text: {...bilingual(row.text), en: row.design?.en ?? ''},
        photos: (row.photos ?? []).flatMap((value) => {
          const id = relationshipId(value)
          return id ? [photos.get(id) ?? { id, alt: 'Gambar tersimpan' }] : []
        }),
      })),
      archive: Array.isArray(doc.archiveEdits) ? doc.archiveEdits.map(
        (row: { label: string; value?: string }) => ({ label: row.label, value: row.value ?? '' }),
      ) : [],
      canUpload: staff.role === 'owner' || staff.assignedRecordIds.has(String(id)),
      canPreview: doc.kind === 'home' || Boolean(doc.pathname),
    }
    saved = query.created==='1'||String(revisionId)===query.saved
  }

  return (
    <div className="staff-workspace">
      <StaffHeader owner={staff.role==='owner'} canCreate={!!mayCreate} title={['Penyunting sekolah','School editor','பள்ளித் தொகுப்பான்']} />
      <main className="author-main">
        <div className="author-panel">
          {mayCreate && (
            <nav className="author-new-links" aria-label="Cipta draf">
              <StaffLink href="/staff/author?new=notice"><StaffText>{['Notis baharu','New notice','புதிய அறிவிப்பு']}</StaffText></StaffLink>
              <StaffLink href="/staff/author?new=activity"><StaffText>{['Aktiviti baharu','New activity','புதிய செயல்பாடு']}</StaffText></StaffLink>
            </nav>
          )}
          <PageTree rows={rows} current={id} editing={!!draft||!!newKind}/>
        </div>
        <section className="author-panel" aria-label="Suntingan">
          {draft ? <>
            <h2>{draft.name}</h2>
            <DraftEditor saved={saved} key={`${draft.id}:${draft.revision}`} draft={draft} />
          </> : newKind ? <NewDraft key={newKind} kind={newKind} /> : <p><StaffText>{['Pilih halaman atau draf untuk disunting.','Choose a page or draft to edit.','திருத்த ஒரு பக்கம் அல்லது வரைவைத் தேர்ந்தெடுக்கவும்.']}</StaffText></p>}
        </section>
        {draft?.canPreview && (
          <section className="author-panel author-preview" aria-label="Pratonton tersimpan">
            <h2><StaffText>{['Pratonton tersimpan','Saved preview','சேமித்த முன்னோட்டம்']}</StaffText></h2>
            <PreviewFrame src={`/staff/preview/${draft.id}/frame`} title="Pratonton versi tersimpan" revision={draft.revision} />
          </section>
        )}
      </main>
    </div>
  )
}
