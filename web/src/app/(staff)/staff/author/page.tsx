import { privateMediaImages } from '@/cms/media'
import { StaffAccess } from '@/components/staff/StaffAccess'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { APIError, createLocalReq } from 'payload'
import { CONTENT, MEDIA, relationshipId } from '@/cms/access'
import { canEditAuthorDraft } from '@/cms/author-draft'
import { requireStaff } from '@/cms/session'
import { readWorkflowRecord } from '@/cms/workflow'
import { StaffHeader } from '@/components/staff/StaffHeader'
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
  let status = ''
  if (id !== undefined) {
    const { doc, revisionId } = await readWorkflowRecord(req, id).catch((error: unknown) => {
      if (error instanceof APIError && (error.status === 403 || error.status === 404)) notFound()
      throw error
    })
    if (!canEditAuthorDraft(doc.kind)) notFound()
    const sections: { id?: string; text?: unknown; photos?: unknown[] }[] = Array.isArray(doc.sections) ? doc.sections : []
    const ids = [...new Set(sections.flatMap((row) =>
      (row.photos ?? []).map(relationshipId).filter((id) => id !== undefined),
    ))]
    const media = ids.length ? await payload.find({
      collection: MEDIA, req, overrideAccess: false, depth: 0, pagination: false,
      where: { and: [{ id: { in: ids } }, { record: { equals: id } }, privateMediaImages] },
      select: { id: true, alt: true },
    }) : { docs: [] }
    const photos = new Map<number, Photo>(media.docs.map((photo) => [
      Number(photo.id), { id: Number(photo.id), alt: String(photo.alt) },
    ]))
    draft = {
      id, revision: Number(revisionId), name: doc.name, title: bilingual(doc.title),
      date: typeof doc.date === 'string' ? doc.date : '',
      sections: sections.map((row, position) => ({
        id: row.id, key: row.id ?? `saved-${position}`, text: bilingual(row.text),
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
    status = query.created === '1' ? 'Draf disimpan. Anda boleh menambah gambar di bawah.'
      : String(revisionId) === query.saved ? 'Draf disimpan.'
      : doc.review === 'requested' ? 'Untuk semakan' : doc._status === 'published' ? 'Diterbitkan' : 'Draf'
  }

  return (
    <div className="staff-workspace">
      <StaffHeader title="Penyunting sekolah" />
      <main className="author-main">
        <div className="author-panel">
          {mayCreate && (
            <nav className="author-new-links" aria-label="Cipta draf">
              <Link href="/staff/author?new=notice" prefetch={false}>Notis baharu</Link>
              <Link href="/staff/author?new=activity" prefetch={false}>Aktiviti baharu</Link>
            </nav>
          )}
          <PageTree rows={rows} current={id} />
        </div>
        <section className="author-panel" aria-label="Suntingan">
          {draft ? <>
            <h2>{draft.name}</h2>
            <p role="status">{status}</p>
            <DraftEditor key={`${draft.id}:${draft.revision}`} draft={draft} />
          </> : newKind ? <NewDraft key={newKind} kind={newKind} /> : <p>Pilih halaman atau draf untuk disunting.</p>}
        </section>
        {draft?.canPreview && (
          <section className="author-panel author-preview" aria-label="Pratonton tersimpan">
            <h2>Pratonton tersimpan</h2>
            <PreviewFrame src={`/staff/preview/${draft.id}/frame`} title="Pratonton versi tersimpan" revision={draft.revision} />
          </section>
        )}
      </main>
    </div>
  )
}
