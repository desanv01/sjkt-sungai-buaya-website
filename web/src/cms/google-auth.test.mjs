import assert from 'node:assert/strict'
import { test } from 'node:test'
import { googleAuthorizationUrl, hashToken, randomToken, verifiedGoogleAccount, verifyGoogleIdToken } from './google-oidc.ts'
import { cookieToken, googleStaffStrategy, readGoogleSession, revokeGoogleSession, staffGoogleCookie } from './google-session.ts'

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
  const probe = await readGoogleSession(payload, session, false)
  assert.equal(probe.user.id, staff.id)
  assert.equal(operations.length, 1)
  assert.match(operations[0].statement, /^SELECT/)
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


test('signed OIDC fixture enforces issuer, audience, token age and nonce', async () => {
  const { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } = await import('jose')
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const keys = createLocalJWKSet({ keys: [{ ...await exportJWK(publicKey), kid: 'fixture' }] })
  const sign = ({ issuer = 'https://accounts.google.com', audience = config.clientId, issuedAt = '0s', tokenNonce = nonce } = {}) =>
    new SignJWT({ ...claims, nonce: tokenNonce }).setProtectedHeader({ alg: 'RS256', kid: 'fixture' })
      .setIssuer(issuer).setAudience(audience).setIssuedAt(issuedAt).setExpirationTime('5min').sign(privateKey)

  assert.equal((await verifyGoogleIdToken(await sign(), config, nonce, keys)).subject, claims.sub)
  await assert.rejects(verifyGoogleIdToken(await sign({ issuer: 'https://fake.invalid' }), config, nonce, keys), { code: 'ERR_JWT_CLAIM_VALIDATION_FAILED' })
  await assert.rejects(verifyGoogleIdToken(await sign({ audience: 'other-client' }), config, nonce, keys), { code: 'ERR_JWT_CLAIM_VALIDATION_FAILED' })
  await assert.rejects(verifyGoogleIdToken(await sign({ issuedAt: '-20min' }), config, nonce, keys), { code: 'ERR_JWT_EXPIRED' })
  assert.equal(await verifyGoogleIdToken(await sign({ tokenNonce: 'foreign-session' }), config, nonce, keys), null)
})
test('database revokes staff sessions on role and grant loss and protects the last bound owner', {
  skip: process.env.SCHOOL_STAFF_DATABASE_TEST !== 'true',
}, async () => {
  const url = new URL(process.env.DATABASE_URL)
  assert.equal(url.hostname, '127.0.0.1', 'Run fixture only on the isolated loopback school stack')
  const { Client } = await import('pg')
  const { drizzle } = await import('drizzle-orm/node-postgres')
  const { up: createIdentityTables } = await import('../migrations/20261212_140000_staff_google_identity.ts')
  const { up: createRevocationTriggers } = await import('../migrations/20261212_170000_staff_revocation.ts')
  const client = new Client({ connectionString: url.href, connectionTimeoutMillis: 5000 })
  await client.connect()
  const schema = 'school_identity_test_' + randomToken().slice(0, 12).replace(/[^a-zA-Z0-9]/g, 'x')
  try {
    await client.query('BEGIN')
    await client.query('CREATE SCHEMA ' + schema)
    await client.query('SET LOCAL search_path TO ' + schema)
    await client.query(`
      CREATE TABLE school_staff (
        id integer PRIMARY KEY, role text NOT NULL, active boolean NOT NULL, email text NOT NULL, may_create_drafts boolean
      );
      CREATE TABLE school_staff_rels (parent_id integer NOT NULL, path text NOT NULL);
    `)
    const db = drizzle({ client })
    await createIdentityTables({ db })
    await createRevocationTriggers({ db })
    await client.query(`
      INSERT INTO school_staff VALUES (1, 'owner', true, 'synthetic-owner@gmail.com', true),
        (2, 'publisher', true, 'synthetic-publisher@gmail.com', true);
      INSERT INTO school_google_staff_identity VALUES (1, 'owner-subject'), (2, 'publisher-subject');
      INSERT INTO school_staff_rels VALUES (2, 'assignedRecords');
      INSERT INTO school_google_staff_session (token_hash, staff_id) VALUES ('synthetic-grant-session', 2);
      DELETE FROM school_staff_rels WHERE parent_id = 2;
    `)
    const sessions = () => client.query('SELECT token_hash FROM school_google_staff_session WHERE staff_id = 2')
    assert.equal((await sessions()).rowCount, 0)
    await client.query(`
      INSERT INTO school_google_staff_session (token_hash, staff_id) VALUES ('synthetic-role-session', 2);
      UPDATE school_staff SET role = 'contributor' WHERE id = 2;
    `)
    assert.equal((await sessions()).rowCount, 0)
    await client.query('SAVEPOINT last_owner')
    await assert.rejects(client.query('UPDATE school_staff SET active = false WHERE id = 1'), /active Google school owner/)
    await client.query('ROLLBACK TO SAVEPOINT last_owner')
    assert.equal((await client.query('SELECT active FROM school_staff WHERE id = 1')).rows[0].active, true)
  } finally {
    await client.query('ROLLBACK')
    await client.end()
  }
})
