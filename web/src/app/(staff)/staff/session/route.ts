import { checkStaffView } from '@/cms/session'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const session = await checkStaffView(request.headers)
  return Response.json(session, {
    status: session ? 200 : 401,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}
