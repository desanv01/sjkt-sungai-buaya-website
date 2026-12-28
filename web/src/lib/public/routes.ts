import { availableHref, contentTitle, releasedContent, releaseText, type ReleaseIndex } from "./release-routing";
import { albumsFor } from "./albums";
import { archiveFragment, countdownAnchor, galleryAnchor } from "./archive-links";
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
  galeri: { title: labels.gallery, kind: "gallery" },
  sejarah: { title: labels.history, kind: "history" },
  "e-perkhidmatan": { title: labels.services, kind: "services" },
  kalendar: { title: labels.calendar, kind: "calendar" },
  pengumuman: { title: labels.notices, kind: "notices" },
  berita: { title: labels.news, kind: "archive" },
  aktiviti: { title: labels.archive, kind: "archive" },
  "aktiviti/karnival-pendidikan": { title: publicSample.activity.title, kind: "story" },
  direktori: { title: labels.contact, kind: "contact" },
  sumber: { title: { ms: "Sumber", en: "Resources", ta: "வளங்கள்" }, kind: "services" },
  panitia: { title: { ms: "Panitia", en: "Subjects", ta: "பாடக் குழுக்கள்" }, kind: "source" },
  pibg: { title: { ms: "PIBG", en: "PTA", ta: "பெற்றோர் ஆசிரியர் சங்கம்" }, kind: "source" },
  ekosistem: { title: labels.ecosystem, kind: "ecosystem" },
  carian: { title: labels.search, kind: "search" },
} satisfies Record<string, { title: Localized; kind: string }>;

type SectionPage = (typeof sectionPages)[keyof typeof sectionPages];

export function findPublicPage(path: string, archive: ArchivePage[] = []): SectionPage | undefined {
  if (Object.hasOwn(sectionPages, path)) return sectionPages[path as keyof typeof sectionPages];
  const archived = [...archiveLinks, ...ecosystemLinks].find((link) => link.path === path);
  if (archived) return { title: { ms: archived.title }, kind: "source" };
  const migrated = archive.find(({ pathname }) => pathname === "/" + path);
  if (migrated) return { title: { ms: migrated.title }, kind: "source" };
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
  query: string, archive: ArchivePage[] = [], releases: ReleaseIndex = new Map(), home: PublicHomeData = publicSample,
  artwork: ArtworkIndex = new Map(),
) {
  const normalize = (value: string) => value.normalize("NFC").toLocaleLowerCase("ms-MY");
  const terms = normalize(query).split(/\s+/u).filter(Boolean);
  if (!terms.length) return [];
  const archiveRoutes = new Set(archive.map(({ pathname }) => pathname));
  const baseline: IndexedPage[] = archive.filter(({ pathname }) => !releases.has(pathname)).map((page) => ({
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
  const published: IndexedPage[] = [...releases.values()].flatMap((entry) => {
    if (entry.state !== "published") return [];
    const { content } = entry;
    const page = content.archive;
    return [{ href: content.pathname, title: contentTitle(content), date: content.date ?? page?.date,
      description: { ms: [releaseText(content), ...(page ? searchableArtwork(artwork, page) : [])].join(" ") } }];
  });
  const homeEntries: IndexedPage[] = [
    { href: "/", title: home.schoolName, description: home.seasonalGreeting },
    indexActivity(home),
    ...home.notices.map(({ id, title, href }) => ({ href: href ?? "/pengumuman#" + id, title })),
  ];
  const once = [...published, ...baseline, ...[...homeEntries, ...searchablePages].filter(({ href }) => {
    const pathname = href.split("#", 1)[0];
    return !releases.has(pathname) && !archiveRoutes.has(href);
  })];
  const matches = ({ title, description, date }: IndexedPage) => {
    const haystack = normalize([
      localize(title, "ms").text,
      localize(title, "en").text,
      title.ta,
      description?.ms,
      description?.ta,
      description?.en,
      date,
    ].join(" "));
    return terms.every((term) => haystack.includes(term));
  };

  // Home collects material from many dates. Prefer the actual disclosure over
  // its parent, and never attach the parent's date to an archive match.
  const sections: IndexedPage[] = [];
  if (releases.get("/")?.state !== "withdrawn") {
    if (home.seasonalGreeting.ms || home.seasonalGreeting.ta) {
      sections.push({
        href: "/#ucapan",
        title: { ms: "Ucapan Deepavali · Arkib perayaan", en: "Deepavali greetings · Festival archive",
          ta: "தீபாவளி வாழ்த்துகள் · பண்டிகைக் காப்பகம்" },
        description: home.seasonalGreeting,
      });
    }
    sections.push({ href: "/#profil-sekolah", title: { ms: "Profil Sekolah", en: "School profile", ta: "பள்ளி விவரம்" },
      description: home.greeting });
    const source = releases.has("/") ? releasedContent(releases, "/")?.archive : archive.find(page => page.pathname === "/");
    if (source) {
      for (const { title, gallery, date } of albumsFor([source])) {
        sections.push({ href: "/" + archiveFragment(galleryAnchor(gallery.id)), title: { ms: title }, date,
          description: { ms: gallery.slides.map(slide => slide.caption).join(" ") } });
      }
      for (const section of source.sections) {
        for (const item of section.items) {
          if (item.kind === "countdown") sections.push({ href: "/" + archiveFragment(countdownAnchor(item.id)), title: { ms: item.text } });
        }
      }
    }
  }
  const direct = sections.filter(matches);
  const results = once.filter(item => item.href !== "/" && matches(item));
  if (!direct.length) {
    const parent = once.find(item => item.href === "/" && matches({ ...item, date: undefined }));
    if (parent) direct.push({ ...parent, date: undefined });
  }
  return [...direct, ...results];
}

export function sourceLink(path: string) {
  return originalSite + "/" + (path === "direktori" ? "utama" : path);
}

export function publicBreadcrumb(index: ReleaseIndex, archive: ArchivePage[], pathname: string, parentHint?: string | null) {
  const defaultParent = pathname.startsWith("/aktiviti/") ? "/aktiviti" : undefined;
  const parent = parentHint || defaultParent;
  const target = parent ? availableHref(index, parent) : undefined;
  if (!target || target === "/") return;
  const entry = releasedContent(index, target);
  const migrated = archive.find((page) => page.pathname === target);
  const title = entry ? contentTitle(entry) : migrated ? { ms: migrated.title } : findPublicPage(target.slice(1))?.title;
  return title ? { pathname: target, title } : undefined;
}
