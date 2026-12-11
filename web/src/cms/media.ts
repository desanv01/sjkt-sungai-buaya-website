import { Forbidden, type CollectionConfig } from 'payload'
import { CONTENT, MEDIA, ownerOnly, readMedia, relationshipId, staffScope } from './access'
import { canPerformEditorialAction } from '../domain/publication'

export const PrivateMedia: CollectionConfig = {
  slug: MEDIA,
  labels: { singular: 'Media persendirian', plural: 'Media persendirian' },
  upload: {
    disableLocalStorage: true,
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    modifyResponseHeaders: ({ headers }) => {
      headers.set('Cache-Control', 'private, no-store')
      headers.set('Vary', 'Cookie, Authorization')
      headers.set('X-Content-Type-Options', 'nosniff')
      return headers
    },
  },
  access: {
    create: ({ req }) => canPerformEditorialAction(staffScope(req.user), 'upload-private'),
    read: readMedia,
    update: ownerOnly,
    delete: ownerOnly,
  },
  hooks: {
    beforeChange: [async ({ data, operation, originalDoc, req }) => {
      if (operation === 'update') return { ...data, record: originalDoc.record }
      const record = relationshipId(data.record)
      if (record === undefined) throw new Forbidden()
      const staff = staffScope(req.user)
      if (staff?.role === 'owner') return data
      const result = await req.payload.find({
        collection: CONTENT, where: { id: { equals: record } }, depth: 0, limit: 1,
        req, overrideAccess: false,
      })
      if (result.docs.length === 0) throw new Forbidden()
      return data
    }],
  },
  fields: [
    {
      name: 'record', label: 'Kandungan berkaitan', type: 'relationship', relationTo: CONTENT,
      required: true, index: true, access: { update: () => false },
    },
    { name: 'alt', label: 'Teks alternatif', type: 'text', required: true, maxLength: 300 },
  ],
}
