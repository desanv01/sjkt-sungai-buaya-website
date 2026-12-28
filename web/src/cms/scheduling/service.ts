import { APIError, Forbidden, NotFound, createLocalReq, type Payload, type PayloadRequest } from 'payload'
import { CONTENT, STAFF, relationshipId, staffScope } from '../access'
import { assertReleaseLinks, MissingDestination } from '../release-links'
import { workflowAuditAction } from '../audit'
import { assertHomePhotoConsent, PendingHomePhoto } from '../home-photo-consent'
import { managedSchoolPath } from '../fields'
import { lockEditorialRecord, readWorkflowRecord } from '../workflow'
import { SCHEDULES } from './collection'
import { parseSchoolLocalMinute } from './time'

const activeStates = ['pending', 'awaiting-expiry']
type ScheduleAction = 'publish' | 'unpublish'
type ScheduleState = 'pending' | 'awaiting-expiry' | 'applied' | 'expired' |
  'cancelled' | 'superseded' | 'ineligible' | 'missed'

type Schedule = {
  id: number
  recordId: number
  actorId: number
  revisionId: number
  action: ScheduleAction
  state: ScheduleState
  dueAt: string
  expiresAt?: string | null
  releaseStamp?: string | null
}

async function transaction<T>(
  payload: Payload,
  mutate: (req: PayloadRequest) => Promise<T>,
) {
  const id = await payload.db.beginTransaction()
  if (id == null) throw new APIError('Transaksi jadual tidak dapat dimulakan.', 503)
  try {
    const req = await createLocalReq({ req: { transactionID: id } }, payload)
    const result = await mutate(req)
    await payload.db.commitTransaction(id)
    return result
  } catch (error) {
    await payload.db.rollbackTransaction(id)
    throw error
  }
}

export async function readLatestSchedule(payload: Payload, recordId: number, req?: PayloadRequest) {
  const { docs: [latest] } = await payload.find({
    collection: SCHEDULES, req, overrideAccess: true, depth: 0, limit: 1, sort: '-id',
    where: { recordId: { equals: recordId } },
  })
  return latest as Schedule | undefined
}

async function updateSchedule(req: PayloadRequest, id: number, data: Partial<Omit<Schedule, 'id'>>) {
  await req.payload.update({ collection: SCHEDULES, id, data, req, overrideAccess: true, depth: 0 })
}

async function currentReleaseStamp(req: PayloadRequest, recordId: number) {
  const { docs: [record] } = await req.payload.find({
    collection: CONTENT, req, overrideAccess: true, depth: 0, limit: 1, draft: false,
    where: { and: [{ id: { equals: recordId } }, { _status: { equals: 'published' } }] },
    select: { updatedAt: true, pathname: true },
  })
  if (record && managedSchoolPath(record.pathname) && typeof record.updatedAt === 'string') {
    return record.updatedAt
  }
}

async function scopedRevision(req: PayloadRequest, recordId: number) {
  const staff = staffScope(req.user)
  if (!staff || staff.role === 'contributor') throw new Forbidden()
  return { ...await readWorkflowRecord(req, recordId), staff }
}

function publicationIssue(payload: Payload, doc: Awaited<ReturnType<typeof readWorkflowRecord>>['doc']) {
  if (!('pathname' in doc && managedSchoolPath(doc.pathname))) return 'Kandungan ini memerlukan laluan awam sebelum dijadualkan.'
  const validate = payload.collections[CONTENT].config.custom?.schoolPublicationIssue
  // Content types can share their publish validation with the scheduler.
  const issue: unknown = typeof validate === 'function' ? validate(doc) : undefined
  return typeof issue === 'string' && issue ? issue : undefined
}

export async function changeSchedule(
  payload: Payload,
  user: PayloadRequest['user'],
  recordId: number,
  data: {
    action: string
    expectedRevision: unknown
    expectedSchedule?: unknown
    dueAt?: unknown
    expiresAt?: unknown
  },
  now = Date.now(),
) {
  const submittedBy = staffScope(user)
  if (!submittedBy || submittedBy.role === 'contributor') throw new Forbidden()
  return transaction(payload, async (req) => {
    await lockEditorialRecord(req, recordId)
    req.user = await loadActor(req, submittedBy.id)
    const { doc, revisionId, staff } = await scopedRevision(req, recordId)
    const last = await readLatestSchedule(payload, recordId, req)
    const expectedSchedule = relationshipId(data.expectedSchedule)
    if (expectedSchedule !== last?.id) {
      throw new APIError('Jadual ini telah berubah. Muat semula halaman.', 409)
    }
    if (data.action === 'cancel') {
      if (!last || !activeStates.includes(last.state)) {
        throw new APIError('Tiada jadual aktif untuk dibatalkan.', 409)
      }
      await updateSchedule(req, last.id, { state: 'cancelled' })
      return
    }
    if (data.action !== 'publish' && data.action !== 'unpublish') {
      throw new APIError('Pilih tindakan penerbitan.', 400)
    }
    if (relationshipId(revisionId) !== relationshipId(data.expectedRevision)) {
      throw new APIError('Versi simpanan telah berubah. Semak draf sebelum menjadualkan semula.', 409)
    }
    if (data.action === 'publish') {
      await assertHomePhotoConsent(req, doc)
      const issue = publicationIssue(payload, doc)
      if (issue) throw new APIError(issue, 400)
    }
    const dueAt = parseSchoolLocalMinute(data.dueAt)
    const wantsExpiry = data.expiresAt !== undefined && data.expiresAt !== ''
    const expiresAt = wantsExpiry ? parseSchoolLocalMinute(data.expiresAt) : undefined
    if (!dueAt || Date.parse(dueAt) <= now) throw new APIError('Pilih waktu akan datang.', 400)
    if (wantsExpiry && (data.action !== 'publish' || !expiresAt || expiresAt <= dueAt)) {
      throw new APIError('Waktu tamat mesti selepas waktu terbit.', 400)
    }
    const pinned = relationshipId(revisionId)
    const releaseStamp = data.action === 'unpublish' ? await currentReleaseStamp(req, recordId) : undefined
    if (pinned === undefined || (data.action === 'unpublish' && !releaseStamp)) {
      throw new APIError('Tiada versi yang boleh dijadualkan.', 409)
    }

    if (last && activeStates.includes(last.state)) await updateSchedule(req, last.id, { state: 'superseded' })
    await payload.create({
      collection: SCHEDULES, req, overrideAccess: true, depth: 0,
      data: {
        recordId, actorId: staff.id, revisionId: pinned, action: data.action,
        state: 'pending', dueAt, expiresAt, releaseStamp,
      },
    })
  })
}

async function loadActor(req: PayloadRequest, id: number): Promise<PayloadRequest['user']> {
  const { docs: [account] } = await req.payload.find({
    collection: STAFF, req, overrideAccess: true, limit: 1, depth: 0,
    where: { and: [{ id: { equals: id } }, { active: { equals: true } }] },
  })
  return account ? { ...account, collection: STAFF } : null
}

async function settle(payload: Payload, candidate: Schedule, cutoff: string) {
  await transaction(payload, async (req) => {
    await lockEditorialRecord(req, candidate.recordId)
    const schedule = await readLatestSchedule(payload, candidate.recordId, req)
    if (!schedule || schedule.id !== candidate.id || !activeStates.includes(schedule.state) ||
        schedule.dueAt > cutoff) return

    const expiry = schedule.state === 'awaiting-expiry'
    const publishing = schedule.action === 'publish' && !expiry
    if (publishing && schedule.expiresAt && schedule.expiresAt <= cutoff) {
      await updateSchedule(req, schedule.id, { state: 'missed' })
      return
    }

    req.user = await loadActor(req, schedule.actorId)
    if (!expiry) {
      try {
        const { doc, revisionId } = await scopedRevision(req, schedule.recordId)
        if (publishing && relationshipId(revisionId) !== schedule.revisionId) {
          await updateSchedule(req, schedule.id, { state: 'superseded' })
          return
        }
        if (publishing) {
          await assertHomePhotoConsent(req, doc)
          await assertReleaseLinks(req, doc)
        }
        if (publishing && publicationIssue(payload, doc)) {
          await updateSchedule(req, schedule.id, { state: 'ineligible' })
          return
        }
      } catch (error) {
        if (!(error instanceof MissingDestination || error instanceof PendingHomePhoto || error instanceof Forbidden || error instanceof NotFound)) {
          throw error
        }
        await updateSchedule(req, schedule.id, { state: 'ineligible' })
        return
      }
    }

    if (!publishing && (!schedule.releaseStamp ||
      await currentReleaseStamp(req, schedule.recordId) !== schedule.releaseStamp)) {
      await updateSchedule(req, schedule.id, { state: 'superseded' })
      return
    }

    // Expiry enforces the window already installed with the release.
    // Explicit future withdrawals still require the scheduling actor's current access.
    workflowAuditAction(req, publishing ? 'publish' : 'unpublish')
    await payload.update({
      collection: CONTENT, id: schedule.recordId, req, depth: 0,
      draft: false, overrideAccess: expiry,
      data: { _status: publishing ? 'published' : 'draft', review: 'working' },
    })
    if (publishing && schedule.expiresAt) {
      const releaseStamp = await currentReleaseStamp(req, schedule.recordId)
      if (!releaseStamp) throw new Error('Scheduled publication has no public revision.')
      await updateSchedule(req, schedule.id, { state: 'awaiting-expiry', dueAt: schedule.expiresAt, releaseStamp })
    } else {
      await updateSchedule(req, schedule.id, { state: expiry ? 'expired' : 'applied' })
    }
  })
}

/** Called before obtaining the public snapshot or its cache revision. */
export async function runDuePublicationSchedules(payload: Payload, now = Date.now()) {
  if (!payload.collections[SCHEDULES]) return
  const cutoff = new Date(now).toISOString()
  const { docs } = await payload.find({
    collection: SCHEDULES, overrideAccess: true, depth: 0, pagination: false,
    sort: ['dueAt', 'id'],
    where: { and: [{ state: { in: activeStates } }, { dueAt: { less_than_equal: cutoff } }] },
  })
  const failures: Error[] = []
  for (const candidate of docs as Schedule[]) {
    try {
      await settle(payload, candidate, cutoff)
    } catch (error) {
      // Each failed transaction rolls back. Keep it due while settling the rest.
      failures.push(new Error('Schedule ' + candidate.id + ' failed to settle.', { cause: error }))
    }
  }
  if (failures.length) {
    throw new AggregateError(failures, failures.map(({ message }) => message).join(' '))
  }
}
