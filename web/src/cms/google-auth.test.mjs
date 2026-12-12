import assert from 'node:assert/strict'
import { test } from 'node:test'
import { googleAuthorizationUrl, hashToken, randomToken, verifiedGoogleAccount } from './google-oidc.ts'
import { cookieToken, googleStaffStrategy, revokeGoogleSession, staffGoogleCookie } from './google-session.ts'

const config = {
  clientId: 'synthetic-client', clientSecret: 'synthetic-secret',
  origin: 'https://school.invalid', callback: 'https://school.invalid/api/staff/auth/google/callback',
}
const nonce = randomToken()
const claims = { nonce, sub: 'synthetic-subject', aud: config.clientId, email: 'A.Example+school@GMAIL.COM', email_verified: true }

test('Google authorization uses an exact callback, minimal scope and S256 browser transaction', () => {
  const state = randomToken()
  const verifier = randomToken()
  const url = googleAuthorizationUrl(config, state, nonce, verifier)
  assert.equal(url.origin, 'https://accounts.google.com')
  assert.equal(url.searchParams.get('redirect_uri'), config.callback)
  assert.equal(url.searchParams.get('response_type'), 'code')
  assert.equal(url.searchParams.get('scope'), 'openid email')
  assert.equal(url.searchParams.get('state'), state)
  assert.equal(url.searchParams.get('nonce'), nonce)
  assert.equal(url.searchParams.get('code_challenge'), hashToken(verifier))
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(url.searchParams.has('client_secret'), false)
})

test('claims retain exact invited mailbox aliases and reject an untrusted Google email', () => {
  assert.deepEqual(verifiedGoogleAccount(claims, config, nonce), { subject: claims.sub, email: 'a.example+school@gmail.com' })
  for (const patch of [
    { nonce: 'wrong' }, { email_verified: false }, { sub: '' }, { azp: 'wrong' },
    { aud: [config.clientId, 'other'] }, { email: 'person@example.invalid' },
  ]) assert.equal(verifiedGoogleAccount({ ...claims, ...patch }, config, nonce), null)
  const workspace = { ...config, hostedDomain: 'school.invalid' }
  assert.equal(verifiedGoogleAccount(claims, workspace, nonce), null)
  const schoolAccount = { ...claims, hd: workspace.hostedDomain, email: 'Teacher@School.Invalid' }
  assert.deepEqual(verifiedGoogleAccount(schoolAccount, workspace, nonce), { subject: claims.sub, email: 'teacher@school.invalid' })
})

test('Google auth rejects legacy and ambiguous cookies and revokes the opaque session hash', async () => {
  const token = randomToken()
  const legacy = new Headers({ Cookie: 'vasu-school-token=' + token })
  assert.equal(cookieToken(legacy, staffGoogleCookie), null)
  const duplicate = new Headers({ Cookie: staffGoogleCookie + '=' + token + '; ' + staffGoogleCookie + '=' + randomToken() })
  assert.equal(cookieToken(duplicate, staffGoogleCookie), null)

  const session = new Headers({ Cookie: staffGoogleCookie + '=' + token })
  const operations = []
  const staff = { id: 21, active: true, role: 'contributor', assignedRecords: [3] }
  let revoked = false
  const payload = {
    db: { pool: { query: async (statement, values) => {
      operations.push({ statement, values })
      if (statement.startsWith('DELETE')) revoked = true
      return { rows: revoked ? [] : [{ staff_id: staff.id }] }
    } } },
    find: async () => ({ docs: [staff] }),
  }
  const getUser = async () => (await googleStaffStrategy.authenticate({ headers: session, payload })).user
  assert.equal((await getUser()).collection, 'school-staff')
  staff.active = false
  assert.equal(await getUser(), null)
  staff.active = true
  await revokeGoogleSession(payload, session)
  assert.equal(await getUser(), null)
  assert.equal(operations.find(({ statement }) => statement.startsWith('DELETE')).values[0], hashToken(token))
  assert.ok(operations.every(({ values }) => !values.includes(token)))
})
