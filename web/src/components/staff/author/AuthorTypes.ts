export type Bilingual = { ms: string; ta: string }
export type Photo = { id: number; alt: string }
export type DraftSection = { layout?: string; destination?: string; id?: string; key: string; text: Bilingual; photos: Photo[] }
export type ArchiveRow = { label: string; value: string }
export type DraftForm = {
  id: number
  revision: number
  name: string
  date: string
  title: Bilingual
  sections: DraftSection[]
  archive: ArchiveRow[]
  canUpload: boolean
  canPreview: boolean
}
