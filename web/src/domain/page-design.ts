import type { ArchivePage, ArchivePlacement } from '../lib/public/published-archive'
import type { Locale, PublicImage } from './public'
import { safeDestination } from './section-style'

export type Translation = Partial<Record<Locale, string>>
export type PictureEdit = {
  media?: number
  alt?: Translation
  caption?: Translation
  crop?: { x: number; y: number }
  hidden?: boolean
}
export type SectionDesign = {
  en?: string
  align?: 'start' | 'center' | 'end'
  spacing?: 'compact' | 'normal' | 'airy'
  marks?: Partial<Record<Locale, Mark[]>>
}
export type Mark = { start: number; end: number; kind: 'bold' | 'italic' | 'link'; href?: string }
// Later links own just their range, even when reading a legacy overlapping draft.
// Preserve independent bold/italic ranges and the two untouched ends of a link.
export function replaceLink(marks: Mark[], start: number, end: number, href?: string): Mark[] {
  const result: Mark[] = []
  for (const mark of marks) {
    if (mark.kind !== 'link' || mark.end <= start || mark.start >= end) result.push(mark)
    else {
      if (mark.start < start) result.push({ ...mark, end: start })
      if (mark.end > end) result.push({ ...mark, start: end })
    }
  }
  if (href) result.push({ kind:'link', start, end, href })
  return result
}

export function normalizeLinks(marks: Mark[]): Mark[] {
  let result: Mark[] = []
  for (const mark of marks) {
    if (mark.kind === 'link') result = replaceLink(result, mark.start, mark.end, mark.href)
    else result.push(mark)
  }
  return result
}

export type PageDesign = {
  en?: string
  translations?: Record<string, Translation>
  pictures?: Record<string, PictureEdit>
  orders?: Record<string, string[]>
  sectionOrder?: string[]
  hideFromNavigation?: boolean
  archived?: boolean
  parentPath?: string
  date?: string
}
export type ArchivePhoto = { key: string; group: string; section: string; src: string; alt: string; caption: string }
export function archiveOutline(page?: ArchivePage) {
  const photos: ArchivePhoto[] = []
  const groups: Record<string, string[]> = {}
  const sections: {key:string; label:string}[] = []
  for (const section of page?.sections ?? []) {
    const title = section.items.find(item => item.kind === 'text')
    sections.push({key:section.id,label:title?.text.slice(0,70) || 'Bahagian asal '+section.position})
    function add(photo: ArchivePlacement, group = '') {
      photos.push({ key:photo.id, section:section.id, group, src:photo.image?.src ?? '',
        alt:photo.alt ?? '', caption:photo.caption ?? '' })
    }
    for (const item of section.items) {
      if (item.kind === 'gallery') {
        groups[item.id] = item.slides.map(row=>row.id)
        for (const slide of item.slides) add(slide,item.id)
      } else if (item.kind === 'background' || item.kind === 'inline') add(item)
    }
  }
  return { photos, groups, sections }
}

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid page design')
}
function object(value: unknown): Record<string,unknown> {
  check(!!value && typeof value==='object' && !Array.isArray(value))
  return value as Record<string,unknown>
}
function string(value:unknown, limit:number) {
  check(typeof value==='string' && value.length<=limit)
  return value
}
const langs = ['ms','ta','en'] as const
function words(value:unknown, limit:number):Translation {
  const row=object(value)
  return Object.fromEntries(langs.filter(k=>row[k]!=null).map(k=>[k,string(row[k],limit)]))
}

export function sectionDesign(value:unknown):SectionDesign {
  const row=object(value ?? {})
  const result:SectionDesign={}
  if(row.en!=null)result.en=string(row.en,5000)
  if(row.align==='center'||row.align==='end'||row.align==='start')result.align=row.align
  if(row.spacing==='compact'||row.spacing==='normal'||row.spacing==='airy')result.spacing=row.spacing
  if(row.marks){
    const marks=object(row.marks)
    result.marks={}
    for(const lang of langs){
      const list=marks[lang]
      if(list==null)continue
      check(Array.isArray(list)&&list.length<=100)
      result.marks[lang]=list.map(value=>{
        const {start,end,kind,href}=object(value)
        check(typeof start==='number' && typeof end==='number' && Number.isInteger(start) &&
          Number.isInteger(end) && start>=0 && start<end && end<=5000)
        check(kind==='bold'||kind==='italic'||kind==='link')
        if(kind!=='link')return {start,end,kind}
        const url=safeDestination(href)
        check(!!url && !/^\/(staff|admin|api|school-media)(?:\/|[?#]|$)/u.test(url))
        return {start,end,kind,href:url}
      })
    }
  }
  return result
}

function permutation(value:unknown, keys:string[]){
  check(Array.isArray(value)&&value.length===keys.length)
  const allowed=new Set(keys)
  return value.map(key=>{check(typeof key==='string' && allowed.delete(key));return key})
}

// The imported document and media URLs are never taken from the browser.
export function pageDesign(value: unknown, original?: ArchivePage, fields:string[]=[]):PageDesign {
  const row=object(value ?? {})
  const index=archiveOutline(original)
  const photos=new Set(index.photos.map(p=>p.key))
  const result:PageDesign={}
  if(row.en!=null)result.en=string(row.en,240)
  if(row.translations){
    const allowed=new Set(fields)
    result.translations=Object.fromEntries(Object.entries(object(row.translations)).map(([key,value])=>{
      check(allowed.has(key))
      return [key,words(value,20000)]
    }))
  }
  if(row.pictures){
    result.pictures=Object.fromEntries(Object.entries(object(row.pictures)).map(([key,value])=>{
      check(photos.has(key))
      const pic=object(value)
      const edit:PictureEdit={}
      if(pic.media!=null){
        check(typeof pic.media==='number' && Number.isSafeInteger(pic.media) && pic.media>0 && pic.media<=2147483647)
        edit.media=pic.media
      }
      if(pic.alt)edit.alt=words(pic.alt,300)
      if(pic.caption)edit.caption=words(pic.caption,5000)
      if(pic.crop){
        const {x,y}=object(pic.crop)
        check(typeof x==='number'&&typeof y==='number'&&x>=0&&x<=100&&y>=0&&y<=100)
        edit.crop={x,y}
      }
      if(pic.hidden===true)edit.hidden=true
      return [key,edit]
    }))
  }
  if(row.sectionOrder)result.sectionOrder=permutation(row.sectionOrder,index.sections.map(s=>s.key))
  if(row.orders)result.orders=Object.fromEntries(Object.entries(object(row.orders)).map(([key,value])=>{
    check(Object.hasOwn(index.groups,key))
    return [key,permutation(value,index.groups[key])]
  }))
  if(row.hideFromNavigation===true)result.hideFromNavigation=true
  if(row.archived===true)result.archived=true
  if(typeof row.parentPath==='string' && /^\/[a-z0-9/-]*$/u.test(row.parentPath))result.parentPath=row.parentPath
  if(typeof row.date==='string' && /^\d{4}-\d\d-\d\d$/u.test(row.date))result.date=row.date
  return result
}

export function replacements(design?:PageDesign){
  return Object.values(design?.pictures ?? {}).flatMap(pic=>pic.media && !pic.hidden?[pic.media]:[])
}
function sorted<T extends {id:string}>(rows:T[], order?:string[]){
  if(!order)return rows
  const rank=new Map(order.map((id,i)=>[id,i]))
  return [...rows].sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity))
}

// Modify only the fresh, validated projection, never its source snapshot.
export function applyArchiveDesign(page:ArchivePage, design:PageDesign, lang:Locale,
  images:ReadonlyMap<number,PublicImage>=new Map()){
  if(design.date)page.date=design.date
  if(design.parentPath)page.parentPathname=design.parentPath
  page.sections=sorted(page.sections,design.sectionOrder)
  function show(photo:ArchivePlacement){
    const edit=design.pictures?.[photo.id]
    if(!edit)return true
    if(edit.hidden)return false
    if(edit.media){
      const image=images.get(edit.media)
      photo.image=image?{src:image.src,width:image.width,height:image.height,variants:[image]}:null
      photo.alt=image?.alt
    }
    photo.alt=edit.alt?.[lang]||edit.alt?.ms||photo.alt
    photo.caption=edit.caption?.[lang]??edit.caption?.ms??photo.caption
    photo.crop=edit.crop
    return true
  }
  for(const section of page.sections){
    section.items=section.items.filter(item=>{
      if(item.kind==='gallery'){
        item.slides=sorted(item.slides,design.orders?.[item.id]).filter(show)
        if(design.orders?.[item.id] || design.pictures)item.slides.forEach((slide,i)=>{slide.position=i+1})
        return !!item.slides.length
      }
      if(item.kind==='inline'||item.kind==='background')return show(item)
      if('text' in item && lang!=='ms'){
        const translated=design.translations?.['text:'+item.id]?.[lang]
        if(translated){item.text=translated;if(item.kind==='text')item.lang=lang}
      }
      return true
    })
  }
  return page
}
