import { requireCmsSettings } from '@/cms-settings'
import { homeEditor, pilotEnabled, pilotPayload } from '@/cms/family'
import { staffSessionKey } from '@/cms/session'
import { proofChunk, proofFixture, validChunk } from '@/cms/video-proof'

const headers = { 'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff', Vary:'Cookie, Authorization' }
const deny = (status = 404) => new Response(null, {status, headers})

async function owner(request:Request) {
  if (!pilotEnabled()) return
  const payload = await pilotPayload()
  const {user} = await payload.auth({headers:request.headers})
  const expected = request.headers.get('X-School-Session')
  if (!user || (expected && expected !== staffSessionKey(user, request.headers))) return
  const editor = await homeEditor(payload, user)
  if (editor?.staff.role === 'owner') return editor
}

export async function GET(request:Request) {
  const editor = await owner(request)
  if (!editor) return deny()
  const {staff, record, payload} = editor
  const fixture = await proofFixture()
  const mode = new URL(request.url).searchParams.get('mode')
  if (mode === 'sample') {
    return new Response(new Uint8Array(fixture), {headers:{...headers, 'Content-Type':'application/octet-stream'}})
  }
  const {rows:[saved]} = await payload.db.pool.query<{clip:Buffer}>(`
    SELECT clip FROM school_video_proof WHERE staff_id=$1 AND record_id=$2
      AND updated_at > now() - interval '1 day'`, [staff.id, record])
  if (mode === 'status') return Response.json({offset:saved?.clip.length ?? 0, chunk:proofChunk}, {headers})
  if (!saved?.clip.equals(fixture)) return deny()
  return new Response(new Uint8Array(saved.clip), {headers:{
    ...headers, 'Content-Type':'video/mp4', 'Content-Length':String(saved.clip.length),
    'Cross-Origin-Resource-Policy':'same-origin',
  }})
}

export async function POST(request:Request) {
  const editor = await owner(request)
  if (!editor) return deny()
  if (request.headers.get('origin') !== requireCmsSettings().origin) return deny(403)
  const length = Number(request.headers.get('content-length'))
  if (request.headers.get('content-type') !== 'application/octet-stream' || !Number.isInteger(length) ||
      length < 1 || length > proofChunk) return deny(400)
  const {staff, record, payload} = editor
  const offset = Number(new URL(request.url).searchParams.get('offset'))
  const fixture = await proofFixture()
  const bytes = Buffer.from(await request.arrayBuffer())
  if (length !== bytes.length || !validChunk(fixture, offset, bytes)) return deny(400)
  // At most one test clip per owner. A conditional append makes retries safe.
  const result = offset === 0 ? await payload.db.pool.query(`
    INSERT INTO school_video_proof(staff_id,record_id,clip) VALUES ($1,$2,$3)
    ON CONFLICT(staff_id) DO UPDATE SET record_id=$2,clip=$3,updated_at=now()`, [staff.id, record, bytes])
    : await payload.db.pool.query(`
      UPDATE school_video_proof SET clip=clip || $3::bytea,updated_at=now()
      WHERE staff_id=$1 AND record_id=$2 AND octet_length(clip)=$4 AND updated_at > now() - interval '1 day'`,
    [staff.id, record, bytes, offset])
  if (result.rowCount !== 1) return deny(409)
  return Response.json({offset:offset + bytes.length}, {headers})
}
