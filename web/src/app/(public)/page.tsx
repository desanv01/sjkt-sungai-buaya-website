import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { portalStories } from "../../lib/public/albums";
import { PublicHome } from "../../components/public/PublicHome";
import { readPublishedHome } from "../../lib/public/published-home";
import { readPublishedArchive } from "../../lib/public/published-archive";
import { availableHref, availableSiteLinks, contentLocale, effectiveArchive, effectiveHome, releasedContent } from "../../lib/public/release-routing";
import { readPublicRelease, readReleaseIndex } from "../../lib/public/read-release-index";
import { homeWithSiteLinks } from "../../lib/public/site-links";
import { nonIndexable, publicIndexingOrigin, publicPageMetadata } from "../../lib/public/public-metadata";

type HomeProps = { searchParams: Promise<{ lang?: string | string[] }> };

export async function generateMetadata({ searchParams }: HomeProps): Promise<Metadata> {
  const locale = contentLocale((await searchParams).lang);
  const [states, mounted, requestHeaders] = await Promise.all([readReleaseIndex(locale), readPublishedHome(), headers()]);
  if (states.get("/")?.state === "withdrawn") return nonIndexable;
  const name = releasedContent(states, "/")?.home?.schoolName ?? mounted.home.schoolName;
  return {
    ...publicPageMetadata(publicIndexingOrigin(requestHeaders.get("host")), "/", locale),
    title: locale === "ta" && name.ta ? name.ta : name.ms,
    description: "Laman web SJK(T) Sungai Buaya. Pengumuman, aktiviti dan pautan sekolah.",
  };
}

export default async function HomePage({ searchParams }: HomeProps) {
  const locale = contentLocale((await searchParams).lang);
  const [{ routes: states, siteLinks }, baseline, mounted] = await Promise.all([readPublicRelease(locale), readPublishedArchive(), readPublishedHome()]);
  const release = releasedContent(states, "/");
  const home = effectiveHome(states, mounted.home);
  if (!home) notFound();
  const data = homeWithSiteLinks(states, home, siteLinks, baseline?.pages);
  const archive = release ? release.archive ?? null : baseline?.pages.find(({ pathname }) => pathname === "/") ?? null;
  const featuredHref = availableHref(states, data.activity.href) ?? null;
  return <PublicHome stories={portalStories(effectiveArchive(states, baseline?.pages ?? []), states, locale)} data={data} motto={mounted.motto} locale={locale} archive={archive} featuredHref={featuredHref} authorBlocks={release?.authorBlocks} siteLinks={availableSiteLinks(states)} />;
}
