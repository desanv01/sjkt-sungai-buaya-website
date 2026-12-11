import type { ContentLink, NavigationItem } from "./content";
import type { PublicNavigationItem } from "./public";

function publicHref(target: ContentLink | undefined, publishedPaths: ReadonlySet<string>) {
  if (!target) return undefined;
  if (target.kind === "internal") {
    return publishedPaths.has(target.pathname) ? target.pathname : undefined;
  }

  try {
    const url = new URL(target.url);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch {
    return undefined;
  }
}

// Pass the navigation items from the effective release, plus current public paths.
export function projectPublishedNavigation(
  items: readonly NavigationItem[],
  publishedPaths: ReadonlySet<string>,
): PublicNavigationItem[] {
  const visible: PublicNavigationItem[] = [];
  for (const item of items) {
    const ms = item.label.ms?.text;
    if (!ms) continue;
    const label = { ms, ta: item.label.ta?.text };
    const children = projectPublishedNavigation(item.children, publishedPaths);
    const href = publicHref(item.target, publishedPaths);
    if (href || children.length) visible.push({ id: item.id, label, href, children });
  }
  return visible;
}
