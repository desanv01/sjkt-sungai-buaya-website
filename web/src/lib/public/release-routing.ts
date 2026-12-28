import type { AuthorBlock } from "../../cms/author-projection";
import type { Locale, Localized, PublicHomeData, PublicNavigationItem } from "../../domain/public";
import type { ArchivePage } from "./published-archive";
import type { PublicEvent } from "../../domain/event";
import { profileSearchText, type PublicProfile } from "../../domain/profile";
import { defaultPublicSiteLinks, type PublicSiteLinks } from "./content";

export type ReleasedContent = {
  pathname: string;
  kind: "home" | "page" | "notice" | "activity" | "event" | "profile";
  title: Localized;
  date?: string;
  parentPathname?: string;
  hideFromNavigation?: boolean;
  sections: Localized[];
  authorBlocks?: AuthorBlock[];
  event?: PublicEvent;
  profile?: PublicProfile;
  archive?: ArchivePage;
  home?: PublicHomeData;
};

export type ReleasedRoute = { state: "published"; content: ReleasedContent }
  | { state: "withdrawn"; replacementPath?: string };

export type ReleaseIndex = ReadonlyMap<string, ReleasedRoute>;

export function availableHref(index: ReleaseIndex, href: string): string | undefined {
  if (!href.startsWith("/") || href.startsWith("//")) return href;
  const path = href.split(/[?#]/u, 1)[0].replace(/\/$/u, "") || "/";
  const route = index.get(path);
  if (route?.state !== "withdrawn") return href;
  const replacement = route.replacementPath;
  return replacement && index.get(replacement)?.state === "published" ? replacement : undefined;
}

export function availableNavigation(index: ReleaseIndex, items: PublicNavigationItem[]): PublicNavigationItem[] {
  return items.flatMap((item) => {
    const children = availableNavigation(index, item.children);
    const target = item.href && availableHref(index, item.href);
    const href = target && !releasedContent(index, target.split(/[?#]/u, 1)[0])?.hideFromNavigation ? target : undefined;
    return href || children.length ? [{ ...item, href, children }] : [];
  });
}

export function effectiveHome(index: ReleaseIndex, mounted: PublicHomeData): PublicHomeData | undefined {
  const route = index.get("/");
  if (route?.state === "withdrawn") return;
  return route?.content.home ?? mounted;
}

export function homeArchiveAssetNames(index: ReleaseIndex, mounted: PublicHomeData): string[] {
  const home = effectiveHome(index, mounted);
  if (!home) return [];
  return [home.banner, ...home.activity.photos].flatMap(({ src }) => {
    const asset = /^\/school-media\/archive\/([a-f0-9]{64}\.webp)$/u.exec(src)?.[1];
    return asset ? [asset] : [];
  });
}

export function availableHome(index: ReleaseIndex, data: PublicHomeData, navigation: PublicNavigationItem[]): PublicHomeData {
  return {
    ...data,
    navigation: availableNavigation(index, data.navigation ?? navigation),
    notices: data.notices.flatMap((notice) => {
      if (!notice.href) return [notice];
      const href = availableHref(index, notice.href);
      return href ? [{ ...notice, href }] : [];
    }),
    shortcuts: data.shortcuts.flatMap((shortcut) => {
      const href = availableHref(index, shortcut.href);
      return href ? [{ ...shortcut, href }] : [];
    }),
  };
}

export function releaseText(content: ReleasedContent) {
  const archiveParts = content.archive?.sections.flatMap(({ items }) =>
    items.flatMap((item) => "text" in item ? item.text : item.kind === "gallery"
      ? item.slides.flatMap(({ caption }) => caption ?? []) : item.caption ?? [])) ?? [];
  const home = content.home;
  const event = content.event;
  const historicalYear = event?.timing.kind === "historical" && event.timing.date.precision === "year"
    ? String(event.timing.date.value) : undefined;
  return [
    ...content.sections.flatMap(({ ms, ta, en }) => [ms, ta, en]),
    ...archiveParts,
    ...(content.authorBlocks?.flatMap(({ photos }) => photos.map(({ alt }) => alt)) ?? []),
    event?.summary?.ms, event?.summary?.ta, event?.venue?.ms, event?.venue?.ta, historicalYear,
    ...profileSearchText(content.profile),
    home?.schoolName.ms, home?.schoolName.ta,
    home?.greeting.ms, home?.greeting.ta,
    home?.seasonalGreeting.ms, home?.seasonalGreeting.ta,
    home?.activity.title.ms, home?.activity.title.ta,
    home?.activity.description.ms, home?.activity.description.ta,
    ...(home?.notices.flatMap(({ title }) => [title.ms, title.ta]) ?? []),
  ].filter(Boolean).join(" ");
}

export function contentLocale(lang: string | string[] | undefined): Locale {
  return lang === "ta" || lang === "en" ? lang : "ms";
}

const reservedSchoolPrefixes = new Set(["carian", "galeri", "utama", "takwim", "hubungi", "admin", "staff", "api", "school-media"]);

export function isPublicContentPath(pathname: string) {
  return /^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$/u.test(pathname)
    && !reservedSchoolPrefixes.has(pathname.split("/")[1]);
}

export function releasedContent(index: ReleaseIndex, pathname: string) {
  const state = index.get(pathname);
  return state?.state === "published" ? state.content : undefined;
}

export function effectiveArchive(index: ReleaseIndex, baseline: ArchivePage[]) {
  const pages = new Map(baseline.map((page) => [page.pathname, page]));
  for (const [pathname, entry] of index) {
    if (entry.state === "published" && entry.content.archive) pages.set(pathname, entry.content.archive);
    else pages.delete(pathname);
  }
  return [...pages.values()];
}

export function contentTitle(content: ReleasedContent): Localized {
  return content.archive ? { ...content.title, ms: content.archive.title } : content.title;
}

export function availableSiteLinks(index: ReleaseIndex): PublicSiteLinks {
  const { notices, activities, news, calendar } = defaultPublicSiteLinks;
  return {
    notices: availableHref(index, notices),
    activities: availableHref(index, activities),
    news: availableHref(index, news),
    calendar: availableHref(index, calendar),
  };
}
