import { searchableArtwork, type ArtworkIndex } from "./published-artwork";
import type { ArchivePage } from "./published-archive";
import { labels, localize, originalSite, publicSample, type Localized, type PublicHomeData } from "./content";

export const archiveLinks = [
  { path: "aktiviti/bengkel-matriks", title: "Bengkel Matriks" },
  { path: "aktiviti/kehadiran-ogos", title: "Kehadiran Ogos" },
  { path: "aktiviti/gb-jaya", title: "GB Jaya" },
  { path: "aktiviti/lawatan-melaka", title: "Lawatan Melaka" },
  { path: "aktiviti/kemerdekaan", title: "Kemerdekaan" },
  { path: "aktiviti/bengkel-motivasi", title: "Bengkel Motivasi" },
  { path: "aktiviti/dekorat-makanan", title: "Dekorat Makanan" },
  { path: "aktiviti/perbingan-dgn-pengawas", title: "Perbincangan dengan Pengawas" },
  { path: "aktiviti/perhimpunan", title: "Perhimpunan" },
  { path: "aktiviti/bengkel-safe", title: "Bengkel SAFE" },
  { path: "aktiviti/merdeka-dihargai", title: "Merdeka Dihargai" },
];

export const ecosystemLinks = [
  { path: "ekosistem/fizikal", title: "Fizikal" },
  { path: "ekosistem/budaya", title: "Budaya" },
  { path: "ekosistem/amalan-terbaik", title: "Amalan Terbaik" },
];

export const sectionPages = {
  sejarah: { title: labels.history, kind: "history" },
  "e-perkhidmatan": { title: labels.services, kind: "services" },
  kalendar: { title: labels.calendar, kind: "notices" },
  pengumuman: { title: labels.notices, kind: "notices" },
  berita: { title: labels.news, kind: "archive" },
  aktiviti: { title: labels.archive, kind: "archive" },
  "aktiviti/karnival-pendidikan": { title: publicSample.activity.title, kind: "story" },
  direktori: { title: labels.contact, kind: "contact" },
  sumber: { title: { ms: "Sumber", ta: "வளங்கள்" }, kind: "services" },
  panitia: { title: { ms: "Panitia", ta: "பாடக் குழுக்கள்" }, kind: "source" },
  pibg: { title: { ms: "PIBG", ta: "பெற்றோர் ஆசிரியர் சங்கம்" }, kind: "source" },
  ekosistem: { title: labels.ecosystem, kind: "ecosystem" },
  carian: { title: labels.search, kind: "search" },
} satisfies Record<string, { title: Localized; kind: string }>;

type SectionPage = (typeof sectionPages)[keyof typeof sectionPages];

export function findPublicPage(path: string): SectionPage | undefined {
  if (Object.hasOwn(sectionPages, path)) return sectionPages[path as keyof typeof sectionPages];
  const archived = [...archiveLinks, ...ecosystemLinks].find((link) => link.path === path);
  if (archived) return { title: { ms: archived.title }, kind: "source" };
}

export type IndexedPage = { href: string; title: Localized; date?: string; description?: Localized };

export const archiveIndex: IndexedPage[] = archiveLinks.map(({ path, title }) => ({
  href: "/" + path,
  title: { ms: title },
}));

export function indexActivity({ activity }: PublicHomeData): IndexedPage {
  const { href, title, date, description } = activity;
  return { href, title, date, description };
}

const searchablePages: IndexedPage[] = [
  ...Object.entries(sectionPages)
    .filter(([, value]) => value.kind !== "search" && value.kind !== "story")
    .map(([path, value]) => ({ href: "/" + path, title: value.title })),
  ...archiveIndex,
  ...ecosystemLinks.map(({ path, title }) => ({ href: "/" + path, title: { ms: title } })),
];

export function searchPublicPages(
  query: string, archive: ArchivePage[], home: PublicHomeData, artwork: ArtworkIndex = new Map(),
) {
  const normalize = (value: string) => value.normalize("NFC").toLocaleLowerCase("ms-MY");
  const terms = normalize(query).split(/\s+/u).filter(Boolean);
  if (!terms.length) return [];
  const archiveRoutes = new Set(archive.map(({ pathname }) => pathname));
  const published: IndexedPage[] = archive.map((page) => ({
    href: page.pathname,
    title: { ms: page.title },
    description: { ms: [
      ...page.sections.flatMap(({ items }) =>
        items.flatMap((item) => "text" in item ? [item.text] : item.kind === "gallery"
          ? item.slides.flatMap(({ caption }) => caption ? [caption] : []) : [])
      ),
      ...searchableArtwork(artwork, page),
    ].join(" ") },
    date: page.date,
  }));
  const homeEntries: IndexedPage[] = [
    { href: "/", title: home.schoolName, description: home.seasonalGreeting },
    indexActivity(home),
    ...home.notices.map(({ id, title, href }) => ({ href: href ?? "/pengumuman#" + id, title })),
  ];
  return [...published, ...[...homeEntries, ...searchablePages].filter(({ href }) => !archiveRoutes.has(href))].filter(({ title, description, date }) => {
    const haystack = normalize([
      localize(title, "ms").text,
      title.ta,
      description?.ms,
      description?.ta,
      date,
    ].join(" "));
    return terms.every((term) => haystack.includes(term));
  });
}

export function sourceLink(path: string) {
  return originalSite + "/" + (path === "direktori" ? "utama" : path);
}
