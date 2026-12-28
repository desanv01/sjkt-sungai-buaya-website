import Link from "next/link";
import { notFound } from "next/navigation";
import { archiveFragment, galleryAnchor } from "../../lib/public/archive-links";
import { AlbumGrid } from "./AlbumGrid";
import { AlbumNavigation, galleryFilters } from "./AlbumNavigation";
import { albumsFor, includesAlbumDate } from "../../lib/public/albums";
import { albumCards } from "../../lib/public/edition-listings";
import type { Story } from "../../domain/family";
import { formatActivityDate, labels, localize, localizedHref, type Locale } from "../../lib/public/content";
import type { ArchivePage } from "../../lib/public/published-archive";
import type { IndexedPage } from "../../lib/public/routes";
import { Words } from "./PublicChrome";
import { SchoolImage } from "./SchoolImage";
import { PublishedArchive } from "./PublishedArchive";

export function SchoolAlbums({ pages, stories = [], locale, album, query, year }: {
  pages: ArchivePage[]; stories?: Story[]; locale: Locale; album: string; query: string; year: string;
}) {
  const tamil = locale === "ta";
  const albums = albumsFor(pages);
  const filters = galleryFilters(query, year);
  function origin(path: string) {
    if (path === "/") return tamil ? "முகப்புப் பக்கக் காப்பகம்" : locale === "en" ? "Home archive" : "Arkib halaman utama";
    if (path.startsWith("/aktiviti/")) return tamil ? "செயல்பாட்டு அறிக்கை" : locale === "en" ? "Activity report" : "Laporan aktiviti";
    const page = pages.find(page => page.pathname === path);
    return page && <Words value={{ ms: page.title }} locale={locale} />;
  }
  if (album) {
    const current = albums.find(entry => entry.key === encodeURIComponent(album));
    const page = pages.find(record => record.pathname === current?.page);
    if (!current || !page) notFound();
    return <>
      <AlbumNavigation locale={locale} filters={filters} target={"result-" + current.gallery.id} />
      <p className="album-source">{origin(current.page)}</p>
      <h2 className="album-name"><Words value={{ ms: current.title }} locale={locale} /></h2>
      <PublishedArchive locale={locale} page={{ ...page, pathname: "/galeri", sections: page.sections
        .filter(section => section.items.includes(current.gallery))
        .map(section => ({ ...section, anchors: [], items: [current.gallery] })) }} />
      <Link className="school-inline-link" href={localizedHref(page.pathname + archiveFragment(galleryAnchor(current.gallery.id)), locale)}>{tamil ? "பதிவைப் பார்க்க" : locale === "en" ? "View original page" : "Lihat halaman asal"} →</Link>
    </>;
  }
  const { years, list, photoCount, uniqueCount, related, undated } = albumCards(albums, stories, year, query);
  return <>
    <form className="albums-toolbar" action="/galeri" role="search" aria-label={labels.gallery[locale]}>
      {locale !== "ms" && <input type="hidden" name="lang" value={locale} />}
      <input type="search" name="q" defaultValue={query} maxLength={120} aria-label={labels.search[locale]} placeholder={tamil ? "படத்தொகுப்பைத் தேடுக" : locale === "en" ? "Search albums" : "Cari album"} />
      <select name="tahun" aria-label={tamil?"ஆண்டு":locale === "en" ? "Year" : "Tahun"} defaultValue={year}>
        <option value="">{tamil?"அனைத்து ஆண்டுகளும்":locale === "en" ? "All years" : "Semua tahun"}</option>
        {years.map(y=><option key={y}>{y}</option>)}
        {undated > 0 && <option value="undated">{tamil ? "தேதி இல்லை" : locale === "en" ? "Undated" : "Tanpa tarikh"} ({undated})</option>}
      </select>
      <button type="submit" className="school-button">{tamil?"தேடு":locale === "en" ? "Search" : "Cari"}</button>
      <strong className="album-totals" role="status" data-files={uniqueCount} data-placements={photoCount}>
        <span>{list.length} {tamil ? "தொகுப்புகள்" : locale === "en" && list.length !== 1 ? "albums" : "album"}</span>
        <span>{uniqueCount} {tamil ? "தனிப்பட்ட படங்கள்" : locale === "en" ? uniqueCount === 1 ? "unique photo" : "unique photos" : "foto unik"}</span>
        {photoCount !== uniqueCount && <span>{tamil ? "தொகுப்புகளில் மொத்தம் " + photoCount + " படங்கள்" : locale === "en" ? photoCount + " album entries" : photoCount + " paparan dalam album"}</span>}
      </strong>
    </form>
    {!list.length && <p><Words value={labels.searchEmpty} locale={locale} /></p>}
    <AlbumGrid>
      {list.map(item => {
        const params = new URLSearchParams(filters);
        const id = item.id;
        if (!item.origin) params.set("from", "galeri");
        const href = item.href + (params.size ? (item.origin ? "&" : "?") + params : "");
        const date = item.date && formatActivityDate(item.date, locale);
        return <Link prefetch={false} className="album-card" href={localizedHref(href,locale)} key={item.href} id={"result-" + id}>
          {item.cover && <SchoolImage image={item.cover} sizes="(max-width:640px) 100vw, 33vw" />}
          <div><small>{item.count} {tamil ? "படங்கள்" : locale === "en" ? (item.count === 1 ? "photo" : "photos") : "foto"}</small>
            {item.origin && (item.origin === "/" || item.origin.startsWith("/aktiviti/")) && <span className="album-source"> · {origin(item.origin)}</span>}
            {item.date && date && !includesAlbumDate(localize(item.title,locale).text, item.date, date) && <> · <time dateTime={item.date}>{date}</time></>}
            <h2><Words value={item.title} locale={locale} /></h2>
            {related.has(id) && <span className="album-shared">{tamil ? "இதே படங்கள் உள்ள தொகுப்புகள் · " + related.get(id) : locale === "en" ? "Same photos in " + related.get(id) + " albums" : "Foto yang sama dalam " + related.get(id) + " album"}</span>}
          </div>
        </Link>;
      })}
    </AlbumGrid>
  </>;
}

export function StoryList({items, pages, locale}:{items:IndexedPage[];pages:ArchivePage[];locale:Locale}){
  return <div className="portal-reports">{items.map(item=>{
    const images=pages.find(p=>p.pathname===item.href)?.sections.flatMap(s=>s.items.flatMap(i=>i.kind==="gallery"?i.slides:i.kind==="inline"?[i]:[]));
    const cover=images?.find(p=>p.image)?.image;
    const thumb=cover?.variants.find(v=>v.width>=384)??cover;
    return <Link className="report-link" key={item.href} href={localizedHref(item.href,locale)} prefetch={false}>
      {thumb && <SchoolImage image={{...thumb,alt:""}} sizes="180px" />}
      <div>{item.date && <time dateTime={item.date}>{formatActivityDate(item.date,locale)}</time>}
        <h3><Words value={item.title} locale={locale}/></h3>
        <span><Words value={labels.readReport} locale={locale}/> →</span>
      </div>
    </Link>;
  })}</div>
}
