import { REST_DELETE, REST_GET, REST_OPTIONS, REST_PATCH, REST_POST, REST_PUT } from '@payloadcms/next/routes'
import { getPayload } from 'payload'
import { STAFF } from '@/cms/access'
import { canRegisterFirstUserLocally } from '@/cms-settings'
import { canServeSchoolCms } from '../../school-schema'

export const dynamic = 'force-dynamic'

function withCms(factory: typeof REST_GET) {
  return async (request: Request, context: { params: Promise<{ slug: string[] }> }) => {
    const { slug } = await context.params
    const firstUserRequest = slug[1]?.toLowerCase() === 'first-register'
    if (!canServeSchoolCms() || (firstUserRequest && !canRegisterFirstUserLocally())) {
      return new Response(null, {
        status: 404,
        headers: { 'Cache-Control': 'private, no-store' },
      })
    }

    const { default: config } = await import('@payload-config')
    if (request.method === 'POST' && slug.length === 2 && slug[0] === STAFF && slug[1].toLowerCase() === 'forgot-password') {
      const { requestStaffRecovery } = await import('@/cms/staff-recovery')
      const payload = await getPayload({ config })
      return requestStaffRecovery(payload, request)
    }
    return factory(config)(request, context)
  }
}

export const GET = withCms(REST_GET)
export const POST = withCms(REST_POST)
export const PATCH = withCms(REST_PATCH)
export const PUT = withCms(REST_PUT)
export const DELETE = withCms(REST_DELETE)
export const OPTIONS = withCms(REST_OPTIONS)
