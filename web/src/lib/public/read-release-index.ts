import type { Locale, PublicHomeData } from "../../domain/public";
import { cache } from "react";
import type { SiteLinkOverrides } from "../../cms/site-links";
import { readPublishedHome } from "./published-home";
import { requireCmsSettings, useLocalTeacherPreviewBaseline } from "../../cms-settings";
import { isPublicContentPath, type ReleaseIndex, type ReleasedRoute } from "./release-routing";

import { revisionSnapshots } from "./revision-snapshot";

type PublishedSnapshot = { revision: number; routes: ReleaseIndex; siteLinks: SiteLinkOverrides };
const released = revisionSnapshots<PublishedSnapshot>();

export const readReleaseSource = cache(async () => {
  if (process.env.SCHOOL_CMS_ENABLED !== "true") return undefined;
  const settings = requireCmsSettings();
  if (useLocalTeacherPreviewBaseline(settings)) return undefined;

  const [cms, { getPayload }, { default: config }] = await Promise.all([
    import("../../cms/published"), import("payload"), import("@payload-config"),
  ]);
  const payload = await getPayload({ config });
  return {
    async snapshot(locale: Locale, mounted?: PublicHomeData): Promise<PublishedSnapshot> {
      const [version, home] = await Promise.all([
        cms.readSchoolPublicRevision(payload),
        mounted ?? readPublishedHome().then(page => page.home),
      ]);
      return released(payload, locale, version, JSON.stringify(home), async () => {
        const { revision, routes, siteLinks } = await cms.readSchoolPublicSnapshot(payload, locale, home);
        const projected = new Map<string, ReleasedRoute>();
        for (const [pathname, route] of routes) {
          if (!isPublicContentPath(pathname)) continue;
          if (route.state === "published") {
            projected.set(pathname, { state: "published", content: { ...route.entry, archive: route.archive, home: route.home } });
          } else {
            const replacementPath = "replacementPath" in route && typeof route.replacementPath === "string"
              && isPublicContentPath(route.replacementPath) ? route.replacementPath : undefined;
            projected.set(pathname, { state: "withdrawn", replacementPath });
          }
        }
        return { revision, routes: projected, siteLinks };
      });
    },
    revision: () => cms.readSchoolPublicRevision(payload),
  };
});

export const readPublicRelease = cache(async (locale: Locale): Promise<{ routes: ReleaseIndex; siteLinks: SiteLinkOverrides }> => {
  const source = await readReleaseSource();
  return source ? source.snapshot(locale) : { routes: new Map(), siteLinks: {} };
});

export async function readReleaseIndex(locale: Locale): Promise<ReleaseIndex> {
  return (await readPublicRelease(locale)).routes;
}
