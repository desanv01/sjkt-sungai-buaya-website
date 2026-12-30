import { albumsFor } from '../lib/public/albums'
import type { ReleaseIndex } from '../lib/public/release-routing'
import type { ArchivePage } from '../lib/public/published-archive'
import { portalFiles, type Board, type PendingPhoto } from './family'

export type ArchiveSource = {
  page:string; caption:string; path:string; album?:string; date?:string; titles?:string[]
}
export type ArchiveChoice = {
  src:string; thumb:string; width:number; height:number; sources:ArchiveSource[]
}
export function archiveChoices(pages: ArchivePage[], media:Record<string,number>, routes?:ReleaseIndex) {
  // Match the visitor gallery's caption and verified event date, including homepage albums.
  const albums = new Map(albumsFor(pages).map(album => [album.gallery,album]))
  const images = new Map<string,ArchiveChoice>()
  const allowed = (src:string) => {
    const name = /^\/school-media\/archive\/([a-f0-9]{64}\.webp)$/u.exec(src)?.[1]
    return name && Object.hasOwn(media,name) && media[name] > 0 && media[name] <= 10485760
  }
  for (const page of pages) for (const section of page.sections) for (const item of section.items) {
    const album = item.kind === 'gallery' ? albums.get(item) : undefined
    const route = routes?.get(page.pathname)
    const titles = route?.state === 'published' ? Object.values(route.content.title).filter(title => title && title !== page.title) : []
    const placements = item.kind === 'gallery' ? item.slides :
      item.kind === 'inline' || item.kind === 'background' ? [item] : []
    for (const {image, alt, caption} of placements) {
      if (!image || !allowed(image.src)) continue
      const {src,width,height} = image
      const thumb = image.variants.filter(v => allowed(v.src)).sort((a,b)=>a.width-b.width)[0]?.src ?? src
      const row:ArchiveChoice = images.get(src) ?? {src,width,height,thumb,sources:[]}
      const source:ArchiveSource = {page:page.title, path:page.pathname, caption:caption?.trim() || alt?.trim() || ''}
      if (album && album.title !== page.title) source.album = album.title
      const date = album ? album.date : page.date
      if (date) source.date = date
      if (titles.length) source.titles = titles
      if (!row.sources.some(s => s.path === source.path && s.caption === source.caption && s.album === source.album && s.date === source.date)) row.sources.push(source)
      images.set(src,row)
    }
  }
  return [...images.values()]
}

export function sharedPictures(board:Board) {
  const sources = new Set<string>()
  if (board.settings?.crest) sources.add(board.settings.crest)
  for(const image of portalFiles(board))sources.add(image)
  for (const slide of board.slides) {
    if (slide.src && slide.src !== 'original') sources.add(slide.src)
    if (slide.mobile) sources.add(slide.mobile)
  }
  for (const story of board.stories) {
    if (story.document?.poster) sources.add(story.document.poster)
    if (story.video?.poster) sources.add(story.video.poster)
  }
  return sources
}

export function pendingSources(board:Board, prior:Iterable<string> = []) {
  const blocked = new Set(prior)
  const pictures = board.stories.flatMap(s => s.photos)
  for (const photo of pictures) if (photo.consent === 'approved') blocked.delete(photo.src)
  for (const photo of pictures) if (photo.consent === 'pending') blocked.add(photo.src)
  return blocked
}

export function blockedSharedPhoto(board:Board, prior:PendingPhoto[] = []) {
  const shared = sharedPictures(board)
  if (!shared.size) return
  const pending = pendingSources(board,prior.map(row=>row.src))
  return prior.find(row=>shared.has(row.src) && pending.has(row.src))
}

// A blocked shared placement must leave the original artwork intact. A post
// placement has its own mandatory permission control and starts as pending.
export function blockedUpload<T extends {src:string;pending?:boolean}>(items:T[], pending:Set<string>, gallery:boolean) {
  return gallery ? undefined : items.find(item=>item.pending || pending.has(item.src))
}

export function mayReviewPhoto(owner:boolean, board:Board, pending:Set<string>, src:string) {
  return owner && pending.has(src) && !board.stories.some(post=>post.photos.some(photo=>photo.src===src))
}

// Restoring a historical edition must not restore an older clearance over
// a newer permission hold, including legacy photos without a consent field.
export function restoreWithConsent(board:Board, pending:Set<string>): Board {
  if (!pending.size) return board
  return {...board,stories:board.stories.map(post=>({...post,photos:post.photos.map(photo=>
    pending.has(photo.src) ? {...photo,consent:'pending' as const,confirmationId:undefined} : photo
  )}))}
}
