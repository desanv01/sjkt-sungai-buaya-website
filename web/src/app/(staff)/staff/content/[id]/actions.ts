'use server'

import { notFound } from 'next/navigation'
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
    const input = Object.fromEntries(form)
    if ((input.action === 'save' || input.action === 'request-review') &&
        ['name', 'titleMs', 'titleTa', 'titleEn'].some(key => !form.has(key))) throw new APIError('Incomplete title form.', 400)
    const saved=await runEditorialWorkflow(req, id, input)
    return {revision:Number(saved.revisionId)}
  } catch (error) {
    if (!(error instanceof APIError)) throw error
    if (error.status === 403 || error.status === 404) notFound()
    if (error.status === 409) result = 'conflict'
    else if (error.status === 400) result = 'invalid'
    else if (error.status === 423) result = 'locked'
    else throw error
  }
  return {error:result}
}
