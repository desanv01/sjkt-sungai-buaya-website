import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { PublicContentPage } from "@/components/public/PublicContentPage";
import { SchoolCalendar } from "@/components/public/SchoolCalendar";
import { visibleCalendarEntries } from "@/lib/public/calendar";
import { readCalendarRequestTime } from "@/lib/public/calendar-clock";
import { labels, localize } from "@/lib/public/content";
import { nonIndexable, publicIndexingOrigin, publicPageMetadata, schoolPageSummary } from "@/lib/public/public-metadata";
import { readPublishedArchive } from "@/lib/public/published-archive";
import { readPublishedHome } from "@/lib/public/published-home";
import { readPublicRelease, readReleaseIndex } from "@/lib/public/read-release-index";
import { homeWithSiteLinks } from "@/lib/public/site-links";
import { availableSiteLinks, contentLocale, contentTitle, releasedContent } from "@/lib/public/release-routing";

const pathname = "/kalendar";

type CalendarProps = { searchParams: Promise<{ lang?: string | string[] }> };

export async function generateMetadata({ searchParams }: CalendarProps): Promise<Metadata> {
  const locale = contentLocale((await searchParams).lang);
  const [index, requestHeaders, mounted] = await Promise.all([readReleaseIndex(locale), headers(), readPublishedHome()]);
  if (index.get(pathname)?.state === "withdrawn") return nonIndexable;
  const release = releasedContent(index, pathname);
  const title = release ? contentTitle(release) : labels.calendar;
  const school = releasedContent(index, "/")?.home?.schoolName ?? mounted.home.schoolName;
  return {
    ...publicPageMetadata(publicIndexingOrigin(requestHeaders.get("host")), pathname, locale),
    ...schoolPageSummary(school, locale, localize(title, locale).text),
  };
}

export default async function CalendarPage({ searchParams }: CalendarProps) {
  const locale = contentLocale((await searchParams).lang);
  const [{ routes: index, siteLinks }, baseline, mounted] = await Promise.all([readPublicRelease(locale), readPublishedArchive(), readPublishedHome()]);
  if (index.get(pathname)?.state === "withdrawn") notFound();
  const now = await readCalendarRequestTime();

  const release = releasedContent(index, pathname);
  const home = homeWithSiteLinks(index, releasedContent(index, "/")?.home ?? mounted.home, siteLinks, baseline?.pages);
  return (
    <PublicContentPage
      locale={locale}
      schoolName={home.schoolName}
      navigation={home.navigation}
      customNavigation={home.standardNavigation !== undefined}
      pathname={pathname}
      title={release ? contentTitle(release) : labels.calendar}
      siteLinks={availableSiteLinks(index)}
      sections={release?.sections}
      archive={release?.archive}
      motto={mounted.motto}
    >
      <SchoolCalendar entries={visibleCalendarEntries(index, baseline?.pages ?? [])} locale={locale} now={now} />
    </PublicContentPage>
  );
}
