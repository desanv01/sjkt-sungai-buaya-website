import { sql } from '@payloadcms/db-postgres'
import { APIError, type PayloadRequest } from 'payload'
import type { Pool } from 'pg'
import { filePrefix } from '../domain/family'
import { replacements, type PageDesign } from '../domain/page-design'
import { relationshipId } from './access'
import { homeMediaIds } from './home-preview'
import { editorialTransaction } from './workflow'

// Shared by the Content Desk and page publisher. Only an explicit later
// decision can clear a hold, even when the post itself has been deleted.
export const photoDecisions = `
    decisions AS (
      SELECT photo->>'src' AS src, e.revision, bool_or(photo->>'consent'='pending') AS pending
      FROM school_home_editions e
      CROSS JOIN LATERAL jsonb_array_elements(e.document->'stories') story
      CROSS JOIN LATERAL jsonb_array_elements(story->'photos') photo
      WHERE e.record_id= (SELECT id FROM home_record) AND photo->>'consent' IN ('approved','pending')
      GROUP BY photo->>'src',e.revision
      UNION ALL
      SELECT document->>'approvedPhoto', revision, false FROM school_home_editions
      WHERE record_id= (SELECT id FROM home_record) AND document ? 'approvedPhoto'
    ), latest AS (
      SELECT DISTINCT ON (src) src,pending FROM decisions ORDER BY src,revision DESC
    )`
const heldMedia = `
    SELECT f.media_id FROM latest
    JOIN school_home_files f ON f.record_id=(SELECT id FROM home_record)
      AND NOT f.is_pdf AND (SELECT prefix FROM home_record) || f.file_key::text || '.webp'=latest.src
    WHERE latest.pending`

export async function heldHomeMedia(db: Pool, record: number) {
  const { rows } = await db.query<{media_id:number}>(`
    WITH home_record AS (SELECT $1::integer AS id, $2::text AS prefix), ${photoDecisions} ${heldMedia}`,
  [record,filePrefix])
  return new Set(rows.map(row=>row.media_id))
}

export class PendingHomePhoto extends APIError {
  constructor() {
    super('Kebenaran gambar belum disahkan. Semak gambar di meja kandungan sebelum menerbitkan.', 400)
  }
}

export async function assertHomePhotoConsent(req: PayloadRequest, doc: Record<string,unknown>) {
  if (doc.kind !== 'home' || process.env.SCHOOL_V3_FAMILY !== 'true') return
  const ids = new Set(homeMediaIds(doc))
  for (const section of Array.isArray(doc.sections) ? doc.sections : []) {
    for (const photo of Array.isArray(section?.photos) ? section.photos : []) {
      const id = relationshipId(photo)
      if (id !== undefined) ids.add(id)
    }
  }
  for (const id of replacements(doc.pageDesign as PageDesign|undefined)) ids.add(id)
  if (!ids.size) return
  const record = relationshipId(doc.id)
  if (!record) throw new PendingHomePhoto()
  // Always lock page → board → release, including the schedule worker.
  // Read the latest decision after acquiring the lock and hold it until commit.
  const tx = await editorialTransaction(req)
  await tx.execute(sql`SELECT pg_advisory_xact_lock(14819159, ${record}::integer)`)
  const { rows } = await tx.execute(sql`
    WITH home_record AS (SELECT ${record}::integer AS id, ${filePrefix}::text AS prefix),
    ${sql.raw(photoDecisions)} ${sql.raw(heldMedia)}`) as { rows:{media_id:number}[] }
  if (rows.some(row=>ids.has(row.media_id))) throw new PendingHomePhoto()
}
