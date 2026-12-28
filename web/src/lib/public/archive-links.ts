import type { PublicNotice } from "../../domain/public";
import type { ArchivePage, ArchiveText } from "./published-archive";

// Source IDs may contain punctuation. Use one stable fragment for the renderer and every listing.
export const galleryAnchor = (id: string) => "album-" + id;
export const countdownAnchor = (id: string) => "countdown-" + id;
export const archiveFragment = (id: string) => "#" + encodeURIComponent(id);

export function noticeDestinations(notices: PublicNotice[], home?: ArchivePage | null) {
  const normalize = (text: string) => text.trim().replace(/\s+/gu, " ").toLowerCase();
  const countdowns = home?.sections.flatMap(section => section.items.filter(item => item.kind === "countdown")) ?? [];
  return notices.map(notice => {
    if (notice.href) return notice;
    const matches = countdowns.filter(item => item.kind === "countdown" && normalize(item.text) === normalize(notice.title.ms));
    // A countdown timestamp is not a confirmed event time.
    return matches.length === 1 ? { ...notice, href: "/" + archiveFragment(countdownAnchor(matches[0].id)) } : notice;
  });
}

export function hasArchivedContact(items: ArchivePage["sections"][number]["items"]) {
  return items.some(item => item.kind === "text" && /\bTEL\s*:\s*[\d+]/iu.test(item.text));
}

export function archiveDateNote(page: ArchivePage, item: ArchiveText) {
  if (page.id === "page:aktiviti/karnival-pendidikan" && /14\s+SEPTEMBER\s+2026\s*\(Sabtu\)/iu.test(item.text)) {
    return {
      ms: "Tarikh dan hari dalam laporan asal tidak sepadan. 14 September 2026 ialah hari Isnin. Sila sahkan tarikh acara dengan pihak sekolah.",
      en: "The date and weekday in the original report disagree. 14 September 2026 was a Monday. Please check the event date with the school.",
      ta: "மூல அறிக்கையில் தேதியும் கிழமையும் பொருந்தவில்லை. 14 செப்டம்பர் 2026 திங்கட்கிழமை. நிகழ்வின் தேதியைப் பள்ளியிடம் உறுதிப்படுத்தவும்.",
    };
  }
  if (page.id === "page:aktiviti/perbingan-dgn-pengawas" && /Pada\s*\.{3,}/iu.test(item.text)) {
    return {
      ms: "Tarikh perjumpaan tidak dinyatakan dalam laporan asal.",
      en: "The original report does not give a meeting date.",
      ta: "மூல அறிக்கையில் சந்திப்பின் தேதி குறிப்பிடப்படவில்லை.",
    };
  }
}
