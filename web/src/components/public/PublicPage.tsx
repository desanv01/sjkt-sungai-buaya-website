import Link from "next/link";
import type { ReactNode } from "react";
import type { PublicNavigationItem } from "../../domain/public";
import { defaultPublicSiteLinks, labels, localizedHref, originalSite, schoolMotto, type Locale, type Localized, type PublicSiteLinks } from "../../lib/public/content";
import { PublicChrome, Words } from "./PublicChrome";
import "./public.css";

type PublicPageProps = {
  children: ReactNode;
  schoolName: Localized;
  locale: Locale;
  pathname: string;
  query?: string;
  navigation?: PublicNavigationItem[];
  siteLinks?: PublicSiteLinks;
  motto?: string;
};

export function PublicPage({ children, schoolName, locale, pathname, query, navigation, siteLinks = defaultPublicSiteLinks, motto = schoolMotto }: PublicPageProps) {
  return (
    <PublicChrome schoolName={schoolName} locale={locale} pathname={pathname} query={query} navigation={navigation} footer={
      <footer className="school-footer">
        <div className="school-wrap school-footer-row">
          <div>
            <strong lang="ms">{schoolName.ms}</strong>
            <p lang="ta">{motto}</p>
          </div>
          <ul>
            {siteLinks.notices && <li><Link href={localizedHref(siteLinks.notices, locale)}><Words value={labels.notices} locale={locale} /></Link></li>}
            {siteLinks.activities && <li><Link href={localizedHref(siteLinks.activities, locale)}><Words value={labels.archive} locale={locale} /></Link></li>}
            {siteLinks.calendar && <li><Link href={localizedHref(siteLinks.calendar, locale)}><Words value={labels.calendar} locale={locale} /></Link></li>}
            <li><a href={originalSite + "/utama"}><Words value={labels.original} locale={locale} /></a></li>
          </ul>
        </div>
      </footer>
    }>
      {children}
    </PublicChrome>
  );
}
