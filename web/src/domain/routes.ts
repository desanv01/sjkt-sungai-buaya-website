import legacyRouteInventory from "./legacy-routes.json" with { type: "json" };

export type LegacyRoute = {
  readonly sourcePath: string;
  readonly pathname: string;
  readonly parentPathname: string | null;
  readonly kind: "home" | "archive" | "activity" | "page";
};

export const legacyRoutes = legacyRouteInventory as readonly LegacyRoute[];

export const publicListingRoutes = {
  activities: "/aktiviti",
  notices: "/pengumuman",
  news: "/berita",
  events: "/kalendar",
  directory: "/direktori",
  publications: "/sumber",
  search: "/carian",
} as const;

export type LegacyRedirect = {
  fromPathname: string;
  toPathname: string;
};

export const auditedRedirects: readonly LegacyRedirect[] = legacyRoutes
  .filter(({ sourcePath, pathname }) => "/" + sourcePath !== pathname)
  .map(({ sourcePath, pathname }) => ({ fromPathname: "/" + sourcePath, toPathname: pathname }));

export function isCanonicalPathname(pathname: string): boolean {
  return pathname === "/" || /^\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/.test(pathname);
}

export function resolveLegacyRedirect(
  pathname: string,
  redirects: readonly LegacyRedirect[],
  publishedPaths: ReadonlySet<string>,
  reservedPaths: ReadonlySet<string>,
): string | undefined {
  if (!isCanonicalPathname(pathname) || publishedPaths.has(pathname) || reservedPaths.has(pathname)) return;
  const [match, duplicate] = redirects.filter((route) => route.fromPathname === pathname);
  if (!match || duplicate) return;
  const target = match.toPathname;
  if (isCanonicalPathname(target) && publishedPaths.has(target)
      && !redirects.some((route) => route.fromPathname === target)) return target;
}
