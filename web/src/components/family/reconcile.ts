import type { Board, Snapshot } from '@/domain/family'
import { schoolDefaults } from '../../domain/school-settings'

type Node = string | boolean | number | Record<string, unknown> | unknown[] | undefined
// PostgreSQL JSONB does not preserve object key order. Placement order still matters.
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length &&
    keys.every(key => Object.hasOwn(b, key) && same(Reflect.get(a, key), Reflect.get(b, key)))
}

export function matchesSavedBoard(sent: Board, saved: Board) {
  // validateBoard trims banner links, but keeps the multilingual text verbatim.
  const slides = sent.slides.map(slide => ({...slide, href: slide.href.trim()}))
  // A removed optional attachment may exist as undefined locally, but the JSON request omits it.
  return same(JSON.parse(JSON.stringify({...sent, slides})), saved)
}

type DraftSession = {server: Snapshot; current: Board; persisted: Board; stale: boolean}

export function canRefresh(session: DraftSession, next: Snapshot) {
  if (session.stale || session.current !== session.persisted || next.revision <= session.server.revision) return false
  // Skip other people's intermediate autosaves unless they invalidate an open review.
  return next.status !== 'draft' || session.server.status === 'review'
}

type Placement = {id: string} & Record<string, unknown>

// Build an explicit proposal. Only a confirmed conflict dialog can adopt it.
// Match by immutable placement IDs, including nested photographs, across moves.
export function proposal(base: Board, local: Board, server: Board, owner: boolean) {
  function merge(a: Node, b: Node, c: Node): Node {
    if (same(a, b)) return c
    if (same(a, c) || same(b, c)) return b
    if (Array.isArray(a) && Array.isArray(b) && Array.isArray(c)) {
      if ([...a,...b,...c].some(item=>typeof item!=='object' || item===null || !('id' in item))) return b
      const index = (items: Placement[]) => new Map(items.map(item => [item.id, item]))
      const original = index(a as Placement[]), mine = index(b as Placement[]), latest = index(c as Placement[])
      const reordered = !same([...original.keys()], [...mine.keys()])
      const ids = reordered ? [...mine.keys(), ...latest.keys()] : [...latest.keys(), ...mine.keys()]
      return [...new Set(ids)].map(id => merge(original.get(id), mine.get(id), latest.get(id))).filter(Boolean)
    }
    if (a && b && c && typeof a === 'object' && typeof b === 'object' && typeof c === 'object') {
      return Object.fromEntries([...new Set([...Object.keys(b),...Object.keys(c)])].map(key =>
        [key, merge(Reflect.get(a, key), Reflect.get(b, key), Reflect.get(c, key))]).filter(([,v])=>v!==undefined))
    }
    return b
  }
  // Two tabs can each create the first settings object on a legacy board.
  // Compare against the same defaults shown in the form, field by field.
  const original = !base.settings && local.settings && server.settings
    ? {...base, settings: schoolDefaults} : base
  const merged = merge(original, local, server) as Board
  if (owner) return merged
  const result = {...server, stories: merged.stories}
  // Teachers may reapply their own appearance proposal, but must retain all
  // owner-only fields, even when the base had no settings at all.
  const {theme,appearance,schemes}=merged.settings??schoolDefaults
  const current=server.settings??schoolDefaults
  if(theme!==current.theme || !same(appearance,current.appearance)){
    result.settings={...current,theme,appearance}
  }
  if(!same(schemes,current.schemes))result.settings={...(result.settings??current),schemes}
  return result
}

// Compare the actual proposed write with both versions, including deletions.
export function compareDrafts(local: Board, latest: Board, proposed: Board) {
  const rows: {path: string; local: string; latest: string; proposed: string}[] = []
  const display = (value: unknown) => JSON.stringify(value) ?? '—'
  function visit(a: unknown, b: unknown, c: unknown, path: string) {
    if (same(a,b) && same(b,c)) return
    const objects = [a,b,c].filter((item): item is object => !!item && typeof item === 'object')
    if (objects.length && [a,b,c].every(item => item === undefined || (item && typeof item === 'object'))) {
      const keys = new Set(objects.flatMap(item => Object.keys(item)))
      if (keys.size) {
        for (const key of keys) {
          const read = (value: unknown) => value && typeof value === 'object' ? Reflect.get(value,key) : undefined
          visit(read(a), read(b), read(c), path ? path + ' / ' + key : key)
        }
        return
      }
    }
    rows.push({path, local:display(a), latest:display(b), proposed:display(c)})
  }
  visit(local, latest, proposed, '')
  return rows
}
