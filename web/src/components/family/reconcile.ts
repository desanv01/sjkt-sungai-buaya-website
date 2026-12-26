import type { Board } from '@/domain/family'

type Node = string | number | Record<string, unknown> | unknown[] | undefined
const same = (a: Node, b: Node) => JSON.stringify(a) === JSON.stringify(b)
type Placement = {id: string} & Record<string, unknown>

// Build an explicit proposal. Only a confirmed conflict dialog can adopt it.
// Match by immutable placement IDs, including nested photographs, across moves.
export function proposal(base: Board, local: Board, server: Board, owner: boolean) {
  function merge(a: Node, b: Node, c: Node): Node {
    if (same(a, b)) return c
    if (same(a, c) || same(b, c)) return b
    if (Array.isArray(a) && Array.isArray(b) && Array.isArray(c)) {
      const index = (items: Placement[]) => new Map(items.map(item => [item.id, item]))
      const original = index(a as Placement[]), mine = index(b as Placement[]), latest = index(c as Placement[])
      const reordered = !same([...original.keys()], [...mine.keys()])
      const ids = reordered ? [...mine.keys(), ...latest.keys()] : [...latest.keys(), ...mine.keys()]
      return [...new Set(ids)].map(id => merge(original.get(id), mine.get(id), latest.get(id))).filter(Boolean)
    }
    if (a && b && c && typeof a === 'object' && typeof b === 'object' && typeof c === 'object') {
      return Object.fromEntries(Object.keys(b).map(key =>
        [key, merge(Reflect.get(a, key), Reflect.get(b, key), Reflect.get(c, key))]))
    }
    return b
  }
  const merged = merge(base, local, server) as Board
  return owner ? merged : {...server, stories: merged.stories}
}
