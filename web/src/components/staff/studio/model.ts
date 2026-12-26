import type { DraftForm, Bilingual, Photo } from '../author/AuthorTypes'

export type Notice = { title: Bilingual; year: number; date: string; href: string }
export type CanvasDraft = DraftForm & {
  kind: string; path: string; publicPath?: string; notices: Notice[]; state: string
}
export type Row = { id: number; name: string; path: string; publicPath?: string; parent?: number; kind: string; state: string }
export type StudioProps = {
  initial: CanvasDraft; pages: Row[]; role: string; canCreate: boolean; label: string
  family: boolean; canSchedule: boolean
  history: { id: number; time: string; published: boolean }[]
}
export type Field = 'title' | 'section' | 'notice' | 'archive'
export type Point = { type: Field; index: number }
export type Lang = 'ms' | 'ta'
export function textAt(d: CanvasDraft, { type, index }: Point, lang: Lang) {
  if (type === 'archive') return d.archive[index]?.value ?? ''
  const pair = type === 'title' ? d.title : type === 'notice' ? d.notices[index]?.title : d.sections[index]?.text
  return pair?.[lang] || pair?.ms || ''
}

// Resolve against the current draft when the response arrives. Array indices and
// the photo list from the file picker's render may both be stale by then.
export function photoTarget(sections: DraftForm['sections'], key: string, photo: Photo) {
  const row = sections.find(section => section.key === key)
  if (!row) return 'removed'
  if (row.photos.some(entry => entry.id === photo.id)) return 'duplicate'
  if (row.photos.length >= 100) return 'full'
  return row
}
