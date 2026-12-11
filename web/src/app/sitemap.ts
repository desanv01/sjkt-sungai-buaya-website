import { headers } from "next/headers";
import { publicIndexingOrigin, schoolSitemap } from "../lib/public/public-metadata";
import { readPublishedArchive } from "../lib/public/published-archive";
import { readReleaseIndex } from "../lib/public/read-release-index";

export default async function sitemap() {
  const origin = publicIndexingOrigin((await headers()).get("host"));
  if (!origin) return [];
  const [index, archive] = await Promise.all([readReleaseIndex("ms"), readPublishedArchive()]);
  return schoolSitemap(origin, index, archive?.pages ?? []);
}
