'use server'

import { revalidatePath } from 'next/cache'
import { APIError, createLocalReq } from 'payload'
import { relationshipId } from '@/cms/access'
import { createTeacherDraft, saveTeacherDraft } from '@/cms/author-draft'
import { requireStaff } from '@/cms/session'

function authorError(error: unknown) {
  if (error instanceof APIError) {
    if (error.status === 409) return 'Draf telah diubah dalam sesi lain. Teks anda masih di sini. Buka versi tersimpan dalam tab baharu untuk membandingkannya.'
    if (error.status === 423) return 'Kandungan sedang disunting oleh guru lain. Cuba lagi selepas mereka menutup penyunting.'
    if (error.status === 403 || error.status === 404) return 'Kandungan ini tidak tersedia untuk anda.'
    if (error.status === 400 && error.message !== 'Validation failed') return error.message
  }
  return 'Draf tidak dapat disimpan. Semak maklumat dan cuba lagi.'
}

export async function createAuthorDraft(input: unknown) {
  const { payload, user } = await requireStaff()
  const req = await createLocalReq({ user }, payload)
  let id: number | string
  try {
    const draft = await createTeacherDraft(req, input)
    id = draft.id
  } catch (error) {
    return {error: authorError(error)} as const
  }
  return { id: Number(id) } as const
}

export async function saveAuthorDraft(rawId: number, input: unknown) {
  const { payload, user } = await requireStaff()
  const id = relationshipId(rawId)
  if (id === undefined) return {error:'Kandungan ini tidak tersedia untuk anda.'} as const
  const req = await createLocalReq({ user }, payload)
  let revision: number | string
  try {
    const saved = await saveTeacherDraft(req, id, input)
    revision = saved.revisionId
  } catch (error) {
    return {error: authorError(error)} as const
  }
  revalidatePath('/staff/author')
  return { revision: Number(revision) } as const
}
