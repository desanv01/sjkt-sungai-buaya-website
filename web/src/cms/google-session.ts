import type { AuthStrategy, Payload } from 'payload'
import { STAFF, staffScope } from './access'
import { hashToken, randomToken, validToken } from './google-oidc'

const prefix = process.env.SCHOOL_V3_FAMILY === 'true' ? '__Host-vasu-v3-staff-' : '__Host-vasu-staff-'
export const staffGoogleCookie = prefix + 'session'
export const staffGoogleBrowser = prefix + 'browser'
export const staffGoogleConfirm = prefix + 'confirm'
export const staffCookieOptions = { httpOnly: true, sameSite: 'lax', secure: true, path: '/' } as const
export const staffSessionLifetime = 4 * 60 * 60

export function identityDb(payload: Payload) {
  return payload.db.pool
}

export function cookieToken(headers: Headers, name: string) {
  const candidates = headers.get('cookie')?.split(';').map((part) => part.trim())
    .filter((part) => part.startsWith(name + '=')) ?? []
  const value = candidates.length === 1 ? candidates[0].slice(name.length + 1) : undefined
  return validToken(value) ? value : null
}

// Background session checks must never keep an idle Google login alive.
export async function readGoogleSession(payload: Payload, headers: Headers, touch: boolean) {
  const token = cookieToken(headers, staffGoogleCookie)
  if (!token) return { user: null }
  const db = identityDb(payload)
  const hash = hashToken(token)
  const { rows: [session] } = await db.query<{ staff_id: number; expires: Date }>(
    `SELECT staff_id, LEAST(created_at + interval '4 hours', touched_at + interval '30 minutes') AS expires
     FROM school_google_staff_session
     WHERE token_hash = $1 AND created_at > now() - interval '4 hours'
       AND touched_at > now() - interval '30 minutes'`, [hash],
  )
  if (!session) return { user: null }
  const { docs: [staff] } = await payload.find({
    collection: STAFF, overrideAccess: true, depth: 0, limit: 1, showHiddenFields: false,
    where: { and: [{ id: { equals: session.staff_id } }, { active: { equals: true } }] },
  })
  const user = staff && { ...staff, collection: STAFF, _strategy: 'school-google-session' }
  if (!user || !staffScope(user)) return { user: null }
  if (touch) await db.query(
    `UPDATE school_google_staff_session SET touched_at = now()
     WHERE token_hash = $1 AND touched_at <= now() - interval '5 minutes'`, [hash],
  )
  return { user, expiresAt: session.expires?.getTime() }
}

export const googleStaffStrategy: AuthStrategy = {
  name: 'school-google-session',
  authenticate: async ({ headers, payload }) => {
    const { user } = await readGoogleSession(payload, headers, true)
    return { user }
  },
}

export async function revokeGoogleSession(payload: Payload, headers: Headers) {
  const token = cookieToken(headers, staffGoogleCookie)
  if (token) await identityDb(payload).query('DELETE FROM school_google_staff_session WHERE token_hash = $1', [hashToken(token)])
}

export function newSessionCredentials() {
  const value = randomToken()
  return { value, hash: hashToken(value) }
}
