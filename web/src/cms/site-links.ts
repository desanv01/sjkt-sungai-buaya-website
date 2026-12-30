import { sql } from '@payloadcms/db-postgres'
import { APIError, Forbidden, type Endpoint, type Field, type GlobalConfig, type Payload, type PayloadRequest, type TextField, type TypedUser } from 'payload'
import { isLinkIcon, projectSiteLinks, publicLinkPath, publicShortcutPath, type SiteLinkOverrides, type StoredLinks } from './link-options'
export { publicLinkPath, type SiteLinkOverrides } from './link-options'
import { relationshipId, staffScope } from './access'
import { advancePublicRevision, readSchoolPublicRevision } from './release-revision'
import { isStaffGoogleEnabled } from './google-auth-config'
import { editorialTransaction, lockSchoolReleaseRevision } from './workflow'
import { assertReleaseLinks } from './release-links'

export const SITE_LINKS = 'school-site-links'
export const SITE_LINKS_PREVIEW = '/staff/site-links'

function target(required: boolean, shortcut: boolean): TextField {
  return {
    name: 'href', type: 'text', label: 'Laluan awam', required, maxLength: 240,
    admin: { description: 'Contoh /kalendar. Pautan hanya muncul jika halaman boleh dibuka oleh pelawat.' },
    validate: (value) => (!value && !required) || Boolean(shortcut ? publicShortcutPath(value) : publicLinkPath(value)) || 'Gunakan laluan halaman awam, seperti /kalendar.',
  }
}

function linkFields(required = false, shortcut = false): Field[] {
  return [
    { name:'label', label:'Label', type:'group', fields:[
      {name:'ms', type:'text', label:'Bahasa Melayu', maxLength:240, required:true},
      {name:'ta', type:'text', label:'தமிழ்', maxLength:240},
      {name:'en', type:'text', label:'English', maxLength:240},
    ] },
    target(required, shortcut),
    { name:'hidden', type:'checkbox', label:'Sembunyikan', defaultValue:false },
    { name:'newTab', type:'checkbox', label:'Buka dalam tab baharu', defaultValue:false },
    { name:'icon', type:'text', label:'Ikon', maxLength:16, validate:(value:unknown) => !value || isLinkIcon(value) || 'Pilih ikon sekolah.' },
  ]
}

const owner = ({ req }: { req: PayloadRequest }) => staffScope(req.user)?.role === 'owner'

async function readSiteLinksRevision(req: PayloadRequest) {
  const { docs: [latest] } = await req.payload.findGlobalVersions({
    slug: SITE_LINKS, req, overrideAccess: false, sort: '-id', limit: 1, depth: 0,
  })
  return { revision: latest ? relationshipId(latest.id) ?? 0 : 0, draft: latest?.version ?? null }
}

function siteLinksData(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new APIError('Semak pautan yang dimasukkan.', 400)
  const { customNavigation, customShortcuts, navigation, shortcuts } = value as Record<string, unknown>
  if (typeof customNavigation !== 'boolean' || typeof customShortcuts !== 'boolean' ||
      !Array.isArray(navigation) || !Array.isArray(shortcuts)) throw new APIError('Semak pautan yang dimasukkan.', 400)
  return { customNavigation, customShortcuts, navigation, shortcuts }
}

const privateSiteLinks = { 'Cache-Control': 'private, no-store' }
const siteLinksCommands: Endpoint[] = [
  {
    method: 'get', path: '/workflow', handler: async (req) => {
      if (!req.user) return new Response(null, { status: 401, headers: privateSiteLinks })
      if (!owner({ req })) throw new Forbidden()
      const { revision, draft } = await readSiteLinksRevision(req)
      const publicRevision = await readSchoolPublicRevision(req.payload, req)
      return Response.json({ revision, draft, publicRevision }, { headers: { ...privateSiteLinks, ETag: '"' + revision + '"' } })
    },
  },
  {
    method: 'post', path: '/workflow', handler: async (req) => {
      if (!req.user) return new Response(null, { status: 401, headers: privateSiteLinks })
      if (!owner({ req })) throw new Forbidden()
      const from = req.headers.get('if-match')
      if (from === null) throw new APIError('A saved revision is required.', 428)
      if (!/^"\d{1,10}"$/.test(from)) throw new APIError('An invalid revision was supplied.', 400)
      const input = await req.json?.().catch(() => null) as { action?: unknown; data?: unknown; publicRevision?: unknown; confirmed?: unknown } | null
      if (input?.action !== 'save' && input?.action !== 'publish') throw new APIError('Pilih tindakan yang sah.', 400)
      const db = req.payload.db
      const transactionID = await db.beginTransaction()
      if (transactionID == null) throw new APIError('The site links transaction could not start.', 503)
      req.transactionID = transactionID
      try {
        const tx = await editorialTransaction(req)
        await tx.execute(sql`select pg_advisory_xact_lock(14819161, 1)`)
        const current = await readSiteLinksRevision(req)
        if (from !== '"' + current.revision + '"') throw new APIError('Site links changed. Reload the saved revision.', 412)
        const saving = input.action === 'save'
        const data = siteLinksData(saving ? input.data : current.draft)
        if (!saving) {
          if (input.confirmed !== true || !Number.isSafeInteger(input.publicRevision)) {
            throw new APIError('Review the published and proposed links before publishing.', 428)
          }
          await lockSchoolReleaseRevision(req)
          if (input.publicRevision !== await readSchoolPublicRevision(req.payload, req)) {
            throw new APIError('Published pages changed. Reload and review the links again.', 412)
          }
        }
        req.context.schoolSiteLinksCommand = true
        await req.payload.updateGlobal({
          slug: SITE_LINKS, req, overrideAccess: false, draft: saving, depth: 0,
          data: { ...data, _status: saving ? 'draft' : 'published' },
        })
        if (!saving) await advancePublicRevision(req)
        const { revision } = await readSiteLinksRevision(req)
        const publicRevision = await readSchoolPublicRevision(req.payload, req)
        await db.commitTransaction(transactionID)
        return Response.json({ revision, publicRevision }, { headers: { ...privateSiteLinks, ETag: '"' + revision + '"' } })
      } catch (error) {
        await db.rollbackTransaction(transactionID)
        throw error
      } finally {
        delete req.context.schoolSiteLinksCommand
        delete req.transactionID
      }
    },
  },
]
export const SchoolSiteLinks: GlobalConfig = {
  slug: SITE_LINKS,
  label: 'Navigasi dan pautan laman',
  access: {
    read: owner, readVersions: owner,
    update: ({ req }) => owner({ req }) && (!isStaffGoogleEnabled() || req.context.schoolSiteLinksCommand === true),
  },
  hooks: {
    beforeChange: [async ({ req, data, originalDoc }) => {
      if (data._status === 'published') await assertReleaseLinks(req, { ...originalDoc, ...data })
      return data
    }],
  },
  endpoints: siteLinksCommands,
  admin: { preview: () => SITE_LINKS_PREVIEW },
  versions: { drafts: true, max: 25 },
  fields: [
    { name: 'customNavigation', type: 'checkbox', label: 'Gunakan menu tersuai', defaultValue: false },
    {
      name: 'navigation', type: 'array', label: 'Menu utama', maxRows: 16,
      admin: { condition: (_, siblingData) => siblingData.customNavigation === true },
      fields: [
        ...linkFields(),
        {
          name: 'children', type: 'array', label: 'Submenu', maxRows: 16,
          fields: linkFields(true),
        },
      ],
    },
    { name: 'customShortcuts', type: 'checkbox', label: 'Gunakan pautan utama tersuai', defaultValue: false },
    {
      name: 'shortcuts', type: 'array', label: 'Pautan utama', maxRows: 25,
      admin: { condition: (_, siblingData) => siblingData.customShortcuts === true },
      fields: linkFields(true, true),
    },
  ],
}

export async function readPublishedSiteLinks(payload: Payload, req: PayloadRequest): Promise<SiteLinkOverrides> {
  const doc: StoredLinks = await payload.findGlobal({ slug: SITE_LINKS, req, draft: false, depth: 0, overrideAccess: true })
  return doc._status === 'published' ? projectSiteLinks(doc) : {}
}

export async function readOwnerSiteLinksDraft(payload: Payload, user: TypedUser): Promise<SiteLinkOverrides> {
  const doc: StoredLinks = await payload.findGlobal({ slug: SITE_LINKS, user, draft: true, depth: 0, overrideAccess: false })
  return projectSiteLinks(doc)
}
