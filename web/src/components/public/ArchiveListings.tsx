import Link from "next/link";
import type { Story } from "../../domain/family";
import { formatActivityDate, labels, localizedHref, type Locale, type PublicHomeData } from "../../lib/public/content";
import { editionListings } from "../../lib/public/edition-listings";
import type { ArchivePage } from "../../lib/public/published-archive";
import { availableHref, contentTitle, type ReleaseIndex } from "../../lib/public/release-routing";
import { archiveIndex, ecosystemLinks, indexActivity, type IndexedPage } from "../../lib/public/routes";
import { Words } from "./PublicChrome";

export function PageList({ items, locale }: { items: IndexedPage[]; locale: Locale }) {
  if (!items.length) return null;
  return (
    <ul className="school-list">
      {items.map(({ href, title, date }) => (
        <li key={href}>
          <Link href={localizedHref(href, locale)}>
            <Words value={title} locale={locale} />
            {date ? <small><time dateTime={date}>{formatActivityDate(date, locale)}</time></small> : <span aria-hidden="true">→</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

// The editable parent page includes a generated list of released children.
// Both routes must use published siblings, even when the parent is a draft.
export function ArchiveListings({ kind, pathname, locale, states, archive, home, posts, year }: {
  kind: "archive" | "ecosystem"; pathname: string; locale: Locale; states: ReleaseIndex;
  archive: ArchivePage[]; home: PublicHomeData; posts: readonly Story[]; year?: string | string[];
}) {
  if (kind === "ecosystem") {
    const ecosystemIndex = archive.filter(({ parentPathname }) => parentPathname === "/ekosistem");
    return <PageList items={ecosystemIndex.length
      ? ecosystemIndex.map(({ pathname, title }) => ({ href: pathname, title: { ms: title } }))
      : ecosystemLinks.filter(({ path }) => availableHref(states, "/" + path) === "/" + path)
        .map(({ path, title }) => ({ href: "/" + path, title: { ms: title } }))} locale={locale} />;
  }

  const news = pathname === "/berita" ? editionListings(posts.filter(post=>!post.section), "news") : pathname === "/aktiviti" ? editionListings(posts.filter(post=>post.section), "news") : [];
  const publishedActivities: IndexedPage[] = [...states.values()].flatMap((entry) =>
    entry.state === "published" && entry.content.kind === "activity"
      ? [{ href: entry.content.pathname, title: contentTitle(entry.content), date: entry.content.date ?? entry.content.archive?.date }]
      : []);
  const children = archive.filter(({ parentPathname }) => parentPathname === "/aktiviti");
  const archivedActivities = children.length ? children.map(({ pathname, title, date }) => ({
    href: pathname, title: { ms: title }, date,
  })) : [indexActivity(home), ...archiveIndex].filter(({ href }) => availableHref(states, href) === href);
  const storyIndex = [...new Map([...news, ...archivedActivities, ...publishedActivities].map((row) => [row.href, row])).values()];
  const archiveYears = [...new Set(storyIndex.flatMap(({ date }) => date ? [date.slice(0, 4)] : []))].sort().reverse();
  const selectedYear = typeof year === "string" && archiveYears.includes(year) ? year : "";
  return (
    <>
      <form className="school-inner-search" action={pathname}>
        {locale !== "ms" && <input type="hidden" name="lang" value={locale} />}
        <label htmlFor="archive-year"><Words value={{ ms: "Tahun", en: "Year", ta: "ஆண்டு" }} locale={locale} /></label>
        <div className="school-form-row school-archive-filter">
          <select name="tahun" id="archive-year" defaultValue={selectedYear}>
            <option value="">{locale === "ta" ? "அனைத்து ஆண்டுகளும்" : locale === "en" ? "All years" : "Semua tahun"}</option>
            {archiveYears.map((year) => <option key={year} value={year}>{year}</option>)}
          </select>
          <button type="submit" className="school-button"><Words value={{ ms: "Tapis", en: "Filter", ta: "வடிகட்டி" }} locale={locale} /></button>
        </div>
      </form>
      {(selectedYear ? [selectedYear] : archiveYears).map((year) => (
        <section key={year} className="school-archive-section" aria-labelledby={"school-archive-" + year}>
          <div className="school-section-heading"><h2 id={"school-archive-" + year}>{year}</h2></div>
          <PageList items={storyIndex.filter(({ date }) => date?.startsWith(year)).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))} locale={locale} />
        </section>
      ))}
      {!selectedYear && (
        <section className="school-archive-section" aria-labelledby="school-archive-more">
          <div className="school-section-heading"><h2 id="school-archive-more"><Words value={labels.archive} locale={locale} /></h2></div>
          <PageList items={storyIndex.filter(({ date }) => !date)} locale={locale} />
        </section>
      )}
    </>
  );
}
