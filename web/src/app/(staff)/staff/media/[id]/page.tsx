import { notFound } from 'next/navigation'
import { CONTENT, MEDIA, relationshipId } from '@/cms/access'
import { requireStaff } from '@/cms/session'
import { StaffHeader } from '@/components/staff/StaffHeader'
import { canPerformEditorialAction } from '@/domain/publication'
import { PrivateMediaUpload } from '@/components/staff/PrivateMediaUpload'
import '@/components/staff/staff.css'

export const metadata = { title: 'Media peribadi' }

export const dynamic = 'force-dynamic'

export default async function StaffMediaPage({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ page?: string }>
}) {
  const [{ id: rawId }, { page }] = await Promise.all([params, searchParams])
  const id = relationshipId(rawId)
  if (id === undefined) notFound()
  const { payload, user, staff } = await requireStaff('/staff/media/' + id + (page ? '?page=' + encodeURIComponent(page) : ''))
  if (staff.role !== 'owner' && !staff.assignedRecordIds.has(String(id))) notFound()
  const { docs: [draft] } = await payload.find({
    collection: CONTENT, where: { id: { equals: id } }, depth: 0, draft: true,
    limit: 1, select: { name: true }, overrideAccess: false, user,
  })
  if (!draft) notFound()
  const pageNumber = page && /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1
  const result = await payload.find({
    collection: MEDIA, where: { record: { equals: id } }, depth: 0,
    select: { alt: true, filename: true, mimeType: true },
    sort: '-id', limit: 25, page: pageNumber, overrideAccess: false, user,
  })
  const pageHref = `/staff/media/${id}`
  return (
    <div className="staff-workspace">
      <StaffHeader title="Media persendirian" />
      <main className="staff-main staff-editor">
        <div className="staff-preview-heading">
          <h2>{String(draft.name)}</h2>
          <a href={`/staff/content/${id}`}>Kembali ke kandungan</a>
        </div>
        {canPerformEditorialAction(staff, 'upload-private') && <PrivateMediaUpload recordId={id} firstPage={pageNumber === 1} />}
        <h3>Fail tersimpan</h3>
        {result.docs.length ? (
          <ul className="staff-records">
            {result.docs.map(({ id, alt, filename, mimeType }) => {
              if (typeof filename !== 'string' || !filename) return null
              const label = typeof alt === 'string' && alt.trim() ? alt : filename
              return (
                <li key={id}>
                  <div><strong>{label}</strong><span>{mimeType === 'application/pdf' ? 'Dokumen PDF' : 'Gambar'}</span></div>
                  <a href={`/api/${MEDIA}/file/${encodeURIComponent(filename)}`}
                    download aria-label={`Muat turun ${label}`}>Muat turun</a>
                </li>
              )
            })}
          </ul>
        ) : <p>Tiada fail pada halaman ini.</p>}
        {(pageNumber > 1 || result.hasNextPage) && (
          <nav aria-label="Halaman fail">
            {pageNumber > 1 && <a href={`${pageHref}?page=${pageNumber - 1}`}>Sebelumnya</a>}
            {result.hasNextPage && <a href={`${pageHref}?page=${pageNumber + 1}`}>Seterusnya</a>}
          </nav>
        )}
      </main>
    </div>
  )
}
