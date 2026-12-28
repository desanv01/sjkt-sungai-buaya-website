import { createHash, timingSafeEqual } from 'node:crypto'
import { getPayload } from 'payload'
import { sweepPendingUploads } from '@/cms/pending-upload'
import { runDuePublicationSchedules } from '@/cms/scheduling/service'
import { isPublicationSchedulingEnabled } from '@/cms/scheduling/settings'
import { isCmsConfigured } from '@/cms-settings'

const headers = { 'Cache-Control': 'private, no-store' }
const digest = (value: string) => createHash('sha256').update(value).digest()

export async function POST(request: Request) {
  const secret = process.env.SCHOOL_PILOT_MAINTENANCE_SECRET?.trim()
  if (!secret || secret.length < 32 || !isCmsConfigured()) return new Response(null, { status: 404, headers })
  const authorization = request.headers.get('authorization')
  if (!authorization || !timingSafeEqual(digest(authorization), digest('Bearer ' + secret))) {
    return new Response(null, { status: 401, headers })
  }

  const { default: config } = await import('@payload-config')
  const payload = await getPayload({ config })
  const scheduling = isPublicationSchedulingEnabled()
  const [scheduled, uploads] = await Promise.allSettled([
    scheduling ? runDuePublicationSchedules(payload) : undefined,
    sweepPendingUploads(payload),
  ])
  const cleanup = uploads.status === 'fulfilled' ? uploads.value : undefined
  const ok = scheduled.status === 'fulfilled' && cleanup?.failed === 0
  return Response.json({
    publication: scheduled.status === 'rejected' ? 'failed' : scheduling ? 'processed' : 'disabled',
    pendingUploads: cleanup ?? 'failed',
  }, { status: ok ? 200 : 503, headers })
}
