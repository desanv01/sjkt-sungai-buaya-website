import type { AuthorBlock } from "../../cms/author-projection";
import { AuthoredSections } from "./AuthoredSections";
import "./portal-inner.css";
import Link from "next/link";
import type { ReactNode } from "react";
import { formatActivityDate, labels, localizedHref, type Locale, type Localized, type PublicSiteLinks } from "../../lib/public/content";
import type { PublicNavigationItem } from "../../domain/public";
import type { PublicEvent } from "../../domain/event";
import { CalendarEventDetails } from "./CalendarEventDetails";
import "./calendar.css";
import type { ArchivePage } from "../../lib/public/published-archive";
import { PublishedArchive } from "./PublishedArchive";
import { PublicPage } from "./PublicPage";
import { Words } from "./PublicChrome";

type PublicContentPageProps = {
  children?: ReactNode;
  locale: Locale;
  schoolName: Localized;
  title: Localized;
  pathname: string;
  parent?: { pathname: string; title: Localized };
  navigation?: PublicNavigationItem[];
  customNavigation?: boolean;
  siteLinks?: PublicSiteLinks;
  motto?: string;
  query?: string;
  languagePath?: string;
  date?: string;
  event?: PublicEvent;
  sections?: Localized[];
  authorBlocks?: AuthorBlock[];
  archive?: ArchivePage;
  stagedGallery?: boolean;
};

export function PublicContentPage({
  children, locale, schoolName, title, pathname, parent, navigation, customNavigation, siteLinks, motto, query, languagePath, date, event, sections, authorBlocks, archive, stagedGallery,
}: PublicContentPageProps) {
  return (
    <PublicPage locale={locale} schoolName={schoolName} pathname={pathname} query={query} languagePath={languagePath} navigation={navigation} customNavigation={customNavigation} siteLinks={siteLinks} motto={motto}>
      <header className="school-inner-banner">
        <div className="school-wrap">
          <nav className="school-breadcrumb" aria-label={locale === "ta" ? "நீங்கள் இருக்கும் பக்கம்" : locale === "en" ? "Breadcrumbs" : "Jejak halaman"}>
            <Link href={localizedHref("/", locale)}><Words value={labels.home} locale={locale} /></Link>
            <span aria-hidden="true">/</span>
            {parent && (
              <>
                <Link href={localizedHref(parent.pathname, locale)}><Words value={parent.title} locale={locale} /></Link>
                <span aria-hidden="true">/</span>
              </>
            )}
            <span aria-current="page"><Words value={title} locale={locale} /></span>
          </nav>
          <h1><Words value={title} locale={locale} /></h1>
        </div>
      </header>
      <div className="school-wrap school-inner-content">
        {(event || (date && !archive?.date) || sections?.length) ? (
          <div className="school-inner-copy">
            {event ? <CalendarEventDetails event={event} locale={locale} />
              : date && !archive?.date && <time className="school-post-date" dateTime={date}>{formatActivityDate(date, locale)}</time>}
            {!authorBlocks?.length && sections?.map((section, position) => <p key={position}><Words value={section} locale={locale} /></p>)}
          </div>
        ) : null}
        {authorBlocks?.length ? <AuthoredSections blocks={authorBlocks} locale={locale} /> : null}
        {archive && <PublishedArchive page={archive} locale={locale} stagedGallery={stagedGallery} />}
        {children}
      </div>
    </PublicPage>
  );
}
