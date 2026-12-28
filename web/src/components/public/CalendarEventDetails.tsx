import type { Locale } from "../../domain/public";
import type { EventTiming } from "../../domain/content";
import { schoolCalendarDay, schoolCalendarZone, shiftCalendarDay, type PublicEvent } from "../../domain/event";

const wording = {
  en: { historicYear: "Year", unknown: "Date to be confirmed", venue: "Venue", timeZone: "Malaysia time (MYT)" },
  ms: { historicYear: "Tahun", unknown: "Tarikh belum diketahui", venue: "Tempat", timeZone: "Waktu Malaysia (MYT)" },
  ta: { historicYear: "ஆண்டு", unknown: "தேதி இன்னும் தெரியவில்லை", venue: "இடம்", timeZone: "மலேசிய நேரம் (MYT)" },
} as const;

function Day({ day, locale }: { day: string; locale: Locale }) {
  const display = new Intl.DateTimeFormat(locale + "-MY", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(day + "T00:00:00Z"));
  return <time dateTime={day}>{display}</time>;
}

function clock(value: string, locale: Locale, date: boolean) {
  return new Intl.DateTimeFormat(locale + "-MY", {
    timeZone: schoolCalendarZone,
    ...(date ? { dateStyle: "long" } : {}),
    timeStyle: "short",
    hourCycle: "h23",
  }).format(new Date(value));
}

export function CalendarEventTiming({ timing, locale }: { timing: EventTiming; locale: Locale }) {
  if (timing.kind === "historical") {
    if (timing.date.precision === "day") return <Day day={timing.date.value} locale={locale} />;
    if (timing.date.precision === "year") {
      return <>{wording[locale].historicYear} <time dateTime={String(timing.date.value)}>{timing.date.value}</time></>;
    }
    return <>{wording[locale].unknown}</>;
  }
  if (timing.kind === "all-day") {
    const last = shiftCalendarDay(timing.endsBefore, -1);
    return <><Day day={timing.startsOn} locale={locale} />{last !== timing.startsOn && <> – <Day day={last} locale={locale} /></>}</>;
  }
  const otherDay = timing.endsAt && schoolCalendarDay(Date.parse(timing.startsAt)) !== schoolCalendarDay(Date.parse(timing.endsAt));
  return (
    <>
      <time dateTime={timing.startsAt}>{clock(timing.startsAt, locale, true)}</time>
      {timing.endsAt && <> – <time dateTime={timing.endsAt}>{clock(timing.endsAt, locale, Boolean(otherDay))}</time></>}
      {" (" + wording[locale].timeZone + ")"}
    </>
  );
}

function EventWords({ value, locale }: { value: NonNullable<PublicEvent["summary"]>; locale: Locale }) {
  const lang = locale === "ta" && value.ta ? "ta" : value.ms ? "ms" : "ta";
  return <span lang={lang}>{value[lang]}</span>;
}

export function CalendarEventDetails({ event, locale, summary = true }: { event: PublicEvent; locale: Locale; summary?: boolean }) {
  return (
    <div className="school-event-details">
      <p className="school-post-date"><CalendarEventTiming timing={event.timing} locale={locale} /></p>
      {event.venue && <p>{wording[locale].venue} <EventWords value={event.venue} locale={locale} /></p>}
      {summary && event.summary && <p><EventWords value={event.summary} locale={locale} /></p>}
    </div>
  );
}
