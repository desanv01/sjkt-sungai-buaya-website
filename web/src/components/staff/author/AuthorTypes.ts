import type {SectionDesign} from '@/domain/page-design'
export type Bilingual = { ms: string; ta: string; en?:string }
export type Photo = { id: number; alt: string; src?: string; file?: File }
export type DraftSection = { design?:SectionDesign; layout?: string; destination?: string; id?: string; key: string; text: Bilingual; photos: Photo[] }
export type ArchiveRow = { key?:string; label: string; value: string }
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
