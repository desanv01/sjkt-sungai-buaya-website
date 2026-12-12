import Link from 'next/link'
import { CONTENT } from '@/cms/access'
import { schoolDraftPreviewPath } from '@/cms/fields'
import { requireStaff } from '@/cms/session'
import { StaffHeader } from '@/components/staff/StaffHeader'
import '@/components/staff/staff.css'

export const dynamic = 'force-dynamic'

export default async function StaffPage() {
  const { payload, user, staff } = await requireStaff()
  const { docs, totalDocs } = await payload.find({
    collection: CONTENT, draft: true, depth: 0, limit: 30, sort: '-updatedAt',
    user, overrideAccess: false,
  })

  return (
    <div className="staff-workspace">
      <StaffHeader title="Kandungan sekolah" />
      <main className="staff-main">
        <div className="staff-preview-heading">
          <h2>Kandungan terkini</h2>
          {staff.role === 'owner' && (
            <a href="/staff/site-links">Navigasi dan pautan laman</a>
          )}
          {(staff.mayCreateDrafts || staff.role === 'owner') && (
            <a href={`/admin/collections/${CONTENT}/create`}>Cipta kandungan</a>
          )}
        </div>
        {staff.role === 'owner' && <p><Link href="/staff/invitations" prefetch={false}>Jemput kakitangan</Link></p>}
        {docs.length > 0 ? (
          <ul className="staff-records">
            {docs.map((doc) => (
              <li key={doc.id}>
                <div>
                  <strong>{doc.name}</strong>
                  <span>{doc.review === 'requested' ? 'Untuk semakan' :
                    doc._status === 'published' ? 'Diterbitkan' : 'Draf'}</span>
                </div>
                <a href={`/staff/content/${doc.id}`}>Sunting</a>
                {schoolDraftPreviewPath(doc) && <a href={`/staff/preview/${doc.id}`}>Pratonton</a>}
              </li>
            ))}
          </ul>
        ) : <p>Belum ada kandungan untuk anda.</p>}
        {totalDocs > docs.length && <p><a href={`/admin/collections/${CONTENT}`}>Lihat semua kandungan</a></p>}
      </main>
    </div>
  )
}
