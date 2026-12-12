import { relationshipId } from '@/cms/access'
import { requireStaff } from '@/cms/session'
import { requireCmsSettings } from '@/cms-settings'
import { canPerformEditorialAction } from '@/domain/publication'
import { findUploadRecord, maxUploadBytes, uploadError, uploadHeaders } from '@/cms/staff-upload'
import { preparePendingUpload, pendingStorageEnabled, readUploadJson } from '@/cms/pending-upload'

export async function POST(request: Request) {
  const session = await requireStaff()
  if (request.headers.get('origin') !== requireCmsSettings().origin ||
      !canPerformEditorialAction(session.staff, 'upload-private')) {
    return uploadError('Muat naik ini tidak dibenarkan.', 403)
  }
  const input = await readUploadJson(request)
  const id = relationshipId(input?.record)
  const kind = input?.kind
  const alt = input?.alt
  const bytes = input?.bytes
  const checksum = input?.checksum
  if (id === undefined || (kind !== 'photo' && kind !== 'document') ||
      typeof alt !== 'string' || !alt.trim() || alt.length > 300 ||
      typeof checksum !== 'string' || !/^[a-f0-9]{64}$/u.test(checksum)) {
    return uploadError('Semak maklumat fail yang dipilih.', 400)
  }
  if (typeof bytes !== 'number' || !Number.isInteger(bytes) || bytes < 1 || bytes > maxUploadBytes) {
    return uploadError('Pilih fail yang tidak melebihi 10 MB.', 413)
  }
  if (!await findUploadRecord(session.payload, session.user, id)) {
    return uploadError('Kandungan tidak tersedia.', 404)
  }
  if (!pendingStorageEnabled()) {
    if (process.env.VERCEL === '1') return uploadError('Muat naik belum dikonfigurasi.', 503)
    return Response.json({ mode: 'multipart' }, { headers: uploadHeaders })
  }
  try {
    const upload = await preparePendingUpload(session.payload, session.staff.id, { record: id, kind, alt: alt.trim(), bytes, checksum })
    if (!upload) return uploadError('Terlalu banyak muat naik. Cuba lagi dalam beberapa minit.', 429)
    return Response.json(upload, { headers: uploadHeaders })
  } catch {
    return uploadError('Muat naik gagal. Fail masih dipilih. Cuba lagi.', 503)
  }
}
