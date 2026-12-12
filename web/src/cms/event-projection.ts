import type { EventTiming, Localized } from "../domain/content";
import { localEventInstant, shiftCalendarDay, type PublicEvent } from "../domain/event";
import { isCalendarDay } from "../domain/publication";

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() || undefined : undefined;
}

function localized(value: unknown): Partial<Localized> | undefined {
  const { ms, ta } = record(value);
  const malay = text(ms);
  const tamil = text(ta);
  if (malay || tamil) return { ms: malay, ta: tamil };
}

function timingFrom(fields: Record<string, unknown>, historicalDay: unknown): EventTiming | undefined {
  if (fields.timing === "historical") {
    if (fields.precision === "unknown") return { kind: "historical", date: { precision: "unknown" } };
    if (fields.precision === "day" && typeof historicalDay === "string" && isCalendarDay(historicalDay)) {
      return { kind: "historical", date: { precision: "day", value: historicalDay } };
    }
    if (fields.precision === "year" && typeof fields.year === "number" && Number.isInteger(fields.year)
      && fields.year >= 1900 && fields.year <= 2200) {
      return { kind: "historical", date: { precision: "year", value: fields.year } };
    }
    return;
  }

  if (fields.timing === "all-day") {
    const startsOn = text(fields.startsOn);
    const endsOn = text(fields.endsOn) ?? startsOn;
    if (startsOn && endsOn && isCalendarDay(startsOn) && isCalendarDay(endsOn) && startsOn <= endsOn
      && endsOn < "9999-12-31") {
      return { kind: "all-day", startsOn, endsBefore: shiftCalendarDay(endsOn, 1) };
    }
    return;
  }

  if (fields.timing === "timed") {
    const startsAt = localEventInstant(text(fields.startsLocal) ?? "");
    const end = text(fields.endsLocal);
    const endsAt = end ? localEventInstant(end) : undefined;
    if (startsAt && (!end || (endsAt && endsAt > startsAt))) return { kind: "timed", startsAt, endsAt };
  }
}

export function projectEvent(value: unknown, historicalDay?: unknown): PublicEvent | undefined {
  const fields = record(value);
  const timing = timingFrom(fields, historicalDay);
  if (timing) return { timing, summary: localized(fields.summary), venue: localized(fields.venue) };
}
