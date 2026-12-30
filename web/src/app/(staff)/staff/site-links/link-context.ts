import { publicLinkPath, type SiteLinkOverrides } from '../../../../cms/link-options'
import type { PublicHomeData } from '../../../../domain/public'
import { homeWithSiteLinks } from '../../../../lib/public/site-links'
import { portalHomeLinks, portalNavigation } from '../../../../lib/public/portal-links'
import type { ArchivePage } from '../../../../lib/public/published-archive'
import { availableHref, availableSiteLinks, releasedContent, type ReleaseIndex } from '../../../../lib/public/release-routing'
import { archiveLinks, ecosystemLinks, sectionPages } from '../../../../lib/public/routes'
import type { LinkContext, LinkLists } from './link-review'

export function linkContext(
  mounted: PublicHomeData, archive: ArchivePage[], routes: ReleaseIndex, siteLinks: SiteLinkOverrides, publicRevision: number,
): LinkContext {
  const release = releasedContent(routes, '/')
  const home = release?.home ?? mounted
  const hasArchive = release ? !!release.archive : archive.some(page => page.pathname === '/')
  const links = availableSiteLinks(routes)
  const standard = homeWithSiteLinks(routes, home, {}, archive)
  const information = portalHomeLinks(standard, links, hasArchive, availableHref(routes, standard.activity.href) ?? null).information
  function display(overrides: SiteLinkOverrides): LinkLists {
    const data = homeWithSiteLinks(routes, home, overrides, archive)
    const featuredHref = availableHref(routes, data.activity.href) ?? null
    const { shortcuts } = portalHomeLinks(data, links, hasArchive, featuredHref)
    const navigation = data.navigation ?? []
    return {
      navigation: data.standardNavigation ? navigation : portalNavigation(navigation, links),
      shortcuts,
    }
  }

  const pages = new Set<string>()
  const hiddenFromMenu: string[] = []
  function add(value: string) {
    const path = publicLinkPath(value)
    if (path && routes.get(path)?.state !== 'withdrawn') pages.add(path)
  }
  add('/')
  for (const path of Object.keys(sectionPages)) add('/' + path)
  for (const item of [...archiveLinks, ...ecosystemLinks]) add('/' + item.path)
  for (const page of archive) add(page.pathname)
  for (const [path, route] of routes) {
    if (route.state !== 'published') continue
    add(path)
    if (route.content.hideFromNavigation) hiddenFromMenu.push(path)
  }
  const footerPaths = [links.activities, links.calendar, '/pibg', '/direktori'].filter((path): path is string => !!path && pages.has(path))
  return { defaults: display({}), published: display(siteLinks), pages: [...pages].sort(), hiddenFromMenu, publicRevision, information, footerPaths }
}
