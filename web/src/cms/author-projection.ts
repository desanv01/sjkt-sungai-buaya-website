import { replacements, sectionDesign, type PageDesign, type SectionDesign } from '../domain/page-design'
import { layoutFor, safeDestination, type Layout } from '../domain/section-style'
import type { Payload, PayloadRequest } from 'payload'
import type { Localized, PublicImage } from '../domain/public'
import { MEDIA, relationshipId } from './access'
import { privateImage, publishedHomeImage } from './home-preview'

export type AuthorBlock = { editorKey?: string; design?: SectionDesign; layout?: Layout; destination?: string; text: Localized; photos: PublicImage[] }
type AuthoredRecord = { pageDesign?: unknown; id?: unknown; sections?: unknown }
type AuthoredRow = { id?:string; design?:SectionDesign; layout?: string; destination?: string; text?: { ms?: unknown; ta?: unknown }; photos?: unknown }

function rows(record: AuthoredRecord): AuthoredRow[] {
  return Array.isArray(record.sections) ? record.sections.filter((row) => row && typeof row === 'object') : []
}

export async function authorBlockProjection(
  payload: Payload, records: AuthoredRecord[], mode: 'draft' | 'published', req?: PayloadRequest,
) {
  const ids = [...new Set(records.flatMap((record) => [...replacements(record.pageDesign as PageDesign|undefined), ...rows(record).flatMap(({ photos }) =>
    Array.isArray(photos) ? photos.map(relationshipId).filter((id) => id !== undefined) : [],
  )]))]
  const { docs } = ids.length ? await payload.find({
    collection: MEDIA, depth: 0, pagination: false, req, overrideAccess: mode === 'published',
    where: { id: { in: ids } },
    select: { alt: true, record: true, filename: true, mimeType: true, width: true, height: true, url: true },
  }) : { docs: [] }
  const images = new Map(docs.map((photo) => [Number(photo.id), photo]))

  function pictures(record: AuthoredRecord) {
    const result = new Map<number,PublicImage>()
    for (const id of replacements(record.pageDesign as PageDesign|undefined)) {
      const image = images.get(id)
      if (!image || relationshipId(image.record) !== relationshipId(record.id)) continue
      const projected = (mode==='published'?publishedHomeImage:privateImage)(image,payload.config.serverURL)
      if(projected)result.set(id,projected)
    }
    return result
  }
  const blocks = (record: AuthoredRecord): AuthorBlock[] => rows(record).flatMap(({ id: key, design, text, photos, layout, destination }) => {
    if (typeof text?.ms !== 'string' || !text.ms.trim()) return []
    return [{
      ...(mode==='draft'?{editorKey:key}:{}),
      design: sectionDesign(design),
      layout: layoutFor(layout), destination: safeDestination(destination),
      text: { ms: text.ms, en:design?.en, ta: typeof text.ta === 'string' && text.ta.trim() ? text.ta : undefined },
      photos: (Array.isArray(photos) ? photos : []).flatMap((value: unknown) => {
        const id = relationshipId(value)
        const image = id === undefined ? undefined : images.get(id)
        if (!image || relationshipId(image.record) !== relationshipId(record.id)) return []
        if (mode === 'published') {
          const projected = publishedHomeImage(image, payload.config.serverURL)
          return projected ? [projected] : []
        }
        const projected = privateImage(image, payload.config.serverURL)
        return projected ? [projected] : []
      }),
    }]
  })
  return Object.assign(blocks, {pictures})
}
