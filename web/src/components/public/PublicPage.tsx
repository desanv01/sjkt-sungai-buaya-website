import type { ReactNode } from "react";
import type { PublicNavigationItem } from "../../domain/public";
import { defaultPublicNavigation, defaultPublicSiteLinks, type Locale, type Localized, type PublicSiteLinks } from "../../lib/public/content";
import { PublicChrome } from "./PublicChrome";
import "./public.css";
import "./portal-chrome.css";

type PublicPageProps = {
  editionLang?: import('@/domain/family').Lang;
  children: ReactNode;
  schoolName: Localized;
  locale: Locale;
  pathname: string;
  query?: string;
  motto?: string;
  navigation?: PublicNavigationItem[];
  customNavigation?: boolean;
  siteLinks?: PublicSiteLinks;
};

function portalNavigation(items: PublicNavigationItem[], links: PublicSiteLinks) {
  const menu = items.map(item => {
    // Short labels for the standard links only. Preserve school-authored labels.
    if (item.id === "pibg" && item.label.ta === "பெற்றோர் ஆசிரியர் சங்கம்") return { ...item, label: { ...item.label, ta: "பெ.ஆ.ச." } };
    if (item.id === "panitia" && item.label.ta === "பாடக் குழுக்கள்") return { ...item, label: { ...item.label, ta: "பாடக்குழுக்கள்" } };
    return item;
  });
  const school = menu.findIndex(item => item.id === "school");
  const calendar = menu.find(item => item.id === "calendar");
  if (school >= 0 && calendar) {
    const group = menu[school];
    menu[school] = { ...group, children: [...group.children, calendar] };
    menu.splice(menu.indexOf(calendar), 1);
  }
  if (links.activities && !menu.some(item => item.href === "/galeri")) {
    const notices = menu.findIndex(item => item.href && item.href === links.notices);
    menu.splice(notices < 0 ? menu.length : notices, 0, {
      id: "portal-gallery", href: "/galeri", label: { ms: "Galeri", ta: "படத்தொகுப்பு" }, children: [],
    });
  }
  return menu;
}

export function PublicPage({ navigation = defaultPublicNavigation, customNavigation, siteLinks = defaultPublicSiteLinks, ...props }: PublicPageProps) {
  return <PublicChrome {...props} navigation={customNavigation ? navigation : portalNavigation(navigation, siteLinks)} siteLinks={siteLinks} />;
}
