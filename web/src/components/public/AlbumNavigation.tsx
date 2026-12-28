import Link from "next/link";
import { localizedHref, type Locale } from "../../lib/public/content";
import { archiveFragment } from "../../lib/public/archive-links";

export function galleryFilters(query: string, year: string) {
  const params = new URLSearchParams();
  if (query) params.set("q", query.trim().slice(0, 120));
  if (/^(?:\d{4}|undated)$/u.test(year)) params.set("tahun", year);
  return params.toString();
}

export function AlbumNavigation({ locale, filters, target }: { locale: Locale; filters: string; target: string }) {
  const tamil = locale === "ta";
  const back = "/galeri" + (filters ? "?" + filters : "") + archiveFragment(target);
  return <div className="album-navigation">
    <Link className="school-inline-link" href={localizedHref(back, locale)}>
      ← {tamil ? "முடிவுகளுக்குத் திரும்பு" : locale === "en" ? "Back to results" : "Kembali ke hasil"}
    </Link>
    <Link className="school-inline-link" href={localizedHref("/galeri",locale)}>
      {tamil ? "அனைத்து தொகுப்புகள்" : locale === "en" ? "All albums" : "Semua album"}
    </Link>
  </div>;
}
