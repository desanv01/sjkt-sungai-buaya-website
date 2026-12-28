import { notFound } from 'next/navigation'
import { CONTENT, MEDIA, relationshipId } from '@/cms/access'
import { requireStaff } from '@/cms/session'
import Image from 'next/image'
import { StaffHeader, StaffLink, StaffText } from '@/components/staff/StaffHeader'
import { canPerformEditorialAction } from '@/domain/publication'
import { PrivateMediaUpload } from '@/components/staff/PrivateMediaUpload'
import '@/components/staff/staff.css'

export const metadata = { title: 'Media peribadi' }

export const dynamic = 'force-dynamic'

export default async function StaffMediaPage({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ page?: string; kind?: string; from?: string }>
}) {
  const [{ id: rawId }, { page, kind, from }] = await Promise.all([params, searchParams])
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
  const pageHref = `/staff/media/${id}?` + (from==='author'?'from=author&kind=document&':'')
  return (
    <div className="staff-workspace">
      <StaffHeader title={['Media persendirian','Private media','தனிப்பட்ட ஊடகம்']} />
      <main className="staff-main staff-editor">
        <div className="staff-preview-heading">
          <h2>{String(draft.name)}</h2>
          <StaffLink href={from==='author'?`/staff/author?id=${id}`:`/staff/content/${id}`}><StaffText>{['Kembali ke kandungan','Back to record','பதிவுக்குத் திரும்பு']}</StaffText></StaffLink>
        </div>
        {canPerformEditorialAction(staff, 'upload-private') && <PrivateMediaUpload recordId={id} firstPage={pageNumber === 1} documents={kind==='document'} />}
        <h3><StaffText>{['Fail tersimpan','Saved files','சேமித்த கோப்புகள்']}</StaffText></h3>
        {result.docs.length ? (
          <ul className="staff-records">
            {result.docs.map(({ id, alt, filename, mimeType }) => {
              if (typeof filename !== 'string' || !filename) return null
              const label = typeof alt === 'string' && alt.trim() ? alt : filename
              return (
                <li key={id}>
                  {typeof mimeType==='string'&&/^image\/(png|jpeg|webp)$/.test(mimeType)&&
                    <Image src={`/api/${MEDIA}/file/${encodeURIComponent(filename)}`} alt="" width={88} height={66} unoptimized style={{objectFit:'contain'}}/>}
                  <div><strong>{label}</strong><span><StaffText>{mimeType==='application/pdf'?['Dokumen PDF','PDF document','PDF ஆவணம்']:['Gambar','Photo','படம்']}</StaffText></span></div>
                  <a href={`/api/${MEDIA}/file/${encodeURIComponent(filename)}`}
                    download><StaffText>{['Muat turun','Download','பதிவிறக்கு']}</StaffText></a>
                </li>
              )
            })}
          </ul>
        ) : <p><StaffText>{['Tiada fail pada halaman ini.','No files on this page.','இந்தப் பக்கத்தில் கோப்புகள் இல்லை.']}</StaffText></p>}
        {(pageNumber > 1 || result.hasNextPage) && (
          <nav aria-label="Halaman fail">
            {pageNumber > 1 && <StaffLink href={`${pageHref}page=${pageNumber - 1}`}><StaffText>{['Sebelumnya','Previous','முந்தையது']}</StaffText></StaffLink>}
            {result.hasNextPage && <StaffLink href={`${pageHref}page=${pageNumber + 1}`}><StaffText>{['Seterusnya','Next','அடுத்தது']}</StaffText></StaffLink>}
          </nav>
        )}
      </main>
    </div>
  )
}
