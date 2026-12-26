import { sql } from '@payloadcms/db-postgres'
import { APIError, Forbidden, type Endpoint, type GlobalConfig, type Payload, type PayloadRequest, type TextField, type TypedUser } from 'payload'
import type { PublicNavigationItem, PublicShortcut } from '../domain/public'
import { relationshipId, staffScope } from './access'
import { advancePublicRevision } from './release-revision'
import { isStaffGoogleEnabled } from './google-auth-config'
import { editorialTransaction, lockSchoolReleaseRevision } from './workflow'
import { assertReleaseLinks } from './release-links'
import { isSchoolPath, localized } from './fields'

export const SITE_LINKS = 'school-site-links'
export const SITE_LINKS_PREVIEW = '/staff/site-links'

export function publicLinkPath(value: unknown): string | undefined {
  if (!isSchoolPath(value) || /^\/(?:admin|api|staff|school-media)(?:\/|$)/u.test(value)) return
  return value === '/' ? value : value.replace(/\/$/u, '')
}

function target(required = false): TextField {
  return {
    name: 'href', type: 'text', label: 'Laluan awam', required, maxLength: 240,
    admin: { description: 'Contoh /kalendar. Pautan hanya muncul jika halaman boleh dibuka oleh pelawat.' },
    validate: (value) => (!value && !required) || Boolean(publicLinkPath(value)) || 'Gunakan laluan halaman awam, seperti /kalendar.',
  }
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
      return Response.json({ revision, draft }, { headers: { ...privateSiteLinks, ETag: '"' + revision + '"' } })
    },
  },
  {
    method: 'post', path: '/workflow', handler: async (req) => {
      if (!req.user) return new Response(null, { status: 401, headers: privateSiteLinks })
      if (!owner({ req })) throw new Forbidden()
      const from = req.headers.get('if-match')
      if (from === null) throw new APIError('A saved revision is required.', 428)
      if (!/^"\d{1,10}"$/.test(from)) throw new APIError('An invalid revision was supplied.', 400)
      const input = await req.json?.().catch(() => null) as { action?: unknown; data?: unknown } | null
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
        if (!saving) await lockSchoolReleaseRevision(req)
        req.context.schoolSiteLinksCommand = true
        await req.payload.updateGlobal({
          slug: SITE_LINKS, req, overrideAccess: false, draft: saving, depth: 0,
          data: { ...data, _status: saving ? 'draft' : 'published' },
        })
        if (!saving) await advancePublicRevision(req)
        const { revision } = await readSiteLinksRevision(req)
        await db.commitTransaction(transactionID)
        return Response.json({ revision }, { headers: { ...privateSiteLinks, ETag: '"' + revision + '"' } })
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
        localized('label', 'Label', false, true), target(),
        {
          name: 'children', type: 'array', label: 'Submenu', maxRows: 16,
          fields: [localized('label', 'Label', false, true), target(true)],
        },
      ],
    },
    { name: 'customShortcuts', type: 'checkbox', label: 'Gunakan pautan utama tersuai', defaultValue: false },
    {
      name: 'shortcuts', type: 'array', label: 'Pautan utama', maxRows: 25,
      admin: { condition: (_, siblingData) => siblingData.customShortcuts === true },
      fields: [localized('label', 'Label', false, true), target(true)],
    },
  ],
}

export type SiteLinkOverrides = { navigation?: PublicNavigationItem[]; shortcuts?: PublicShortcut[] }

type LinkRow = { id?: string | number; label?: { ms?: unknown; ta?: unknown }; href?: unknown; children?: LinkRow[] }

function labelOf(row: LinkRow) {
  const ms = typeof row.label?.ms === 'string' && row.label.ms.trim()
  const ta = typeof row.label?.ta === 'string' && row.label.ta.trim()
  if (ms) return ta ? { ms, ta } : { ms }
}

function projectNavigation(rows: LinkRow[], prefix = 'menu'): PublicNavigationItem[] {
  return rows.flatMap((row, index) => {
    const label = labelOf(row)
    if (!label) return []
    const id = `${prefix}-${row.id ?? index}`
    const href = publicLinkPath(row.href)
    const children = prefix === 'menu' ? projectNavigation(row.children ?? [], id) : []
    return href || children.length ? [{ id, label, href, children }] : []
  })
}

type StoredLinks = {
  _status?: string; customNavigation?: boolean; navigation?: LinkRow[]; customShortcuts?: boolean; shortcuts?: LinkRow[];
}

function projectSiteLinks(doc: StoredLinks): SiteLinkOverrides {
  return {
    navigation: doc.customNavigation ? projectNavigation(doc.navigation ?? []) : undefined,
    shortcuts: doc.customShortcuts ? (doc.shortcuts ?? []).flatMap((row) => {
      const label = labelOf(row)
      const href = publicLinkPath(row.href)
      return label && href ? [{ label, href }] : []
    }) : undefined,
  }
}

export async function readPublishedSiteLinks(payload: Payload, req: PayloadRequest): Promise<SiteLinkOverrides> {
  const doc: StoredLinks = await payload.findGlobal({ slug: SITE_LINKS, req, draft: false, depth: 0, overrideAccess: true })
  return doc._status === 'published' ? projectSiteLinks(doc) : {}
}

export async function readOwnerSiteLinksDraft(payload: Payload, user: TypedUser): Promise<SiteLinkOverrides> {
  const doc: StoredLinks = await payload.findGlobal({ slug: SITE_LINKS, user, draft: true, depth: 0, overrideAccess: false })
  return projectSiteLinks(doc)
}
