import type { PageDesign, SectionDesign } from '../domain/page-design'
import { sql } from '@payloadcms/db-postgres'
import { APIError, Forbidden, NotFound, type Endpoint, type PayloadRequest } from 'payload'
import type { Localized } from '../domain/public'
import { CONTENT, relationshipId, staffScope } from './access'
import { restoreHomeFields } from './staff-revisions'
import { workflowAuditAction } from './audit'

const actions = ['save', 'request-review', 'publish', 'unpublish', 'restore'] as const
type WorkflowAction = typeof actions[number]

export async function editorialTransaction(req: PayloadRequest) {
  const connection = req.payload.db as typeof req.payload.db & {
    sessions: Record<string, { db: { execute: (statement: ReturnType<typeof sql>) => Promise<unknown> } }>
  }
  const key = await req.transactionID
  const transaction = key != null ? connection.sessions?.[key]?.db : undefined
  if (!transaction) throw new APIError('The editorial transaction could not start.', 503)
  return transaction
}

async function lock(req: PayloadRequest, namespace: number, id: number) {
  const transaction = await editorialTransaction(req)
  await transaction.execute(sql`select pg_advisory_xact_lock(${namespace}::integer, ${id}::integer)`)
}

export function lockEditorialRecord(req: PayloadRequest, id: number) {
  return lock(req, 14819156, id)
}

export function lockSchoolReleaseRevision(req: PayloadRequest) {
  return lock(req, 14819158, 1)
}

export async function readWorkflowRecord(req: PayloadRequest, id: number) {
  const { docs: [doc] } = await req.payload.find({
    collection: CONTENT, where: { id: { equals: id } },
    req, overrideAccess: false, depth: 0, limit: 1, draft: true,
  })
  if (!doc) throw new NotFound()

  const { docs: [latest] } = await req.payload.findVersions({
    collection: CONTENT, where: { parent: { equals: id } },
    req, overrideAccess: false, depth: 0, limit: 1, sort: '-id',
  })
  if (!latest) throw new NotFound()
  const snapshot = latest.version as typeof latest.version & {
    name: string
    kind: string
    pathname?: string
    date?: string
    pageDesign?: PageDesign
    archiveSource?: unknown
    parent?: unknown
    sections?: { id?: string; design?:SectionDesign; text?: Partial<Localized>; photos?: unknown[] }[]
    profile?: unknown
    home?: Record<string, unknown>
    archiveSourceId?: string
    archiveEdits?: { id?: string; sourceKey: string; label: string; value?: string }[]
    title?: Partial<Localized>
    _status?: 'draft' | 'published'
    review?: 'working' | 'requested'
  }
  return { doc: { ...snapshot, id: doc.id }, revisionId: latest.id }
}

function getCommand(input: unknown) {
  if (!input || typeof input !== 'object') throw new APIError('An editorial command is required.', 400)
  const data = input as Record<string, unknown>
  const action = actions.find((value) => value === data.action)
  const expectedRevision = relationshipId(data.expectedRevision)
  if (!action || expectedRevision === undefined) throw new APIError('An action and saved revision are required.', 400)

  const restoreVersion = relationshipId(data.restoreVersion)
  if (action === 'restore' && restoreVersion === undefined) throw new APIError('Choose a revision to restore.', 400)

  const patch: { en?: string; name?: string; title?: { ms: string; ta?: string } } = {}
  // API callers may request review of an unchanged revision. If any field
  // is submitted, validate and write all title edits in the same locked update.
  const hasEdits = ['name', 'titleMs', 'titleTa', 'titleEn'].some(key => Object.hasOwn(data, key))
  if (action === 'save' || (action === 'request-review' && hasEdits)) {
    if (typeof data.name !== 'string' || !data.name.trim() || data.name.length > 180 ||
        typeof data.titleMs !== 'string' || !data.titleMs.trim() || data.titleMs.length > 240 ||
        (data.titleTa !== undefined && (typeof data.titleTa !== 'string' || data.titleTa.length > 240))) {
      throw new APIError('Enter a name and a Malay title within the allowed length.', 400)
    }
    if (data.titleEn !== undefined) {
      if (typeof data.titleEn !== 'string' || data.titleEn.length > 240) throw new APIError('Check the English title.', 400)
      patch.en = data.titleEn.trim()
    }
    patch.name = data.name.trim()
    patch.title = { ms: data.titleMs.trim(), ta: typeof data.titleTa === 'string' ? data.titleTa.trim() : '' }
  }
  return { action, expectedRevision, restoreVersion, patch }
}

function needsPublisher(action: WorkflowAction) {
  return action === 'publish' || action === 'unpublish' || action === 'restore'
}

export async function runEditorialWorkflow(
  req: PayloadRequest, id: number, input: unknown,
  draftPatch?: (doc: Awaited<ReturnType<typeof readWorkflowRecord>>['doc']) => Promise<Record<string, unknown>>,
) {
  const staff = staffScope(req.user)
  if (!staff) throw new Forbidden()
  const { action, expectedRevision, restoreVersion, patch } = getCommand(input)
  if (needsPublisher(action) && staff.role === 'contributor') throw new Forbidden()

  const db = req.payload.db
  const transactionID = await db.beginTransaction()
  if (transactionID == null) throw new APIError('The editorial transaction could not start.', 503)
  req.transactionID = transactionID
  try {
    await lockEditorialRecord(req, id)
    const { doc, revisionId } = await readWorkflowRecord(req, id)
    if (Number(revisionId) !== expectedRevision) {
      throw new APIError('This record changed. Reload the saved revision before submitting again.', 409)
    }
    // Only Home in the family pilot depends on the independently published board.
    // Hold both locks until commit, in the same order as editionSession().
    if (process.env.SCHOOL_V3_FAMILY === 'true' && action === 'publish' && doc.kind === 'home') {
      await lock(req, 14819159, id)
      const transaction = await editorialTransaction(req)
      const result = await transaction.execute(sql`
        SELECT coalesce(max(revision),0) AS latest,
          coalesce(max(revision) FILTER (WHERE state='published'),0) AS live
        FROM school_home_editions WHERE record_id=${id}
      `) as {rows: {latest:number;live:number}[]}
      const {latest,live} = result.rows[0]
      if ((input as Record<string,unknown>).companion !== [id,latest,live].join('.')) {
        throw new APIError('Home sources changed. Review both drafts again.',409)
      }
    }
    workflowAuditAction(req, action)

    if (action === 'restore' && restoreVersion !== undefined) {
      const version = await req.payload.findVersionByID({
        collection: CONTENT, id: String(restoreVersion), req, overrideAccess: false, depth: 0,
      })
      if (relationshipId(version.parent) !== id) throw new NotFound()
      // Restore editable content through an ordinary draft update. The local restore
      // helper drops the draft flag. A publisher may not replace an owner-managed
      // path, source attachment, author or grant with an older value.
      const source = version.version as Record<string, unknown>
      if (source.kind !== doc.kind) throw new APIError('The page type has changed.', 409)
      const restoredFields = Object.fromEntries(
        ['name', 'title', 'date', 'sections', 'event', 'profile']
          .filter(field => Object.hasOwn(source, field)).map(field => [field, source[field]]),
      )
      const previous = (source.pageDesign ?? {}) as PageDesign
      restoredFields.pageDesign = {
        ...previous, parentPath:doc.pageDesign?.parentPath, archived:doc.pageDesign?.archived,
        hideFromNavigation:doc.pageDesign?.hideFromNavigation,
      }
      if (doc.kind === 'home' && Object.hasOwn(source, 'home')) {
        restoredFields.home = restoreHomeFields(doc.home, source.home, staff.role)
      }
      if (doc.archiveSourceId && source.archiveSourceId === doc.archiveSourceId) {
        const values = new Map<string, string>()
        if (Array.isArray(source.archiveEdits)) {
          for (const row of source.archiveEdits) if (typeof row?.sourceKey === 'string' && typeof row.value === 'string') {
            values.set(row.sourceKey, row.value)
          }
        }
        restoredFields.archiveEdits = doc.archiveEdits?.map(row =>
          row.sourceKey && values.has(row.sourceKey) ? { ...row, value: values.get(row.sourceKey) } : row)
      }
      const restored = await req.payload.update({
        collection: CONTENT, id, req, overrideAccess: false, draft: true, depth: 0, overrideLock: false,
        data: { ...restoredFields, review: 'working', _status: 'draft' },
      })
      if (restored._status !== 'draft') throw new APIError('A private restore is required.', 409)
    } else {
      const { en, ...fields } = patch
      const draft = action === 'save' || action === 'request-review'
      await req.payload.update({
        collection: CONTENT, id, req, overrideAccess: false, depth: 0, draft, overrideLock: false,
        data: {
          ...fields,
          ...(en !== undefined && en !== (doc.pageDesign?.en ?? '') ? {pageDesign: {...doc.pageDesign, en}} : {}),
          ...(action === 'save' && draftPatch ? await draftPatch(doc) : {}),
          _status: action === 'publish' ? 'published' : 'draft',
          review: action === 'request-review' ? 'requested' : 'working',
        },
      })
    }

    const saved = await readWorkflowRecord(req, id)
    await db.commitTransaction(transactionID)
    return { revisionId: saved.revisionId, status: saved.doc._status, review: saved.doc.review }
  } catch (error) {
    await db.rollbackTransaction(transactionID)
    throw error
  } finally {
    delete req.context.schoolEditorialAction
    delete req.transactionID
  }
}

const privateHeaders = { 'Cache-Control': 'private, no-store' }

export const editorialEndpoints: Endpoint[] = [
  {
    path: '/:id/workflow',
    method: 'get',
    handler: async (req) => {
      if (!staffScope(req.user)) throw new Forbidden()
      const id = relationshipId(req.routeParams?.id)
      if (id === undefined) throw new NotFound()
      const { doc, revisionId } = await readWorkflowRecord(req, id)
      return Response.json({ revisionId, status: doc._status, review: doc.review }, { headers: privateHeaders })
    },
  },
  {
    path: '/:id/workflow',
    method: 'post',
    handler: async (req) => {
      if (!staffScope(req.user)) throw new Forbidden()
      const id = relationshipId(req.routeParams?.id)
      if (id === undefined) throw new NotFound()
      const command = await req.json?.().catch(() => undefined)
      const saved = await runEditorialWorkflow(req, id, command)
      return Response.json(saved, { headers: privateHeaders })
    },
  },
]
