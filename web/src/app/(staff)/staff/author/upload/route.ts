import { relationshipId } from '@/cms/access'
import { requireStaff } from '@/cms/session'
import { findUploadRecord, maxUploadBytes, storeStaffUpload, uploadError, uploadHeaders } from '@/cms/staff-upload'
import { canPerformEditorialAction } from '@/domain/publication'
import { requireCmsSettings } from '@/cms-settings'

export async function POST(request: Request) {
  const { payload, staff, user } = await requireStaff()
  if (request.headers.get('origin') !== requireCmsSettings().origin ||
      !canPerformEditorialAction(staff, 'upload-private')) return uploadError('Muat naik ini tidak dibenarkan.', 403)
  if (process.env.VERCEL === '1' || process.env.SCHOOL_DIRECT_UPLOADS === 'true') {
    return uploadError('Gunakan alat muat naik media persendirian.', 415)
  }

  const length = Number(request.headers.get('content-length'))
  if (!length || length > maxUploadBytes + 32 * 1024) return uploadError('Pilih fail yang tidak melebihi 10 MB.', 413)
  const form = await request.formData().catch(() => undefined)
  const id = relationshipId(form?.get('record'))
  const alt = form?.get('alt')
  const document = form?.get('document')
  const kind = document != null ? 'document' : 'photo'
  const file = document ?? form?.get('photo')
  if (document != null && form?.has('photo')) return uploadError('Pilih satu fail sahaja.', 400)
  if (id === undefined || typeof alt !== 'string' || !alt.trim() || alt.length > 300) {
    return uploadError(kind === 'document' ? 'Masukkan tajuk dokumen.' : 'Masukkan teks alternatif untuk gambar.', 400)
  }
  if (!(file instanceof File) || !file.size || file.size > maxUploadBytes) {
    return uploadError('Pilih fail yang tidak melebihi 10 MB.', 400)
  }
  if (!await findUploadRecord(payload, user, id)) return uploadError('Kandungan tidak tersedia.', 404)
  const result = await storeStaffUpload(payload, user, id, alt, kind, Buffer.from(await file.arrayBuffer()))
  return result instanceof Response ? result : Response.json(result, { headers: uploadHeaders })
}
