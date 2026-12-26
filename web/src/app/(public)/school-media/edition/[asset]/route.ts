import { createLocalReq } from 'payload'
import { MEDIA } from '@/cms/access'
import { homeEditor, pilotEnabled, pilotPayload, readEdition } from '@/cms/family'
import { validKey } from '@/cms/family-input'
import { boardFiles, filePrefix } from '@/domain/family'

const blocked = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'private, no-store' } })

export async function GET(request: Request, { params }: { params: Promise<{ asset: string }> }) {
  const { asset } = await params
  const [key, ext] = asset.split('.')
  if (!pilotEnabled() || !validKey(key) || (ext !== 'webp' && ext !== 'pdf') || asset !== key + '.' + ext) return blocked()
  const payload = await pilotPayload()
  const released = await readEdition()
  let scope: number | undefined
  if (!released || !boardFiles(released).has(filePrefix + asset)) {
    const { user } = await payload.auth({ headers: request.headers })
    const editor = await homeEditor(payload, user)
    if (!editor) return blocked()
    scope = editor.record
  }
  const { rows: [file] } = await payload.db.pool.query<{media_id: number; record_id: number}>(
    'SELECT media_id,record_id FROM school_home_files WHERE file_key=$1 AND is_pdf=$2', [key, ext === 'pdf'])
  if (!file || (scope !== undefined && file.record_id !== scope)) return blocked()
  const { docs: [doc] } = await payload.find({
    collection: MEDIA, overrideAccess: true, depth: 0, limit: 1,
    where: { and: [{ id: { equals: file.media_id } }, { record: { equals: file.record_id } }] },
  })
  const mime = ext === 'pdf' ? 'application/pdf' : 'image/webp'
  if (!doc || typeof doc.filename !== 'string' || doc.mimeType !== mime) return blocked()
  const req = await createLocalReq({ req: { headers: request.headers, signal: request.signal } }, payload)
  const upload = payload.collections[MEDIA].config.upload
  if (!upload) return blocked()
  for (const handler of upload.handlers ?? []) {
    const response = await handler(req, { doc, headers: new Headers(), params: { collection: MEDIA, filename: doc.filename } })
    if (!(response instanceof Response)) continue
    if (!response.ok) {
      await response.body?.cancel().catch(() => {})
      return blocked()
    }
    const headers = new Headers(response.headers)
    headers.set('Cache-Control', 'private, no-store')
    headers.set('Vary', 'Cookie, Authorization')
    headers.set('Content-Type', mime)
    headers.set('X-Content-Type-Options', 'nosniff')
    if (ext === 'pdf') {
      headers.set('Content-Disposition', 'attachment; filename="school-document.pdf"')
      headers.set('Content-Security-Policy', "sandbox; default-src 'none'")
    }
    return new Response(response.body, { headers, status: response.status })
  }
  return blocked()
}
