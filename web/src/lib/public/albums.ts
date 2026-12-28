import type { ArchivePage, ArchiveGallery, ArchivePlacement } from "./published-archive";
import { localize, type Locale, type PublicImage } from "./content";
import { contentTitle, releasedContent, type ReleaseIndex } from "./release-routing";

export type Album = { key: string; title: string; page: string; date?: string; gallery: ArchiveGallery };

const months = ["januari", "februari", "mac", "april", "mei", "jun", "julai", "ogos", "september", "oktober", "november", "disember"];

function captionDate(caption: string) {
  // Only the full date at the end of the published caption, never a school year or a partial date.
  const match = /(?:^|\s)(\d{1,2})(?:\s+([a-z]+)\s+|\.(\d{1,2})\.)(\d{4})$/iu.exec(caption);
  if (!match) return;
  const [, day, word, digits, year] = match;
  const month = word ? months.indexOf(word.toLowerCase()) + 1 : Number(digits);
  const iso = year + "-" + String(month).padStart(2, "0") + "-" + day.padStart(2, "0");
  const timestamp = Date.parse(iso + "T00:00:00Z");
  if (Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === iso) return iso;
}

export function includesAlbumDate(title: string, date: string, formatted: string) {
  return captionDate(title) === date || title.toLowerCase().includes(formatted.toLowerCase()) || title.includes(date);
}

function reportDate(page: ArchivePage) {
  if (!page.date || page.pathname === "/") return;
  const items = page.sections.flatMap(section => section.items);
  if (items.filter(item => item.kind === "gallery").length !== 1) return;
  const dates = items.flatMap(item => item.kind === "text"
    ? item.text.match(/\b\d{1,2}(?:\s+[a-z]+\s+|\.\d{1,2}\.)\d{4}\b/giu) ?? [] : []);
  const confirmed = new Set(dates.map(captionDate).filter(Boolean));
  return confirmed.size === 1 && confirmed.has(page.date) ? page.date : undefined;
}

export function albumsFor(pages: ArchivePage[]): Album[] {
  const albums: Album[] = [];
  for (const page of pages) {
    const verifiedDate = reportDate(page);
    let ordinal = 0;
    for (const section of page.sections) {
      section.items.forEach((item, index) => {
        if (item.kind !== "gallery") return;
        const next = section.items[index + 1];
        const caption = page.pathname === "/" && next?.kind === "text" ? next.text.trim().replace(/\s+/g, " ") : "";
        const number = ++ordinal;
        albums.push({
          key: encodeURIComponent(item.id), title: caption || page.title + (number > 1 ? " · " + number : ""),
          page: page.pathname, date: captionDate(caption) ?? verifiedDate, gallery: item,
        });
      });
    }
  }
  return albums;
}

// These are editorial cover preferences within an already released gallery.
// A missing cover falls back only to another photo of the same effective page.
const order = [
  ["bengkel-motivasi", 6], ["merdeka-dihargai", 1], ["dekorat-makanan", 47], ["karnival-pendidikan", 1],
  ["bengkel-safe", 2], ["panitia", 59], ["lawatan-melaka", 21], ["gb-jaya", 7],
] as const;

function cover(page: ArchivePage, position: number): ArchivePlacement | undefined {
  const items = page.sections.flatMap(section => section.items);
  const photos = items.flatMap(item => item.kind === "gallery" ? item.slides : item.kind === "inline" ? [item] : []);
  return photos[position - 1]?.image ? photos[position - 1] : photos.find(photo => photo.image);
}

export function portalStories(pages: ArchivePage[], releases: ReleaseIndex, locale: Locale) {
  const byPath = new Map(pages.map(page => [page.pathname, page]));
  const entries = order.flatMap(([slug, position]) => {
    const href = slug === "panitia" ? "/panitia" : "/aktiviti/" + slug;
    const page = byPath.get(href);
    if (!page) return [];
    const placement = cover(page, position);
    if (!placement?.image) return [];
    const { image } = placement;
    const selected = image.variants.find(variant => variant.width >= 640) ?? image;
    const record = releasedContent(releases, href);
    const { text, lang } = localize(record ? contentTitle(record) : { ms: page.title }, locale);
    return [{
      title: text, lang, href, placementId:placement.id, date: record?.date ?? page.date,
      image: { src: selected.src, width: selected.width, height: selected.height, alt: placement.alt || placement.caption || text },
    }];
  });
  const latest = [...releases.values()].flatMap(route => {
    if (route.state !== "published" || route.content.kind !== "activity" || byPath.has(route.content.pathname)) return [];
    const content: typeof route.content & { authorBlocks?: Array<{ photos: PublicImage[] }> } = route.content;
    const image = content.authorBlocks?.flatMap(block => block.photos)[0];
    if (!image) return [];
    const { text, lang } = localize(contentTitle(content), locale);
    return [{ title: text, lang, href: content.pathname, date: content.date, image }];
  }).sort((a,b) => (b.date ?? "").localeCompare(a.date ?? ""));
  return [...latest, ...entries];
}
