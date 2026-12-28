import { NextResponse } from 'next/server'
import { getStaffGoogleConfig, isStaffGoogleEnabled } from '@/cms/google-auth-config'
import { privateAuthHeaders, sameOriginPost } from '@/cms/google-auth-flow'
import { revokeGoogleSession, staffCookieOptions, staffGoogleCookie } from '@/cms/google-session'
import { REST_DELETE, REST_GET, REST_OPTIONS, REST_PATCH, REST_POST, REST_PUT } from '@payloadcms/next/routes'
import { getPayload } from 'payload'
import { localSessionWriter } from '@/cms/local-session-writes'
import { STAFF } from '@/cms/access'
import { canRegisterFirstUserLocally } from '@/cms-settings'
import { canServeSchoolCms } from '../../school-schema'

export const dynamic = 'force-dynamic'

const writeSession = localSessionWriter()

function withCms(factory: typeof REST_GET) {
  return async (request: Request, context: { params: Promise<{ slug: string[] }> }) => {
    const { slug } = await context.params
    const staffPath = slug[0]?.toLowerCase() === STAFF
    const endpoint = slug[1]?.toLowerCase()
    const googleMode = isStaffGoogleEnabled()
    const firstUserRequest = endpoint === 'first-register'
    const localAuthEndpoint = staffPath && endpoint && [
      'login', 'forgot-password', 'reset-password', 'refresh-token', 'first-register', 'unlock', 'verify',
    ].includes(endpoint)
    if (!canServeSchoolCms() || (firstUserRequest && !canRegisterFirstUserLocally()) || (googleMode && localAuthEndpoint)) {
      return new Response(null, {
        status: 404,
        headers: { 'Cache-Control': 'private, no-store' },
      })
    }

    const { default: config } = await import('@payload-config')
    if (googleMode && request.method !== 'GET' && request.method !== 'HEAD' && request.method !== 'OPTIONS') {
      const google = getStaffGoogleConfig()
      if (!google || !sameOriginPost(request, google.origin, request.method)) {
        return new Response(null, { status: 403, headers: privateAuthHeaders })
      }
      const payload = await getPayload({ config })
      if (staffPath && endpoint === 'logout' && request.method === 'POST') {
        await revokeGoogleSession(payload, request.headers)
        const response = NextResponse.json({ message: 'Signed out' }, { headers: privateAuthHeaders })
        response.cookies.set(staffGoogleCookie, '', { ...staffCookieOptions, maxAge: 0 })
        return response
      }
      const { user } = await payload.auth({ headers: request.headers })
      if (!user) return new Response(null, { status: 401, headers: privateAuthHeaders })
    }
    if (request.method === 'POST' && slug.length === 2 && slug[0] === STAFF && slug[1].toLowerCase() === 'forgot-password') {
      const { requestStaffRecovery } = await import('@/cms/staff-recovery')
      const payload = await getPayload({ config })
      return requestStaffRecovery(payload, request)
    }
    const handle = () => factory(config)(request, context)
    const response = !googleMode && staffPath && request.method === 'POST' && slug.length === 2
      ? await writeSession(endpoint, handle)
      : await handle()
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  }
}

export const GET = withCms(REST_GET)
export const POST = withCms(REST_POST)
export const PATCH = withCms(REST_PATCH)
export const PUT = withCms(REST_PUT)
export const DELETE = withCms(REST_DELETE)
export const OPTIONS = withCms(REST_OPTIONS)
