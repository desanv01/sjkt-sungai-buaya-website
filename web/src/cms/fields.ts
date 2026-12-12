import type { Field, TextField, TextFieldValidation } from 'payload'
import { isCalendarDay } from '../domain/publication'

export function isSchoolPath(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 240 &&
    /^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*\/?)?$/.test(value)
}

const managedPrefixes = new Set([
  'carian', 'galeri', 'utama', 'takwim', 'hubungi', 'admin', 'staff', 'api', 'school-media',
])

export function managedSchoolPath(value: unknown): string | undefined {
  if (!isSchoolPath(value)) return
  const normalized = value === '/' ? value : value.replace(/\/$/u, '')
  if (managedPrefixes.has(normalized.split('/')[1])) return
  return normalized
}

export function schoolDraftPreviewPath(doc: Record<string, unknown>): string | undefined {
  if (doc.kind === 'home') return '/'
  const pathname = managedSchoolPath(doc.pathname)
  if (!pathname || pathname === '/') return
  if (doc.kind === 'profile' || doc.kind === 'event' || doc.kind === 'notice' || doc.kind === 'activity' ||
      doc.kind === 'page' || doc.archiveSourceId) return pathname
}

const validatePath: TextFieldValidation = (value) =>
  !value || isSchoolPath(value) ? true : 'Gunakan laluan laman web seperti /berita.'

const validateDay: TextFieldValidation = (value) =>
  !value || isCalendarDay(value) ? true : 'Gunakan tarikh yang sah dalam format YYYY-MM-DD.'

export function localized(name: string, label: string, long = false, required = false): Field {
  const translations = [
    { name: 'ms', label: 'Bahasa Melayu', required },
    { name: 'ta', label: 'Tamil' },
  ]
  return {
    type: 'group', name, label,
    fields: translations.map((translation) => long
      ? { ...translation, type: 'textarea', maxLength: 5000 }
      : { ...translation, type: 'text', maxLength: 240 }),
  }
}

export function pagePath(name: string, label: string): TextField {
  return { name, label, type: 'text', validate: validatePath, maxLength: 240 }
}

export function calendarDay(name: string, label: string): TextField {
  return { name, label, type: 'text', validate: validateDay, maxLength: 10 }
}
