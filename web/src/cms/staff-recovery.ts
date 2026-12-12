import { isStaffGoogleEnabled } from './google-auth-config'
import { randomBytes } from 'node:crypto'
import { APIError, Forbidden, type CollectionBeforeOperationHook, type CollectionConfig, type Payload, type TypedUser } from 'payload'
import { STAFF, staffScope } from './access'

const inviteContext = 'schoolStaffInvite'
const activateContext = 'schoolStaffActivateInvite'
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u
const tokenPattern = /^[a-f0-9]{40}$/u
export const recoveryTokenLifetime = 30 * 60 * 1000
export const recoveryRequestInterval = 15_000

class IneligibleRecovery extends Error {}

export class StaffMailUnavailable extends APIError {
  constructor() {
    super('Staff email is temporarily unavailable.', 503)
  }
}

function normalizeEmail(input: unknown) {
  if (typeof input !== 'string') return null
  const email = input.trim().toLowerCase()
  return email.length <= 254 && emailPattern.test(email) ? email : null
}

function requireOwner(actor: TypedUser) {
  if (staffScope(actor)?.role !== 'owner') throw new Forbidden()
}

function blockedToken() {
  return new APIError('This recovery link is invalid or has expired.', 403)
}

const protectRecovery: CollectionBeforeOperationHook = async ({ args, operation, req }) => {
  if (operation === 'forgotPassword') {
    const { data } = args as { data: { email?: unknown } }
    const email = normalizeEmail(data.email)
    if (!email) throw new IneligibleRecovery()
    const person = await req.payload.db.findOne({ collection: STAFF, req, where: { email: { equals: email } } }) as {
      active?: boolean; invitationPending?: boolean
    } | null
    const invitation = req.context[inviteContext] === true && staffScope(req.user)?.role === 'owner'
    const eligible = invitation
      ? person?.active === false && person.invitationPending === true
      : person?.active === true
    if (!eligible) throw new IneligibleRecovery()
  }

  if (operation === 'resetPassword') {
    const { data } = args as { data: { token?: unknown; password?: unknown } }
    if (typeof data.token !== 'string' || !tokenPattern.test(data.token)) throw blockedToken()
    if (typeof data.password !== 'string' || data.password.length < 12 || data.password.length > 256) {
      throw new APIError('Use 12 to 256 characters for the new password.', 400)
    }
    if (req.transactionID == null) throw new APIError('Staff recovery requires a database transaction.', 503)

    // The unchanged token update acquires the row lock in Payload's reset transaction.
    // A second transaction rechecks expiry after the first successful reset commits.
    const account = await req.payload.db.updateOne({
      collection: STAFF,
      data: { resetPasswordToken: data.token },
      options: { atomic: true },
      req,
      where: { and: [
        { resetPasswordToken: { equals: data.token } },
        { resetPasswordExpiration: { greater_than: new Date().toISOString() } },
        { or: [{ active: { equals: true } }, { invitationPending: { equals: true } }] },
      ] },
    }).catch(() => {
      throw new APIError('Staff recovery is temporarily unavailable.', 503)
    })
    if (!account) throw blockedToken()
    if (account.invitationPending === true && account.active === false) {
      req.context[activateContext] = String(account.id)
    }
  }

  return args
}

type RecoveryConfig = { origin: string; expiration?: number; includeSessionTokenInLocalResult?: boolean }

export function withStaffRecovery(staff: CollectionConfig, set: RecoveryConfig): CollectionConfig {
  const origin = new URL(set.origin).origin
  const originalAuth = typeof staff.auth === 'object' ? staff.auth : {}
  const hooks = staff.hooks ?? {}
  return {
    ...staff,
    auth: {
      ...originalAuth,
      removeTokenFromResponses: set.includeSessionTokenInLocalResult ? undefined : true,
      forgotPassword: {
        expiration: set.expiration ?? recoveryTokenLifetime,
        minRequestInterval: recoveryRequestInterval,
        generateEmailSubject: ({ req } = {}) => req?.context[inviteContext]
          ? 'Aktifkan akaun kakitangan sekolah' : 'Tetapkan semula kata laluan sekolah',
        generateEmailHTML: ({ req, token } = {}) => {
          if (!token || !tokenPattern.test(token)) throw new StaffMailUnavailable()
          const link = new URL('/staff/recovery', origin)
          link.hash = new URLSearchParams({ token }).toString()
          const instruction = req?.context[inviteContext]
            ? 'Tetapkan kata laluan untuk mengaktifkan akaun kakitangan anda.'
            : 'Gunakan pautan ini untuk menetapkan kata laluan baharu.'
          return '<p>' + instruction + '</p><p><a href="' + link.href + '">Buka laman pemulihan</a></p>' +
            '<p>Jika anda tidak menjangkakan e-mel ini, hubungi pentadbir sekolah melalui saluran biasa.</p>'
        },
      },
    },
    fields: [
      ...staff.fields,
      {
        name: 'invitationPending', type: 'checkbox', defaultValue: false, admin: { hidden: true },
        access: {
          create: ({ req }) => req.context[inviteContext] === true && staffScope(req.user)?.role === 'owner',
          update: () => false,
        },
      },
    ],
    hooks: {
      ...hooks,
      beforeOperation: [...(hooks.beforeOperation ?? []), protectRecovery],
      beforeLogin: [...(hooks.beforeLogin ?? []), ({ user }) => {
        if (user.active !== true) throw new Forbidden()
        return user
      }],
      beforeValidate: [...(hooks.beforeValidate ?? []), ({ data, req }) => {
        // Payload 3.96's reset operation uses the object supplied to this hook.
        if (data?.id != null && req.context[activateContext] === String(data.id) && data.invitationPending === true) {
          data.active = true
          data.invitationPending = false
        }
        return data
      }],
    },
  }
}

type StaffInvitation = {
  email: string
  name: string
  role: 'contributor' | 'publisher'
  assignedRecords?: (number | string)[]
}

export async function sendStaffInvitation(payload: Payload, actor: TypedUser, accountId: number | string) {
  requireOwner(actor)
  const account = await payload.findByID({ collection: STAFF, id: accountId, depth: 0, user: actor, overrideAccess: false })
  if (account.active !== false || account.invitationPending !== true) throw new Forbidden()
  try {
    const sent = await payload.forgotPassword({
      collection: STAFF, data: { email: account.email }, req: { user: actor },
      context: { [inviteContext]: true }, overrideAccess: false,
    })
    return sent ? 'sent' : 'pending'
  } catch (error) {
    if (error instanceof StaffMailUnavailable) return 'pending'
    throw error
  }
}

export async function inviteStaff(payload: Payload, actor: TypedUser, data: StaffInvitation) {
  requireOwner(actor)
  const email = normalizeEmail(data.email)
  if (!email || (data.role !== 'contributor' && data.role !== 'publisher')) {
    throw new APIError('Supply a valid address and an editorial staff role.', 400)
  }
  const account = await payload.create({
    collection: STAFF,
    data: {
      email, name: data.name, role: data.role, assignedRecords: data.assignedRecords,
      password: randomBytes(32).toString('base64url'),
      active: false, invitationPending: true, mayCreateDrafts: false,
    },
    user: actor, context: { [inviteContext]: true }, overrideAccess: false,
  })
  return { id: account.id, delivery: isStaffGoogleEnabled() ? 'code' : await sendStaffInvitation(payload, actor, account.id) }
}

export async function requestStaffRecovery(payload: Payload, request: Request) {
  const origin = new URL(payload.config.serverURL).origin
  const requestOrigin = request.headers.get('origin')
  const headers = { 'Cache-Control': 'no-store' }
  if (requestOrigin !== origin) return new Response(null, { status: 403, headers })
  const input = await request.json().catch(() => ({}))
  const email = normalizeEmail(input?.email)
  if (email) {
    try {
      await payload.forgotPassword({
        collection: STAFF, data: { email }, overrideAccess: false,
        req: { headers: request.headers },
      })
    } catch (error) {
      if (!(error instanceof IneligibleRecovery)) {
        payload.logger.warn({ msg: 'Staff recovery mail did not complete.' })
      }
    }
  }
  return Response.json({ message: 'Jika akaun layak, arahan pemulihan akan dihantar.' }, { headers })
}
