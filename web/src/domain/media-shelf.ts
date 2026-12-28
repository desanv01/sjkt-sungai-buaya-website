import type { LibraryItem } from './family-media'

export type ShelfFilter = 'recent' | 'photos' | 'banners' | 'pdf' | 'free' | 'archive'
export type LibraryState = {
  tab: ShelfFilter
  term: string
  src: string
  checked: string[]
  archive: {query:string; src:string; limit:number}
  scroll: Map<'panel'|'results'|'tray'|'archive',number>
}

export function emptyLibrary(): LibraryState {
  return {
    tab:'recent', term:'', src:'', checked:[],
    archive:{query:'',src:'',limit:12},
    scroll:new Map(),
  }
}
export type AttachmentReview = { items: LibraryItem[]; pdf: boolean }
type ShelfItem = LibraryItem & {uses: string[]}

export function shelfView(rows: ShelfItem[], tab: ShelfFilter, query: string, inspected: string, checked: string[]) {
  const term = query.trim().normalize().toLowerCase()
  const files = rows.map(item => ({...item, pdf: item.src.endsWith('.pdf')}))
  const results = files.filter(row => (tab === 'recent' || tab === 'photos' && !row.pdf ||
    tab === 'pdf' && row.pdf || tab === 'free' && !row.uses.length) &&
    [row.name, ...row.uses, row.created.slice(0,10)].join(' ').normalize().toLowerCase().includes(term))
  const selected = results.find(row => row.src === inspected) ?? results[0]
  // Only the tray follows checked IDs. The details action always follows the inspected file.
  const photos = new Map(files.filter(row => !row.pdf).map(row => [row.src, row]))
  const batch = checked.flatMap(src => photos.get(src) ?? [])
  const visible = new Set(results.map(row => row.src))
  return {
    results, selected,
    single: selected && {items:[selected], pdf:selected.pdf},
    batch: {items:batch, pdf:false},
    hidden: batch.filter(row => !visible.has(row.src)).length,
  }
}
