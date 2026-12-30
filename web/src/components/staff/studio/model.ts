import type { EditIntent } from '../../public/editIntent'
import { sourcePath } from '../../family/directSelection'
import type { HistoryDetail } from './history'
import { isSchoolPath } from '../../../cms/fields'
import { safeDestination } from '../../../domain/section-style'
import type { DraftForm, Bilingual, Photo } from '../author/AuthorTypes'
import type { PageDesign, archiveOutline } from '../../../domain/page-design'

export type Notice = { key:string; title: Bilingual; year: number; date: string; href: string }
export type CanvasDraft = DraftForm & {
  kind: string; path: string; publicPath?: string; notices: Notice[]; state: string
  design:PageDesign; outline:ReturnType<typeof archiveOutline>; headline?:string; parent?:number
}
export type Row = { id: number; name: string; path: string; publicPath?: string; parent?: number; kind: string; state: string; archived?:boolean; inbound?:string[] }
export type StudioProps = {
  initial: CanvasDraft; pages: Row[]; role: string; canCreate: boolean; label: string
  family: boolean; canSchedule: boolean; schedulingEnabled?: boolean
  schedule?: { dueAt: string; withdraw: boolean }; field?:string; language?:Lang; editorLanguage?:Lang; library:Photo[]
  history: (HistoryDetail & { id: number; time: string; published: boolean; title?: string; count?: number })[]
}
export type Field = 'title' | 'date' | 'section' | 'notice' | 'archive' | 'photo' | 'source'
export type Point = { type: Field; index: number; part?: 'date' }
export type Lang = 'ms' | 'ta' | 'en'

export function resolvePoint(d:CanvasDraft, ref?:string):Point|undefined {
  if(ref==='title'||ref==='date')return {type:ref,index:0}
  if(ref==='gallery'){
    const group=d.outline.photos.find(photo=>photo.group)?.group
    if(group)return resolvePoint(d,'gallery:'+group)
    const index=d.sections.findIndex(section=>section.photos.length>0||section.layout==='photos')
    if(index>=0)return {type:'section',index}
    return
  }
  if(!ref || !ref.includes(':'))return
  const type=ref.slice(0,ref.indexOf(':'))
  const key=ref.slice(type.length+1)
  if(!key)return
  if(type==='notice'||type==='notice-date'){
    // Public display order and draft display order can differ. Reject an
    // ambiguous or removed row rather than editing the item at that index.
    const index=d.notices.findIndex(row=>row.key===key)
    if(index<0 || d.notices.some((row,i)=>i!==index && row.key===key))return
    return type==='notice-date'?{type:'notice',index,part:'date'}:{type:'notice',index}
  }
  if(type==='gallery'){
    const ids=d.design.orders?.[key]??d.outline.groups[key]
    if(!Array.isArray(ids))return
    const first=ids.find(id=>!d.design.pictures?.[id]?.hidden)??ids[0]
    if(first)return resolvePoint(d,'photo:'+first)
    return
  }
  const index=type==='section'?d.sections.findIndex(r=>r.key===key||r.id===key)
    :type==='archive'?d.archive.findIndex(r=>r.key===key)
    :type==='photo'?d.outline.photos.findIndex(r=>r.key===key)
    :type==='source'?d.outline.sections.findIndex(r=>r.key===key):-1
  if(index>=0)return {type:type as Field,index}
}
export function reference(d:CanvasDraft,{type,index,part}:Point){
  if(type==='title'||type==='date')return type
  if(type==='notice'&&part==='date')return 'notice-date:'+d.notices[index]?.key
  const key=type==='section'?d.sections[index]?.id??d.sections[index]?.key
    :type==='notice'?d.notices[index]?.key:type==='archive'?d.archive[index]?.key
    :type==='photo'?d.outline.photos[index]?.key:d.outline.sections[index]?.key
  return type+':'+key
}
export function archiveField(d:CanvasDraft, index:number, lang:Lang) {
  const row=d.archive[index]
  if(!row)return ''
  if(row.key?.startsWith('caption:')){
    const caption=d.design.pictures?.[row.key.slice(8)]?.caption?.[lang]
    if(caption!=null)return caption
  }
  return lang==='ms'?row.value:d.design.translations?.[row.key??'']?.[lang]??''
}

export function writeArchive(d:CanvasDraft,index:number,lang:Lang,value:string){
  const row=d.archive[index]
  if(lang==='ms'){
    row.value=value
    // When the Malay caption also has an older placement override, keep
    // the imported row authoritative on the next save.
    if(row.key?.startsWith('caption:')){
      const caption=d.design.pictures?.[row.key.slice(8)]?.caption
      if(caption)delete caption.ms
    }
  }else if(row.key?.startsWith('caption:')){
    const pictures=d.design.pictures??={}
    const pic=pictures[row.key.slice(8)]??={}
    ;(pic.caption??={})[lang]=value
  }else if(row.key){
    const translations=d.design.translations??={}
    ;(translations[row.key]??={})[lang]=value
  }
  if(row.key===d.headline && d.kind!=='home')d.title[lang]=value
}

export function textAt(d: CanvasDraft, { type, index }: Point, lang: Lang) {
  if (type === 'archive') {
    const row=d.archive[index]
    if(row?.key?.startsWith('caption:')&&d.design.pictures?.[row.key.slice(8)]?.caption?.[lang]!=null) {
      return archiveField(d,index,lang)
    }
    return archiveField(d,index,lang)||archiveField(d,index,'ms')
  }
  const pair = type === 'title' ? d.title : type === 'notice' ? d.notices[index]?.title : d.sections[index]?.text
  return pair?.[lang] || pair?.ms || ''
}

export function pageTree(rows:Row[],filter=''){
  const byId=new Map(rows.map(p=>[p.id,p]))
  const visited=new Set<number>()
  const result:{row:Row; depth:number}[]=[]
  const sorted=[...rows].sort((a,b)=>a.path.localeCompare(b.path))
  function visit(row:Row,depth:number){
    if(visited.has(row.id))return
    visited.add(row.id)
    if((row.name+' '+row.path).toLowerCase().includes(filter.toLowerCase()))result.push({row,depth})
    for(const child of sorted)if(child.parent===row.id)visit(child,depth+1)
  }
  for(const row of sorted)if(!row.parent||!byId.has(row.parent))visit(row,0)
  for(const row of sorted)visit(row,0)
  return result
}

export function moveTo<T>(rows:T[],from:number,to:number){
  const result=[...rows]
  if(from<0||to<0||from>=rows.length||to>=rows.length)return result
  result.splice(to,0,result.splice(from,1)[0])
  return result
}
export function photoTarget(sections: DraftForm['sections'], key: string, photo: Photo) {
  const row = sections.find(section => section.key === key)
  if (!row) return 'removed'
  if (row.photos.some(entry => entry.id === photo.id)) return 'duplicate'
  if (row.photos.length >= 100) return 'full'
  return row
}

// Reset only visual overrides. Captions can live both on an imported row
// and on the placement, so neither source of text may be replaced here.
export function restorePicture(design: PageDesign, key: string) {
  const picture = design.pictures?.[key]
  if (!picture) return
  delete picture.media
  delete picture.crop
  delete picture.hidden
}

export function photoPosition(d: CanvasDraft, key: string) {
  const photo = d.outline.photos.find(row => row.key === key)!
  const sections = d.design.sectionOrder ?? d.outline.sections.map(row => row.key)
  const galleries = [...new Set(d.outline.photos.filter(row => row.section === photo.section && row.group).map(row => row.group))]
  const ids = photo.group
    ? d.design.orders?.[photo.group] ?? d.outline.groups[photo.group]
    : d.outline.photos.filter(row => row.section === photo.section && !row.group).map(row => row.key)
  return {
    section: sections.indexOf(photo.section) + 1, gallery: galleries.indexOf(photo.group) + 1,
    index: ids.indexOf(key) + 1, count: ids.length,
  }
}

export type Device = 'desktop' | 'tablet' | 'phone' | 'half' | 'custom'

export function previewMetrics(device: Device, available: number, custom: number, fit: boolean) {
  const width = {
    desktop: Math.max(1280, available), phone: 390, tablet: 768,
    half: Math.max(320, Math.round(available / 2)), custom,
  }[device]
  return { width, scale: fit && available ? Math.min(1, available / width) : 1 }
}

export function validPreviewWidth(value: string) {
  return /^\d{3,4}$/.test(value) && Number(value) >= 320 && Number(value) <= 2560
}

export function validDestination(value?: string) {
  if (!safeDestination(value)) return false
  if (!value?.startsWith('/')) return true
  const path = value.split(/[?#]/, 1)[0]
  return isSchoolPath(path) && !/^\/(staff|admin|api|school-media)(?:\/|$)/.test(path)
}

export function invalidField(draft: CanvasDraft) {
  for (const [index, row] of draft.sections.entries()) {
    if (row.layout === 'button' && !validDestination(row.destination)) {
      return { index, field: 'destination', error: 'Masukkan pautan HTTPS atau laluan sekolah.' }
    }
    if (!row.text.ms.trim()) return { index, field: 'ms', error: 'Masukkan teks Bahasa Melayu untuk bahagian ini.' }
  }
}

export function fieldSelector(draft:CanvasDraft, point:Point, lang:Lang) {
  switch(point.type) {
    case 'photo': return '[data-picture-target]'
    case 'source': return '.st-position select'
    case 'date': return '[data-field="date"]'
    case 'notice':
      if(point.part==='date')return draft.notices[point.index]?.date?'[data-field="date"]':'[data-field="year"]'
      if(lang==='en'||!draft.notices[point.index]?.title[lang])return '[data-field="ms"]'
      break
    case 'section':
      if(draft.sections[point.index]?.layout==='divider')return 'select'
      break
  }
  return '[data-field="'+lang+'"]'
}

export type CanvasIntent = EditIntent
export function studioDestination(intent:CanvasIntent, pages:Row[], ui:Lang, lang:Lang, owner:boolean) {
  const params=new URLSearchParams({ui,lang:intent.lang??lang})
  const {tool,field,placement,key}=intent
  if(tool==='source'||tool==='navigation'){
    const path=sourcePath(intent,pages.filter(row=>!row.archived),{},owner)
    return path?path+'&'+params:undefined
  }
  if(!tool || !field)return
  if(tool==='banner'||tool==='slide'||tool==='story'){
    const item=tool==='story'?key:key??placement
    if(!item)return
    params.set('item',item)
    if(tool==='story'&&field==='photo'&&placement)params.set('placement',placement)
  }
  params.set('tool',tool==='banner'?'slide':tool)
  params.set('field',field)
  return '/staff/family?'+params
}
