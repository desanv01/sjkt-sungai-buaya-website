import type { Story } from "../../domain/family";

// Accept the already published, date-filtered edition. Index only the visible article fields.
export function findPublicStories(query: string, stories: readonly Story[]) {
  const normalize = (value: string) => value.normalize("NFC").toLocaleLowerCase("ms-MY");
  const terms = normalize(query).split(/\s+/u).filter(Boolean);
  if (!terms.length) return [];
  return stories.flatMap(post => {
    if (post.audience === "staff") return [];
    const text = normalize([...Object.values(post.title), ...Object.values(post.body), post.byline, post.tags, post.date].join(" "));
    return terms.every(term => text.includes(term))
      ? [{ href: "/khabar/" + post.id, title: post.title, date: post.date }] : [];
  });
}
