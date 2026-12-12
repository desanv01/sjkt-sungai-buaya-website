import Link from "next/link";
import { notFound } from "next/navigation";
import { albumsFor } from "../../lib/public/albums";
import { formatActivityDate, labels, localizedHref, type Locale } from "../../lib/public/content";
import type { ArchivePage } from "../../lib/public/published-archive";
import type { IndexedPage } from "../../lib/public/routes";
import { Words } from "./PublicChrome";
import { SchoolImage } from "./SchoolImage";
import { PublishedArchive } from "./PublishedArchive";

export function SchoolAlbums({ pages, locale, album, query, year }: {
  pages: ArchivePage[]; locale: Locale; album: string; query: string; year: string;
}) {
  const tamil = locale === "ta";
  const albums = albumsFor(pages);
  if (album) {
    const current = albums.find(entry => entry.key === encodeURIComponent(album));
    const page = pages.find(record => record.pathname === current?.page);
    if (!current || !page) notFound();
    return <>
      <Link className="school-inline-link" href={localizedHref("/galeri",locale)}>← {tamil ? "அனைத்து தொகுப்புகள்" : "Semua album"}</Link>
      <h2 className="album-name" lang="ms">{current.title}</h2>
      <PublishedArchive locale={locale} page={{ ...page, pathname: "/galeri", sections: page.sections
        .filter(section => section.items.includes(current.gallery))
        .map(section => ({ ...section, anchors: [], items: [current.gallery] })) }} />
      <Link className="school-inline-link" href={localizedHref(page.pathname,locale)}>{tamil ? "பதிவைப் பார்க்க" : "Lihat halaman asal"} →</Link>
    </>;
  }
  const years = [...new Set(albums.flatMap(a=>a.date?[a.date.slice(0,4)]:[]))].sort().reverse();
  const list = albums.filter(a=>(!year || a.date?.startsWith(year)) && a.title.normalize().toLowerCase().includes(query.normalize().toLowerCase()));
  return <>
    <form className="albums-toolbar" action="/galeri" role="search">
      {tamil && <input type="hidden" name="lang" value="ta" />}
      <input type="search" name="q" defaultValue={query} maxLength={120} aria-label={labels.search[locale]} placeholder={tamil ? "படத்தொகுப்பைத் தேடுக" : "Cari album"} />
      <select name="tahun" aria-label={tamil?"ஆண்டு":"Tahun"} defaultValue={year}>
        <option value="">{tamil?"அனைத்து ஆண்டுகளும்":"Semua tahun"}</option>
        {years.map(y=><option key={y}>{y}</option>)}
      </select>
      <button type="submit" className="school-button">{tamil?"தேடு":"Cari"}</button>
      <strong>{list.length} {tamil?"தொகுப்புகள்":"album"} · {list.reduce((total,a)=>total+a.gallery.slides.length,0)} {tamil?"படங்கள்":"foto"}</strong>
    </form>
    {!list.length && <p><Words value={labels.searchEmpty} locale={locale} /></p>}
    <div className="album-grid">
      {list.map(item=>{
        const image = item.gallery.slides.find(s=>s.image)?.image;
        const thumb = image?.variants.find(v=>v.width >= 480) ?? image;
        return <Link prefetch={false} className="album-card" href={localizedHref("/galeri?album="+item.key,locale)} key={item.key}>
          {thumb && <SchoolImage image={{...thumb, alt:""}} sizes="(max-width:640px) 100vw, 33vw" />}
          <div><small>{item.gallery.slides.length} {tamil?"படங்கள்":"foto"}</small>
          <h2 lang="ms">{item.title}</h2></div>
        </Link>;
      })}
    </div>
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
