'use server'

import { notFound, redirect } from 'next/navigation'
import { APIError } from 'payload'
import { relationshipId } from '@/cms/access'
import { SCHEDULES } from '@/cms/scheduling/collection'
import { changeSchedule } from '@/cms/scheduling/service'
import { requireStaff } from '@/cms/session'

export async function submitSchedule(rawId: number, form: FormData) {
  const id = relationshipId(rawId)
  if (id === undefined) notFound()
  const { payload, user } = await requireStaff('/staff/schedule/' + id)
  if (!payload.collections[SCHEDULES]) notFound()
  let result = 'saved'
  try {
    await changeSchedule(payload, user, id, {
      action: String(form.get('action')),
      expectedRevision: form.get('expectedRevision'),
      expectedSchedule: form.get('expectedSchedule'),
      dueAt: form.get('dueAt') ?? undefined,
      expiresAt: form.get('expiresAt') ?? undefined,
    })
  } catch (error) {
    if (!(error instanceof APIError)) throw error
    if (error.status === 403 || error.status === 404) notFound()
    if (error.status === 409) result = 'conflict'
    else if (error.status === 400) result = 'invalid'
    else throw error
  }
  redirect('/staff/schedule/' + id + '?result=' + result)
}
