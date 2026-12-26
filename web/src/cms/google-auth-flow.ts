import { staffLoginDestination } from './staff-routing'
import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import { relationshipId, staffScope } from './access'
import { getStaffGoogleConfig, STAFF_GOOGLE_CALLBACK } from './google-auth-config'
import { exchangeGoogleCode, googleAuthorizationUrl, hashToken, randomToken, validToken } from './google-oidc'
import { cookieToken, identityDb, newSessionCredentials, staffCookieOptions, staffGoogleBrowser, staffGoogleConfirm, staffGoogleCookie, staffSessionLifetime } from './google-session'

export const privateAuthHeaders = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
}

export function sameOriginPost(request: Request, origin: string, method = 'POST') {
  const site = request.headers.get('sec-fetch-site')
  return request.method === method && request.headers.get('origin') === origin && (!site || site === 'same-origin')
}

function backToSignIn(origin: string) {
  return NextResponse.redirect(new URL('/staff/sign-in?error=google', origin), { status: 303, headers: privateAuthHeaders })
}

async function getIdentityPayload() {
  const { default: config } = await import('@payload-config')
  return getPayload({ config })
}

async function issueSession(db: Pick<ReturnType<typeof identityDb>, 'query'>, staffId: number, headers: Headers) {
  const session = newSessionCredentials()
  const previous = cookieToken(headers, staffGoogleCookie)
  const { rowCount } = await db.query(
    `WITH removed AS (DELETE FROM school_google_staff_session
       WHERE token_hash = $3 OR created_at <= now() - interval '4 hours'
         OR touched_at <= now() - interval '30 minutes')
     INSERT INTO school_google_staff_session (token_hash, staff_id)
     SELECT $1, id FROM school_staff WHERE id = $2 AND active`,
    [session.hash, staffId, previous ? hashToken(previous) : null],
  )
  if (!rowCount) throw new Error('The school session could not be issued.')
  return session.value
}

function signedIn(origin: string, token: string, destination?: unknown) {
  const result = NextResponse.redirect(new URL(staffLoginDestination(destination), origin), { status: 303, headers: privateAuthHeaders })
  result.cookies.set(staffGoogleCookie, token, { ...staffCookieOptions, maxAge: staffSessionLifetime })
  result.cookies.set(staffGoogleConfirm, '', { ...staffCookieOptions, maxAge: 0 })
  return result
}

export async function startGoogleSignIn(request: Request) {
  const config = getStaffGoogleConfig()
  if (!config || !sameOriginPost(request, config.origin)) return new Response(null, { status: 403, headers: privateAuthHeaders })
  const values = await request.formData().catch(() => null)
  const invite = values?.get('invite')
  const state = randomToken()
  const browser = randomToken()
  const nonce = randomToken()
  const verifier = randomToken()
  const payload = await getIdentityPayload()
  await identityDb(payload).query(
    `WITH expired AS (DELETE FROM school_google_auth_flow WHERE expires_at <= now())
     INSERT INTO school_google_auth_flow (state_hash, browser_hash, nonce, verifier, invite_hash, return_to, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, now() + interval '10 minutes')`,
    [hashToken(state), hashToken(browser), nonce, verifier, validToken(invite) ? hashToken(invite) : null,
      staffLoginDestination(values?.get('returnTo'))],
  )
  const response = NextResponse.redirect(googleAuthorizationUrl(config, state, nonce, verifier), { status: 303, headers: privateAuthHeaders })
  response.cookies.set(staffGoogleBrowser, browser, { ...staffCookieOptions, maxAge: 600 })
  return response
}

export async function finishGoogleSignIn(request: Request) {
  const config = getStaffGoogleConfig()
  if (!config) return new Response(null, { status: 404, headers: privateAuthHeaders })
  const incoming = new URL(request.url)
  const state = incoming.searchParams.get('state')
  const code = incoming.searchParams.get('code')
  const browser = cookieToken(request.headers, staffGoogleBrowser)
  const failure = backToSignIn(config.origin)
  failure.cookies.set(staffGoogleBrowser, '', { ...staffCookieOptions, maxAge: 0 })
  if (incoming.origin !== config.origin || incoming.pathname !== STAFF_GOOGLE_CALLBACK ||
      !validToken(state) || !browser || !code || code.length > 4096 ||
      incoming.searchParams.getAll('state').length !== 1 || incoming.searchParams.getAll('code').length !== 1) return failure

  try {
    const payload = await getIdentityPayload()
    const db = identityDb(payload)
    const { rows: [flow] } = await db.query<{ nonce: string; verifier: string; invite_hash: string | null; return_to: string }>(
      `DELETE FROM school_google_auth_flow WHERE state_hash = $1 AND browser_hash = $2
       AND expires_at > now() RETURNING nonce, verifier, invite_hash, return_to`, [hashToken(state), hashToken(browser)],
    )
    if (!flow) return failure
    const account = await exchangeGoogleCode(config, code, flow.nonce, flow.verifier)
    if (!account) return failure

    let response: NextResponse
    if (flow.invite_hash) {
      const confirmation = randomToken()
      const result = await db.query(
        `WITH expired AS (DELETE FROM school_google_pending_invite WHERE expires_at <= now())
         INSERT INTO school_google_pending_invite (browser_hash, token_hash, subject, email, expires_at)
         SELECT $1, token_hash, $2, $3, now() + interval '10 minutes'
         FROM school_google_staff_invite WHERE token_hash = $4 AND invited_email = $3 AND expires_at > now()`,
        [hashToken(confirmation), account.subject, account.email, flow.invite_hash],
      )
      if (!result.rowCount) return failure
      const accept = new URL('/api/staff/auth/google/accept', config.origin)
      accept.searchParams.set('next', staffLoginDestination(flow.return_to))
      response = NextResponse.redirect(accept, { status: 303, headers: privateAuthHeaders })
      response.cookies.set(staffGoogleConfirm, confirmation, { ...staffCookieOptions, maxAge: 600 })
    } else {
      const { rows: [staff] } = await db.query<{ id: number }>(
        `SELECT s.id FROM school_google_staff_identity i JOIN school_staff s ON s.id = i.staff_id
         WHERE i.subject = $1 AND lower(trim(s.email)) = $2 AND s.active`, [account.subject, account.email],
      )
      if (!staff) return failure
      response = signedIn(config.origin, await issueSession(db, staff.id, request.headers), flow.return_to)
    }
    response.cookies.set(staffGoogleBrowser, '', { ...staffCookieOptions, maxAge: 0 })
    return response
  } catch {
    return failure
  }
}

export async function showGoogleInvitation(request: Request) {
  const config = getStaffGoogleConfig()
  if (!config) return new Response(null, { status: 404, headers: privateAuthHeaders })
  const confirmation = cookieToken(request.headers, staffGoogleConfirm)
  if (!confirmation) return backToSignIn(config.origin)
  const payload = await getIdentityPayload()
  const { rowCount } = await identityDb(payload).query(
    'SELECT 1 FROM school_google_pending_invite WHERE browser_hash = $1 AND expires_at > now()', [hashToken(confirmation)],
  )
  if (!rowCount) return backToSignIn(config.origin)
  return new Response(
    '<!doctype html><html lang="ms"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Terima jemputan staf</title><main><h1>Terima jemputan staf</h1><form method="post"><button type="submit">Terima jemputan</button></form></main></html>',
    { headers: { ...privateAuthHeaders, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" } },
  )
}

export async function acceptGoogleInvitation(request: Request) {
  const config = getStaffGoogleConfig()
  if (!config || !sameOriginPost(request, config.origin)) return new Response(null, { status: 403, headers: privateAuthHeaders })
  const confirmation = cookieToken(request.headers, staffGoogleConfirm)
  if (!confirmation) return backToSignIn(config.origin)
  const payload = await getIdentityPayload()
  const db = identityDb(payload)
  const client = await db.connect()

  try {
    await client.query('BEGIN')
    const { rows: [pending] } = await client.query<{ token_hash: string; subject: string; email: string }>(
      `DELETE FROM school_google_pending_invite WHERE browser_hash = $1 AND expires_at > now()
       RETURNING token_hash, subject, email`, [hashToken(confirmation)],
    )
    if (!pending) throw new Error('Invalid confirmation')
    const { rows: [invite] } = await client.query<{ staff_id: number }>(
      `SELECT i.staff_id FROM school_google_staff_invite i JOIN school_staff s ON s.id = i.staff_id
       WHERE i.token_hash = $1 AND i.invited_email = $2 AND lower(trim(s.email)) = $2 AND i.expires_at > now()
         AND (s.active OR s.invitation_pending IS TRUE)
       FOR UPDATE OF s, i`, [pending.token_hash, pending.email],
    )
    if (!invite) throw new Error('Invalid invitation')
    await client.query('INSERT INTO school_google_staff_identity (staff_id, subject) VALUES ($1, $2)', [invite.staff_id, pending.subject])
    await client.query('UPDATE school_staff SET active = true, invitation_pending = false WHERE id = $1', [invite.staff_id])
    await client.query('DELETE FROM school_google_staff_invite WHERE staff_id = $1', [invite.staff_id])
    const session = await issueSession(client, invite.staff_id, request.headers)
    await client.query('COMMIT')
    return signedIn(config.origin, session, new URL(request.url).searchParams.get('next'))
  } catch {
    await client.query('ROLLBACK')
    return backToSignIn(config.origin)
  } finally {
    client.release()
  }
}

export async function issueGoogleInvitation(request: Request) {
  const config = getStaffGoogleConfig()
  if (!config || !sameOriginPost(request, config.origin) || !request.headers.get('content-type')?.startsWith('application/json')) {
    return new Response(null, { status: 403, headers: privateAuthHeaders })
  }
  const payload = await getIdentityPayload()
  const { user } = await payload.auth({ headers: request.headers })
  if (!user) return new Response(null, { status: 401, headers: privateAuthHeaders })
  const owner = staffScope(user)
  if (owner?.role !== 'owner') return new Response(null, { status: 403, headers: privateAuthHeaders })
  const token = cookieToken(request.headers, staffGoogleCookie)
  if (!token) return new Response(null, { status: 403, headers: privateAuthHeaders })
  const input = await request.json().catch(() => null)
  const staffId = relationshipId(input?.staffId)
  if (staffId === undefined) return new Response(null, { status: 400, headers: privateAuthHeaders })
  const db = identityDb(payload)
  const invite = randomToken()
  const { rowCount } = await db.query(
    `INSERT INTO school_google_staff_invite (staff_id, token_hash, invited_email, expires_at)
     SELECT s.id, $4, lower(trim(s.email)), now() + interval '48 hours'
     FROM school_staff s
     WHERE s.id = $1 AND length(trim(coalesce(s.name, ''))) > 0
       AND (s.active OR s.invitation_pending IS TRUE)
       AND NOT EXISTS (SELECT 1 FROM school_google_staff_identity i WHERE i.staff_id = s.id)
       AND EXISTS (
         SELECT 1 FROM school_google_staff_session ss JOIN school_staff owner ON owner.id = ss.staff_id
         WHERE ss.token_hash = $2 AND ss.staff_id = $3 AND ss.created_at > now() - interval '15 minutes'
           AND owner.active AND owner.role = 'owner'
       )
     ON CONFLICT (staff_id) DO UPDATE SET token_hash = EXCLUDED.token_hash,
       invited_email = EXCLUDED.invited_email, expires_at = EXCLUDED.expires_at`,
    [staffId, hashToken(token), owner.id, hashToken(invite)],
  )
  if (!rowCount) return new Response(null, { status: 404, headers: privateAuthHeaders })
  return Response.json({ invitation: invite }, { status: 201, headers: privateAuthHeaders })
}
