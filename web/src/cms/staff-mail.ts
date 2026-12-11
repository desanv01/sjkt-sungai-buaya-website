import { isIP } from 'node:net'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import type { PayloadEmailAdapter, SendEmailOptions } from 'payload'
import { StaffMailUnavailable } from './staff-recovery'

const hostnamePattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u
const mailboxPattern = /^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@(?:[a-z0-9-]+\.)+[a-z0-9-]+$/iu

function hasSyntheticRecipient(message: SendEmailOptions) {
  return typeof message.to === 'string' && mailboxPattern.test(message.to) &&
    message.to.toLowerCase().endsWith('.invalid') &&
    !message.cc && !message.bcc && !message.envelope && !message.raw
}

/** Keep provider exception bodies, recipient addresses and recovery links out of application logs. */
export function safeStaffMail(transport: PayloadEmailAdapter, syntheticOnly = false): PayloadEmailAdapter {
  return (args) => {
    const configured = transport(args)
    return {
      ...configured,
      async sendEmail(message) {
        if (syntheticOnly && !hasSyntheticRecipient(message)) throw new StaffMailUnavailable()
        try {
          return await configured.sendEmail(message)
        } catch {
          throw new StaffMailUnavailable()
        }
      },
    }
  }
}

export const unavailableStaffMail: PayloadEmailAdapter = () => ({
  name: 'school-staff-mail-unconfigured',
  defaultFromAddress: 'unconfigured@school-preview.invalid',
  defaultFromName: 'School staff accounts',
  async sendEmail() {
    throw new StaffMailUnavailable()
  },
})

export async function schoolStaffMail(env: NodeJS.ProcessEnv = process.env): Promise<PayloadEmailAdapter> {
  const address = env.SCHOOL_STAFF_SMTP_HOST?.trim().toLowerCase()
  const portText = env.SCHOOL_STAFF_SMTP_PORT?.trim()
  const security = env.SCHOOL_STAFF_SMTP_SECURITY?.trim()
  const fromAddress = env.SCHOOL_STAFF_SMTP_FROM_ADDRESS?.trim()
  const fromName = env.SCHOOL_STAFF_SMTP_FROM_NAME?.trim() || 'School staff accounts'
  const user = env.SCHOOL_STAFF_SMTP_USER?.trim()
  const password = env.SCHOOL_STAFF_SMTP_PASSWORD

  if (!address || (!hostnamePattern.test(address) && !isIP(address)) ||
      !portText || !/^\d{1,5}$/u.test(portText) ||
      !fromAddress || fromAddress.length > 254 || !mailboxPattern.test(fromAddress) ||
      /[\r\n]/u.test(fromName) || Boolean(user) !== Boolean(password)) return unavailableStaffMail
  const port = Number(portText)
  if (port < 1 || port > 65535) return unavailableStaffMail
  if (security !== 'tls' && security !== 'starttls' && security !== 'plain') return unavailableStaffMail

  const host = address === 'localhost' ? '127.0.0.1' : address
  const loopback = host === '127.0.0.1' || host === '::1'
  const syntheticOnly = env.NODE_ENV !== 'production'
  if ((!loopback && syntheticOnly) || (security === 'plain' && (!loopback || user))) return unavailableStaffMail

  try {
    const adapter = await nodemailerAdapter({
      defaultFromAddress: fromAddress,
      defaultFromName: fromName,
      skipVerify: true,
      transportOptions: {
        host,
        port,
        secure: security === 'tls',
        requireTLS: security === 'starttls',
        ignoreTLS: security === 'plain',
        tls: { rejectUnauthorized: true },
        auth: user && password ? { user, pass: password } : undefined,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
        logger: false,
        debug: false,
        disableFileAccess: true,
        disableUrlAccess: true,
      },
    })
    return safeStaffMail(adapter, syntheticOnly)
  } catch {
    return unavailableStaffMail
  }
}
