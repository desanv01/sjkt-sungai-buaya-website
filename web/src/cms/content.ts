import { sql } from '@payloadcms/db-postgres'
import { APIError, Forbidden, type CollectionConfig } from 'payload'
import {
  CONTENT, MEDIA, STAFF, canCreateDraft, ownerOnly, protectContentOperation,
  readContent, readVersions, relationshipId, staffScope,
} from './access'
import { assertReleaseLinks } from './release-links'
import { assertHomePhotoConsent } from './home-photo-consent'
import { privateMediaImages } from './media'
import { archiveFields, protectArchiveLayout } from './archive-fields'
import { auditEditorialChange, workflowAuditAction } from './audit'
import { calendarDay, localized, managedSchoolPath, pagePath, schoolDraftPreviewPath } from './fields'
import { currentPublicPath, recordPublicationTransition, withdrawDeletedPublication } from './withdrawals'
import { editorialEndpoints, editorialTransaction, lockEditorialRecord } from './workflow'
import { eventField } from './event-fields'
import { projectEvent } from './event-projection'
import { profileField } from './profile-fields'

function eventPublicationIssue(doc: Record<string, unknown>) {
  if (doc.kind !== 'event') return
  const pathname = managedSchoolPath(doc.pathname)
  if (!pathname || pathname === '/kalendar' || !projectEvent(doc.event, doc.date)) {
    return 'Tetapkan laluan acara dan semak tarikh atau masa sebelum menerbitkan.'
  }
}

export const SchoolContent: CollectionConfig = {
  custom: { schoolPublicationIssue: eventPublicationIssue },
  slug: CONTENT,
  disableBulkEdit: true,
  disableBulkDelete: true,
  labels: { singular: 'Kandungan sekolah', plural: 'Kandungan sekolah' },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'kind', 'review', '_status', 'updatedAt'],
    preview: (doc) => schoolDraftPreviewPath(doc) ? `/staff/preview/${doc.id}` : null,
  },
  versions: { drafts: { validate: true }, maxPerDoc: 50 },
  lockDocuments: { duration: 300 },
  endpoints: editorialEndpoints,
  access: {
    create: canCreateDraft,
    read: readContent,
    readVersions,
    update: readContent,
    delete: ownerOnly,
  },
  hooks: {
    beforeOperation: [protectContentOperation, async ({ args, operation, req, overrideAccess }) => {
      if (!staffScope(req.user) && !overrideAccess) return args
      if (operation === 'delete' && !overrideAccess &&
          relationshipId((args as { id?: unknown }).id) === undefined) throw new Forbidden()
      if (operation === 'create') {
        const create = args as { data?: { kind?: string }; draft?: boolean }
        if (create.data?.kind === 'event') req.context.schoolReleaseWrite = !create.draft
      }
      if (operation === 'update') {
        const update = args as {
          id?: unknown
          data?: { _status?: string; home?: { activity?: { photos?: unknown; hideMountedPhotos?: unknown } } }
          draft?: boolean
        }
        const activity = update.data?.home?.activity
        req.context.schoolClearingHomeActivityPhotos = Array.isArray(activity?.photos) && activity.photos.length === 0 &&
          typeof activity.hideMountedPhotos !== 'boolean'
        const id = relationshipId(update.id)
        if (id === undefined && !overrideAccess) throw new Forbidden()
        if (id !== undefined) {
          await lockEditorialRecord(req, id)
          const previous = await currentPublicPath(req, id)
          req.context.schoolPreviousPublicPath = previous
        }
        req.context.schoolReleaseWrite = !update.draft || update.data?._status === 'published'
        if (req.context.schoolEditorialAction === undefined && !update.draft) {
          workflowAuditAction(req, update.data?._status === 'draft' ? 'unpublish' : 'publish')
        }
      }
      if (operation === 'restoreVersion') {
        req.context.schoolClearingHomeActivityPhotos = false
        req.context.schoolReleaseWrite = (args as { draft?: boolean }).draft !== true
        const versionId = relationshipId((args as { id?: unknown }).id)
        if (versionId === undefined) throw new Forbidden()
        const version = await req.payload.findVersionByID({
          collection: CONTENT, id: String(versionId), req, overrideAccess, depth: 0,
        })
        const id = relationshipId(version.parent)
        if (id === undefined) throw new Forbidden()
        await lockEditorialRecord(req, id)
        const previous = await currentPublicPath(req, id)
        req.context.schoolPreviousPublicPath = previous
      }
      return args
    }],
    afterChange: [async ({ doc, operation, req }) => {
      const creator = staffScope(req.user)
      if (operation !== 'create' || !creator || creator.role === 'owner') return doc
      const transaction = await editorialTransaction(req)
      await transaction.execute(sql`
        INSERT INTO school_staff_rels ("order", parent_id, path, school_content_id)
        SELECT coalesce(max("order"), 0) + 1, ${creator.id}, 'assignedRecords', ${doc.id}
        FROM school_staff_rels
        WHERE parent_id = ${creator.id} AND path = 'assignedRecords'
      `)
      return doc
    }, recordPublicationTransition, auditEditorialChange],
    beforeDelete: [async ({ id: rawId, req }) => {
      const id = relationshipId(rawId)
      if (id !== undefined) await lockEditorialRecord(req, id)
    }, withdrawDeletedPublication],
    beforeChange: [protectArchiveLayout, async ({ data, operation, originalDoc, req }) => {
      const candidate = data.pathname === undefined ? originalDoc?.pathname : data.pathname
      if (candidate && (data.pathname !== undefined || data.kind !== undefined)) {
        const pathname = managedSchoolPath(candidate)
        if (!pathname || (pathname === '/' && (data.kind ?? originalDoc?.kind) !== 'home')) {
          throw new APIError('Laluan ini dikhaskan untuk laman sekolah.', 400)
        }
        if (data.pathname !== undefined) data.pathname = pathname
      }
      const releasing = data._status === 'published'
        || (data._status === undefined && req.context.schoolReleaseWrite === true)
      if (releasing) {
        if((data.pageDesign??originalDoc?.pageDesign)?.archived)throw new APIError('Pulihkan halaman daripada arkib sebelum menerbitkan.',400)
        const release = { ...originalDoc, ...data, home: { ...originalDoc?.home, ...data.home } }
        await assertHomePhotoConsent(req, release)
        await assertReleaseLinks(req, release)
      }
      if ((data.kind ?? originalDoc?.kind) === 'event' && releasing) {
        const event = data.event === null ? null : { ...originalDoc?.event, ...data.event }
        const issue = eventPublicationIssue({
          kind: 'event', pathname: candidate, event, date: data.date === undefined ? originalDoc?.date : data.date,
        })
        if (issue) throw new APIError(issue, 400)
      }
      const staff = staffScope(req.user)
      if (staff?.role === 'contributor' && data._status !== 'draft') throw new Forbidden()
      // The admin form also submits the previous checkbox value on a row deletion.
      // Preserve the deletion until an editor explicitly re-enables inherited notices.
      if (staff && operation === 'update' && !req.context.isRestoringVersion &&
          (data.kind ?? originalDoc?.kind) === 'home' && originalDoc?.archiveSourceId &&
          originalDoc.home?.notices?.length && Array.isArray(data.home?.notices) && !data.home.notices.length) {
        data.home.hideMountedNotices = true
      }
      const activity = data.home?.activity
      const previousActivity = originalDoc?.home?.activity
      if (staff && operation === 'update' && (data.kind ?? originalDoc?.kind) === 'home' &&
          req.context.schoolClearingHomeActivityPhotos === true &&
          Array.isArray(previousActivity?.photos) && previousActivity.photos.length > 0 &&
          Array.isArray(activity?.photos) && activity.photos.length === 0) {
        activity.hideMountedPhotos = true
      }
      if (operation === 'update') data.author = originalDoc.author
      else if (staff) data.author = staff.id
      return data
    }],
  },
  fields: [
    { name: 'name', type: 'text', label: 'Nama dalam ruang kerja', required: true, maxLength: 180 },
    {
      name: 'kind', type: 'select', label: 'Jenis', required: true,
      options: [
        { label: 'Laman utama', value: 'home' },
        { label: 'Halaman', value: 'page' },
        { label: 'Pengumuman', value: 'notice' },
        { label: 'Aktiviti', value: 'activity' },
        { label: 'Acara kalendar', value: 'event' },
        { label: 'Profil', value: 'profile' },
      ],
    },
    {
      name: 'author', type: 'relationship', relationTo: STAFF, index: true,
      admin: { readOnly: true, position: 'sidebar' },
      access: { update: () => false },
    },
    {
      name: 'review', type: 'select', label: 'Semakan', defaultValue: 'working',
      options: [
        { label: 'Dalam penyediaan', value: 'working' },
        { label: 'Untuk semakan', value: 'requested' },
      ],
      admin: { position: 'sidebar' },
    },
    { name: 'parent', type: 'relationship', label: 'Halaman induk', relationTo: CONTENT },
    {
      ...pagePath('pathname', 'Laluan awam'),
      unique: true,
      access: {
        create: ({ req, data }) => staffScope(req.user)?.role === 'owner' ||
          (typeof req.context.schoolAuthorDraftPath === 'string' && req.context.schoolAuthorDraftPath === data?.pathname),
        update: ({ req }) => staffScope(req.user)?.role === 'owner',
      },
    },
    calendarDay('date', 'Tarikh'),
    ...archiveFields,
    { name: 'pageDesign', type: 'json', admin: { hidden: true } },
    localized('title', 'Tajuk', false, true),
    eventField,
    profileField,
    {
      name: 'sections', type: 'array', label: 'Bahagian halaman',
      fields: [
        localized('text', 'Teks', true, true),
        { name: 'design', type: 'json', admin: { hidden: true } },
        { name: 'layout', type: 'text', maxLength: 20 },
        { name: 'destination', type: 'text', maxLength: 512 },
        { name: 'photos', type: 'upload', label: 'Gambar', relationTo: MEDIA, filterOptions: privateMediaImages, hasMany: true },
      ],
    },
    {
      name: 'home', type: 'group', label: 'Laman utama',
      admin: { condition: (data) => data.kind === 'home' },
      fields: [
        localized('schoolName', 'Nama sekolah'),
        localized('greeting', 'Ucapan selamat datang', true),
        localized('seasonalGreeting', 'Ucapan perayaan', true),
        { name: 'banner', type: 'upload', label: 'Sepanduk', relationTo: MEDIA, filterOptions: privateMediaImages },
        {
          name: 'hideMountedNotices', type: 'checkbox', defaultValue: false,
          label: 'Sembunyikan pengumuman lalai',
          admin: { description: 'Jika senarai kosong, nyahpilih untuk memaparkan semula pengumuman asal laman utama yang diimport.' },
        },
        {
          name: 'notices', type: 'array', label: 'Pengumuman', maxRows: 25,
          fields: [
            localized('title', 'Tajuk'),
            { name: 'year', label: 'Tahun', type: 'number', min: 1900, max: 2200, required: true },
            calendarDay('date', 'Tarikh'),
            pagePath('href', 'Pautan'),
          ],
        },
        {
          name: 'shortcuts', type: 'array', label: 'Pautan perkhidmatan', maxRows: 25,
          fields: [localized('label', 'Label'), pagePath('href', 'Pautan')],
        },
        {
          name: 'activity', type: 'group', label: 'Aktiviti utama',
          fields: [
            localized('title', 'Tajuk'),
            localized('description', 'Penerangan', true),
            calendarDay('date', 'Tarikh'),
            pagePath('href', 'Pautan'),
            { name: 'photos', type: 'upload', label: 'Gambar', relationTo: MEDIA, filterOptions: privateMediaImages, hasMany: true },
            {
              name: 'hideMountedPhotos', type: 'checkbox', defaultValue: false,
              label: 'Sembunyikan gambar aktiviti lalai',
              admin: { description: 'Apabila tiada gambar pilihan yang boleh dipaparkan, kosongkan galeri laman utama.' },
            },
          ],
        },
      ],
    },
  ],
}
