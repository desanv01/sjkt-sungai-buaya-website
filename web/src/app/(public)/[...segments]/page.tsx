import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { NoticeRows } from "../../../components/public/PublicHome";
import { Words } from "../../../components/public/PublicChrome";
import { PublishedArchive } from "../../../components/public/PublishedArchive";
import { readPublishedArchive, type ArchivePage } from "../../../lib/public/published-archive";
import { readPublishedArtwork } from "../../../lib/public/published-artwork";
import { PublicPage } from "../../../components/public/PublicPage";
import { SchoolImage } from "../../../components/public/SchoolImage";
import { formatActivityDate, labels, localizedHref, type Locale, type PublicHomeData } from "../../../lib/public/content";
import { readPublishedHome } from "../../../lib/public/published-home";
import { archiveIndex, ecosystemLinks, findPublicPage, indexActivity, searchPublicPages, sourceLink, type IndexedPage } from "../../../lib/public/routes";

type RouteProps = {
  params: Promise<{ segments: string[] }>;
  searchParams: Promise<{ lang?: string | string[]; q?: string | string[]; tahun?: string | string[] }>;
};

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { segments } = await params;
  const path = segments.join("/");
  const page = findPublicPage(path);
  const [archive, { home }] = await Promise.all([readPublishedArchive(), readPublishedHome()]);
  const migrated = archive?.pages.find(({ pathname }) => pathname === "/" + path);
  const title = migrated?.title ?? (page?.kind === "story" ? home.activity.title.ms : page?.title.ms);
  return title ? { title: title + " | " + home.schoolName.ms } : {};
}

function PageList({ items, locale }: { items: IndexedPage[]; locale: Locale }) {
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

async function SearchResults({ query, locale, archive, home }: {
  query: string; locale: Locale; archive: ArchivePage[]; home: PublicHomeData;
}) {
  const artwork = query ? await readPublishedArtwork() : new Map();
  const results = searchPublicPages(query, archive, home, artwork);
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
  const locale = filters.lang === "ta" ? "ta" : "ms";
  if (path === "utama") permanentRedirect(localizedHref("/", locale));
  if (path === "takwim") permanentRedirect(localizedHref("/kalendar", locale));
  if (path === "hubungi") permanentRedirect(localizedHref("/direktori", locale));
  const page = findPublicPage(path);
  if (!page) notFound();
  const [projection, { home, motto }] = await Promise.all([readPublishedArchive(), readPublishedHome()]);
  const archive = projection?.pages ?? [];
  const migrated = archive.find(({ pathname }) => pathname === "/" + path);
  const fallbackTitle: IndexedPage["title"] = page.kind === "story" ? home.activity.title : page.title;
  const title = migrated ? { ms: migrated.title, ta: fallbackTitle.ta } : fallbackTitle;
  const parentPage = migrated?.parentPathname ? archive.find(({ pathname }) => pathname === migrated.parentPathname) : undefined;
  const query = typeof filters.q === "string" ? filters.q.trim().slice(0, 120) : "";
  const { activity, notices, schoolName, navigation } = home;
  const children = archive.filter(({ parentPathname }) => parentPathname === "/aktiviti");
  const storyIndex: IndexedPage[] = children.length ? children.map(({ pathname, title, date }) => ({
    href: pathname, title: { ms: title }, date,
  })) : [indexActivity(home), ...archiveIndex];
  const archiveYears = [...new Set(storyIndex.flatMap(({ date }) => date ? [date.slice(0, 4)] : []))].sort().reverse();
  const selectedYear = typeof filters.tahun === "string" && archiveYears.includes(filters.tahun) ? filters.tahun : "";
  const ecosystemIndex = archive.filter(({ parentPathname }) => parentPathname === "/ekosistem");
  const schoolHome = archive.find(({ pathname }) => pathname === "/");
  return (
    <PublicPage locale={locale} schoolName={schoolName} navigation={navigation} motto={motto} pathname={"/" + path} query={page.kind === "search" ? query : undefined}>
      <header className="school-inner-banner">
        <div className="school-wrap">
          <nav className="school-breadcrumb" aria-label={locale === "ta" ? "நீங்கள் இருக்கும் பக்கம்" : "Jejak halaman"}>
            <Link href={localizedHref("/", locale)}><Words value={labels.home} locale={locale} /></Link>
            <span aria-hidden="true">/</span>
            {parentPage && parentPage.pathname !== "/" && (
              <>
                <Link href={localizedHref(parentPage.pathname, locale)} lang="ms">{parentPage.title}</Link>
                <span aria-hidden="true">/</span>
              </>
            )}
            <span aria-current="page"><Words value={title} locale={locale} /></span>
          </nav>
          <h1><Words value={title} locale={locale} /></h1>
        </div>
      </header>
      <div className="school-wrap school-inner-content">
        {page.kind === "search" && <SearchResults query={query} locale={locale} archive={archive} home={home} />}
        {migrated && <PublishedArchive page={migrated} locale={locale} />}
        {page.kind === "notices" && <NoticeRows notices={notices} locale={locale} />}
        {page.kind === "archive" && (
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
        {page.kind === "story" && !migrated && (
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
        {page.kind === "services" && <PageList items={home.shortcuts.map(({ href, label }) => ({ href, title: label }))} locale={locale} />}
        {page.kind === "history" && !migrated && (
          <div className="school-inner-copy">
            <SchoolImage image={home.banner} sizes="(max-width: 780px) 100vw, 700px" featured />
            <OriginalLink path={path} locale={locale} />
          </div>
        )}
        {page.kind === "ecosystem" && <PageList items={ecosystemIndex.length
          ? ecosystemIndex.map(({ pathname, title }) => ({ href: pathname, title: { ms: title } }))
          : ecosystemLinks.map(({ path, title }) => ({ href: "/" + path, title: { ms: title } }))} locale={locale} />}
        {page.kind === "contact" && schoolHome && (
          <Link className="school-inline-link" href={localizedHref("/#warga-sekolah", locale)}>
            {locale === "ta" ? "பள்ளிப் பணியாளர்களும் தொடர்பும்" : "Warga sekolah dan maklumat hubungan"}
          </Link>
        )}
        {(migrated || page.kind === "contact" || page.kind === "source") && <OriginalLink path={path} locale={locale} />}
      </div>
    </PublicPage>
  );
}
