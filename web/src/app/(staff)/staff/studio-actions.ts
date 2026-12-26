'use server'

import { APIError, createLocalReq } from 'payload'
import { requireStaff } from '@/cms/session'
import { MissingDestination } from '@/cms/release-links'
import { relationshipId } from '@/cms/access'
import { createTeacherDraft, saveTeacherDraft } from '@/cms/author-draft'
import { readWorkflowRecord, runEditorialWorkflow } from '@/cms/workflow'

function failure(error: unknown) {
  if (error instanceof MissingDestination) return { error: error.message }
  if (error instanceof APIError) {
    if (error.status === 409 || error.status === 423) return { error: 'Versi telah berubah. Salin perubahan anda atau buka versi terkini dalam tab baharu.', conflict: true }
    if (error.status === 403 || error.status === 404) return { error: 'Akses tidak dibenarkan.' }
    if (error.status === 400) return { error: 'Semak tajuk, tarikh, teks dan gambar setiap bahagian.' }
  }
  return { error: 'Tidak dapat menyimpan perubahan. Sila cuba lagi.' }
}

export async function studioCommand(raw: number, intent: string, input: unknown) {
  const id = relationshipId(raw)
  const { payload, user } = await requireStaff(id ? '/staff?id=' + id : '/staff')
  const req = await createLocalReq({ user }, payload)
  if (!id) return { error: 'Halaman tidak sah.' }
  try {
    if (intent === 'create') {
      const doc = await createTeacherDraft(req, input)
      return { created: Number(doc.id) }
    }
    if (!['save', 'request-review', 'publish', 'unpublish', 'restore'].includes(intent)) return { error: 'Tindakan tidak sah.' }
    const result = intent === 'save' ? await saveTeacherDraft(req, id, input)
      : await runEditorialWorkflow(req, id, { ...input as object, action: intent })
    const latest = await readWorkflowRecord(req, id)
    if (latest.revisionId !== result.revisionId) return failure(new APIError('Conflict', 409))
    return { revision: Number(result.revisionId), ids: latest.doc.sections?.map(row => row.id) ?? [] }
  } catch (err) { return failure(err) }
}
