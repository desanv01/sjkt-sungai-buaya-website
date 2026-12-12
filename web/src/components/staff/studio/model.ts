import type { DraftForm, Bilingual } from '../author/AuthorTypes'

export type Notice = { title: Bilingual; year: number; date: string; href: string }
export type CanvasDraft = DraftForm & {
  kind: string; path: string; notices: Notice[]; state: string
}
export type Row = { id: number; name: string; path: string; parent?: number; kind: string; state: string }
export type StudioProps = {
  initial: CanvasDraft; pages: Row[]; role: string; canCreate: boolean; label: string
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
