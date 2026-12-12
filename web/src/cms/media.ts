import { Forbidden, type CollectionConfig, type Where } from 'payload'
import { CONTENT, MEDIA, ownerOnly, readMedia, relationshipId, staffScope } from './access'
import { authorPhotoName, schoolImageTypes } from './author-photo'
import { privateDocumentName } from './private-document'
import { canPerformEditorialAction } from '../domain/publication'

export const privateMediaImages: Where = {
  mimeType: { in: schoolImageTypes },
}

export const PrivateMedia: CollectionConfig = {
  slug: MEDIA,
  labels: { singular: 'Media persendirian', plural: 'Media persendirian' },
  upload: {
    disableLocalStorage: true,
    mimeTypes: [...schoolImageTypes, 'application/pdf'],
    modifyResponseHeaders: ({ headers }) => {
      headers.set('Cache-Control', 'private, no-store')
      headers.set('Vary', 'Cookie, Authorization')
      headers.set('X-Content-Type-Options', 'nosniff')
      if (headers.get('Content-Type') === 'application/pdf') {
        headers.set('Content-Disposition', 'attachment')
      }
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
      const originalFilename = operation === 'update' ? originalDoc.filename : undefined
      const filename = data.filename ?? originalFilename
      const mimeType = data.mimeType ?? (operation === 'update' ? originalDoc.mimeType : undefined)
      const document = privateDocumentName(filename)

      // The storage adapter writes its metadata inside the request that created the media.
      if (authorPhotoName(filename) && req.context.schoolAuthorPhoto !== filename) throw new Forbidden()
      if ((document || mimeType === 'application/pdf') &&
          (!document || mimeType !== 'application/pdf' ||
            req.context.schoolPrivateDocument !== filename)) throw new Forbidden()
      if (operation === 'update') {
        if ((authorPhotoName(originalFilename) || privateDocumentName(originalFilename)) &&
            (originalFilename !== filename || req.context.skipCloudStorage !== true)) throw new Forbidden()
        return { ...data, record: originalDoc.record }
      }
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
