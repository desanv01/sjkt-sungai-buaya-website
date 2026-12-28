import { storyHref, type Story } from "../../domain/family";
import type { Localized, PublicImage } from "../../domain/public";
import type { Album } from "./albums";
import { localize } from "./content";

// Highlighting changes priority, never visibility. Keep the editor's order within each group.
export function orderedStories(stories: readonly Story[], today: string) {
  const highlighted = (item: Story) => Number(Boolean(item.date && item.date <= today && today <= item.until));
  return [...stories].sort((a, b) => highlighted(b) - highlighted(a));
}

export function editionListings(stories: readonly Story[], category: Story["category"]) {
  return stories.filter(story => story.category === category).map(({ id, title, date, photos }) => ({
    id: "edition-" + id, href: storyHref(id, "ms"), title, date, year: Number(date.slice(0, 4)),
    count: photos.length,
    cover: photos.length ? { src: photos[0].src, alt: "", width: 320, height: 220 } : undefined,
  }));
}

type AlbumCard = { id: string; origin?: string; href: string; title: Localized; date?: string; cover?: PublicImage; count: number };

export function albumCards(albums: Album[], stories: readonly Story[], year: string, query: string) {
  const cards: AlbumCard[] = editionListings(stories, "gallery");
  // Keep both source cards and their original slide orders. Compare only
  // released full-size references, never translated titles or thumbnails.
  const sources = new Map<string, string[]>();
  for (const story of stories) {
    if (story.category === "gallery") sources.set("edition-" + story.id, story.photos.map(photo => photo.src));
  }
  for (const album of albums) {
    sources.set(album.gallery.id, album.gallery.slides.flatMap(slide => slide.image ? [slide.image.src] : []));
    const image = album.gallery.slides.find(slide => slide.image)?.image;
    const thumb = image?.variants.find(v => v.width >= 480) ?? image;
    cards.push({
      id: album.gallery.id, origin: album.page, href: "/galeri?album=" + album.key, title: { ms: album.title }, date: album.date,
      count: album.gallery.slides.length, cover: thumb ? { ...thumb, alt: "" } : undefined,
    });
  }
  const years = [...new Set(cards.flatMap(card => card.date ? [card.date.slice(0, 4)] : []))].sort().reverse();
  const undated = cards.filter(card => !card.date).length;
  const term = query.trim().normalize().toLowerCase();
  const list = cards.filter(card => (year === "undated" ? !card.date : !year || card.date?.startsWith(year)) &&
    [card.title.ms, card.title.ta, localize(card.title, "en").text]
      .some(text => text?.normalize().toLowerCase().includes(term)));
  const visible = new Set<string>();
  const groups = new Map<string, string[]>();
  let photoCount = 0;
  for (const card of list) {
    photoCount += card.count;
    const files = sources.get(card.id) ?? [];
    for (const file of files) visible.add(file);
    if (!files.length || files.length !== card.count) continue;
    const signature = JSON.stringify([...new Set(files)].sort());
    const members = groups.get(signature) ?? [];
    members.push(card.id);
    groups.set(signature, members);
  }
  const related = new Map<string, number>();
  for (const group of groups.values()) {
    if (group.length > 1) for (const id of group) related.set(id, group.length);
  }
  return { list, years, undated, photoCount, uniqueCount: visible.size, related };
}
