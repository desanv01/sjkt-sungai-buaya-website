import type { Metadata, MetadataRoute } from "next";
import { auditedRedirects, legacyRoutes, resolveLegacyRedirect } from "../../domain/routes";
import type { Locale, Localized } from "../../domain/public";
import { labels, localize } from "./content";
import type { ArchivePage } from "./published-archive";
import { effectiveArchive, isPublicContentPath, type ReleaseIndex } from "./release-routing";
import { sectionPages } from "./routes";

const aliases = [
  ...auditedRedirects,
  { fromPathname: "/takwim", toPathname: "/kalendar" },
  { fromPathname: "/hubungi", toPathname: "/direktori" },
];
const aliasPaths = new Set(aliases.map(({ fromPathname }) => fromPathname));
const reservedPaths = new Set(["/admin", "/staff", "/api", "/carian"]);
const staticPathnames = [
  ...legacyRoutes.map(({ pathname }) => pathname),
  ...Object.keys(sectionPages).map((route) => "/" + route),
];
export const nonIndexable = { robots: { index: false, follow: false } } satisfies Metadata;

export function publicIndexingOrigin(host: string | null, env: NodeJS.ProcessEnv = process.env): URL | undefined {
  if (env.NODE_ENV !== "production" || env.SCHOOL_PUBLIC_INDEXING !== "true"
      || env.SCHOOL_TEACHER_PREVIEW_DEV === "1" || (env.VERCEL_ENV && env.VERCEL_ENV !== "production")) return;
  try {
    const origin = new URL(env.SCHOOL_PUBLIC_ORIGIN ?? "");
    if (origin.protocol !== "https:" || origin.pathname !== "/" || origin.search || origin.hash
        || origin.username || origin.password || origin.port || !/\.[a-z][a-z0-9-]*$/u.test(origin.hostname)
        || origin.hostname.endsWith(".localhost") || host?.toLowerCase() !== origin.host) return;
    return origin;
  } catch {
    return;
  }
}

export function isLegacyPublicAlias(pathname: string) {
  return aliasPaths.has(pathname);
}

export function visiblePublicPathnames(index: ReleaseIndex, baseline: readonly ArchivePage[]) {
  const paths = new Set([
    ...staticPathnames,
    ...effectiveArchive(index, [...baseline]).map(({ pathname }) => pathname),
  ]);
  for (const [pathname, route] of index) {
    if (route.state === "published") paths.add(pathname);
    else paths.delete(pathname);
  }
  return new Set([...paths].filter((pathname) =>
    isPublicContentPath(pathname) && !aliasPaths.has(pathname) && !reservedPaths.has(pathname)));
}

export function legacyPublicDestination(pathname: string, index: ReleaseIndex, baseline: readonly ArchivePage[]) {
  return resolveLegacyRedirect(pathname, aliases, visiblePublicPathnames(index, baseline), reservedPaths);
}

function languageUrls(origin: URL, pathname: string) {
  const ms = new URL(pathname, origin).href;
  const tamil = new URL(ms);
  tamil.searchParams.set("lang", "ta");
  return { ms, en: new URL("?lang=en", ms).href, ta: tamil.href, "x-default": ms };
}

export function schoolPageSummary(school: Localized, locale: Locale, pageTitle?: string) {
  const siteName = localize(school, locale).text;
  const title = pageTitle ? pageTitle + " | " + siteName : siteName;
  const description = pageTitle
    ? [pageTitle, siteName, labels.portal[locale]].join(" · ")
    : [siteName, labels.notices[locale], labels.activity[locale], labels.services[locale]].join(" · ");
  return {
    title, description,
    openGraph: { title, description, siteName, locale: locale + "_MY", type: "website" },
  } satisfies Metadata;
}

export function publicPageMetadata(origin: URL | undefined, pathname: string, locale: Locale): Metadata {
  if (!origin || !isPublicContentPath(pathname)) return nonIndexable;
  const languages = languageUrls(origin, pathname);
  return { alternates: { canonical: languages[locale], languages } };
}

export function schoolRobots(origin: URL | undefined): MetadataRoute.Robots {
  if (!origin) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: [...reservedPaths] },
    sitemap: new URL("/sitemap.xml", origin).href,
  };
}

export function schoolSitemap(
  origin: URL | undefined, index: ReleaseIndex, baseline: readonly ArchivePage[],
): MetadataRoute.Sitemap {
  if (!origin) return [];
  return [...visiblePublicPathnames(index, baseline)].sort().flatMap((pathname) => {
    const languages = languageUrls(origin, pathname);
    return [languages.ms, languages.en, languages.ta].map((url) => ({ url, alternates: { languages } }));
  });
}
