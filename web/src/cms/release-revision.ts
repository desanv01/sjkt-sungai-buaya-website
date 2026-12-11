import { createLocalReq, type CollectionConfig, type Payload, type PayloadRequest } from 'payload'
import { lockSchoolReleaseRevision } from './workflow'

const REVISION = 'school-public-revision'
const key = 'routes'

export const PublicRevision: CollectionConfig = {
  slug: REVISION,
  admin: { hidden: true },
  access: { read: () => false, create: () => false, update: () => false, delete: () => false },
  fields: [
    { name: 'key', type: 'text', required: true, unique: true },
    { name: 'revision', type: 'number', required: true, min: 1 },
  ],
}

async function record(payload: Payload, req?: PayloadRequest) {
  const { docs: [current] } = await payload.find({
    collection: REVISION, req, overrideAccess: true, depth: 0, limit: 1,
    where: { key: { equals: key } }, select: { revision: true },
  })
  if (!current) return
  const revision = current.revision
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1) {
    throw new Error('The school public revision is invalid.')
  }
  return { id: current.id, revision }
}

export async function readSchoolPublicRevision(payload: Payload, req?: PayloadRequest): Promise<number> {
  return (await record(payload, req))?.revision ?? 0
}

export async function advancePublicRevision(req: PayloadRequest) {
  await lockSchoolReleaseRevision(req)
  const { payload, transactionID } = req
  const write = await createLocalReq({ req: { transactionID } }, payload)
  const current = await record(payload, write)
  if (current) {
    await payload.update({
      collection: REVISION, id: current.id, data: { key, revision: current.revision + 1 },
      req: write, overrideAccess: true,
    })
  } else {
    await payload.create({
      collection: REVISION, data: { key, revision: 1 }, req: write, overrideAccess: true,
    })
  }
}
