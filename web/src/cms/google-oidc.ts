import { createHash, randomBytes } from 'node:crypto'
import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose'
import { getStaffGoogleConfig } from './google-auth-config'

const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
export type GoogleConfig = NonNullable<ReturnType<typeof getStaffGoogleConfig>>
export const randomToken = () => randomBytes(32).toString('base64url')
export const hashToken = (value: string) => createHash('sha256').update(value).digest('base64url')
export const validToken = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)
export const normalizeStaffEmail = (value: string) => value.trim().toLowerCase()

export function googleAuthorizationUrl(config: GoogleConfig, state: string, nonce: string, verifier: string) {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({
    response_type: 'code', client_id: config.clientId, redirect_uri: config.callback,
    scope: 'openid email', state, nonce, code_challenge: hashToken(verifier),
    code_challenge_method: 'S256', prompt: 'select_account',
  }).toString()
  if (config.hostedDomain) url.searchParams.set('hd', config.hostedDomain)
  return url
}

export function verifiedGoogleAccount(claims: JWTPayload, config: GoogleConfig, nonce: string) {
  if (claims.nonce !== nonce || claims.email_verified !== true ||
      typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255 ||
      typeof claims.email !== 'string' || claims.email.length > 254 ||
      (claims.azp !== undefined && claims.azp !== config.clientId) ||
      (Array.isArray(claims.aud) && claims.aud.length > 1 && claims.azp !== config.clientId) ||
      (config.hostedDomain && claims.hd !== config.hostedDomain)) return null

  const email = normalizeStaffEmail(claims.email)
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) return null
  // Google is authoritative for Gmail and hosted Workspace accounts.
  if (!email.endsWith('@gmail.com') && (typeof claims.hd !== 'string' || claims.hd.length === 0)) return null
  return { subject: claims.sub, email }
}

export async function exchangeGoogleCode(config: GoogleConfig, code: string, nonce: string, verifier: string) {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({
      grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: config.callback,
      client_id: config.clientId, client_secret: config.clientSecret,
    }),
  })
  if (!response.ok) return null
  const tokens = await response.json() as { id_token?: unknown }
  if (typeof tokens.id_token !== 'string') return null
  return verifyGoogleIdToken(tokens.id_token, config, nonce)
}

export async function verifyGoogleIdToken(token: string, config: GoogleConfig, nonce: string, keys: JWTVerifyGetKey = googleKeys) {
  const { payload } = await jwtVerify(token, keys, {
    issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: config.clientId,
    algorithms: ['RS256'], requiredClaims: ['sub', 'iat', 'exp', 'nonce', 'email', 'email_verified'],
    maxTokenAge: '10m', clockTolerance: 10,
  })
  return verifiedGoogleAccount(payload, config, nonce)
}
