import { isCalendarDay } from "../../domain/publication";
import type { CalendarEntry } from "../../domain/event";
import type { ArchivePage } from "./published-archive";
import { contentTitle, effectiveArchive, type ReleaseIndex } from "./release-routing";

export function visibleCalendarEntries(index: ReleaseIndex, baseline: ArchivePage[]): CalendarEntry[] {
  const entries = new Map<string, CalendarEntry>();
  for (const route of index.values()) {
    if (route.state !== "published" || route.content.kind !== "event" || !route.content.event) continue;
    const { content } = route;
    entries.set(content.pathname, { href: content.pathname, title: contentTitle(content), event: route.content.event });
  }

  for (const page of effectiveArchive(index, baseline)) {
    if (!page.pathname.startsWith("/aktiviti/") || !page.date || !isCalendarDay(page.date) || entries.has(page.pathname)) continue;
    entries.set(page.pathname, {
      href: page.pathname,
      title: { ms: page.title },
      event: { timing: { kind: "historical", date: { precision: "day", value: page.date } } },
      archiveActivity: true,
    });
  }

  return [...entries.values()];
}
