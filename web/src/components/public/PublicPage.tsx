import Link from "next/link";
import type { ReactNode } from "react";
import type { PublicNavigationItem } from "../../domain/public";
import { labels, localizedHref, originalSite, schoolMotto, type Locale, type Localized } from "../../lib/public/content";
import { PublicChrome, Words } from "./PublicChrome";
import "./public.css";

type PublicPageProps = {
  children: ReactNode;
  schoolName: Localized;
  locale: Locale;
  pathname: string;
  motto?: string;
  query?: string;
  navigation?: PublicNavigationItem[];
};

export function PublicPage({ children, schoolName, locale, pathname, query, navigation, motto = schoolMotto }: PublicPageProps) {
  return (
    <PublicChrome schoolName={schoolName} locale={locale} pathname={pathname} query={query} navigation={navigation} footer={
      <footer className="school-footer">
        <div className="school-wrap school-footer-row">
          <div>
            <strong lang="ms">{schoolName.ms}</strong>
            <p lang="ta">{motto}</p>
          </div>
          <ul>
            <li><Link href={localizedHref("/pengumuman", locale)}><Words value={labels.notices} locale={locale} /></Link></li>
            <li><Link href={localizedHref("/aktiviti", locale)}><Words value={labels.archive} locale={locale} /></Link></li>
            <li><a href={originalSite + "/utama"}><Words value={labels.original} locale={locale} /></a></li>
          </ul>
        </div>
      </footer>
    }>
      {children}
    </PublicChrome>
  );
}
