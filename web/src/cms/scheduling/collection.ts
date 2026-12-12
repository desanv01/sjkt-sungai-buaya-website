import type { CollectionConfig } from 'payload'

export const SCHEDULES = 'school-publication-schedules'

export const PublicationSchedules: CollectionConfig = {
  slug: SCHEDULES,
  lockDocuments: false,
  admin: { hidden: true },
  access: { read: () => false, create: () => false, update: () => false, delete: () => false },
  fields: [
    { name: 'recordId', type: 'number', required: true, index: true, min: 1 },
    { name: 'actorId', type: 'number', required: true, min: 1 },
    { name: 'revisionId', type: 'number', required: true, min: 1 },
    { name: 'action', type: 'select', required: true, options: ['publish', 'unpublish'] },
    { name: 'state', type: 'select', required: true, options: [
      'pending', 'awaiting-expiry', 'applied', 'expired', 'cancelled', 'superseded', 'ineligible', 'missed',
    ] },
    { name: 'dueAt', type: 'date', required: true, index: true },
    { name: 'expiresAt', type: 'date' },
    { name: 'releaseStamp', type: 'date' },
  ],
}
