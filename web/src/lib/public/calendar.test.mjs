import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { projectEvent } from "../../cms/event-projection.ts";
import { schoolDraftPreviewPath } from "../../cms/fields.ts";
import { CalendarEventDetails } from "../../components/public/CalendarEventDetails.tsx";
import { eventCalendarDay, groupCalendarEntries, localEventInstant, schoolCalendarDay } from "../../domain/event.ts";
import { visibleCalendarEntries } from "./calendar.ts";

const entry = (href, event) => ({ href, title: { ms: "Acara ujian" }, event });
const timed = projectEvent({
  timing: "timed", startsLocal: "2026-12-11 23:45", endsLocal: "2026-12-12 00:30",
  venue: { ta: "சோதனை அரங்கம்" },
});

test("staff previews accept calendar and profile drafts but exclude unlinked or reserved paths", () => {
  assert.equal(schoolDraftPreviewPath({ kind: "event", pathname: "/kalendar/acara-ujian/" }), "/kalendar/acara-ujian");
  assert.equal(schoolDraftPreviewPath({ kind: "profile", pathname: "/direktori/profil-ujian" }), "/direktori/profil-ujian");
  assert.equal(schoolDraftPreviewPath({ kind: "page", pathname: "/kalendar" }), "/kalendar");
  assert.equal(schoolDraftPreviewPath({ kind: "page", pathname: "/aktiviti/arkib-ujian", archiveSourceId: "test" }), "/aktiviti/arkib-ujian");
  assert.equal(schoolDraftPreviewPath({ kind: "home" }), "/");
  assert.equal(schoolDraftPreviewPath({ kind: "event", pathname: "/api/test" }), undefined);
  assert.equal(schoolDraftPreviewPath({ kind: "profile" }), undefined);
  assert.equal(schoolDraftPreviewPath({ kind: "page", pathname: "/aktiviti/contoh" }), undefined);
});

test("local times retain the Malaysian midnight boundary when stored as UTC", () => {
  assert.equal(localEventInstant("2026-12-12 00:15"), "2026-12-11T16:15:00.000Z");
  assert.equal(schoolCalendarDay(Date.parse("2026-12-11T15:59:59Z")), "2026-12-11");
  assert.equal(schoolCalendarDay(Date.parse("2026-12-11T16:00:00Z")), "2026-12-12");
  assert.equal(localEventInstant("2027-02-29 10:00"), undefined);
  assert.equal(localEventInstant("2026-12-11 24:00"), undefined);
});

test("event projection validates inclusive all-day dates and strictly increasing timed intervals", () => {
  const allDay = projectEvent({ timing: "all-day", startsOn: "2026-12-11" });
  assert.deepEqual(allDay.timing, { kind: "all-day", startsOn: "2026-12-11", endsBefore: "2026-12-12" });
  assert.equal(projectEvent({ timing: "all-day", startsOn: "2026-12-11", endsOn: "2026-12-10" }), undefined);
  assert.equal(projectEvent({ timing: "timed", startsLocal: "2026-12-11 23:30", endsLocal: "2026-12-11 23:30" }), undefined);
  assert.equal(projectEvent({ timing: "historical", precision: "day" }, "2026-07-35"), undefined);
  assert.equal(eventCalendarDay(projectEvent({ timing: "historical", precision: "year", year: 2026 }).timing), undefined);
  assert.equal(eventCalendarDay(projectEvent({ timing: "historical", precision: "unknown" }).timing), undefined);
});

test("upcoming, past and incomplete dates separate at the Malaysia end boundary", () => {
  const allDay = entry("/kalendar/harian", projectEvent({ timing: "all-day", startsOn: "2026-12-11" }));
  const halfHour = entry("/kalendar/malam", timed);
  const capture = entry("/aktiviti/arkib-ujian", projectEvent({ timing: "historical", precision: "day" }, "2026-12-15"));
  const partial = entry("/kalendar/tahun", projectEvent({ timing: "historical", precision: "year", year: 2026 }));
  const started = groupCalendarEntries([halfHour, allDay, capture, partial], Date.parse("2026-12-11T15:59Z"));
  assert.deepEqual(started.upcoming, [allDay, halfHour]);
  assert.deepEqual(started.past, [capture]);
  assert.deepEqual(started.incomplete, [partial]);
  const nextDay = groupCalendarEntries([halfHour, allDay], Date.parse("2026-12-11T16:00Z"));
  assert.deepEqual(nextDay.upcoming, [halfHour]);
  assert.deepEqual(nextDay.past, [allDay]);
  assert.deepEqual(groupCalendarEntries([halfHour], Date.parse("2026-12-11T16:30Z")).past, [halfHour]);
  assert.deepEqual(groupCalendarEntries([], Date.parse("2026-12-11T16:30Z")), { upcoming: [], past: [], incomplete: [] });
});

test("calendar selection follows publication and keeps only surviving dated activity archives", () => {
  const archive = (pathname, date) => ({ id: "synthetic:" + pathname, pathname, title: pathname, date, sections: [] });
  const publicActivity = archive("/aktiviti/arkib-tersedia", "2026-08-15");
  const withdrawn = archive("/aktiviti/arkib-dikeluarkan", "2026-08-16");
  const replaced = archive("/aktiviti/arkib-diganti", "2026-08-17");
  const paths = new Map([
    ["/kalendar/acara-ujian", { state: "published", content: {
      pathname: "/kalendar/acara-ujian", kind: "event", title: { ms: "Acara ujian" }, event: timed, sections: [],
    } }],
    [withdrawn.pathname, { state: "withdrawn" }],
    [replaced.pathname, { state: "published", content: { pathname: replaced.pathname, kind: "page", title: { ms: "Gantian" }, sections: [] } }],
  ]);
  assert.deepEqual(visibleCalendarEntries(paths, [
    publicActivity, withdrawn, replaced, archive("/aktiviti/tidak-bertarikh"), archive("/sejarah", "2026-08-15"),
  ]).map(({ href }) => href), ["/kalendar/acara-ujian", publicActivity.pathname]);
  paths.set("/kalendar/acara-ujian", { state: "withdrawn" });
  assert.deepEqual(visibleCalendarEntries(paths, [publicActivity]).map(({ href }) => href), [publicActivity.pathname]);
});

test("the shared public and staff detail renderer preserves MYT times and Tamil venue fallback", () => {
  for (const locale of ["ms", "ta"]) {
    const live = renderToStaticMarkup(createElement(CalendarEventDetails, { event: timed, locale }));
    const staff = renderToStaticMarkup(createElement(CalendarEventDetails, { event: structuredClone(timed), locale }));
    assert.equal(live, staff);
    assert.match(live, /dateTime="2026-12-11T15:45:00\.000Z"/);
    assert.match(live, /dateTime="2026-12-11T16:30:00\.000Z"/);
    assert.match(live, /23:45/);
    assert.match(live, /00:30/);
    assert.match(live, /<span lang="ta">சோதனை அரங்கம்<\/span>/u);
  }
});


test("archive-only dates render the captured civil day without applying a timezone offset", () => {
  const event = projectEvent({ timing: "historical", precision: "day" }, "1900-01-01");
  const markup = renderToStaticMarkup(createElement(CalendarEventDetails, { event, locale: "ms" }));
  assert.match(markup, /<time dateTime="1900-01-01">1 Januari 1900<\/time>/);
});
