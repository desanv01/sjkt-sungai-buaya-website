'use server'

import { notFound, redirect } from 'next/navigation'
import { APIError, createLocalReq } from 'payload'
import { relationshipId } from '@/cms/access'
import { requireStaff } from '@/cms/session'
import { runEditorialWorkflow } from '@/cms/workflow'

export async function submitEditorialAction(rawId: number, form: FormData) {
  const id = relationshipId(rawId)
  if (id === undefined) notFound()

  const { payload, user } = await requireStaff('/staff/content/' + id)
  const req = await createLocalReq({ user }, payload)
  let result = 'saved'
  try {
    await runEditorialWorkflow(req, id, Object.fromEntries(form))
  } catch (error) {
    if (!(error instanceof APIError)) throw error
    if (error.status === 403 || error.status === 404) notFound()
    if (error.status === 409) result = 'conflict'
    else if (error.status === 400) result = 'invalid'
    else if (error.status === 423) result = 'locked'
    else throw error
  }
  redirect(`/staff/content/${id}?result=${result}`)
}
