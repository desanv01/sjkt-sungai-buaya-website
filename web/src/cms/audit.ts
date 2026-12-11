import type { CollectionAfterChangeHook, CollectionConfig, PayloadRequest } from 'payload'
import { ownerOnly, relationshipId, staffScope } from './access'

export const AUDIT = 'school-editorial-audit'

export const auditActions = [
  'create', 'save', 'request-review', 'publish', 'unpublish', 'restore',
] as const

export type AuditAction = typeof auditActions[number]

export const EditorialAudit: CollectionConfig = {
  slug: AUDIT,
  admin: { defaultColumns: ['recordId', 'action', 'actorId', 'createdAt'] },
  access: { read: ownerOnly, create: () => false, update: () => false, delete: () => false },
  fields: [
    { name: 'recordId', type: 'number', required: true, index: true },
    { name: 'actorId', type: 'number', required: true, index: true },
    { name: 'action', type: 'select', required: true, options: [...auditActions] },
  ],
}

export function workflowAuditAction(req: PayloadRequest, action: AuditAction) {
  req.context.schoolEditorialAction = action
}

export const auditEditorialChange: CollectionAfterChangeHook = async ({ doc, operation, previousDoc, req }) => {
  const actor = staffScope(req.user)
  const recordId = relationshipId(doc.id)
  if (!actor || recordId === undefined) return doc
  const intended = req.context.schoolEditorialAction
  const action = auditActions.find((name) => name === intended) ??
    (req.context.isRestoringVersion ? 'restore' :
      doc.review === 'requested' && previousDoc?.review !== 'requested' ? 'request-review' :
      doc._status === 'published' ? 'publish' :
      operation === 'create' ? 'create' : 'save')

  await req.payload.create({
    collection: AUDIT,
    data: { recordId, actorId: actor.id, action },
    req, overrideAccess: true,
  })
  return doc
}
