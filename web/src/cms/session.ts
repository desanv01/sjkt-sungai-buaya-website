import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { getPayload } from 'payload'
import { isCmsConfigured } from '../cms-settings'
import { CONTENT, relationshipId, staffScope } from './access'
import { managedSchoolPath } from './fields'

export async function requireStaff() {
  if (!isCmsConfigured()) notFound()
  const { default: config } = await import('@payload-config')
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: await headers() })
  const staff = staffScope(user)
  if (!user || !staff) redirect('/admin/login')
  return { payload, user, staff }
}

export async function requireSchoolDraft(rawId: string) {
  const session = await requireStaff()
  const id = relationshipId(rawId)
  if (id === undefined) notFound()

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
  const pathname = draft.kind === 'home' ? '/' : managedSchoolPath(draft.pathname)
  if (!pathname || (draft.kind !== 'home' && draft.kind !== 'event' && pathname !== '/kalendar' && !draft.archiveSourceId)) notFound()
  return { ...session, draft, pathname }
}
