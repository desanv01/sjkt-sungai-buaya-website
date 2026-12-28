export const STAFF_GOOGLE_CALLBACK = '/api/staff/auth/google/callback'

export function isStaffGoogleEnabled() {
  return process.env.SCHOOL_STAFF_GOOGLE_ENABLED === 'true'
}

export function getStaffGoogleConfig() {
  if (!isStaffGoogleEnabled()) return null

  const clientId = process.env.SCHOOL_STAFF_GOOGLE_CLIENT_ID?.trim()
  const clientSecret = process.env.SCHOOL_STAFF_GOOGLE_CLIENT_SECRET?.trim()
  const rawOrigin = process.env.SCHOOL_CMS_ORIGIN?.trim()
  const hostedDomain = process.env.SCHOOL_STAFF_GOOGLE_HOSTED_DOMAIN?.trim().toLowerCase() || undefined
  if (!clientId || !clientSecret || !rawOrigin) throw new Error('Google staff sign-in is missing required configuration.')
  const origin = new URL(rawOrigin)
  if (origin.href !== origin.origin + '/' || origin.protocol !== 'https:') {
    throw new Error('Google staff sign-in requires a canonical HTTPS origin.')
  }
  return { clientId, clientSecret, hostedDomain, origin: origin.origin, callback: origin.origin + STAFF_GOOGLE_CALLBACK }
}
