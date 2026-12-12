import type { SiteLinkOverrides } from "../../cms/site-links";
import type { PublicHomeData, PublicNavigationItem } from "../../domain/public";
import { defaultPublicNavigation } from "./content";
import type { ArchivePage } from "./published-archive";
import { availableHome, availableHref, type ReleaseIndex } from "./release-routing";
import { findPublicPage } from "./routes";

export function homeWithSiteLinks(
  routes: ReleaseIndex, home: PublicHomeData, overrides: SiteLinkOverrides, archive: ArchivePage[] = [],
): PublicHomeData {
  const archivePaths = new Set(archive.map(({ pathname }) => pathname));
  function visibleTarget(path: string) {
    const href = availableHref(routes, path);
    if (href && (href === "/" || routes.get(href)?.state === "published"
      || archivePaths.has(href) || findPublicPage(href.slice(1)))) return href;
  }
  function visibleMenu(items: PublicNavigationItem[]): PublicNavigationItem[] {
    return items.flatMap((item) => {
      const href = item.href && visibleTarget(item.href);
      const children = visibleMenu(item.children);
      return href || children.length ? [{ ...item, href, children }] : [];
    });
  }
  return availableHome(routes, {
    ...home,
    navigation: overrides.navigation ? visibleMenu(overrides.navigation) : home.navigation,
    shortcuts: overrides.shortcuts ? overrides.shortcuts.flatMap((item) => {
      const href = visibleTarget(item.href);
      return href ? [{ ...item, href }] : [];
    }) : home.shortcuts,
  }, defaultPublicNavigation);
}
