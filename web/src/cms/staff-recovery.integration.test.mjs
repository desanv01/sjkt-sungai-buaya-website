import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { Client } from 'pg'
import { getPayload, handleEndpoints } from 'payload'
import { STAFF } from './access.ts'
import { schoolStaffMail, unavailableStaffMail } from './staff-mail.ts'
import { startStaffSmtpFixture } from './staff-recovery.smtp-fixture.mjs'
import { inviteStaff, recoveryRequestInterval, requestStaffRecovery } from './staff-recovery.ts'
import { migrations } from '../migrations/index.ts'

const database = new URL(process.env.DATABASE_URL)
const origin = new URL(process.env.SCHOOL_CMS_ORIGIN)
const objects = new URL(process.env.S3_ENDPOINT)
for (const address of [database, origin, objects]) {
  assert.equal(address.hostname, '127.0.0.1', 'Use disposable loopback services.')
}
const name = 'staff_recovery_test_' + randomUUID().replaceAll('-', '')
const admin = new Client({ connectionString: database.href, connectionTimeoutMillis: 5000 })
const ownerEmail = 'owner@example.invalid'
const memberEmail = 'publisher@example.invalid'
const unknownEmail = 'missing@example.invalid'
const originalPassword = randomBytes(24).toString('base64url')
const nextPassword = randomBytes(24).toString('base64url')
const sessionCookie = process.env.SCHOOL_V3_FAMILY === 'true' ? 'vasu-v3-token' : 'vasu-school-token'
let payload
let config
let smtp

function request(path, { method = 'GET', data, cookie, requestOrigin = origin.origin } = {}) {
  const headers = new Headers({ Origin: requestOrigin })
  if (cookie) headers.set('Cookie', sessionCookie + '=' + cookie)
  if (data) headers.set('Content-Type', 'application/json')
  return new Request(new URL('/api/' + STAFF + '/' + path, origin), {
    method, headers, body: data && JSON.stringify(data),
  })
}

function authEndpoint(path, options) {
  const input = request(path, options)
  return handleEndpoints({ config, path: new URL(input.url).pathname, request: input })
}

async function authenticated(response) {
  assert.equal(response.status, 200)
  const headers = response.headers.get('Set-Cookie') ?? ''
  const cookie = headers?.startsWith(sessionCookie + '=') ? headers.slice(sessionCookie.length + 1).split(';')[0] : undefined
  assert.ok(cookie, 'Expected the native session cookie.')
  assert.ok(/;\s*HttpOnly(?:=true)?(?:;|$)/iu.test(headers))
  const body = await response.json()
  assert.equal(Object.hasOwn(body, 'token'), false)
  assert.equal(Boolean(body.user?.resetPasswordToken), false)
  return { body, cookie }
}

function recoveryToken(message) {
  const href = /href="([^"]+)"/u.exec(message)?.[1]
  assert.ok(href, 'The test message must have a recovery link.')
  const url = new URL(href)
  assert.equal(url.origin, origin.origin)
  assert.equal(url.pathname, '/staff/recovery')
  assert.equal(url.search, '')
  const token = new URLSearchParams(url.hash.slice(1)).get('token')
  assert.ok(token && /^[a-f0-9]{40}$/u.test(token), 'Expected a fragment-only recovery token.')
  return token
}

await admin.connect()
try {
  await admin.query(`CREATE DATABASE "${name}"`)
  database.pathname = '/' + name
  process.env.DATABASE_URL = database.href
  smtp = await startStaffSmtpFixture()
  const mailEnv = {
    SCHOOL_STAFF_SMTP_HOST: '127.0.0.1',
    SCHOOL_STAFF_SMTP_PORT: String(smtp.port),
    SCHOOL_STAFF_SMTP_SECURITY: 'plain',
    SCHOOL_STAFF_SMTP_FROM_ADDRESS: 'test@example.invalid',
    SCHOOL_STAFF_SMTP_FROM_NAME: 'Synthetic school SMTP',
    SCHOOL_STAFF_SMTP_USER: '',
    SCHOOL_STAFF_SMTP_PASSWORD: '',
  }
  Object.assign(process.env, { ...mailEnv, NODE_ENV: 'development', SCHOOL_CMS_SCHEMA_PUSH: 'false' })
  const remoteHost = { ...mailEnv, SCHOOL_STAFF_SMTP_HOST: 'smtp.example.invalid' }
  assert.equal(await schoolStaffMail({}), unavailableStaffMail)
  assert.equal(await schoolStaffMail({ ...remoteHost, NODE_ENV: 'production' }), unavailableStaffMail)
  assert.equal(await schoolStaffMail({
    ...remoteHost, NODE_ENV: 'development', SCHOOL_STAFF_SMTP_SECURITY: 'starttls',
  }), unavailableStaffMail)
  // Load the same config as the application, using only loopback SMTP environment settings.
  config = (await import('../payload.config.ts')).default
  payload = await getPayload({ config })

  const message = { subject: 'Synthetic transport probe', html: '<p>Synthetic fixture</p>' }
  const unavailable = { status: 503, message: 'Staff email is temporarily unavailable.' }
  await assert.rejects(payload.sendEmail({ ...message, to: 'outside@example.test' }), unavailable)
  assert.equal(smtp.connections(), 0, 'Development must block non-fixture addresses before connecting.')
  const requireTls = await schoolStaffMail({
    ...mailEnv, NODE_ENV: 'development', SCHOOL_STAFF_SMTP_SECURITY: 'starttls',
  })
  await assert.rejects(requireTls({ payload }).sendEmail({
    ...message, to: 'probe@example.invalid',
  }), unavailable)
  assert.equal(smtp.messages.length, 0, 'STARTTLS must fail closed on a plaintext-only sink.')
  smtp.refuseNext()
  await assert.rejects(payload.sendEmail({ ...message, to: 'probe@example.invalid' }), unavailable)

  const publishedCore = new Set([
    '20261211_065909_school_core', '20261211_070322_release_and_editable_archive',
  ])
  const previousMigrations = migrations.filter(({ name }) => publishedCore.has(name))
  assert.equal(previousMigrations.length, publishedCore.size)
  assert.ok(migrations.length > previousMigrations.length, 'Expected the Runtime additive migration registry.')
  await payload.db.migrate({ migrations: previousMigrations })
  const { rows: [existing] } = await payload.db.pool.query(
    'INSERT INTO school_staff (email, role, active) VALUES ($1, $2, $3) RETURNING id',
    ['existing@example.invalid', 'contributor', true],
  )
  await payload.db.migrate({ migrations })
  const { rows } = await payload.db.pool.query(
    'SELECT role, active, invitation_pending FROM school_staff WHERE id = $1', [existing.id],
  )
  assert.deepEqual(rows, [{ role: 'contributor', active: true, invitation_pending: false }])
  await payload.db.pool.query('DELETE FROM school_staff WHERE id = $1', [existing.id])

  const bootstrap = await authEndpoint('first-register', {
    method: 'POST', data: { email: ownerEmail, password: originalPassword, role: 'contributor' },
  })
  assert.equal(bootstrap.status, 200)
  assert.equal((await bootstrap.json()).user.role, 'owner')
  const ownerLogin = await authenticated(await authEndpoint('login', {
    method: 'POST', data: { email: ownerEmail, password: originalPassword },
  }))
  const owner = (await payload.auth({ headers: request('me', { cookie: ownerLogin.cookie }).headers })).user
  assert.ok(owner)

  const invite = await inviteStaff(payload, owner, { email: memberEmail, name: 'Fixture', role: 'publisher' })
  const pending = await payload.findByID({ collection: STAFF, id: invite.id, overrideAccess: true })
  assert.equal(invite.delivery, 'sent')
  assert.equal(pending.active, false)
  assert.equal(pending.invitationPending, true)
  assert.equal(smtp.messages.length, 1)
  assert.equal(smtp.messages[0].recipient, memberEmail)
  const inviteLink = recoveryToken(smtp.messages[0].html)
  const activation = await authenticated(await authEndpoint('reset-password', {
    method: 'POST', data: { token: inviteLink, password: originalPassword },
  }))
  assert.equal(activation.body.user.active, true)
  assert.equal(activation.body.user.role, 'publisher')
  assert.equal(activation.body.user.invitationPending, false)
  const publisher = (await payload.auth({ headers: request('me', { cookie: activation.cookie }).headers })).user
  assert.ok(publisher)
  await assert.rejects(inviteStaff(payload, publisher, {
    email: unknownEmail, name: 'Fixture', role: 'contributor',
  }), { status: 403 })

  const forgot = (email, requestOrigin) => requestStaffRecovery(payload, request('forgot-password', {
    method: 'POST', data: { email }, requestOrigin,
  }))
  assert.equal((await forgot(memberEmail, 'http://127.0.0.1:1')).status, 403)
  const unknown = await forgot(unknownEmail)
  await delay(recoveryRequestInterval + 50)
  const known = await forgot(memberEmail)
  assert.equal(unknown.status, 200)
  assert.equal(known.status, 200)
  assert.equal(known.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await known.json(), await unknown.json())
  assert.equal(smtp.messages.length, 2)
  assert.equal(smtp.messages[1].recipient, memberEmail)
  const resetLink = recoveryToken(smtp.messages[1].html)
  const reset = await authenticated(await authEndpoint('reset-password', {
    method: 'POST', data: { token: resetLink, password: nextPassword },
  }))
  assert.equal(reset.body.user.role, 'publisher')
  const previous = await authEndpoint('me', { cookie: activation.cookie })
  assert.ok(!(await previous.json()).user)
  const retry = await authEndpoint('reset-password', {
    method: 'POST', data: { token: resetLink, password: originalPassword },
  })
  assert.equal(retry.status, 403)
  const oldLogin = await authEndpoint('login', {
    method: 'POST', data: { email: memberEmail, password: originalPassword },
  })
  assert.equal(oldLogin.status, 401)
  await authenticated(await authEndpoint('login', {
    method: 'POST', data: { email: memberEmail, password: nextPassword },
  }))
  console.log('Passed existing-account migration, configured SMTP invitation and recovery, sanitized relay failures, HttpOnly cookies, revoked sessions, and single use.')
} finally {
  try {
    if (payload) {
      await payload.db.pool.end()
      await payload.destroy()
    }
  } finally {
    try {
      await admin.query(`DROP DATABASE IF EXISTS "${name}"`)
    } finally {
      try { await admin.end() } finally { await smtp?.close() }
    }
  }
}
