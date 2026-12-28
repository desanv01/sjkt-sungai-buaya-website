import type { Board, Story, Trio } from './family'

export type Attachment = {
  title: Trio; poster: string; audience: 'staff' | 'pilot'; starts: string; expires: string
}
export type Video = Attachment & {
  href: string; approved: boolean; captions: Trio; transcript: Trio
}
export type LibraryItem = {
  src: string; name: string; bytes: number; created: string; width: number; height: number; pending?: boolean
}

// Only the Malay field has ever been populated from the upload name. Older
// drafts lack a source flag, so require an exact match to the previous stem.
export function replacePdf(document: NonNullable<Story['document']>, previous: string | undefined, name: string) {
  const stem = (file:string) => file.replace(/\.pdf$/iu, '').slice(0,180)
  const auto = !document.title.ms.trim() || (document.titleFromFilename ?? (!!previous && document.title.ms === stem(previous)))
  return {...document, titleFromFilename:auto, title:{...document.title, ms:auto ? stem(name) : document.title.ms}}
}

// Allow only direct video pages. Never forward query parameters, credentials or embed markup.
export function videoDestination(link: string): string {
  const youtube = /^https:\/\/(?:(?:www\.)?youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{11})$/u.exec(link.trim())
  if (youtube) return 'https://www.youtube.com/watch?v=' + youtube[1]
  const vimeo = /^https:\/\/(?:www\.)?vimeo\.com\/([1-9]\d{5,11})$/u.exec(link.trim())
  return vimeo ? 'https://vimeo.com/' + vimeo[1] : ''
}

export function attachmentReady(item: Attachment) {
  return !!item.title.ms.trim() && !(item.starts && item.expires && item.starts > item.expires)
}
export function videoReady(video: Video) {
  return attachmentReady(video) && video.approved && !!videoDestination(video.href) &&
    !!video.poster && !!video.captions.ms.trim() && !!video.transcript.ms.trim()
}
export function mediaReady(story: Story) {
  return story.photos.every(photo => photo.consent !== 'pending' && (!!photo.alt.ms.trim() || photo.decorative === true)) &&
    (!story.document || (!!story.pdf && attachmentReady(story.document))) && (!story.video || videoReady(story.video))
}

// Dropping the final pending copy is not a new permission decision. Move
// that hold onto surviving copies unless a checkbox was explicitly confirmed.
// A new confirmation ID distinguishes a quick reconfirmation before autosave
// from the unchanged approval stored on an older copy.
export function retainPhotoHolds(next:Board, previous:Board): Board {
  const before=previous.stories.flatMap(story=>story.photos)
  const held=new Set(before.filter(photo=>photo.consent==='pending').map(photo=>photo.src))
  if (!held.size) return next
  const byId=new Map(before.map(photo=>[photo.id,photo]))
  const pictures=next.stories.flatMap(story=>story.photos)
  for (const photo of pictures) {
    if (!held.has(photo.src)) continue
    const prior=byId.get(photo.id)
    if (photo.consent==='pending' || (photo.consent==='approved' &&
        (prior?.src!==photo.src || prior.consent!=='approved' ||
          (photo.confirmationId && photo.confirmationId!==prior.confirmationId)))) held.delete(photo.src)
  }
  if (!held.size || !pictures.some(photo=>held.has(photo.src))) return next
  return {...next,stories:next.stories.map(story=>({...story,photos:story.photos.map(photo=>{
    if (!held.has(photo.src)) return photo
    const checked={...photo,consent:'pending' as const}
    delete checked.confirmationId
    return checked
  })}))}
}

// Older editions have no explicit consent field. Preserve those placements
// unchanged, but require explicit checks for every new or replaced placement.
export function requireNewConsent(next: Board, previous: Board): Board {
  const legacy = new Map(previous.stories.flatMap(story =>
    story.photos.filter(photo => photo.consent === undefined).map(photo => [photo.id, photo.src] as const)))
  return retainPhotoHolds({...next, stories:next.stories.map(story => ({...story, photos:story.photos.map(photo =>
    photo.consent !== undefined || legacy.get(photo.id) === photo.src ? photo : {...photo, consent:'pending' as const}
  )}))},previous)
}

export function visibleAttachments(story: Story, today: string): Story {
  const shown = (entry: Attachment) => entry.audience === 'pilot' &&
    (!entry.starts || entry.starts <= today) && (!entry.expires || entry.expires >= today)
  const copy = { ...story }
  if (copy.document && (!shown(copy.document) || !attachmentReady(copy.document))) {
    copy.pdf = ''
    delete copy.document
  } else if (copy.document?.titleFromFilename !== undefined) {
    copy.document = {...copy.document}
    delete copy.document.titleFromFilename
  }
  if (copy.video && (!shown(copy.video) || !videoReady(copy.video))) delete copy.video
  copy.photos = copy.photos.filter(photo => photo.consent !== 'pending').map(photo => {
    const placement = { ...photo }
    delete placement.consent
    delete placement.confirmationId
    return placement
  })
  return copy
}
