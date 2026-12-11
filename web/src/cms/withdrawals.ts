import { createLocalReq, type CollectionAfterChangeHook, type CollectionBeforeDeleteHook, type CollectionConfig, type PayloadRequest } from 'payload'
import { CONTENT, relationshipId } from './access'
import { managedSchoolPath } from './fields'
import { advancePublicRevision } from './release-revision'

export const WITHDRAWALS = 'school-public-withdrawals'

export const PublicWithdrawals: CollectionConfig = {
  slug: WITHDRAWALS,
  admin: { hidden: true },
  access: { read: () => false, create: () => false, update: () => false, delete: () => false },
  fields: [{ name: 'pathname', type: 'text', required: true, unique: true }],
}

export async function currentPublicPath(req: PayloadRequest, id: number) {
  const { payload, transactionID } = req
  const read = await createLocalReq({ req: { transactionID } }, payload)
  const { docs: [published] } = await payload.find({
    collection: CONTENT, req: read, overrideAccess: true, draft: false, depth: 0, limit: 1,
    where: { and: [{ id: { equals: id } }, { _status: { equals: 'published' } }] },
    select: { pathname: true },
  })
  return managedSchoolPath(published?.pathname)
}

async function recordWithdrawal(req: PayloadRequest, pathname: string) {
  const { payload, transactionID } = req
  const write = await createLocalReq({ req: { transactionID } }, payload)
  const { docs } = await payload.find({
    collection: WITHDRAWALS, req: write, overrideAccess: true, depth: 0, limit: 1,
    where: { pathname: { equals: pathname } }, select: { id: true },
  })
  if (docs.length === 0) {
    await payload.create({
      collection: WITHDRAWALS, data: { pathname }, req: write, overrideAccess: true,
    })
  }
}

export const recordPublicationTransition: CollectionAfterChangeHook = async ({ doc, req, operation }) => {
  const previous = managedSchoolPath(req.context.schoolPreviousPublicPath)
  const id = relationshipId(doc.id)
  const writingRelease = req.context.schoolReleaseWrite === true || operation === 'create'
  if (id === undefined || (!previous && !writingRelease)) return doc
  const current = await currentPublicPath(req, id)
  if (previous && previous !== current) await recordWithdrawal(req, previous)
  if (previous !== current || (current && writingRelease)) await advancePublicRevision(req)
  return doc
}

export const withdrawDeletedPublication: CollectionBeforeDeleteHook = async ({ id: rawId, req }) => {
  const id = relationshipId(rawId)
  if (id === undefined) return
  const pathname = await currentPublicPath(req, id)
  if (pathname) {
    await recordWithdrawal(req, pathname)
    await advancePublicRevision(req)
  }
}
