import { isSchoolPath } from './fields'
import type { PublicNavigationItem, PublicShortcut } from '../domain/public'

export const linkIcons = ['school','calendar','book','people','photo','contact','file'] as const
export type LinkIcon = typeof linkIcons[number]
export const isLinkIcon = (value:unknown): value is LinkIcon => linkIcons.some(icon => value === icon)

export function publicLinkPath(value: unknown): string | undefined {
  if (!isSchoolPath(value) || /^\/(?:admin|api|staff|school-media)(?:\/|$)/u.test(value)) return
  return value === '/' ? value : value.replace(/\/$/u, '')
}

// Only this permanent home disclosure can be targeted by a custom service.
// Store a full school path for release validation; render a local disclosure.
export const profileAnchor = '#profil-sekolah'
export function publicShortcutPath(value: unknown) {
  return value === '/' + profileAnchor ? value : publicLinkPath(value)
}

type LinkRow = {
  id?: string | number; label?: { ms?: unknown; ta?: unknown; en?: unknown }; href?: unknown
  children?: LinkRow[]; hidden?: boolean; newTab?: boolean; icon?: unknown
}
export type StoredLinks = {
  _status?: string; customNavigation?: boolean; navigation?: LinkRow[]; customShortcuts?: boolean; shortcuts?: LinkRow[]
}
export type SiteLinkOverrides = { navigation?: PublicNavigationItem[]; shortcuts?: PublicShortcut[] }

function labelOf(row: LinkRow) {
  if (row.hidden) return
  const ms = typeof row.label?.ms === 'string' && row.label.ms.trim()
  const ta = typeof row.label?.ta === 'string' && row.label.ta.trim()
  const en = typeof row.label?.en === 'string' && row.label.en.trim()
  if (ms) return {ms, ...(ta ? {ta} : {}), ...(en ? {en} : {})}
}
function options(row: LinkRow) {
  return {...(row.newTab === true ? {newTab:true} : {}), ...(isLinkIcon(row.icon) ? {icon:row.icon} : {})}
}
function projectNavigation(rows: LinkRow[], prefix = 'menu'): PublicNavigationItem[] {
  return rows.flatMap((row, index) => {
    const label = labelOf(row)
    if (!label) return []
    const id = `${prefix}-${row.id ?? index}`
    const href = publicLinkPath(row.href)
    const children = prefix === 'menu' ? projectNavigation(row.children ?? [], id) : []
    return href || children.length ? [{ id, label, href, children, ...options(row) }] : []
  })
}
export function projectSiteLinks(doc: StoredLinks): SiteLinkOverrides {
  return {
    navigation: doc.customNavigation ? projectNavigation(doc.navigation ?? []) : undefined,
    shortcuts: doc.customShortcuts ? (doc.shortcuts ?? []).flatMap((row) => {
      const label = labelOf(row)
      const path = publicShortcutPath(row.href)
      const href = path === '/' + profileAnchor ? profileAnchor : path
      const identity = row.id == null ? {} : { id: 'shortcut-' + row.id }
      return label && href ? [{ ...identity, label, href, ...options(row) }] : []
    }) : undefined,
  }
}
