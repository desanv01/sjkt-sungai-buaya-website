import { readPublishedHome } from '@/lib/public/published-home'
import { readPublishedArchive } from '@/lib/public/published-archive'
import { readReleaseSource } from '@/lib/public/read-release-index'
import { requireStaff } from '@/cms/session'
import { staffLanguages } from '@/cms/staff-routing'
import { SITE_LINKS, SITE_LINKS_PREVIEW } from '@/cms/site-links'
import { LinkEditor } from './LinkEditor'
import { linkContext } from './link-context'
import { StaffAccess } from '@/components/staff/StaffAccess'
import '@/components/staff/staff.css'

export const metadata = { title: 'Navigasi dan pautan laman' }

export const dynamic = 'force-dynamic'

export default async function SiteLinksPreview({searchParams}:{searchParams:Promise<{ui?:string;lang?:string}>}) {
  const languages=staffLanguages(await searchParams)
  const { staff } = await requireStaff('/staff/site-links'+(languages?'?'+languages:''))
  if (staff.role !== 'owner') return <StaffAccess role={staff.role} ownerTool="navigasi dan pautan" next="/staff/site-links" />

  const [mounted, archive, source] = await Promise.all([readPublishedHome(), readPublishedArchive(), readReleaseSource()])
  const { routes, siteLinks, revision } = await source?.snapshot('ms', mounted.home) ?? {
    routes: new Map(), siteLinks: {}, revision: 0,
  }
  const context = linkContext(mounted.home, archive?.pages ?? [], routes, siteLinks, revision)
  return (
    <div className="staff-workspace">
      <LinkEditor context={context} src={SITE_LINKS_PREVIEW + "/frame"} api={"/api/globals/" + SITE_LINKS + "/workflow"} />
    </div>
  )
}
