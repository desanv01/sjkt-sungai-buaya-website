import type { PublicNavigationItem, PublicShortcut } from "../../domain/public";
import { defaultPublicNavigation, labels, type Localized, type PublicSiteLinks } from "./content";
import type { SiteLinksHome } from "./site-links";

export function portalNavigation(items: PublicNavigationItem[], links: PublicSiteLinks) {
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
      id: "portal-gallery", href: "/galeri", label: { ms: "Galeri", en: "Gallery", ta: "படத்தொகுப்பு" }, children: [],
    });
  }
  return menu;
}

export const homeLabels = {
  information: { ms: "Maklumat Sekolah dan Takwim Persekolahan", en: "School information and calendar", ta: "பள்ளித் தகவலும் கல்வி நாட்காட்டியும்" },
  calendar: { ms: "Takwim Persekolahan", en: "School calendar", ta: "கல்வி நாட்காட்டி" },
  ecosystem: { ms: "Ekosistem Sekolah dan Amalan Terbaik", en: "School environment and best practices", ta: "பள்ளிச் சூழலும் சிறந்த நடைமுறைகளும்" },
  profile: { ms: "Profil Sekolah", en: "School profile", ta: "பள்ளி விவரம்" },
  panitia: { ms: "Panitia", en: "Subjects", ta: "பாடக் குழுக்கள்" },
  association: { ms: "Persatuan Ibu Bapa dan Guru (PIBG)", en: "Parent-Teacher Association (PTA)", ta: "பெற்றோர் ஆசிரியர் சங்கம் (PIBG)" },
  pibg: { ms: "PIBG", en: "PTA", ta: "பெற்றோர் ஆசிரியர் சங்கம்" },
  directory: { ms: "Direktori", en: "Directory", ta: "பள்ளித் தொடர்புகள்" },
  allNotices: { ms: "Lihat Semua Pengumuman", en: "All announcements", ta: "அனைத்து அறிவிப்புகளையும் பார்க்க" },
  activities: { ms: "Aktiviti Sekolah", en: "School activities", ta: "பள்ளிச் செயல்பாடுகள்" },
  news: { ms: "Berita Sekolah", en: "School news", ta: "பள்ளிச் செய்திகள்" },
  archive: { ms: "Arkib sekolah", en: "School archive", ta: "பள்ளிக் காப்பகம்" },
} satisfies Record<string, Localized>;

type HomeLink = { id?: string; label: Localized; href?: string; newTab?: boolean };
export type Shortcut = HomeLink & { icon: "school" | "calendar" | "book" | "people" | "photo" | "contact" | "file" };

function navHref(items: PublicNavigationItem[], id: string): string | undefined {
  for (const item of items) {
    if (item.id === id) return item.href;
    const child = navHref(item.children, id);
    if (child) return child;
  }
}

export function portalHomeLinks(data: SiteLinksHome, siteLinks: PublicSiteLinks, hasArchive: boolean, featuredHref: string | null) {
  const navigation = data.standardNavigation ?? data.navigation ?? defaultPublicNavigation;
  const history = navHref(navigation, "history");
  const environment = navHref(navigation, "environment");
  const panitia = navHref(navigation, "panitia");
  const pibg = navHref(navigation, "pibg");
  const contact = navHref(navigation, "contact");
  const calendar = siteLinks.calendar;
  const { activity } = data;
  const [lead] = activity.photos;
  const featureGallery = featuredHref && lead ? "#galeri-sekolah" : undefined;
  const gallery = siteLinks.activities ? "/galeri" : hasArchive ? "#arkib-sekolah" : featureGallery;


  const information: HomeLink[] = [
    { label: homeLabels.calendar, href: calendar },
    { label: labels.history, href: history },
    { label: homeLabels.ecosystem, href: environment },
    { label: homeLabels.association, href: pibg },
    { label: labels.archive, href: siteLinks.activities },
  ];
  const shortcuts: Shortcut[] = [
    { label: homeLabels.profile, icon: "school", href: "#profil-sekolah" },
    { label: labels.calendar, icon: "calendar", href: calendar },
    { label: homeLabels.panitia, icon: "book", href: panitia },
    { label: homeLabels.pibg, icon: "people", href: pibg },
    { label: labels.gallery, icon: "photo", href: gallery },
    { label: homeLabels.directory, icon: "contact", href: contact },
  ];

  const custom: PublicShortcut[] = data.shortcuts;
  const replaceDefaults = data.customShortcuts;
  const links: Shortcut[] = replaceDefaults
    ? custom.map(item => ({ ...item, icon: item.icon ?? shortcuts.find(({ href }) => href === item.href)?.icon ?? "file" }))
    : [...shortcuts];
  if (!replaceDefaults) {
    const seen = new Set([...shortcuts, ...information].map(({ href }) => href));
    for (const item of custom) {
      if (seen.has(item.href)) continue;
      links.push({ ...item, icon: "file" });
      seen.add(item.href);
    }
  }
  return { history, information, shortcuts: links.filter(({ href }) => !!href) };
}
