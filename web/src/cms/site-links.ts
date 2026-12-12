import type { GlobalConfig, Payload, PayloadRequest, TextField, TypedUser } from 'payload'
import type { PublicNavigationItem, PublicShortcut } from '../domain/public'
import { staffScope } from './access'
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

export const SchoolSiteLinks: GlobalConfig = {
  slug: SITE_LINKS,
  label: 'Navigasi dan pautan laman',
  access: { read: owner, update: owner, readVersions: owner },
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
