import type { AuthorBlock } from "../../cms/author-projection";
import { AuthoredSections } from "./AuthoredSections";
import Link from "next/link";
import { defaultPublicSiteLinks, formatActivityDate, labels, localizedHref, type Locale, type PublicHomeData, type PublicNotice, type PublicSiteLinks } from "../../lib/public/content";
import { PublicPage } from "./PublicPage";
import { PublishedArchive } from "./PublishedArchive";
import { readPublishedArchive, type ArchivePage } from "../../lib/public/published-archive";
import { SchoolImage } from "./SchoolImage";
import { Words } from "./PublicChrome";

export function NoticeRows({ notices, locale }: { notices: PublicNotice[]; locale: Locale }) {
  return (
    <ul className="school-notices">
      {notices.map((notice) => (
        <li key={notice.id} id={notice.id}>
          <time dateTime={notice.date ?? String(notice.year)}>{notice.date ? formatActivityDate(notice.date, locale) : notice.year}</time>
          {notice.href
            ? <Link href={localizedHref(notice.href, locale)}><Words value={notice.title} locale={locale} /></Link>
            : <span><Words value={notice.title} locale={locale} /></span>}
        </li>
      ))}
    </ul>
  );
}

export async function PublicHome({
  data, motto, locale = data.locale, archive: suppliedArchive, featuredHref = data.activity.href, siteLinks = defaultPublicSiteLinks, authorBlocks,
}: { data: PublicHomeData; motto?: string; locale?: Locale; archive?: ArchivePage | null; featuredHref?: string | null; siteLinks?: PublicSiteLinks; authorBlocks?: AuthorBlock[] }) {
  const archive = suppliedArchive === undefined
    ? (await readPublishedArchive())?.pages.find(({ pathname }) => pathname === "/")
    : suppliedArchive;
  const archiveTitle = { ms: "Arkib sekolah", ta: "பள்ளிக் காப்பகம்" };
  const { activity } = data;
  const [lead, ...morePhotos] = activity.photos;
  return (
    <PublicPage schoolName={data.schoolName} locale={locale} pathname="/" navigation={data.navigation} siteLinks={siteLinks} motto={motto}>
      <section className="school-feature" aria-labelledby="school-home-heading">
        <div className="school-wrap school-feature-grid">
          <div className="school-welcome">
            <h1 id="school-home-heading"><Words value={labels.greeting} locale={locale} /></h1>
            <p className="school-welcome-copy"><Words value={data.greeting} locale={locale} /></p>
            <div className="school-home-links">
              <a className="school-inline-link" href="#ucapan"><Words value={labels.deepavali} locale={locale} /><span className="school-arrow school-arrow-down" aria-hidden="true">↓</span></a>
              {archive && <Link className="school-inline-link" href="#arkib-sekolah"><Words value={archiveTitle} locale={locale} /><span aria-hidden="true">↓</span></Link>}
            </div>
          </div>
          <figure className="school-banner">
            <SchoolImage image={data.banner} sizes="(max-width: 900px) 100vw, 66vw" featured />
          </figure>
        </div>
      </section>

      <div className="school-wrap school-home-grid">
        <section className="school-index-panel" aria-labelledby="school-notice-heading">
          <div className="school-section-heading">
            <h2 id="school-notice-heading"><Words value={labels.notices} locale={locale} /></h2>
            {siteLinks.notices && <Link className="school-inline-link" href={localizedHref(siteLinks.notices, locale)}><Words value={labels.allNotices} locale={locale} /><span className="school-arrow" aria-hidden="true">→</span></Link>}
          </div>
          <NoticeRows notices={data.notices} locale={locale} />
        </section>
        <nav className="school-link-panel" aria-label={locale === "ta" ? labels.services.ta : labels.services.ms}>
          <h2><Words value={labels.services} locale={locale} /></h2>
          <ul>
            {data.shortcuts.map(({ href, label }) => (
              <li key={href}>
                <Link href={localizedHref(href, locale)}><Words value={label} locale={locale} /><span aria-hidden="true">→</span></Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      {featuredHref && <section className="school-wrap school-featured-news" aria-labelledby="school-news-heading">
        <div className="school-section-heading">
          <h2 id="school-news-heading"><Words value={labels.news} locale={locale} /></h2>
          {siteLinks.news && <Link href={localizedHref(siteLinks.news, locale)} className="school-inline-link"><Words value={labels.archive} locale={locale} /><span className="school-arrow" aria-hidden="true">→</span></Link>}
        </div>
        <article className="school-news-story">
          {lead && <div className="school-news-lead"><SchoolImage image={lead} sizes="(max-width: 700px) 100vw, 52vw" /></div>}
          <div className="school-news-copy">
            <time dateTime={activity.date}>{formatActivityDate(activity.date, locale)}</time>
            <h3><Words value={activity.title} locale={locale} /></h3>
            <p><Words value={activity.description} locale={locale} /></p>
            <Link className="school-inline-link" href={localizedHref(featuredHref, locale)}><Words value={labels.readReport} locale={locale} /><span className="school-arrow" aria-hidden="true">→</span></Link>
          </div>
        </article>
        {morePhotos.length > 0 && (
          <div className="school-news-photos">
            {morePhotos.map((photo) => <SchoolImage key={photo.src} image={photo} sizes="(max-width: 700px) 100vw, 42vw" />)}
          </div>
        )}
      </section>}

      <section className="school-greeting" id="ucapan" aria-labelledby="school-greeting-heading">
        <div className="school-wrap school-greeting-grid">
          <h2 id="school-greeting-heading"><Words value={labels.deepavali} locale={locale} /></h2>
          <div className="school-greeting-copy">
            <p lang="ms">{data.seasonalGreeting.ms}</p>
            {data.seasonalGreeting.ta && <p className="school-tamil-prose" lang="ta">{data.seasonalGreeting.ta}</p>}
          </div>
        </div>
      </section>
      {authorBlocks?.length ? <div className="school-wrap"><AuthoredSections blocks={authorBlocks} locale={locale} /></div> : null}
      {archive && (
        <section className="school-wrap school-source-home" id="arkib-sekolah" aria-labelledby="school-source-home-heading">
          <h2 id="school-source-home-heading"><Words value={archiveTitle} locale={locale} /></h2>
          <PublishedArchive page={archive} locale={locale} />
        </section>
      )}
    </PublicPage>
  );
}
