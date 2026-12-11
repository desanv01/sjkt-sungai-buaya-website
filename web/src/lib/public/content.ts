import type { Locale, Localized, PublicHomeData, PublicNavigationItem } from "../../domain/public";

export type { Locale, Localized, PublicHomeData, PublicImage, PublicNotice, PublicShortcut } from "../../domain/public";

export const originalSite = "https://sites.google.com/moe-dl.edu.my/sjktsungaibuaya";
export const schoolMotto = "பள்ளி சமூகத்திற்கான தகவல்கள்";

export const publicSample: PublicHomeData = {
  locale: "ms",
  shortcuts: [
    { href: "/kalendar", label: { ms: "Takwim", ta: "நாட்காட்டி" } },
    { href: "/aktiviti", label: { ms: "Arkib Aktiviti", ta: "செயல்பாட்டுக் காப்பகம்" } },
    { href: "/direktori", label: { ms: "Hubungi", ta: "தொடர்பு" } },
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
  home: { ms: "Utama", ta: "முகப்பு" },
  school: { ms: "Sekolah", ta: "பள்ளி" },
  history: { ms: "Sejarah Sekolah", ta: "பள்ளி வரலாறு" },
  ecosystem: { ms: "Ekosistem", ta: "பள்ளிச் சூழல்" },
  activity: { ms: "Aktiviti", ta: "செயல்பாடுகள்" },
  news: { ms: "Berita dan aktiviti", ta: "செய்திகளும் செயல்பாடுகளும்" },
  notices: { ms: "Pengumuman", ta: "அறிவிப்புகள்" },
  services: { ms: "Pautan Pantas", ta: "விரைவு இணைப்புகள்" },
  archive: { ms: "Arkib Aktiviti", ta: "செயல்பாட்டுக் காப்பகம்" },
  calendar: { ms: "Takwim", ta: "நாட்காட்டி" },
  contact: { ms: "Hubungi", ta: "தொடர்பு" },
  search: { ms: "Carian", ta: "தேடல்" },
  searchPrompt: { ms: "Cari halaman atau aktiviti", ta: "பக்கங்கள் அல்லது செயல்பாடுகளைத் தேடுக" },
  menu: { ms: "Menu", ta: "பட்டி" },
  theme: { ms: "Tema", ta: "நிறம்" },
  allNotices: { ms: "Semua pengumuman", ta: "அனைத்து அறிவிப்புகளும்" },
  readReport: { ms: "Lihat laporan", ta: "அறிக்கையைப் பார்க்க" },
  greeting: { ms: "Selamat datang", ta: "நல்வரவு" },
  deepavali: { ms: "Ucapan Deepavali", ta: "தீபாவளி வாழ்த்துகள்" },
  original: { ms: "Lihat di laman sekolah asal", ta: "பள்ளியின் அசல் தளத்தில் பார்க்க" },
  skip: { ms: "Langkau ke kandungan", ta: "உள்ளடக்கத்திற்குச் செல்க" },
  portal: { ms: "Portal Sekolah", ta: "பள்ளி இணையதளம்" },
  gallery: { ms: "Galeri foto", ta: "புகைப்படத் தொகுப்பு" },
  searchEmpty: { ms: "Tiada hasil ditemui.", ta: "தேடல் முடிவுகள் இல்லை." },
} satisfies Record<string, Localized>;

export function localize(value: Localized, locale: Locale) {
  return locale === "ta" && value.ta
    ? { text: value.ta, lang: "ta" as const }
    : { text: value.ms, lang: "ms" as const };
}

export function localizedHref(href: string, locale: Locale) {
  if (locale === "ms" || !href.startsWith("/") || href.startsWith("//")) return href;
  const [path, hash] = href.split("#", 2);
  const withLocale = path + (path.includes("?") ? "&" : "?") + "lang=ta";
  return hash ? withLocale + "#" + hash : withLocale;
}

export function formatActivityDate(date: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale === "ta" ? "ta-MY" : "ms-MY", {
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
  { id: "panitia", href: "/panitia", label: { ms: "Panitia", ta: "பாடக் குழுக்கள்" }, children: [] },
  { id: "pibg", href: "/pibg", label: { ms: "PIBG", ta: "பெற்றோர் ஆசிரியர் சங்கம்" }, children: [] },
  { id: "notices", href: "/pengumuman", label: labels.notices, children: [] },
];


export const defaultPublicSiteLinks = {
  notices: "/pengumuman",
  activities: "/aktiviti",
  news: "/berita",
  calendar: "/kalendar",
};

export type PublicSiteLinks = Partial<Record<keyof typeof defaultPublicSiteLinks, string>>;
