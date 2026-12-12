import { createHash } from 'node:crypto'
import { APIError, createLocalReq } from 'payload'
import sharp from 'sharp'
import { CONTENT, MEDIA, relationshipId } from '@/cms/access'
import { isPdfDocument } from '@/cms/private-document'
import { canPerformEditorialAction } from '@/domain/publication'
import { requireStaff } from '@/cms/session'
import { requireCmsSettings } from '@/cms-settings'
import { lockEditorialRecord } from '@/cms/workflow'

const maxBytes = 10 * 1024 * 1024
const formats = new Set(['jpeg', 'png', 'webp'])
const headers = { 'Cache-Control': 'private, no-store' }
const error = (message: string, status: number) => Response.json({ message }, { status, headers })

export async function POST(request: Request) {
  const { payload, staff, user } = await requireStaff()
  if (request.headers.get('origin') !== requireCmsSettings().origin ||
      !canPerformEditorialAction(staff, 'upload-private')) return error('Muat naik ini tidak dibenarkan.', 403)

  const length = Number(request.headers.get('content-length'))
  if (!length || length > maxBytes + 32 * 1024) return error('Pilih fail yang tidak melebihi 10 MB.', 413)
  const form = await request.formData().catch(() => undefined)
  const id = relationshipId(form?.get('record'))
  const alt = form?.get('alt')
  const document = form?.get('document')
  const isDocument = document != null
  const file = document ?? form?.get('photo')
  if (isDocument && form?.has('photo')) return error('Pilih satu fail sahaja.', 400)
  if (id === undefined || typeof alt !== 'string' || !alt.trim() || alt.length > 300) {
    return error(isDocument ? 'Masukkan tajuk dokumen.' : 'Masukkan teks alternatif untuk gambar.', 400)
  }
  if (!(file instanceof File) || !file.size || file.size > maxBytes) {
    return error('Pilih fail yang tidak melebihi 10 MB.', 400)
  }
  const req = await createLocalReq({ user }, payload)
  const scope = { id: { equals: id } }
  const { docs } = await payload.find({ collection: CONTENT, draft: true, limit: 1, depth: 0,
    where: scope, req, overrideAccess: false, select: { id: true },
  })
  if (!docs.length) return error('Kandungan tidak tersedia.', 404)

  let data: Buffer
  try {
    data = Buffer.from(await file.arrayBuffer())
    if (isDocument) {
      if (!isPdfDocument(data)) return error('Dokumen tidak dapat dibaca. Pilih fail PDF yang sah.', 400)
    } else {
      const image = sharp(data, { limitInputPixels: 32_000_000 })
      const { format, pages } = await image.metadata()
      if (!format || !formats.has(format) || (pages ?? 1) > 1) throw new Error('Unsupported format')
      data = await image.rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 83 }).toBuffer()
    }
  } catch {
    return error(isDocument ? 'Dokumen tidak dapat dibaca. Pilih fail PDF yang sah.' :
      'Gambar tidak dapat dibaca. Pilih fail JPEG, PNG atau WebP yang sah.', 400)
  }

  const altText = alt.trim()
  const hash = createHash('sha256').update(JSON.stringify([id, altText])).update(data).digest('hex')
  const name = isDocument ? `staff-document-${hash}.pdf` : `author-photo-${hash}.webp`
  const mimetype = isDocument ? 'application/pdf' : 'image/webp'
  const db = payload.db
  try {
    const transaction = await db.beginTransaction()
    if (transaction == null) return error('Muat naik gagal. Fail masih dipilih. Cuba lagi.', 503)
    req.transactionID = transaction
    await lockEditorialRecord(req, id)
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
    return Response.json({ id: media.id, alt: media.alt }, { headers })
  } catch (failure) {
    if (req.transactionID != null) await db.rollbackTransaction(req.transactionID).catch(() => {})
    if (failure instanceof APIError && (failure.status === 403 || failure.status === 404)) {
      return error('Muat naik ini tidak dibenarkan.', 403)
    }
    return error('Muat naik gagal. Fail masih dipilih. Cuba lagi.', 503)
  }
}
