import type { Board, Story } from './family'
import { activeOn, schoolDefaults, type Rail } from './school-settings'

export type ArchivePaths = Record<'gallery'|'news',string[]>
const newsPages = new Set(['/aktiviti/merdeka-dihargai','/aktiviti/karnival-pendidikan','/panitia','/aktiviti/gb-jaya'])
export function groupHomeStories<T extends {href:string}>(stories:T[]) {
  return { gallery:stories.filter(item=>!newsPages.has(item.href)), news:stories.filter(item=>newsPages.has(item.href)) }
}
export function railCategory(item:Story) {
  return item.category==='news' && item.section ? 'gallery' : item.category
}

// A saved selection with no live items must stay empty. Both the visitor row and
// its editor use this ordering after filtering private and out-of-date posts.
export function railOrder(rail:Rail, posts:string[], archive:string[]) {
  const available=new Set([...posts,...archive])
  const order=rail.curated || rail.members?.length ? new Set(rail.members) : available
  return [...order].filter(path=>available.has(path)).slice(0,rail.limit)
}
export function rotationItems(board:Board, area:'gallery'|'news', day:string, paths:ArchivePaths) {
  const stories=board.stories.filter(s=>railCategory(s)===area && s.audience!=='staff' && activeOn(s,day))
  return railOrder((board.settings??schoolDefaults).rails[area],stories.map(s=>'/khabar/'+s.id),paths[area])
}
