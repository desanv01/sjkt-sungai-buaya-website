import type { Locale, Localized, PublicHomeData, PublicNavigationItem } from "../../domain/public";

export type { Locale, Localized, PublicHomeData, PublicImage, PublicNotice, PublicShortcut } from "../../domain/public";

import { englishLabel } from "./english";

export const originalSite = "https://sites.google.com/moe-dl.edu.my/sjktsungaibuaya";
export const schoolMotto = "பள்ளி சமூகத்திற்கான தகவல்கள்";

export const publicSample: PublicHomeData = {
  locale: "ms",
  shortcuts: [
    { href: "/kalendar", label: { ms: "Takwim", en: "Calendar", ta: "நாட்காட்டி" } },
    { href: "/aktiviti", label: { ms: "Arkib Aktiviti", en: "Activity archive", ta: "செயல்பாட்டுக் காப்பகம்" } },
    { href: "/direktori", label: { ms: "Hubungi", en: "Contact", ta: "தொடர்பு" } },
  ],
  schoolName: { ms: "SJK(T) Sungai Buaya", ta: "சுங்கை புவாயா தமிழ்ப்பள்ளி" },
  banner: {
    src: "",
    width: 1200,
    height: 450,
    alt: "Panji sekolah",
  },
  greeting: {
    ms: "Selamat datang. Cari maklumat sekolah, takwim dan arkib aktiviti di sini.",
    ta: "நல்வரவு. பள்ளித் தகவல்கள், நாட்காட்டி மற்றும் செயல்பாட்டுக் காப்பகத்தை இங்கே காணலாம்.",
  },
  seasonalGreeting: {
    ms: "Contoh ucapan: Semoga perayaan ini membawa kegembiraan kepada semua.",
    ta: "மாதிரி வாழ்த்து: இந்தப் பண்டிகை அனைவருக்கும் மகிழ்ச்சியைத் தரட்டும்.",
  },
  notices: [
    { id: "pengumuman-contoh", year: 2026, title: { ms: "Pengumuman contoh", ta: "மாதிரி அறிவிப்பு" } },
  ],
  activity: {
    href: "/aktiviti/karnival-pendidikan",
    title: { ms: "Laporan aktiviti contoh", ta: "மாதிரி செயல்பாட்டு அறிக்கை" },
    description: { ms: "Contoh laporan untuk paparan portal sekolah." },
    date: "2026-01-01",
    photos: [],
  },
};

export const labels = {
  home: { ms: "Utama", en: "Home", ta: "முகப்பு" },
  school: { ms: "Sekolah", en: "School", ta: "பள்ளி" },
  history: { ms: "Sejarah Sekolah", en: "School history", ta: "பள்ளி வரலாறு" },
  ecosystem: { ms: "Ekosistem", en: "School environment", ta: "பள்ளிச் சூழல்" },
  activity: { ms: "Aktiviti", en: "Activities", ta: "செயல்பாடுகள்" },
  news: { ms: "Berita dan aktiviti", en: "News and activities", ta: "செய்திகளும் செயல்பாடுகளும்" },
  notices: { ms: "Pengumuman", en: "Announcements", ta: "அறிவிப்புகள்" },
  services: { ms: "Pautan Pantas", en: "Quick links", ta: "விரைவு இணைப்புகள்" },
  archive: { ms: "Arkib Aktiviti", en: "Activity archive", ta: "செயல்பாட்டுக் காப்பகம்" },
  calendar: { ms: "Takwim", en: "Calendar", ta: "நாட்காட்டி" },
  contact: { ms: "Hubungi", en: "Contact", ta: "தொடர்பு" },
  search: { ms: "Carian", en: "Search", ta: "தேடல்" },
  searchPrompt: { ms: "Cari halaman atau aktiviti", en: "Search pages and activities", ta: "பக்கங்கள் அல்லது செயல்பாடுகளைத் தேடுக" },
  menu: { ms: "Menu", en: "Menu", ta: "பட்டி" },
  theme: { ms: "Tema", en: "Theme", ta: "நிறம்" },
  allNotices: { ms: "Semua pengumuman", en: "All announcements", ta: "அனைத்து அறிவிப்புகளும்" },
  readReport: { ms: "Lihat laporan", en: "View report", ta: "அறிக்கையைப் பார்க்க" },
  greeting: { ms: "Selamat datang", en: "Welcome", ta: "நல்வரவு" },
  deepavali: { ms: "Ucapan Deepavali", en: "Deepavali greetings", ta: "தீபாவளி வாழ்த்துகள்" },
  original: { ms: "Lihat di laman sekolah asal", en: "View on the original school website", ta: "பள்ளியின் அசல் தளத்தில் பார்க்க" },
  skip: { ms: "Langkau ke kandungan", en: "Skip to content", ta: "உள்ளடக்கத்திற்குச் செல்க" },
  portal: { ms: "Portal Sekolah", en: "School portal", ta: "பள்ளி இணையதளம்" },
  gallery: { ms: "Galeri foto", en: "Photo gallery", ta: "புகைப்படத் தொகுப்பு" },
  searchEmpty: { ms: "Tiada hasil ditemui.", en: "No results found.", ta: "தேடல் முடிவுகள் இல்லை." },
} satisfies Record<string, Localized>;

export function localize(value: Localized, locale: Locale) {
  const english = locale === "en" && (value.en?.trim() || englishLabel(value.ms));
  if (english) return { text: english, lang: "en" as const };
  if (!value.ms && value.ta) return { text: value.ta, lang: "ta" as const };
  if (!value.ms && value.en) return { text: value.en, lang: "en" as const };
  return locale === "ta" && value.ta
    ? { text: value.ta, lang: "ta" as const }
    : { text: value.ms, lang: "ms" as const };
}

export function localizedHref(href: string, locale: Locale) {
  if (!href.startsWith("/") || href.startsWith("//") || href.startsWith("/school-media/")) return href;
  const [path, ...anchor] = href.split("#");
  const [base, ...query] = path.split("?");
  const params = new URLSearchParams(query.join("?"));
  if (locale === "ms") params.delete("lang");
  else params.set("lang", locale);
  return base + (params.size ? "?" + params : "") + (anchor.length ? "#" + anchor.join("#") : "");
}

export function formatActivityDate(date: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale + "-MY", {
    dateStyle: "long",
    timeZone: "Asia/Kuala_Lumpur",
  }).format(new Date(date + "T00:00:00+08:00"));
}

export const defaultPublicNavigation: PublicNavigationItem[] = [
  { id: "home", href: "/", label: labels.home, children: [] },
  {
    id: "school", label: labels.school, children: [
      { id: "history", href: "/sejarah", label: labels.history, children: [] },
      { id: "environment", href: "/ekosistem", label: labels.ecosystem, children: [] },
      { id: "contact", href: "/direktori", label: labels.contact, children: [] },
    ],
  },
  { id: "activity", href: "/aktiviti", label: labels.activity, children: [] },
  { id: "calendar", href: "/kalendar", label: labels.calendar, children: [] },
  { id: "panitia", href: "/panitia", label: { ms: "Panitia", en: "Subjects", ta: "பாடக் குழுக்கள்" }, children: [] },
  { id: "pibg", href: "/pibg", label: { ms: "PIBG", en: "PTA", ta: "பெற்றோர் ஆசிரியர் சங்கம்" }, children: [] },
  { id: "notices", href: "/pengumuman", label: labels.notices, children: [] },
];


export const defaultPublicSiteLinks = {
  notices: "/pengumuman",
  activities: "/aktiviti",
  news: "/berita",
  calendar: "/kalendar",
};

export type PublicSiteLinks = Partial<Record<keyof typeof defaultPublicSiteLinks, string>>;
