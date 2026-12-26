import { notFound } from 'next/navigation'
import { APIError, createLocalReq } from 'payload'
import { CONTENT, relationshipId } from '@/cms/access'
import { canEditAuthorDraft } from '@/cms/author-draft'
import { managedSchoolPath, schoolDraftPreviewPath } from '@/cms/fields'
import { SCHEDULES } from '@/cms/scheduling/collection'
import { requireStaff } from '@/cms/session'
import { readWorkflowRecord } from '@/cms/workflow'
import { StaffHeader } from '@/components/staff/StaffHeader'
import { submitEditorialAction } from './actions'
import '@/components/staff/staff.css'

export const metadata = { title: 'Sunting kandungan' }

export const dynamic = 'force-dynamic'

const resultMessages: Record<string, string> = {
  saved: 'Perubahan disimpan.',
  conflict: 'Kandungan telah diubah. Semak versi terbaru sebelum mencuba lagi.',
  invalid: 'Semak tajuk dan pilih tindakan yang sah.',
  locked: 'Penyunting lain sedang membuka kandungan ini. Cuba lagi selepas mereka menutup penyunting.',
}

export default async function EditorialPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ result?: string }>
}) {
  const [{ id: rawId }, { result }] = await Promise.all([params, searchParams])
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

  const edit = submitEditorialAction.bind(null, id)
  const title = doc.title && typeof doc.title === 'object' ? doc.title : {}
  const status = doc._status === 'published' ? 'Diterbitkan' : 'Draf'
  const savedStatus = doc.review === 'requested' ? 'Untuk semakan' : status
  const formatDate = new Intl.DateTimeFormat('ms-MY', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur',
  })

  return (
    <div className="staff-workspace">
      <StaffHeader title="Sunting kandungan" />
      <main className="staff-main staff-editor">
        <div className="staff-preview-heading">
          <div>
            <h2>{doc.name}</h2>
            <p>{savedStatus}</p>
          </div>
          <nav aria-label="Pilihan suntingan">
            {canEditAuthorDraft(doc.kind) && <a href={`/staff/author?id=${id}`}>Sunting halaman dan gambar</a>}
            <a href={`/staff/media/${id}`}>Media persendirian</a>
            {staff.role === 'owner' && <a href={`/admin/collections/${CONTENT}/${id}`}>Penyunting penuh</a>}
            {schoolDraftPreviewPath(doc) && <a href={`/staff/preview/${id}`}>Pratonton</a>}
            {canSchedule && <a href={'/staff/schedule/' + id}>Jadual penerbitan</a>}
          </nav>
        </div>
        {result && resultMessages[result] && <p role="status">{resultMessages[result]}</p>}
        <form action={edit}>
          <input type="hidden" name="expectedRevision" value={revisionId} />
          <label>Nama dalam ruang kerja<input name="name" defaultValue={doc.name} required maxLength={180} /></label>
          <label>Tajuk Bahasa Melayu<input name="titleMs" defaultValue={title.ms ?? ''} required maxLength={240} /></label>
          <label>Tajuk Tamil<input name="titleTa" lang="ta" defaultValue={title.ta ?? ''} maxLength={240} /></label>
          <button name="action" value="save" type="submit">Simpan draf</button>
        </form>
        <form action={edit} className="staff-editor-actions">
          <input type="hidden" name="expectedRevision" value={revisionId} />
          <button name="action" value="request-review" type="submit">Minta semakan</button>
          {canRelease && <button name="action" value="publish" type="submit">Terbitkan versi tersimpan</button>}
          {canRelease && <button name="action" value="unpublish" type="submit">Tarik balik penerbitan</button>}
        </form>
        {versions.length > 1 && (
          <form action={edit}>
            <input type="hidden" name="expectedRevision" value={revisionId} />
            <label>
              Sejarah versi
              <select name="restoreVersion" required defaultValue="">
                <option value="" disabled>Pilih versi</option>
                {versions.filter((version) => version.id !== revisionId).map((version) => (
                  <option value={version.id} key={version.id}>
                    {formatDate.format(new Date(version.createdAt))} · {version.version?._status === 'published' ? 'Diterbitkan' : 'Draf'}
                  </option>
                ))}
              </select>
            </label>
            <button name="action" value="restore" type="submit">Pulihkan versi</button>
          </form>
        )}
      </main>
    </div>
  )
}
