import { profileAnchor } from "../../cms/link-options";
import type { SiteLinkOverrides } from "../../cms/site-links";
import type { PublicHomeData, PublicNavigationItem } from "../../domain/public";
import { defaultPublicNavigation } from "./content";
import type { ArchivePage } from "./published-archive";
import { availableHome, availableHref, availableNavigation, type ReleaseIndex } from "./release-routing";
import { findPublicPage } from "./routes";

export type SiteLinksHome = PublicHomeData & {
  // The filtered standard links also identify a replaced menu, including an empty one.
  standardNavigation?: PublicNavigationItem[];
  customShortcuts?: true;
};

export function homeWithSiteLinks(
  routes: ReleaseIndex, home: PublicHomeData, overrides: SiteLinkOverrides, archive: ArchivePage[] = [],
): SiteLinksHome {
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
  const projected = availableHome(routes, {
    ...home,
    navigation: overrides.navigation ? visibleMenu(overrides.navigation) : home.navigation,
    shortcuts: overrides.shortcuts ? overrides.shortcuts.flatMap((item) => {
      const href = item.href === profileAnchor ? profileAnchor : visibleTarget(item.href);
      return href ? [{ ...item, href }] : [];
    }) : home.shortcuts,
  }, defaultPublicNavigation);
  return {
    ...projected,
    ...(overrides.navigation !== undefined
      ? { standardNavigation: availableNavigation(routes, home.navigation ?? defaultPublicNavigation) }
      : {}),
    ...(overrides.shortcuts !== undefined ? { customShortcuts: true as const } : {}),
  };
}
