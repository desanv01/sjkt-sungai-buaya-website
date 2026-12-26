import { requireStaff } from '@/cms/session'
import { SITE_LINKS, SITE_LINKS_PREVIEW } from '@/cms/site-links'
import { LinkEditor } from './LinkEditor'
import { StaffAccess } from '@/components/staff/StaffAccess'
import { StaffHeader } from '@/components/staff/StaffHeader'
import '@/components/staff/staff.css'

export const metadata = { title: 'Navigasi dan pautan laman' }

export const dynamic = 'force-dynamic'

export default async function SiteLinksPreview() {
  const { staff } = await requireStaff('/staff/site-links')
  if (staff.role !== 'owner') return <StaffAccess role={staff.role} ownerTool="navigasi dan pautan" next="/staff/site-links" />

  return (
    <div className="staff-workspace">
      <StaffHeader title="Pratonton navigasi dan pautan laman" />
      <main className="staff-main">
        <LinkEditor src={SITE_LINKS_PREVIEW + "/frame"} api={"/api/globals/" + SITE_LINKS + "/workflow"} />
      </main>
    </div>
  )
}
