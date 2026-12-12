import { relationshipId } from './access'

export function authorPhotoName(value: unknown): value is string {
  return typeof value === 'string' && /^author-photo-[a-f0-9]{64}\.webp$/u.test(value)
}

export const schoolImageTypes = ['image/jpeg', 'image/png', 'image/webp']

export function hasSectionPhoto(record: { sections?: unknown }, id: number) {
  return Array.isArray(record.sections) && record.sections.some((section) =>
    typeof section?.text?.ms === 'string' && section.text.ms.trim() &&
    Array.isArray(section.photos) && section.photos.some((media: unknown) => relationshipId(media) === id),
  )
}
