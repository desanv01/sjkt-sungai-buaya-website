import { cache } from 'react'
import { isStaffGoogleEnabled } from './google-auth-config'
import { cookieToken, readGoogleSession, staffGoogleCookie } from './google-session'
import { hashToken } from './google-oidc'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { getPayload, type TypedUser } from 'payload'
import { isCmsConfigured } from '../cms-settings'
import { CONTENT, relationshipId, staffScope } from './access'
import { schoolDraftPreviewPath } from './fields'
import { staffSignInPath } from './staff-routing'

// An opaque continuity check for the view. Never send the underlying
// session identifier, cookie, account details or permissions to the client.
export function staffSessionKey(user: unknown, requestHeaders: Headers) {
  const staff = staffScope(user)
  const sid = isStaffGoogleEnabled() ? cookieToken(requestHeaders, staffGoogleCookie) :
    (user as { _sid?: string } | null)?._sid
  if (!staff || !sid) return null
  return hashToken(JSON.stringify(['staff-view', sid, staff.id, staff.role,
    staff.mayCreateDrafts, [...staff.assignedRecordIds].sort()]))
}

async function staffSession(requestHeaders: Headers, probe: boolean) {
  if (!isCmsConfigured()) return null
  const { default: config } = await import('@payload-config')
  const payload = await getPayload({ config })
  const result = probe && isStaffGoogleEnabled()
    ? await readGoogleSession(payload, requestHeaders, false)
    : await payload.auth({ headers: requestHeaders })
  const user: TypedUser | null = result.user
  const staff = staffScope(user)
  if (!user || !staff) return null
  const local = user as { _sid?: string; sessions?: {id: string; expiresAt: string}[] }
  const expires = local.sessions?.find(entry => entry.id === local._sid)?.expiresAt
  const expiresAt = 'expiresAt' in result ? result.expiresAt : expires ? Date.parse(expires) : undefined
  return { payload, user, staff, expiresAt, key: staffSessionKey(user, requestHeaders) }
}

const currentStaff = cache(async () => staffSession(await headers(), false))

export async function staffView() {
  return (await currentStaff())?.key ?? null
}

export async function checkStaffView(requestHeaders: Headers) {
  const session = await staffSession(requestHeaders, true)
  if (!session?.key) return null
  return { key: session.key, expiresAt: session.expiresAt }
}

export async function requireStaff(next?: string) {
  if (!isCmsConfigured()) notFound()
  const session = await currentStaff()
  if (!session) redirect(staffSignInPath(next))
  const { payload, user, staff } = session
  return { payload, user, staff }
}

export async function requireSchoolDraft(rawId: string, language?: 'ms' | 'ta' | 'en') {
  const id = relationshipId(rawId)
  const session = await requireStaff(id ? '/staff/preview/' + id + (language ? '?lang=' + language : '') : undefined)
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
