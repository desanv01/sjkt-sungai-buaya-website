import { originalBoard, type Board, type Story, type Trio } from './family'

import { activeScheme, colourIssue, type AppearanceSettings } from './appearance'
export type { Palette } from './appearance'
export type RailKey = 'gallery' | 'news'
export type Rail = {
  heading: Trio; seconds: number; motion: 'slide'|'fade'|'none'; count: 1|2
  href: string; limit: number; members: string[]; curated?: boolean
}
export const networks = ['Facebook','Instagram','YouTube','Telegram','TikTok'] as const
export type Network = typeof networks[number]
export const portalTextFields=['label','notices','allNotices','information','profile','greeting','featuredTitle','featuredBody','seasonal','seasonalBody','archive','motto'] as const
export const portalPictures=['featured1','featured2','featured3','artwork'] as const
export type PortalText=typeof portalTextFields[number]
export type PortalPicture=typeof portalPictures[number]
export type PortalDetails=Partial<Record<PortalText,Trio> & Record<PortalPicture,{src:string; alt:Trio}>> & {featuredDate?:string}
export type SchoolSettings = AppearanceSettings & {
  portal?: PortalDetails
  quiet: boolean; counter: boolean; crest: string; crestAlt: Trio; name: Trio
  address: string; phone: string; email: string; map: string; social: Record<Network,string>
  message: Trio; from: string; through: string; rails: Record<RailKey, Rail>
}
export const blank = (): Trio => ({ms:'',en:'',ta:''})
const rail = (heading:Trio, seconds:number, href:string): Rail => ({heading, seconds, href, motion:'slide',count:2,limit:12,members:[]})
export const schoolDefaults: SchoolSettings = {
  theme:'johor', quiet:false, counter:true, crest:'', crestAlt:blank(), name:blank(),
  address:'',phone:'',email:'',map:'', social:{Facebook:'',Instagram:'',YouTube:'',Telegram:'',TikTok:''},
  message:blank(), from:'', through:'',
  rails:{
    gallery:rail({ms:'Laporan Kejayaan', en:'Achievement reports', ta:'சாதனை அறிக்கைகள்'},7,'/aktiviti'),
    news:rail({ms:'Berita Sekolah', en:'School news', ta:'பள்ளிச் செய்திகள்'},8,'/berita'),
  },
}
// Compare the protected fields of a validated board, including a legacy board
// with no settings. New fields stay owner-only unless explicitly allowed here.
export function ownerSettings(settings:SchoolSettings = schoolDefaults) {
  const protectedFields: Partial<SchoolSettings> = {...settings}
  delete protectedFields.theme
  delete protectedFields.appearance
  delete protectedFields.schemes
  return protectedFields
}
export type Visibility = { starts?:string; expires?:string }
export function activeOn(range:Visibility, date:string) {
  return (!range.starts || range.starts <= date) && (!range.expires || range.expires >= date)
}
export function bannerEligibility(slide:Board['slides'][number], day:string, held?:ReadonlySet<string>) {
  if (!slide.src) return 'missing'
  if (held?.has(slide.src) || (slide.mobile && held?.has(slide.mobile))) return 'pending'
  if (activeOn(slide, day)) return 'active'
  return slide.starts && slide.starts > day ? 'scheduled' : 'ended'
}
export function schoolDay(now:Date) {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kuala_Lumpur'}).format(now)
}
export function visibleEdition(board:Board, today:string, attachments:(story:Story, date:string)=>Story):Board {
  const stories=board.stories.filter(post=>activeOn(post,today) && post.audience !== 'staff').map(post=>attachments(post,today))
  const visible = new Set(stories.map(story=>'/khabar/'+story.id))
  const settings = board.settings
  function available(href: string) {
    const path = href.split(/[?#]/u, 1)[0].replace(/\/$/u, '')
    return !path.startsWith('/khabar/') || visible.has(path)
  }
  const slides = board.slides.filter(slide => activeOn(slide, today)).map(slide =>
    available(slide.href) ? slide : { ...slide, href: '' })
  function trim(rail: Rail): Rail {
    const members = (rail.members ?? []).filter(available)
    // A curated row with no active items must stay empty, never revert to automatic picks.
    return { ...rail, members, href: available(rail.href) ? rail.href : '',
      curated: Boolean(rail.curated || rail.members?.length) }
  }
  const shared = settings && {...settings,
    message:activeOn({starts:settings.from,expires:settings.through},today) ? settings.message : blank(),
    rails:{news:trim(settings.rails.news), gallery:trim(settings.rails.gallery)},
  }
  // Named working copies belong to staff. Only the active design is public.
  if (shared) delete shared.schemes
  return {...board,slides:slides.length ? slides : originalBoard.slides,stories,...(shared ? {settings:shared} : {})}
}

const allowed: Record<Network|string,string[]> = {
  Facebook:['facebook.com'], Instagram:['instagram.com'], YouTube:['youtube.com','youtu.be'],
  Telegram:['t.me'], TikTok:['tiktok.com'], Map:['maps.app.goo.gl','maps.google.com','www.google.com','www.google.com.my','maps.google.com.my','www.openstreetmap.org'],
}
export function approvedLink(provider:Network|'Map', value:string) {
  if (!value) return true
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.port || /[\s\\]/u.test(value) || url.pathname.length < 2) return false
    if (provider==='Map' && /^www\.google\./u.test(url.hostname) && !url.pathname.startsWith('/maps')) return false
    return allowed[provider].some(domain=>url.hostname===domain || (provider!=='Map' && url.hostname==='www.'+domain))
  } catch { return false }
}
// Strip display separators only after checking the entire input. Do not turn
// extensions, letters, a stray "+" or punctuation alone into a callable link.
export function schoolNumber(value: string) {
  const raw = value.trim()
  if (raw.length > 24 || !/^\+?[\d ()-]+$/u.test(raw)) return ''
  const number = raw.replace(/[ ()-]/gu, '')
  return /^\+?\d{7,15}$/u.test(number) && /[1-9]/u.test(number) ? number : ''
}

export function checkSchool(settings:SchoolSettings) {
  if (colourIssue(activeScheme(settings))) return 'theme'
  if (settings.email && !/^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/u.test(settings.email)) return 'email'
  if (settings.phone.trim() && !schoolNumber(settings.phone)) return 'phone'
  if (settings.from && settings.through && settings.from>settings.through) return 'dates'
  if (!approvedLink('Map',settings.map)) return 'map'
  if (networks.some(net=>!approvedLink(net,settings.social[net]))) return 'social'
  if (settings.crest && !settings.crestAlt.ms.trim()) return 'crest'
  if ([settings.rails.gallery,settings.rails.news].some(r=>!r.heading.ms.trim() || !/^\/(?!\/)[^\s\\]*$/u.test(r.href))) return 'rail'
  return ''
}
