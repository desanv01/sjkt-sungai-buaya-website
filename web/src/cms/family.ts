import 'server-only'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { getPayload, type Payload, type TypedUser } from 'payload'
import { cache } from 'react'
import { requireCmsSettings } from '@/cms-settings'
import { boardFiles, filePrefix, originalBoard, type Board, type Snapshot, type State } from '@/domain/family'
import { findPublicPage } from '@/lib/public/routes'
import { readPublishedArchive } from '@/lib/public/published-archive'
import { isSchoolPath } from './fields'
import { CONTENT, staffScope } from './access'
import { EditionError, object, validateBoard } from './family-input'
import { maxUploadBytes, storeStaffUpload } from './staff-upload'

export function pilotEnabled() {
  if (process.env.SCHOOL_V3_FAMILY !== 'true') return false
  const settings = requireCmsSettings()
  return [settings.origin, settings.databaseUrl, settings.s3.endpoint].every(value =>
    ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(value).hostname))
}

export async function pilotPayload() {
  if (!pilotEnabled()) throw new EditionError('Unavailable.', 404)
  const { default: config } = await import('@payload-config')
  return getPayload({ config })
}

export async function homeEditor(payload: Payload, user: TypedUser | null) {
  if (!pilotEnabled() || !user) return
  const staff = staffScope(user)
  if (!staff || (staff.role !== 'owner' && !staff.assignedRecordIds.size)) return
  const { docs: [home] } = await payload.find({
    collection: CONTENT, user, overrideAccess: false, draft: true, limit: 1, depth: 0,
    select: { id: true }, where: { and: [{ kind: { equals: 'home' } }, { pathname: { equals: '/' } }] },
  })
  if (!home || (staff.role !== 'owner' && !staff.assignedRecordIds.has(String(home.id)))) return
  return { payload, staff, user, record: Number(home.id) }
}
type Editor = NonNullable<Awaited<ReturnType<typeof homeEditor>>>
type Cut = { revision: number; document: Board; state: State; created_at: Date }
type Client = import('pg').PoolClient

export const readEdition = cache(async (): Promise<Board | undefined> => {
  if (!pilotEnabled()) return
  const payload = await pilotPayload()
  // The original mounted homepage can remain live while its imported Payload row is still a draft.
  // Read only the identifier of that row. Never project any of its draft fields to visitors.
  const { rows: [row] } = await payload.db.pool.query<{ document: Board | null }>(`
    SELECT (SELECT document FROM school_home_editions
            WHERE record_id = c.id AND state = 'published' ORDER BY revision DESC LIMIT 1) AS document
    FROM school_content c WHERE c.kind = 'home' AND c.pathname = '/'
      AND (c._status = 'published' OR NOT EXISTS (
        SELECT 1 FROM school_public_withdrawals WHERE pathname = '/'
      )) LIMIT 1`)
  return row ? row.document ?? originalBoard : undefined
})

async function latest(db: Client, record: number): Promise<Snapshot> {
  const { rows: [top] } = await db.query<Cut>(
    'SELECT revision, document, state FROM school_home_editions WHERE record_id = $1 ORDER BY revision DESC LIMIT 1', [record])
  const history = await db.query<Pick<Cut, 'revision' | 'state' | 'created_at'>>(`
    SELECT revision, state, created_at FROM (
      (SELECT revision, state, created_at FROM school_home_editions WHERE record_id = $1 ORDER BY revision DESC LIMIT 50)
      UNION (SELECT revision, state, created_at FROM school_home_editions WHERE record_id = $1 AND state = 'published' ORDER BY revision DESC LIMIT 30)
      UNION (SELECT revision, state, created_at FROM school_home_editions WHERE record_id = $1 ORDER BY revision LIMIT 1)
    ) h ORDER BY revision DESC`, [record])
  return {
    revision: top.revision, board: top.document, status: top.state,
    live: history.rows.find(row => row.state === 'published')!.revision,
    history: history.rows.map(row => ({ revision: row.revision, status: row.state, at: row.created_at.toISOString() })),
  }
}

async function checkBannerLinks(db: Client, board: Board) {
  const paths = new Set(board.slides.map(row => row.href).filter(path => path.startsWith('/')))
  if (!paths.size) return
  await db.query('SELECT pg_advisory_xact_lock(14819158, 1)')
  const invalid = () => new EditionError('Choose an available visitor page for the banner link.')
  for (const href of paths) {
    const destination = href.split(/[?#]/u, 1)[0].replace(/\/$/u, '') || '/'
    if (!isSchoolPath(destination) || /^\/(?:staff|admin|api|school-media)(?:\/|$)/u.test(destination)) throw invalid()
    if (destination.startsWith('/khabar/')) {
      if (!board.stories.some(story => '/khabar/' + story.id === destination)) throw invalid()
      continue
    }
    const { rows: [route] } = await db.query<{released:boolean; withdrawn:boolean}>(`
      SELECT EXISTS(SELECT 1 FROM school_content WHERE pathname=$1 AND _status='published') AS released,
        EXISTS(SELECT 1 FROM school_public_withdrawals WHERE pathname=$1) AS withdrawn`, [destination])
    if (route.released) continue
    if (route.withdrawn) throw invalid()
    if (destination === '/' || findPublicPage(destination.slice(1))) continue
    if (!(await readPublishedArchive())?.pages.some(page => page.pathname === destination)) throw invalid()
  }
}

async function checkReferences(db: Client, record: number, board: Board) {
  const paths = [...boardFiles(board)]
  if (!paths.length) return
  const keys = paths.map(path => path.slice(filePrefix.length).split('.')[0])
  const { rows } = await db.query<{file_key: string; is_pdf: boolean}>(`
    SELECT f.file_key, f.is_pdf FROM school_home_files f
    JOIN private_media m ON m.id = f.media_id AND m.record_id = f.record_id
    WHERE f.record_id = $1 AND f.file_key = ANY($2::uuid[])`, [record, keys])
  const valid = new Set(rows.map(file => filePrefix + file.file_key + (file.is_pdf ? '.pdf' : '.webp')))
  if (paths.some(path => !valid.has(path))) throw new EditionError('A file is unavailable. Choose another upload.')
}

export async function editionSession(editor: Editor, input?: unknown) {
  const { payload, staff, record } = editor
  const db = await payload.db.pool.connect()
  try {
    await db.query('BEGIN')
    await db.query('SELECT pg_advisory_xact_lock(14819159, $1::integer)', [record])
    await db.query(`INSERT INTO school_home_editions (record_id,staff_id,state,document)
      SELECT $1,$2,'published',$3::jsonb WHERE NOT EXISTS (SELECT 1 FROM school_home_editions WHERE record_id = $1)`,
      [record, staff.id, JSON.stringify(originalBoard)])
    let head = await latest(db, record)
    if (input !== undefined) {
      const cmd = object(input)
      if (cmd.revision !== head.revision) throw new EditionError('This page changed in another session. Reload to review the latest revision.', 409)
      const owner = staff.role === 'owner'
      let source = head.revision
      let next: State = 'draft'
      let board = head.board
      switch (cmd.action) {
        case 'save':
          board = validateBoard(cmd.board)
          if (!owner && !staff.mayCreateDrafts && board.stories.some(post => !head.board.stories.some(row => row.id === post.id))) {
            throw new EditionError('You can edit existing posts only.', 403)
          }
          if (!owner && (board.seconds !== head.board.seconds || board.motion !== head.board.motion ||
              !isDeepStrictEqual(head.board.slides, board.slides))) throw new EditionError('Only the owner can change the banner.', 403)
          break
        case 'submit':
          next = 'review'
          board = validateBoard(head.board, true)
          break
        case 'publish':
          if (!owner) throw new EditionError('Only the owner can publish this homepage.', 403)
          if (head.status !== 'review') throw new EditionError('Review the saved version before publishing.', 409)
          next = 'published'
          break
        case 'restore-banners':
        case 'restore': {
          if (!owner) throw new EditionError('Only the owner can restore a version.', 403)
          if (!Number.isSafeInteger(cmd.restore)) throw new EditionError('Choose an earlier revision.')
          const { rows: [old] } = await db.query<Cut>('SELECT document,revision FROM school_home_editions WHERE record_id=$1 AND revision=$2', [record, cmd.restore])
          if (!old) throw new EditionError('This version is unavailable.', 404)
          source = old.revision
          board = cmd.action === 'restore-banners' ? { ...old.document, stories: head.board.stories } : old.document
          break
        }
        default: throw new EditionError('Unknown action.')
      }
      if (next !== 'draft') await checkBannerLinks(db, board)
      await checkReferences(db, record, board)
      await db.query(`INSERT INTO school_home_editions (record_id,staff_id,state,document,source_revision)
        VALUES ($1,$2,$3,$4::jsonb,$5)`, [record, staff.id, next, JSON.stringify(board), source])
      head = await latest(db, record)
    }
    await db.query('COMMIT')
    return head
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {})
    throw e
  } finally { db.release() }
}

export async function receiveFile(editor: Editor, request: Request) {
  const form = await request.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof File) || !file.size || file.size > maxUploadBytes) throw new EditionError('Choose an image or PDF up to 10 MiB.')
  const pdf = file.type === 'application/pdf' || /\.pdf$/iu.test(file.name)
  const { payload, user, staff, record } = editor
  const stored = await storeStaffUpload(payload, user, record, pdf ? 'School PDF' : 'School image', pdf ? 'document' : 'photo',
    Buffer.from(await file.arrayBuffer()))
  if (stored instanceof Response) throw new EditionError((await stored.json()).message, stored.status)
  const { rows: [row] } = await payload.db.pool.query<{file_key: string}>(`
    INSERT INTO school_home_files(file_key,media_id,record_id,staff_id,is_pdf) VALUES ($1,$2,$3,$4,$5)
    ON CONFLICT(record_id,media_id) DO UPDATE SET media_id=EXCLUDED.media_id RETURNING file_key`,
    [randomUUID(), stored.id, record, staff.id, pdf])
  return { src: filePrefix + row.file_key + (pdf ? '.pdf' : '.webp') }
}

export async function familyAPI(request: Request, upload = false) {
  try {
    const payload = await pilotPayload()
    if (request.method === 'POST') {
      if (request.headers.get('origin') !== requireCmsSettings().origin) throw new EditionError('Invalid origin.', 403)
      const length = Number(request.headers.get('content-length'))
      if (!Number.isSafeInteger(length) || length < 1 || length > (upload ? maxUploadBytes + 32768 : 4_000_000)) {
        throw new EditionError('Request too large or missing its length.', 413)
      }
      const type = request.headers.get('content-type')?.split(';')[0]
      if (type !== (upload ? 'multipart/form-data' : 'application/json')) throw new EditionError('Invalid request type.', 415)
    }
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) throw new EditionError('Sign in again to continue.', 401)
    const editor = await homeEditor(payload, user)
    if (!editor) throw new EditionError('This homepage is not assigned to you.', 403)
    const result = upload ? await receiveFile(editor, request) :
      await editionSession(editor, request.method === 'GET' ? undefined : await request.json().catch(() => null))
    return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (e) {
    if (e instanceof EditionError) return Response.json({ error: e.message }, { status: e.status })
    console.error('Home edition failed', e instanceof Error ? e.name + ' ' + e.message.slice(0, 120) : 'unknown')
    return Response.json({ error: 'Could not complete the request. Please try again.' }, { status: 503 })
  }
}
