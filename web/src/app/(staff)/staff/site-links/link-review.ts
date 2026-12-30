import { profileAnchor, projectSiteLinks, publicLinkPath, type StoredLinks } from '../../../../cms/link-options'
import type { Localized } from '../../../../domain/public'

export type Link = { id?: string; label: Localized; href?: string; children?: Link[]; newTab?: boolean; icon?: string }
export type LinkLists = { navigation: Link[]; shortcuts: Link[] }
export type LinkContext = {
  information: Link[]
  footerPaths: string[]
  defaults: LinkLists
  published: LinkLists
  pages: string[]
  hiddenFromMenu: string[]
  publicRevision: number
}

// Only copy editable paths. The standard services also include in-page anchors,
// which are restored by turning off the override rather than saving custom rows.
export function editableLinks(items: Link[]): Link[] {
  return items.flatMap(({ label, href, children, newTab, icon }) => {
    const path = publicLinkPath(href)
    const nested = children?.length ? editableLinks(children) : []
    return path || nested.length ? [{ label, href: path, newTab, icon, ...(nested.length ? { children: nested } : {}) }] : []
  })
}

export function editableShortcuts(items: Link[]): Link[] {
  return items.flatMap(item => item.href === profileAnchor
    ? [{label:item.label, href:'/' + profileAnchor, icon:item.icon, newTab:item.newTab}]
    : editableLinks([item]))
}

export function proposedLinks(draft: StoredLinks, { defaults, pages, hiddenFromMenu }: LinkContext): LinkLists {
  const overrides = projectSiteLinks(draft)
  const targets = new Set(pages)
  const hidden = new Set(hiddenFromMenu)
  function menu(items: Link[]): Link[] {
    return items.flatMap(item => {
      const href = item.href && targets.has(item.href) && !hidden.has(item.href) ? item.href : undefined
      const children = menu(item.children ?? [])
      return href || children.length ? [{ ...item, href, children }] : []
    })
  }
  return {
    navigation: overrides.navigation ? menu(overrides.navigation) : defaults.navigation,
    shortcuts: overrides.shortcuts?.filter(item => item.href === profileAnchor || targets.has(item.href)) ?? defaults.shortcuts,
  }
}

// Work from the currently released visitor menu, which may be a custom menu.
// Never offer a partial copy if a target cannot round-trip through the editor.
export function publishedMenuCopy(published: Link[], context: LinkContext) {
  const navigation = editableLinks(published)
  if (navigation.length > 16 || navigation.some(row => (row.children?.length ?? 0) > 16)) return
  const projected = proposedLinks({customNavigation:true,navigation},context)
  if (omittedLinks(published,projected.navigation).length) return
  return navigation
}

function destinations(items: Link[]): Link[] {
  return items.flatMap(item => [...(item.href ? [item] : []), ...destinations(item.children ?? [])])
}

// Match destinations within each surface, including repeated links. Reordering,
// moving a child or translating a label alone does not remove a destination.
export function omittedLinks(published: Link[], proposed: Link[]) {
  const remaining = destinations(proposed).map(item => item.href)
  return destinations(published).filter(item => {
    const index = remaining.indexOf(item.href)
    if (index < 0) return true
    remaining.splice(index, 1)
    return false
  })
}
