import type { ReactNode } from "react";
import type { PublicNavigationItem } from "../../domain/public";
import { defaultPublicNavigation, defaultPublicSiteLinks, type Locale, type Localized, type PublicSiteLinks } from "../../lib/public/content";
import { portalNavigation } from "../../lib/public/portal-links";
import { PublicChrome } from "./PublicChrome";
import { readCurrentEdition } from "@/cms/family";
import { schoolDay } from "@/domain/school-settings";
import { SchoolSettingsProvider } from "./SchoolSettings";
import "./public.css";
import "./school-settings.css";
import "./portal-chrome.css";
import "./school-appearance.css";

type PublicPageProps = {
  frame?:boolean;
  reviewBoard?: import('@/domain/family').Board;
  editionLang?: import('@/domain/family').Lang;
  children: ReactNode;
  schoolName: Localized;
  locale: Locale;
  pathname: string;
  query?: string;
  languagePath?: string;
  motto?: string;
  navigation?: PublicNavigationItem[];
  customNavigation?: boolean;
  siteLinks?: PublicSiteLinks;
};

export async function PublicPage({ frame, reviewBoard, navigation = defaultPublicNavigation, customNavigation, siteLinks = defaultPublicSiteLinks, ...props }: PublicPageProps) {
  const cut = await readCurrentEdition();
  return <SchoolSettingsProvider initial={(reviewBoard ?? cut?.board)?.settings} review={!!reviewBoard} frame={frame} publishedAt={cut?.publishedAt} today={schoolDay(new Date())}>
    <PublicChrome {...props} navigation={customNavigation ? navigation : portalNavigation(navigation, siteLinks)} siteLinks={siteLinks} />
  </SchoolSettingsProvider>;
}
