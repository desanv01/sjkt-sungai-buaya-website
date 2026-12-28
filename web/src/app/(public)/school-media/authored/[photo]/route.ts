import { replacements, type PageDesign } from '@/domain/page-design'
import { createLocalReq, getPayload, type Payload } from 'payload'
import { CONTENT, MEDIA, relationshipId } from '@/cms/access'
import { authorizePhotoAfterScheduling, hasSectionPhoto } from '@/cms/author-photo'
import { projectReleasedArchive } from '@/cms/archive-projection'
import { homeMediaIds, publishedHomeImage } from '@/cms/home-preview'
import { projectPublicContent } from '@/cms/published'
import { runDuePublicationSchedules } from '@/cms/scheduling/service'
import { isCmsConfigured } from '@/cms-settings'
import { isPublicContentPath } from '@/lib/public/release-routing'

const unavailable = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })

async function releasedRecordUses(
  payload: Payload, recordId: number, id: number,
) {
  const { docs: [record] } = await payload.find({
    collection: CONTENT, draft: false, depth: 0, limit: 1, overrideAccess: true,
    where: { and: [{ id: { equals: recordId } }, { _status: { equals: 'published' } }] },
    select: {
      pathname: true, kind: true, title: true, date: true, event: true,
      sections: { text: true, photos: true }, home: { banner: true, activity: { photos: true } },
      pageDesign:true, archiveSourceId: true, archiveSource: true, archiveEdits: true,
    },
  })
  const pathname = record?.pathname
  if (!record || typeof pathname !== 'string' || !isPublicContentPath(pathname)) return false

  const projected = projectPublicContent(record, pathname)
  if (!projected || (projected.kind === 'event' && !projected.event) ||
      (record.archiveSourceId && !projectReleasedArchive(record, pathname))) return false

  return Boolean(hasSectionPhoto(record, id) ||
    (record.archiveSourceId && replacements(record.pageDesign as PageDesign|undefined).includes(id)) ||
    (pathname === '/' && projected.kind === 'home' && homeMediaIds(record).includes(id)))
}

export async function GET(request: Request, { params }: { params: Promise<{ photo: string }> }) {
  const id = relationshipId((await params).photo)
  if (id === undefined || !isCmsConfigured()) return unavailable()
  const { default: config } = await import('@payload-config')
  const payload = await getPayload({ config })
  const authorized = await authorizePhotoAfterScheduling(() => runDuePublicationSchedules(payload), async () => {
    const { docs: [file] } = await payload.find({
      collection: MEDIA, depth: 0, limit: 1, where: { id: { equals: id } }, overrideAccess: true,
    })
    if (!file || typeof file.filename !== 'string' || typeof file.mimeType !== 'string') return
    const recordId = relationshipId(file.record)
    if (recordId === undefined || !publishedHomeImage(file, payload.config.serverURL)) return
    if (await releasedRecordUses(payload, recordId, id)) {
      return { file, filename: file.filename, mimeType: file.mimeType }
    }
  })
  if (!authorized) return unavailable()
  const { file, filename, mimeType } = authorized

  const req = await createLocalReq({ req: { headers: request.headers, signal: request.signal } }, payload)
  const upload = payload.collections[MEDIA].config.upload
  if (!upload) return unavailable()
  for (const handler of upload.handlers ?? []) {
    const response = await handler(req, {
      doc: file, headers: new Headers(), params: { collection: MEDIA, filename },
    })
    if (!(response instanceof Response)) continue
    if (!response.ok && response.status !== 304 && response.status !== 416) {
      await response.body?.cancel().catch(() => {})
      return unavailable()
    }
    const headers = new Headers(response.headers)
    headers.set('Cache-Control', 'no-store')
    headers.set('X-Content-Type-Options', 'nosniff')
    if (response.ok) headers.set('Content-Type', mimeType)
    return new Response(response.body, { headers, status: response.status })
  }
  return unavailable()
}
