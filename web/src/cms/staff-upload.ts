import { createHash } from 'node:crypto'
import { APIError, createLocalReq, type Payload, type TypedUser } from 'payload'
import sharp from 'sharp'
import { CONTENT, MEDIA } from './access'
import { isPdfDocument } from './private-document'
import { lockEditorialRecord } from './workflow'

export const maxUploadBytes = 10 * 1024 * 1024
export const uploadHeaders = { 'Cache-Control': 'private, no-store' }
export const uploadError = (message: string, status: number) => Response.json({ message }, { status, headers: uploadHeaders })
export type UploadKind = 'photo' | 'document'

const formats = new Set(['jpeg', 'png', 'webp'])

export async function findUploadRecord(payload: Payload, user: TypedUser, id: number) {
  const { docs } = await payload.find({
    collection: CONTENT, draft: true, limit: 1, depth: 0, where: { id: { equals: id } },
    user, overrideAccess: false, select: { id: true },
  })
  return docs[0]
}

export async function storeStaffUpload(payload: Payload, user: TypedUser, id: number, alt: string, kind: UploadKind, bytes: Buffer) {
  const isDocument = kind === 'document'
  let data = bytes
  try {
    if (isDocument) {
      if (!isPdfDocument(data)) throw new Error('Invalid PDF')
    } else {
      const image = sharp(data, { limitInputPixels: 32_000_000 })
      const { format, pages } = await image.metadata()
      if (!format || !formats.has(format) || (pages ?? 1) > 1) throw new Error('Unsupported format')
      data = await image.rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 83 }).toBuffer()
    }
  } catch {
    return uploadError(isDocument ? 'Dokumen tidak dapat dibaca. Pilih fail PDF yang sah.' :
      'Gambar tidak dapat dibaca. Pilih fail JPEG, PNG atau WebP yang sah.', 400)
  }

  const altText = alt.trim()
  const hash = createHash('sha256').update(JSON.stringify([id, altText])).update(data).digest('hex')
  const name = isDocument ? `staff-document-${hash}.pdf` : `author-photo-${hash}.webp`
  const mimetype = isDocument ? 'application/pdf' : 'image/webp'
  const db = payload.db
  const req = await createLocalReq({ user }, payload)
  try {
    const transaction = await db.beginTransaction()
    if (transaction == null) return uploadError('Muat naik gagal. Fail masih dipilih. Cuba lagi.', 503)
    req.transactionID = transaction
    await lockEditorialRecord(req, id)
    const { docs: [record] } = await payload.find({
      collection: CONTENT, draft: true, limit: 1, depth: 0, where: { id: { equals: id } },
      req, overrideAccess: false, select: { id: true },
    })
    if (!record) throw new APIError('Content unavailable', 404)
    const { docs: [existing] } = await payload.find({
      collection: MEDIA, req, overrideAccess: false, depth: 0, limit: 1,
      where: { and: [{ record: { equals: id } }, { filename: { equals: name } }] },
    })
    if (isDocument) req.context.schoolPrivateDocument = name
    else req.context.schoolAuthorPhoto = name
    const media = existing ?? await payload.create({
      collection: MEDIA, req, overrideAccess: false, depth: 0,
      data: { record: id, alt: altText },
      file: { name, data, size: data.length, mimetype },
    })
    await db.commitTransaction(transaction)
    return { id: media.id, alt: media.alt }
  } catch (failure) {
    if (req.transactionID != null) await db.rollbackTransaction(req.transactionID).catch(() => {})
    if (failure instanceof APIError && (failure.status === 403 || failure.status === 404)) {
      return uploadError('Muat naik ini tidak dibenarkan.', 403)
    }
    return uploadError('Muat naik gagal. Fail masih dipilih. Cuba lagi.', 503)
  }
}
