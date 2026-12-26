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
import { readPublishedArchive, type ArchivePage } from "../../../lib/public/published-archive";
import { readPublishedArtwork } from "../../../lib/public/published-artwork";
import { readPublishedHome } from "../../../lib/public/published-home";
import { readPublicRelease, readReleaseIndex } from "../../../lib/public/read-release-index";
import { homeWithSiteLinks } from "../../../lib/public/site-links";
import { isLegacyPublicAlias, legacyPublicDestination, nonIndexable, publicIndexingOrigin, publicPageMetadata } from "../../../lib/public/public-metadata";
import { availableHref, availableSiteLinks, contentLocale, contentTitle, effectiveArchive, releasedContent, type ReleaseIndex } from "../../../lib/public/release-routing";
import { SchoolImage } from "../../../components/public/SchoolImage";
import { formatActivityDate, localize, labels, localizedHref, type Locale } from "../../../lib/public/content";
import { indexActivity, archiveIndex, ecosystemLinks, findPublicPage, publicBreadcrumb, searchPublicPages, sourceLink, type IndexedPage } from "../../../lib/public/routes";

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
    : archive.find((record) => record.pathname === pathname)?.title ?? page?.title.ms;
  if (!title) return nonIndexable;
  const schoolName = releasedContent(states, "/")?.home?.schoolName ?? mounted.home.schoolName;
  const origin = publicIndexingOrigin(requestHeaders.get("host"));
  return { ...publicPageMetadata(origin, pathname, locale), title: title + " | " + localize(schoolName, locale).text };
}

function PageList({ items, locale }: { items: IndexedPage[]; locale: Locale }) {
  if (!items.length) return null;
  return (
    <ul className="school-list">
      {items.map(({ href, title, date }) => (
        <li key={href}>
          <Link href={localizedHref(href, locale)}>
            <Words value={title} locale={locale} />
            {date ? <small><time dateTime={date}>{formatActivityDate(date, locale)}</time></small> : <span aria-hidden="true">→</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function SearchResults({ query, locale, archive, states, home }: {
  query: string; locale: Locale; archive: ArchivePage[]; states: ReleaseIndex; home: Awaited<ReturnType<typeof readPublishedHome>>["home"];
}) {
  const artwork = query ? await readPublishedArtwork() : new Map();
  const results = searchPublicPages(query, archive, states, home, artwork);
  if (query && process.env.SCHOOL_V3_FAMILY === "true") {
    const { readEdition } = await import("@/cms/family");
    const terms = query.toLowerCase().normalize().trim().split(/\s+/u);
    for (const post of (await readEdition())?.stories ?? []) {
      const text = [...Object.values(post.title), ...Object.values(post.body)].join(" ").toLowerCase().normalize();
      if (terms.every(term => text.includes(term))) {
        results.unshift({ href: "/khabar/" + post.id, title: post.title, date: post.date });
      }
    }
  }
  return (
    <>
      <form className="school-inner-search" action="/carian" role="search" aria-label={locale === "ta" ? "தளத் தேடல்" : "Carian laman"}>
        {locale === "ta" && <input type="hidden" name="lang" value="ta" />}
        <label htmlFor="search-query"><Words value={labels.searchPrompt} locale={locale} /></label>
        <div className="school-form-row">
          <input id="search-query" type="search" name="q" maxLength={120} required defaultValue={query} />
          <button type="submit" className="school-button"><Words value={labels.search} locale={locale} /></button>
        </div>
      </form>
      {query && (
        results.length ? (
          <>
            <p className="school-search-count">{locale === "ta" ? `${results.length} முடிவுகள்` : `${results.length} hasil carian`}</p>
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
  const publishedActivities: IndexedPage[] = [...states.values()].flatMap((entry) =>
    entry.state === "published" && entry.content.kind === "activity"
      ? [{ href: entry.content.pathname, title: contentTitle(entry.content), date: entry.content.date ?? entry.content.archive?.date }]
      : []);
  const children = archive.filter(({ parentPathname }) => parentPathname === "/aktiviti");
  const archivedActivities = children.length ? children.map(({ pathname, title, date }) => ({
    href: pathname, title: { ms: title }, date,
  })) : [indexActivity(home), ...archiveIndex].filter(({ href }) => availableHref(states, href) === href);
  const storyIndex = [...new Map([...archivedActivities, ...publishedActivities].map((row) => [row.href, row])).values()];
  const archiveYears = [...new Set(storyIndex.flatMap(({ date }) => date ? [date.slice(0, 4)] : []))].sort().reverse();
  const selectedYear = typeof filters.tahun === "string" && archiveYears.includes(filters.tahun) ? filters.tahun : "";
  const ecosystemIndex = archive.filter(({ parentPathname }) => parentPathname === "/ekosistem");
  const schoolHome = archive.find(({ pathname }) => pathname === "/");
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
      navigation={navigation}
      customNavigation={home.standardNavigation !== undefined}
      siteLinks={availableSiteLinks(states)}
      date={release?.date}
      event={release?.event}
      sections={release?.sections}
      authorBlocks={release?.authorBlocks}
      archive={migrated}
    >
        {kind === "gallery" && <SchoolAlbums pages={archive} locale={locale} album={typeof filters.album === "string" ? filters.album : ""} query={query} year={typeof filters.tahun === "string" ? filters.tahun : ""} />}
        {kind === "search" && <SearchResults query={query} locale={locale} archive={archive} states={states} home={home} />}
        {kind === "notices" && (
          <>
            <NoticeRows notices={notices} locale={locale} />
            <PageList items={[...states.values()].flatMap((entry) =>
              entry.state === "published" && entry.content.kind === "notice" && entry.content.pathname !== pathname
                ? [{ href: entry.content.pathname, title: contentTitle(entry.content), date: entry.content.date }]
                : [])} locale={locale} />
          </>
        )}
        {kind === "archive" && (
          <>
            <form className="school-inner-search" action={"/" + path}>
              {locale === "ta" && <input type="hidden" name="lang" value="ta" />}
              <label htmlFor="archive-year"><Words value={{ ms: "Tahun", ta: "ஆண்டு" }} locale={locale} /></label>
              <div className="school-form-row school-archive-filter">
                <select name="tahun" id="archive-year" defaultValue={selectedYear}>
                  <option value="">{locale === "ta" ? "அனைத்து ஆண்டுகளும்" : "Semua tahun"}</option>
                  {archiveYears.map((year) => <option key={year} value={year}>{year}</option>)}
                </select>
                <button type="submit" className="school-button"><Words value={{ ms: "Tapis", ta: "வடிகட்டி" }} locale={locale} /></button>
              </div>
            </form>
            {(selectedYear ? [selectedYear] : archiveYears).map((year) => (
              <section key={year} className="school-archive-section" aria-labelledby={"school-archive-" + year}>
                <div className="school-section-heading"><h2 id={"school-archive-" + year}>{year}</h2></div>
                <PageList items={storyIndex.filter(({ date }) => date?.startsWith(year)).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))} locale={locale} />
              </section>
            ))}
            {!selectedYear && (
              <section className="school-archive-section" aria-labelledby="school-archive-more">
                <div className="school-section-heading"><h2 id="school-archive-more"><Words value={labels.archive} locale={locale} /></h2></div>
                <PageList items={storyIndex.filter(({ date }) => !date)} locale={locale} />
              </section>
            )}
          </>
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
        {kind === "ecosystem" && <PageList items={ecosystemIndex.length
          ? ecosystemIndex.map(({ pathname, title }) => ({ href: pathname, title: { ms: title } }))
          : ecosystemLinks.filter(({ path }) => availableHref(states, "/" + path) === "/" + path)
            .map(({ path, title }) => ({ href: "/" + path, title: { ms: title } }))} locale={locale} />}
        {release?.profile ? <StaffProfileDetails profile={release.profile} locale={locale} /> : null}
        {directoryProfiles.length ? <StaffProfileDirectory profiles={directoryProfiles} locale={locale} /> : null}
        {pathname === "/direktori" && schoolHome && (
          <Link className="school-inline-link" href={localizedHref("/#warga-sekolah", locale)}>
            {locale === "ta" ? "பள்ளிப் பணியாளர்களும் தொடர்பும்" : "Warga sekolah dan maklumat hubungan"}
          </Link>
        )}
        {(migrated || !release && (kind === "contact" || kind === "source")) && <OriginalLink path={archivedSourcePath} locale={locale} />}
    </PublicContentPage>
  );
}
