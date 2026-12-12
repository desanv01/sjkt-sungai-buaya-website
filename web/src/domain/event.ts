import type { EventTiming, Localized } from "./content";
import { isCalendarDay } from "./publication";

export const schoolCalendarZone = "Asia/Kuala_Lumpur";

export type PublicEvent = { timing: EventTiming; summary?: Partial<Localized>; venue?: Partial<Localized> };

export type CalendarEntry = {
  href: string;
  title: Localized;
  event: PublicEvent;
  archiveActivity?: boolean;
};

const schoolParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: schoolCalendarZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function schoolLocalStamp(instant: number) {
  const parts = Object.fromEntries(schoolParts.formatToParts(instant).map(({ type, value }) => [type, value]));
  return parts.year.padStart(4, "0") + "-" + parts.month + "-" + parts.day
    + "T" + parts.hour + ":" + parts.minute + ":" + parts.second;
}

export function schoolCalendarDay(instant: number) {
  return schoolLocalStamp(instant).slice(0, 10);
}

export function localEventInstant(value: string) {
  const matches = /^(\d{4}-\d{2}-\d{2}) ((?:[01]\d|2[0-3]):[0-5]\d)$/u.exec(value);
  if (!matches || !isCalendarDay(matches[1])) return;
  const local = matches[1] + "T" + matches[2] + ":00";
  const asUtc = Date.parse(local + "Z");
  const offset = Date.parse(schoolLocalStamp(asUtc) + "Z") - asUtc;
  const instant = asUtc - offset;
  if (schoolLocalStamp(instant) === local) return new Date(instant).toISOString();
}

export function shiftCalendarDay(day: string, days: number) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function eventCalendarDay(timing: EventTiming) {
  if (timing.kind === "all-day") return timing.startsOn;
  if (timing.kind === "timed") return schoolCalendarDay(Date.parse(timing.startsAt));
  return timing.date.precision === "day" ? timing.date.value : undefined;
}

function calendarOrder(timing: EventTiming) {
  if (timing.kind === "timed") return schoolLocalStamp(Date.parse(timing.startsAt));
  if (timing.kind === "historical" && timing.date.precision === "year") return String(timing.date.value);
  return eventCalendarDay(timing) ?? "";
}

function isPast(timing: EventTiming, now: number, localDay: string) {
  if (timing.kind === "timed") return timing.endsAt ? Date.parse(timing.endsAt) <= now : Date.parse(timing.startsAt) < now;
  if (timing.kind === "all-day") return timing.endsBefore <= localDay;
  return timing.date.precision === "day";
}

export function groupCalendarEntries(entries: readonly CalendarEntry[], now: number) {
  const upcoming: CalendarEntry[] = [];
  const past: CalendarEntry[] = [];
  const incomplete: CalendarEntry[] = [];
  const localDay = schoolCalendarDay(now);
  for (const entry of entries) {
    const { timing } = entry.event;
    if (!eventCalendarDay(timing)) incomplete.push(entry);
    else if (isPast(timing, now, localDay)) past.push(entry);
    else upcoming.push(entry);
  }
  const compare = (a: CalendarEntry, b: CalendarEntry, reverse = false) => {
    const date = calendarOrder(a.event.timing).localeCompare(calendarOrder(b.event.timing));
    return (reverse ? -date : date) || a.href.localeCompare(b.href);
  };
  upcoming.sort((a, b) => compare(a, b));
  past.sort((a, b) => compare(a, b, true));
  incomplete.sort((a, b) => compare(a, b, true));
  return { upcoming, past, incomplete };
}
