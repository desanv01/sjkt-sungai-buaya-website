import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { getPayload } from 'payload'
import { isCmsConfigured } from '../cms-settings'
import { CONTENT, relationshipId, staffScope } from './access'
import { schoolDraftPreviewPath } from './fields'
import { staffSignInPath } from './staff-routing'

export async function requireStaff(next?: string) {
  if (!isCmsConfigured()) notFound()
  const { default: config } = await import('@payload-config')
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: await headers() })
  const staff = staffScope(user)
  if (!user || !staff) redirect(staffSignInPath(next))
  return { payload, user, staff }
}

export async function requireSchoolDraft(rawId: string) {
  const id = relationshipId(rawId)
  const session = await requireStaff(id ? '/staff/preview/' + id : undefined)
  if (id === undefined || (session.staff.role !== 'owner' && !session.staff.assignedRecordIds.has(String(id)))) notFound()

  const { docs } = await session.payload.find({
    collection: CONTENT,
    where: { id: { equals: id } },
    draft: true,
    limit: 1,
    depth: 0,
    user: session.user,
    overrideAccess: false,
  })
  const draft = docs[0]
  if (!draft) notFound()
  const pathname = schoolDraftPreviewPath(draft)
  if (!pathname) notFound()
  return { ...session, draft, pathname }
}
