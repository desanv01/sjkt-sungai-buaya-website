import type { Lang } from '../../../../domain/family'
import { editableShortcuts, publishedMenuCopy, type Link, type LinkContext, type LinkLists } from './link-review'

export type LinkRow = Omit<Link,'children'> & { key?: string; copiedFrom?: string; hidden?: boolean; children?: LinkRow[] }
export type LinkMenu = {
  customNavigation: boolean; customShortcuts: boolean; navigation: LinkRow[]; shortcuts: LinkRow[]
}
export type LinkTarget = {
  surface: keyof LinkLists | 'information' | 'footer'
  link: string
  lang: Lang
  field: 'label' | 'href'
}

export function readLinkTarget(params: Pick<URLSearchParams,'get' | 'getAll'>): LinkTarget | null | undefined {
  const surface = params.get('surface')
  const link = params.get('link')
  if (surface === null && link === null) return
  const lang = params.get('lang')
  const field = params.get('field') ?? 'label'
  if (['surface','link','lang','field'].some(key => params.getAll(key).length > 1)
      || !link || link.length > 520 || (field !== 'label' && field !== 'href')
      || (lang !== 'ms' && lang !== 'ta' && lang !== 'en')
      || (surface !== 'navigation' && surface !== 'shortcuts' && surface !== 'information' && surface !== 'footer')) return null
  return {surface,link,lang,field}
}

export type Selection =
  | { kind: 'saved'; key: string }
  | { kind: 'default'; item: Link; parked: boolean; copy?: Link[] }
  | { kind: 'fixed'; item?: Link }
  | { kind: 'missing' }
const missing = {kind:'missing'} as const

function flatten<T extends { children?: T[] }>(items:T[]):T[] {
  return items.flatMap(item=>[item,...flatten(item.children??[])])
}

// Compare the complete public identifier, including its parent. An ID-less
// draft row cannot be matched by label, position or even a unique destination.
function draftRow(menu: LinkMenu, {surface,link}: LinkTarget) {
  const matches: LinkRow[] = []
  for (const row of surface === 'navigation' ? menu.navigation : menu.shortcuts) {
    if (row.hidden) continue
    if (row.copiedFrom === link) matches.push(row)
    if (surface === 'navigation') {
      for (const child of row.children ?? []) {
        if (!child.hidden && child.copiedFrom === link) matches.push(child)
      }
    }
    if (row.id == null) continue
    const id = (surface === 'navigation' ? 'menu-' : 'shortcut-') + row.id
    if (id === link) matches.push(row)
    if (surface === 'navigation') {
      for (const child of row.children ?? []) {
        if (!child.hidden && child.id != null && id + '-' + child.id === link) matches.push(child)
      }
    }
  }
  return matches.length === 1 ? matches[0].key : undefined
}

export function resolveLinkTarget(target: LinkTarget | null, data: LinkMenu, context: LinkContext): Selection {
  if (!target) return missing
  const {surface,link} = target
  if (surface === 'footer') return context.footerPaths.includes(link) ? {kind:'fixed'} : missing
  if (surface === 'information') {
    const items = context.information.filter(item=>item.href === link)
    return items.length === 1 ? {kind:'fixed',item:items[0]} : missing
  }
  const menu = surface === 'navigation'
  if (menu ? data.customNavigation : data.customShortcuts) {
    const key = draftRow(data,target)
    return key ? {kind:'saved',key} : missing
  }
  const items = context.defaults[surface]
  const found = flatten(items).filter(item => (menu ? item.id : item.id ?? item.href) === link)
  if (found.length !== 1) return missing
  const item = found[0]
  const parked = data[surface].length > 0
  const copy = menu ? publishedMenuCopy(items,context) : editableShortcuts(items)
  // editableShortcuts retains the original label object. This is local provenance
  // within the copy operation, never a comparison of translated strings.
  if (!copy || copy.length > (menu ? 16 : 25) || !copiedRow(copy, item)) return {kind:'default',item,parked}
  return {kind:'default',item,parked,copy}
}

export function copiedRow(rows: LinkRow[], item: Link) {
  const matches = flatten(rows).filter(row => row.label === item.label)
  return matches.length === 1 ? matches[0] : undefined
}
