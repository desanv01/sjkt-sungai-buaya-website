import { homeChanges } from '@/domain/home-changes';
import { readEdition } from '@/cms/family';
import type { ReleasedContent } from '@/lib/public/release-routing';
import { language, type Board } from '@/domain/family';
import { notFound } from "next/navigation";
import { portalStories } from "../../lib/public/albums";
import { PublicHome } from "../../components/public/PublicHome";
import { readPublishedHome } from "../../lib/public/published-home";
import { readPublishedArchive } from "../../lib/public/published-archive";
import { availableHref, availableSiteLinks, contentLocale, effectiveArchive, effectiveHome, releasedContent } from "../../lib/public/release-routing";
import { readPublicRelease } from "../../lib/public/read-release-index";
import { homeWithSiteLinks } from "../../lib/public/site-links";


export async function SchoolHome({ lang, frame, review }: { lang?: string | string[]; frame?: boolean; review?: {board: Board; page?: ReleasedContent} }) {
  const locale = contentLocale(lang);
  const [published, { routes, siteLinks }, baseline, mounted] = await Promise.all([readEdition(), readPublicRelease(locale), readPublishedArchive(), readPublishedHome()]);
  // Review is provided only by authenticated staff routes. Never mutate a cached release.
  const states = review?.page ? new Map(routes).set('/', {state:'published', content:review.page}) : routes;
  const board = review?.board ?? published;
  const release = releasedContent(states, "/");
  const home = effectiveHome(states, mounted.home);
  if (!home) notFound();
  const data = homeWithSiteLinks(states, home, siteLinks, baseline?.pages);
  const archive = release ? release.archive ?? null : baseline?.pages.find(({ pathname }) => pathname === "/") ?? null;
  const featuredHref = availableHref(states, data.activity.href) ?? null;
  const edition = board ? { board, frame, lang: language(lang), today: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date()) } : undefined;
  const liveHome = review?.page && effectiveHome(routes,mounted.home);
  const changes = review && homeChanges(locale,review.board,published,review.page ? data : undefined,
    liveHome ? homeWithSiteLinks(routes,liveHome,siteLinks,baseline?.pages) : undefined,
    review.page?.authorBlocks,releasedContent(routes,'/')?.authorBlocks);
  return <>
    {changes && <span hidden data-home-changes={JSON.stringify(changes)} />}
    <PublicHome review={!!review} edition={edition} stories={portalStories(effectiveArchive(states, baseline?.pages ?? []), states, locale)} data={data} motto={mounted.motto} locale={locale} archive={archive} featuredHref={featuredHref} authorBlocks={release?.authorBlocks} siteLinks={availableSiteLinks(states)} />
  </>;
}
