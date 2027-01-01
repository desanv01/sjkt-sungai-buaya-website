import { hasArchivedContact, noticeDestinations } from "../../../lib/public/archive-links";
import { SchoolContact } from "../../../components/public/SchoolContact";
import { findPublicStories } from "../../../lib/public/edition-search";
import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { NoticeRows } from "../../../components/public/PublicHome";
import { Words } from "../../../components/public/PublicChrome";
import { SchoolAlbums } from "../../../components/public/SchoolAlbums";
import { PublicContentPage } from "../../../components/public/PublicContentPage";
import { StaffProfileDetails, StaffProfileDirectory } from "../../../components/public/StaffProfiles";
import { orderListedProfiles } from "../../../domain/profile";
import { schoolCalendarDay } from "../../../domain/event";
import { readCalendarRequestTime } from "../../../lib/public/calendar-clock";
import { editionListings, orderedStories } from "../../../lib/public/edition-listings";
import { readPublishedArchive, type ArchivePage } from "../../../lib/public/published-archive";
import { readPublishedArtwork } from "../../../lib/public/published-artwork";
import { readPublishedHome } from "../../../lib/public/published-home";
import { readPublicRelease, readReleaseIndex } from "../../../lib/public/read-release-index";
import { homeWithSiteLinks } from "../../../lib/public/site-links";
import { isLegacyPublicAlias, legacyPublicDestination, nonIndexable, publicIndexingOrigin, publicPageMetadata, schoolPageSummary } from "../../../lib/public/public-metadata";
import { availableHref, availableSiteLinks, contentLocale, contentTitle, effectiveArchive, releasedContent, type ReleaseIndex } from "../../../lib/public/release-routing";
import { SchoolImage } from "../../../components/public/SchoolImage";
import { formatActivityDate, localize, labels, localizedHref, type Locale } from "../../../lib/public/content";
import { ArchiveListings, PageList } from "../../../components/public/ArchiveListings";
import { findPublicPage, publicBreadcrumb, searchPublicPages, sourceLink, type IndexedPage } from "../../../lib/public/routes";

type RouteProps = {
  params: Promise<{ segments: string[] }>;
  searchParams: Promise<{ lang?: string | string[]; q?: string | string[]; tahun?: string | string[]; album?: string | string[] }>;
};

export async function generateMetadata({ params, searchParams }: RouteProps): Promise<Metadata> {
  const [{ segments }, filters] = await Promise.all([params, searchParams]);
  const pathname = "/" + segments.join("/");
  const locale = contentLocale(filters.lang);
  if (isLegacyPublicAlias(pathname)) return nonIndexable;
  const [states, baseline, mounted, requestHeaders] = await Promise.all([
    readReleaseIndex(locale), readPublishedArchive(), readPublishedHome(), headers(),
  ]);
  if (states.get(pathname)?.state === "withdrawn") return nonIndexable;
  const release = releasedContent(states, pathname);
  const archive = effectiveArchive(states, baseline?.pages ?? []);
  const page = findPublicPage(pathname.slice(1), archive);
  const title = release ? localize(contentTitle(release), locale).text
    : localize({ ms: archive.find((record) => record.pathname === pathname)?.title ?? page?.title.ms ?? "", ta: page?.title.ta, en: page?.title.en }, locale).text;
  if (!title) return nonIndexable;
  const schoolName = releasedContent(states, "/")?.home?.schoolName ?? mounted.home.schoolName;
  const origin = publicIndexingOrigin(requestHeaders.get("host"));
  return { ...publicPageMetadata(origin, pathname, locale), ...schoolPageSummary(schoolName, locale, title) };
}

async function SearchResults({ query, locale, archive, states, home }: {
  query: string; locale: Locale; archive: ArchivePage[]; states: ReleaseIndex; home: Awaited<ReturnType<typeof readPublishedHome>>["home"];
}) {
  const artwork = query ? await readPublishedArtwork() : new Map();
  const results = searchPublicPages(query, archive, states, home, artwork);
  if (query && process.env.SCHOOL_V3_FAMILY === "true") {
    const { readEdition } = await import("@/cms/family");
    results.unshift(...findPublicStories(query, (await readEdition())?.stories ?? []));
  }
  return (
    <>
      <form className="school-inner-search" action="/carian" role="search" aria-label={locale === "ta" ? "தளத் தேடல்" : locale === "en" ? "Site search" : "Carian laman"}>
        {locale !== "ms" && <input type="hidden" name="lang" value={locale} />}
        <label htmlFor="search-query"><Words value={labels.searchPrompt} locale={locale} /></label>
        <div className="school-form-row">
          <input id="search-query" type="search" name="q" maxLength={120} pattern={String.raw`.*\S.*`} title={labels.searchPrompt[locale]} required defaultValue={query} />
          <button type="submit" className="school-button"><Words value={labels.search} locale={locale} /></button>
        </div>
      </form>
      {query && (
        results.length ? (
          <>
            <p className="school-search-count">{locale === "ta" ? `${results.length} முடிவுகள்` : locale === "en" ? `${results.length} ${results.length === 1 ? "result" : "results"}` : `${results.length} hasil carian`}</p>
            <PageList items={results} locale={locale} />
          </>
        ) : <p><Words value={labels.searchEmpty} locale={locale} /></p>
      )}
    </>
  );
}

function OriginalLink({ path, locale }: { path: string; locale: Locale }) {
  return <a className="school-inline-link" href={sourceLink(path)}><Words value={labels.original} locale={locale} /><span aria-hidden="true">↗</span></a>;
}

export default async function ContentPage({ params, searchParams }: RouteProps) {
  const [{ segments }, filters] = await Promise.all([params, searchParams]);
  const path = segments.join("/");
  const pathname = "/" + path;
  const locale = contentLocale(filters.lang);
  const [{ routes: states, siteLinks }, baseline, mounted] = await Promise.all([readPublicRelease(locale), readPublishedArchive(), readPublishedHome()]);
  if (isLegacyPublicAlias(pathname)) {
    const destination = legacyPublicDestination(pathname, states, baseline?.pages ?? []);
    if (!destination) notFound();
    permanentRedirect(localizedHref(destination, locale));
  }
  if (states.get(pathname)?.state === "withdrawn") {
    const replacement = availableHref(states, pathname);
    if (replacement) redirect(localizedHref(replacement, locale));
    notFound();
  }
  const release = releasedContent(states, pathname);
  const archive = effectiveArchive(states, baseline?.pages ?? []);
  const page = findPublicPage(path, archive);
  const kind = release && !release.archive ? release.kind : page?.kind ?? release?.kind;
  if (!kind) notFound();

  const migrated = archive.find((record) => record.pathname === pathname);
  const fallbackTitle = page?.title as IndexedPage["title"] | undefined;
  const title = release ? contentTitle(release)
    : migrated ? { ms: migrated.title, ta: fallbackTitle?.ta }
    : fallbackTitle;
  if (!title) notFound();

  const kindParent = release?.kind === "event" ? "/kalendar" : release?.kind === "profile" ? "/direktori" : undefined;
  const parent = publicBreadcrumb(states, archive, pathname, release?.parentPathname ?? migrated?.parentPathname ?? kindParent);
  const directoryProfiles = pathname === "/direktori" ? orderListedProfiles(
    [...states.values()].flatMap((entry) => entry.state === "published" ? [entry.content] : []),
  ) : [];
  const query = typeof filters.q === "string" ? filters.q.trim().slice(0, 120) : "";
  const home = homeWithSiteLinks(states, releasedContent(states, "/")?.home ?? mounted.home, siteLinks, archive);
  const { activity, notices, schoolName, navigation } = home;
  const edition = process.env.SCHOOL_V3_FAMILY === "true" && ["/berita", "/aktiviti", "/pengumuman", "/galeri"].includes(pathname)
    ? await (await import("@/cms/family")).readEdition() : undefined;
  const posts = edition ? orderedStories(edition.stories, schoolCalendarDay(await readCalendarRequestTime())) : [];
  const schoolHome = archive.find(({ pathname }) => pathname === "/");
  // Keep the open album, search and year when changing languages.
  const selection = new URLSearchParams();
  if (query && (kind === "search" || kind === "gallery")) selection.set("q", query);
  if ((kind === "archive" || kind === "gallery") && typeof filters.tahun === "string" && (/^\d{4}$/u.test(filters.tahun) || (kind === "gallery" && filters.tahun === "undated"))) selection.set("tahun", filters.tahun);
  if (kind === "gallery" && typeof filters.album === "string" && filters.album) selection.set("album", filters.album);
  const archivedSourcePath = migrated?.id.startsWith("page:") ? migrated.id.slice(5) : path;
  return (
    <PublicContentPage
      locale={locale}
      schoolName={schoolName}
      motto={mounted.motto}
      pathname={pathname}
      title={title}
      parent={parent}
      query={kind === "search" ? query : undefined}
      languagePath={selection.size ? pathname + "?" + selection : pathname}
      navigation={navigation}
      customNavigation={home.standardNavigation !== undefined}
      siteLinks={availableSiteLinks(states)}
      date={release?.date}
      event={release?.event}
      sections={release?.sections}
      authorBlocks={release?.authorBlocks}
      archive={migrated}
    >
        {kind === "gallery" && <SchoolAlbums pages={archive} stories={posts} locale={locale} album={typeof filters.album === "string" ? filters.album : ""} query={query} year={typeof filters.tahun === "string" ? filters.tahun : ""} />}
        {kind === "search" && <SearchResults query={query} locale={locale} archive={archive} states={states} home={home} />}
        {kind === "notices" && (
          <>
            <NoticeRows notices={[...editionListings(posts, "notice"), ...noticeDestinations(notices, schoolHome)]} locale={locale}
              seasonal={states.get("/")?.state !== "withdrawn" && (home.seasonalGreeting.ms || home.seasonalGreeting.ta) ? "archive" : false} />
            <PageList items={[...states.values()].flatMap((entry) =>
              entry.state === "published" && entry.content.kind === "notice" && entry.content.pathname !== pathname
                ? [{ href: entry.content.pathname, title: contentTitle(entry.content), date: entry.content.date }]
                : [])} locale={locale} />
          </>
        )}
        {(kind === "archive" || kind === "ecosystem") && (
          <ArchiveListings kind={kind} pathname={pathname} locale={locale} states={states} archive={archive}
            home={home} posts={posts} year={filters.tahun} />
        )}
        {kind === "story" && !migrated && !release && (
          <>
            <div className="school-inner-copy">
              <time className="school-post-date" dateTime={activity.date}>{formatActivityDate(activity.date, locale)}</time>
              <p><Words value={activity.description} locale={locale} /></p>
              <OriginalLink path={path} locale={locale} />
            </div>
            {activity.photos.length > 0 && (
              <section className="school-post-media" aria-labelledby="school-activity-photos">
                <h2 id="school-activity-photos"><Words value={labels.gallery} locale={locale} /></h2>
                <div className="school-post-photos">
                  {activity.photos.map((image, index) => <SchoolImage key={image.src} image={image} sizes="(max-width: 525px) 100vw, 33vw" featured={index === 0} />)}
                </div>
              </section>
            )}
          </>
        )}
        {kind === "services" && <PageList items={home.shortcuts.map(({ href, label }) => ({ href, title: label }))} locale={locale} />}
        {kind === "history" && !migrated && !release && (
          <div className="school-inner-copy">
            <SchoolImage image={home.banner} sizes="(max-width: 780px) 100vw, 700px" featured />
            <OriginalLink path={path} locale={locale} />
          </div>
        )}
        {release?.profile ? <StaffProfileDetails profile={release.profile} locale={locale} /> : null}
        {pathname === "/direktori" && <SchoolContact locale={locale} directory />}
        {directoryProfiles.length ? <StaffProfileDirectory profiles={directoryProfiles} locale={locale} /> : null}
        {pathname === "/direktori" && schoolHome?.sections.some(section => section.position === 22 && hasArchivedContact(section.items)) && (
          <Link className="school-inline-link" href={localizedHref("/#hubungi-arkib", locale)}>
            {locale === "ta" ? "காப்பகத்தில் உள்ள தொடர்பு விவரங்கள்" : locale === "en" ? "Archived contact details" : "Maklumat hubungan dalam arkib"}
          </Link>
        )}
        {pathname === "/direktori" && schoolHome?.sections.some(section => section.position === 16) && (
          <Link className="school-inline-link" href={localizedHref("/#warga-sekolah", locale)}>
            {locale === "ta" ? "பள்ளிப் பணியாளர்கள்" : locale === "en" ? "School staff" : "Warga sekolah"}
          </Link>
        )}
        {(migrated || !release && (kind === "contact" || kind === "source")) && <OriginalLink path={archivedSourcePath} locale={locale} />}
    </PublicContentPage>
  );
}
