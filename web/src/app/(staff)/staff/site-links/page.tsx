import { notFound } from 'next/navigation'
import { requireStaff } from '@/cms/session'
import { SITE_LINKS, SITE_LINKS_PREVIEW } from '@/cms/site-links'
import { PreviewFrame } from '@/components/staff/PreviewFrame'
import { StaffHeader } from '@/components/staff/StaffHeader'
import '@/components/staff/staff.css'

export const dynamic = 'force-dynamic'

export default async function SiteLinksPreview() {
  const { staff } = await requireStaff()
  if (staff.role !== 'owner') notFound()

  return (
    <div className="staff-workspace">
      <StaffHeader title="Pratonton navigasi dan pautan laman" />
      <main className="staff-main">
        <p><a href={`/admin/globals/${SITE_LINKS}`}>Sunting navigasi dan pautan laman</a></p>
        <PreviewFrame src={`${SITE_LINKS_PREVIEW}/frame`} />
      </main>
    </div>
  )
}
