import { isCalendarDay } from '../../domain/publication'

export const schoolTimeZone = 'Asia/Kuala_Lumpur'

const schoolClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: schoolTimeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export function schoolLocalMinute(instant: Date): string {
  const parts = Object.fromEntries(schoolClock.formatToParts(instant).map(({ type, value }) => [type, value]))
  return parts.year + '-' + parts.month + '-' + parts.day + 'T' + parts.hour + ':' + parts.minute
}

export function parseSchoolLocalMinute(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/u.test(value) ||
      !isCalendarDay(value.slice(0, 10)) || Number(value.slice(0, 4)) < 1982) return
  // Malaysia adopted UTC+08:00 in 1982. Check the input against the IANA zone.
  const instant = new Date(value + ':00+08:00')
  if (schoolLocalMinute(instant) === value) return instant.toISOString()
}
