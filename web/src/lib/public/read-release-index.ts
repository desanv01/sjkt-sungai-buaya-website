import type { Locale, PublicHomeData } from "../../domain/public";
import { cache } from "react";
import { readPublishedHome } from "./published-home";
import { requireCmsSettings, useLocalTeacherPreviewBaseline } from "../../cms-settings";
import { isPublicContentPath, type ReleaseIndex, type ReleasedRoute } from "./release-routing";

export const readReleaseSource = cache(async () => {
  if (process.env.SCHOOL_CMS_ENABLED !== "true") return undefined;
  const settings = requireCmsSettings();
  if (useLocalTeacherPreviewBaseline(settings)) return undefined;

  const [cms, { getPayload }, { default: config }] = await Promise.all([
    import("../../cms/published"), import("payload"), import("@payload-config"),
  ]);
  const payload = await getPayload({ config });
  return {
    async snapshot(locale: Locale, mounted?: PublicHomeData): Promise<{ revision: number; routes: ReleaseIndex }> {
      const { revision, routes } = await cms.readSchoolPublicSnapshot(payload, locale, mounted ?? (await readPublishedHome()).home);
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
      return { revision, routes: projected };
    },
    revision: () => cms.readSchoolPublicRevision(payload),
  };
});

export const readReleaseIndex = cache(async (locale: Locale): Promise<ReleaseIndex> => {
  const source = await readReleaseSource();
  return source ? (await source.snapshot(locale)).routes : new Map();
});
