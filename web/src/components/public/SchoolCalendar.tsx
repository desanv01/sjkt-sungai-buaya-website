import Link from "next/link";
import type { Locale } from "../../domain/public";
import { groupCalendarEntries, type CalendarEntry } from "../../domain/event";
import { localizedHref } from "../../lib/public/content";
import { CalendarEventDetails } from "./CalendarEventDetails";
import { Words } from "./PublicChrome";

const wording = {
  en: {
    upcoming: "Upcoming and ongoing events", past: "Past events and activities", incomplete: "Dates to be confirmed",
    noUpcoming: "No upcoming events have been published.", noPast: "No past events or activities have been recorded.",
    archive: "Archived activity",
  },
  ms: {
    upcoming: "Akan datang atau sedang berlangsung", past: "Acara dan aktiviti terdahulu", incomplete: "Tarikh belum lengkap",
    noUpcoming: "Tiada acara akan datang yang telah diterbitkan.", noPast: "Tiada acara atau aktiviti terdahulu yang telah direkodkan.",
    archive: "Aktiviti dalam arkib",
  },
  ta: {
    upcoming: "வரவிருக்கும் அல்லது நடைபெறும் நிகழ்வுகள்", past: "கடந்த நிகழ்வுகளும் செயல்பாடுகளும்", incomplete: "முழுத் தேதி இல்லாதவை",
    noUpcoming: "வரவிருக்கும் நிகழ்வுகள் எதுவும் வெளியிடப்படவில்லை.", noPast: "கடந்த நிகழ்வுகளோ செயல்பாடுகளோ பதிவுசெய்யப்படவில்லை.",
    archive: "காப்பகச் செயல்பாடு",
  },
} as const;

function CalendarGroup({ heading, empty, entries, locale }: {
  heading: string; empty?: string; entries: CalendarEntry[]; locale: Locale;
}) {
  return (
    <section className="school-calendar-group">
      <h2>{heading}</h2>
      {entries.length ? (
        <ul className="school-calendar-list">
          {entries.map(({ href, title, event, archiveActivity }) => (
            <li key={href}>
              <h3><Link href={localizedHref(href, locale)}><Words value={title} locale={locale} /></Link></h3>
              {archiveActivity && <small>{wording[locale].archive}</small>}
              <CalendarEventDetails event={event} locale={locale} summary={false} />
            </li>
          ))}
        </ul>
      ) : <p>{empty}</p>}
    </section>
  );
}

export function SchoolCalendar({ entries, locale, now }: { entries: CalendarEntry[]; locale: Locale; now: number }) {
  const groups = groupCalendarEntries(entries, now);
  const labels = wording[locale];
  return (
    <div className="school-calendar">
      <CalendarGroup heading={labels.upcoming} empty={labels.noUpcoming} entries={groups.upcoming} locale={locale} />
      <CalendarGroup heading={labels.past} empty={labels.noPast} entries={groups.past} locale={locale} />
      {groups.incomplete.length > 0 && <CalendarGroup heading={labels.incomplete} entries={groups.incomplete} locale={locale} />}
    </div>
  );
}
