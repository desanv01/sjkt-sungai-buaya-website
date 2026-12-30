import { type Board, type Trio, type Slide, type Story, filePrefix } from '../domain/family'
import { attachmentReady, videoReady, type Attachment } from '../domain/family-media'
import { safeDestination } from '../domain/section-style'
import { isCalendarDay } from '../domain/publication'

import { isPalette, isScheme, validSchemes } from '../domain/appearance'
import { portalTextFields, portalPictures, type PortalDetails, networks, checkSchool, type SchoolSettings, type Rail } from '../domain/school-settings'

export class EditionError extends Error {
  constructor(message: string, readonly status = 400) { super(message) }
}
export const validKey = (value: string) => /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u.test(value)
export function object(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new EditionError('Expected an object.')
  return input as Record<string, unknown>
}
function text(input: unknown, limit: number) {
  if (typeof input !== 'string' || input.length > limit || input.includes('\0')) throw new EditionError('Check the text length.')
  return input
}
function trio(input: unknown, limit: number): Trio {
  const t = object(input)
  return { ms: text(t.ms, limit), en: text(t.en, limit), ta: text(t.ta, limit) }
}
function list(input: unknown, limit: number): unknown[] {
  if (!Array.isArray(input) || input.length > limit) throw new EditionError('Too many items.')
  return input
}
function file(value: unknown, pdf = false) {
  const src = text(value, 120)
  if (!src) return ''
  const ext = pdf ? '.pdf' : '.webp'
  if (!src.startsWith(filePrefix) || !src.endsWith(ext) || !validKey(src.slice(filePrefix.length, -ext.length))) {
    throw new EditionError('Choose a file uploaded for this homepage.')
  }
  return src
}
function day(value: unknown) {
  const date = text(value, 10)
  if (date && !isCalendarDay(date)) throw new EditionError('Check the date.')
  return date
}

function mediaFlag(value: unknown) {
  if (typeof value !== 'boolean') throw new EditionError('Check the media options.')
  return value
}
function photoDetails(photo: Record<string, unknown>, complete: boolean) {
  const details: Partial<import('../domain/family').Photo> = {}
  if (photo.caption !== undefined) details.caption = trio(photo.caption, 500)
  if (photo.consent !== undefined) {
    if (photo.consent !== 'approved' && photo.consent !== 'pending') throw new EditionError('Check photo consent.')
    details.consent = photo.consent
    if (photo.consent==='approved' && photo.confirmationId!==undefined) {
      if (typeof photo.confirmationId!=='string' || !validKey(photo.confirmationId)) throw new EditionError('Check photo consent.')
      details.confirmationId=photo.confirmationId
    }
  }
  if (photo.decorative !== undefined) details.decorative = mediaFlag(photo.decorative)
  if (photo.crop !== undefined) details.crop = mediaFlag(photo.crop)
  for (const name of ['focusX','focusY','rotate'] as const) {
    const n = photo[name]
    if (n === undefined) continue
    if (typeof n !== 'number' || !Number.isInteger(n) || (name === 'rotate' ? ![0,90,180,270].includes(n) : n < 0 || n > 100)) {
      throw new EditionError('Check the image position.')
    }
    details[name] = n
  }
  const alt = trio(photo.alt, 300)
  if (complete && (details.consent === 'pending' || (!details.decorative && !alt.ms.trim()))) {
    throw new EditionError('Confirm photo consent and add a Malay description or mark the photo as decorative.')
  }
  return { ...details, alt }
}
function storyMedia(row: Record<string, unknown>, complete: boolean) {
  function attachment(item: Record<string, unknown>): Attachment {
    const audience = item.audience
    if (audience !== 'staff' && audience !== 'pilot') throw new EditionError('Choose an audience.')
    const result = { title: trio(item.title, 180), poster: file(item.poster), starts: day(item.starts), expires: day(item.expires) }
    if (complete && !attachmentReady({ ...result, audience })) throw new EditionError('Check the attachment title and dates.')
    return { ...result, audience }
  }
  const result: Pick<Story, 'document' | 'video' | 'pdf'> = { pdf: file(row.pdf, true) }
  if (row.document !== undefined) {
    if (!result.pdf) throw new EditionError('Choose a PDF.')
    const document = object(row.document)
    result.document = attachment(document)
    if (document.titleFromFilename !== undefined) result.document.titleFromFilename = mediaFlag(document.titleFromFilename)
  }
  if (row.video !== undefined) {
    const item = object(row.video)
    result.video = {
      ...attachment(item), href: text(item.href, 512), approved: mediaFlag(item.approved),
      captions: trio(item.captions, 2000), transcript: trio(item.transcript, 10000),
    }
    if (complete && !videoReady(result.video)) throw new EditionError('Check the approved video, poster, captions and transcript.')
  }
  return result
}

function range(row:Record<string,unknown>, complete:boolean) {
  const span: {starts?:string;expires?:string}={}
  if (row.starts!==undefined) span.starts=day(row.starts)
  if (row.expires!==undefined) span.expires=day(row.expires)
  if(complete && span.starts && span.expires && span.expires<span.starts) throw new EditionError('Check the date.')
  return span
}
function crop(row:Record<string,unknown>) {
  const extra: Partial<Slide>={}
  for (const field of ['desktopCrop','phoneCrop'] as const) {
    if(row[field]!==undefined)extra[field]=mediaFlag(row[field])
  }
  for(const field of ['x','y','phoneX','phoneY'] as const){
    const n=row[field]
    if(n===undefined)continue
    if(typeof n!=='number'||!Number.isInteger(n)||n<0||n>100)throw new EditionError('Check the image position.')
    extra[field]=n
  }
  if(row.caption!==undefined)extra.caption=trio(row.caption,500)
  return extra
}
function postInfo(row:Record<string,unknown>) {
  const fields: Partial<Story>={}
  if(row.section!==undefined){
    if(row.section!=='activity'&&row.section!=='report')throw new EditionError('Choose the type of post.')
    fields.section=row.section
  }
  if(row.audience!==undefined){
    if(row.audience!=='visitors'&&row.audience!=='staff')throw new EditionError('Choose an audience.')
    fields.audience=row.audience
  }
  if(row.byline!==undefined)fields.byline=text(row.byline,120)
  if(row.tags!==undefined)fields.tags=text(row.tags,240)
  return fields
}
function schoolSettings(value:unknown, complete:boolean):SchoolSettings {
  const s=object(value),social=object(s.social),rails=object(s.rails)
  const {theme,appearance,schemes}=s
  if(!isPalette(theme) || (appearance!==undefined && !isScheme(appearance)) ||
     (schemes!==undefined && !validSchemes(schemes)))throw new EditionError('Check the theme.')
  function rail(input:unknown): Rail {
    const r=object(input)
    const {seconds,limit,count,motion}=r
    if(typeof seconds!=='number'||!Number.isInteger(seconds)||seconds<3||seconds>30||
       typeof limit!=='number'||!Number.isInteger(limit)||limit<1||limit>50||
       (count!==1&&count!==2)||(motion!=='none'&&motion!=='slide'&&motion!=='fade'))throw new EditionError('Check the carousel.')
    const members=list(r.members,50).map(a=>text(a,180))
    if(new Set(members).size!==members.length||members.some(h=>!h.startsWith('/')||!safeDestination(h)))throw new EditionError('Check the carousel.')
    return {members,seconds,limit,count,motion,heading:trio(r.heading,100),href:text(r.href,180)}
  }
  const portal:PortalDetails={}
  if(s.portal!==undefined) {
    const detail=object(s.portal)
    for(const key of portalTextFields)if(detail[key]!==undefined){
      const languages=trio(detail[key],['greeting','seasonalBody','featuredBody'].includes(key)?6000:250)
      if(Object.values(languages).some(v=>v.trim()))portal[key]=languages
    }
    if(detail.featuredDate) portal.featuredDate=day(detail.featuredDate)
    for(const key of portalPictures)if(detail[key]!==undefined) {
      const image=object(detail[key])
      const src=file(image.src)
      const alt=trio(image.alt,300)
      if(complete && src && key!=='artwork' && !alt.ms.trim())throw new EditionError('Describe each featured image before publishing.')
      if(src)portal[key]={src,alt}
    }
  }
  const result:SchoolSettings={
    ...(Object.keys(portal).length?{portal}:{}),
    ...(appearance===undefined ? {} : {appearance}), ...(schemes===undefined ? {} : {schemes}),
    theme,quiet:mediaFlag(s.quiet),counter:mediaFlag(s.counter),name:trio(s.name,160),crest:file(s.crest),
    crestAlt:trio(s.crestAlt,300),address:text(s.address,400),phone:text(s.phone,24),email:text(s.email,180),
    map:text(s.map,512),social:Object.fromEntries(networks.map(k=>[k,text(social[k],512)])) as SchoolSettings['social'],
    from:day(s.from),through:day(s.through),message:trio(s.message,1000),rails:{news:rail(rails.news),gallery:rail(rails.gallery)}
  }
  if(complete&&checkSchool(result))throw new EditionError('Check school details before publishing.')
  return result
}

export function validateBoard(input: unknown, complete = false): Board {
  const board = object(input)
  const seen = new Set<string>()
  function key(input: unknown, welcome = false) {
    const id = text(input, 36)
    if (!(validKey(id) || (welcome && id === 'welcome')) || seen.has(id)) throw new EditionError('A placement has changed. Reload this page.')
    seen.add(id)
    return id
  }
  const slides = list(board.slides, 12).map((value): Slide => {
    const row = object(value)
    const src = row.src === 'original' ? 'original' : file(row.src)
    const href = text(row.href, 512).trim()
    const alt = trio(row.alt, 300)
    if (complete && (!src || !alt.ms.trim())) throw new EditionError('Every banner needs artwork and a Malay description.')
    if (complete && href && (!safeDestination(href) || /[\u0000-\u001f]/u.test(href))) throw new EditionError('Use an HTTPS link or a school page path.')
    return { ...range(row,complete), ...crop(row), id: key(row.id, true), src, mobile: file(row.mobile), href, alt }
  })
  const seconds = board.seconds
  const motion = board.motion
  if (!slides.length || (motion !== 'fade' && motion !== 'slide' && motion !== 'none') ||
    typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 3 || seconds > 15) {
    throw new EditionError('Choose at least one banner and an interval between 3 and 15 seconds.')
  }
  const stories = list(board.stories, 50).map((value): Story => {
    const row = object(value)
    const category = row.category
    if (category !== 'news' && category !== 'gallery' && category !== 'notice') throw new EditionError('Choose the type of post.')
    const title = trio(row.title, 180)
    const body = trio(row.body, 10000)
    const photos = list(row.photos, 30).map(value => {
      const photo = object(value)
      const src = file(photo.src)
      if (!src) throw new EditionError('Choose a photograph.')
      return { id: key(photo.id), src, ...photoDetails(photo, complete) }
    })
    const date = day(row.date)
    const until = day(row.until)
    if (complete) {
      if (!title.ms.trim() || !body.ms.trim() || !date) throw new EditionError('Add a Malay title, story and date before review.')
      if (until && until < date) throw new EditionError('The highlight cannot end before the post date.')
      if (category === 'gallery' && !photos.length) throw new EditionError('A gallery needs at least one photograph.')
    }
    return { ...range(row,complete), ...postInfo(row), id: key(row.id), category, date, until, photos, title, body, ...storyMedia(row, complete) }
  })
  return { slides, seconds, motion, stories, ...(board.settings!==undefined ? {settings:schoolSettings(board.settings,complete)} : {}) }
}
