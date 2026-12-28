import { requireStaff } from '@/cms/session'
import { requireCmsSettings } from '@/cms-settings'
import { canPerformEditorialAction } from '@/domain/publication'
import { findUploadRecord, storeStaffUpload, uploadError, uploadHeaders } from '@/cms/staff-upload'
import { completePendingUpload, inspectPendingUpload, pendingStorageEnabled, readPendingBytes, readUploadJson, rejectPendingUpload } from '@/cms/pending-upload'

export async function POST(request: Request) {
  const session = await requireStaff()
  const { payload, staff, user } = session
  if (request.headers.get('origin') !== requireCmsSettings().origin ||
      !canPerformEditorialAction(staff, 'upload-private')) {
    return uploadError('Muat naik ini tidak dibenarkan.', 403)
  }
  if (!pendingStorageEnabled()) return uploadError('Muat naik belum dikonfigurasi.', 503)
  const input = await readUploadJson(request)
  const id = input?.id
  if (typeof id !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u.test(id)) {
    return uploadError('Muat naik tidak tersedia.', 404)
  }
  try {
    const pending = await inspectPendingUpload(payload, staff.id, id)
    if (!pending || !await findUploadRecord(payload, user, pending.record_id)) {
      return uploadError('Muat naik tidak tersedia.', 404)
    }
    if (pending.media_id !== null) return Response.json({ id: pending.media_id, alt: pending.alt }, { headers: uploadHeaders })
    const result = await readPendingBytes(pending)
    if (result === 'missing') return uploadError('Fail belum diterima. Cuba lagi.', 409)
    if (result === 'invalid') {
      await rejectPendingUpload(payload, id)
      return uploadError('Fail yang diterima tidak sepadan dengan fail yang dipilih.', 400)
    }
    const stored = await storeStaffUpload(payload, user, pending.record_id, pending.alt, pending.kind, result)
    if (stored instanceof Response) {
      if (stored.status === 400) await rejectPendingUpload(payload, id)
      return stored
    }
    await completePendingUpload(payload, id, Number(stored.id))
    return Response.json(stored, { headers: uploadHeaders })
  } catch {
    return uploadError('Muat naik gagal. Fail masih dipilih. Cuba lagi.', 503)
  }
}
