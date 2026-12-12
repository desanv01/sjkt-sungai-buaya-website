import { notFound } from 'next/navigation'
import { requireStaff } from '@/cms/session'
import { readOwnerSiteLinksDraft } from '@/cms/site-links'
import { PublicHome } from '@/components/public/PublicHome'
import { readPublishedArchive } from '@/lib/public/published-archive'
import { readPublishedHome } from '@/lib/public/published-home'
import { readPublicRelease } from '@/lib/public/read-release-index'
import { availableHref, availableSiteLinks, contentLocale, releasedContent } from '@/lib/public/release-routing'
import { homeWithSiteLinks } from '@/lib/public/site-links'

export const dynamic = 'force-dynamic'

export default async function SiteLinksDocument({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const { payload, user, staff } = await requireStaff()
  if (staff.role !== 'owner') notFound()

  const locale = contentLocale((await searchParams).lang)
  const [draft, { routes }, mounted, baseline] = await Promise.all([
    readOwnerSiteLinksDraft(payload, user), readPublicRelease(locale), readPublishedHome(), readPublishedArchive(),
  ])
  const release = releasedContent(routes, '/')
  const data = homeWithSiteLinks(routes, release?.home ?? mounted.home, draft, baseline?.pages)
  const archive = release ? release.archive ?? null : baseline?.pages.find(({ pathname }) => pathname === '/') ?? null
  return <PublicHome data={data} motto={mounted.motto} locale={locale} archive={archive}
    featuredHref={availableHref(routes, data.activity.href) ?? null} siteLinks={availableSiteLinks(routes)} />
}
