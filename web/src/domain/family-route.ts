import type { Lang } from './family'

const labels={
  homeDetails:['Teks dan gambar portal','Portal text and pictures','தள உரையும் படங்களும்'],
  settings:['Tetapan laman','Site settings','தள அமைப்புகள்'],
  albums:['Album sekolah','School albums','பள்ளி ஆல்பங்கள்'],
  library:['Pustaka media','Media library','ஊடக நூலகம்'],
  desk:['Meja kandungan','Content desk','உள்ளடக்கம்'],
  pages:['Semua halaman','All pages','அனைத்துப் பக்கங்கள்'],
  identity:['Identiti sekolah','School identity','பள்ளி அடையாளம்'],
  contact:['Hubungan dan sosial','Contact and social','தொடர்பும் சமூக ஊடகமும்'],
  theme:['Tema dan pelawat','Theme and visitors','தோற்றமும் பார்வையாளர்களும்'],
  bulletin:['Pesanan bermusim','Seasonal message','சிறப்புச் செய்தி'],
  gallery:['Laporan kejayaan','Achievements','சாதனைகள்'],
  news:['Berita sekolah','School news','பள்ளிச் செய்திகள்'],
  navigation:['Menu dan perkhidmatan','Menus and services','பட்டிகளும் சேவைகளும்'],
  notices:['Pengumuman','Announcements','அறிவிப்புகள்'],
} as const
export type DeskTool=keyof typeof labels
export const toolName=(ui:Lang,key:DeskTool)=>labels[key][ui==='ms'?0:ui==='en'?1:2]
export const validTool=(key:unknown):key is DeskTool=>typeof key==='string' && Object.hasOwn(labels,key)

export type Workspace = {
  tool?: Exclude<DeskTool,'navigation'> | 'history'
  selection?: { kind:'slide'|'story'; id:string }
}
export const canOpenTool = (key:DeskTool,owner:boolean) =>
  owner || ['desk','pages','notices','library','albums','theme'].includes(key)

// Only route names and opaque placement keys may travel in links. The UI
// resolves the key against the signed-in user's current board before editing.
export function familyRoute(tool:unknown, item:unknown, owner:boolean): Workspace {
  if (tool==='history') return {tool}
  if (validTool(tool) && tool!=='navigation' && canOpenTool(tool,owner)) return {tool}
  if ((tool==='story'||(owner&&tool==='slide')) && typeof item==='string' &&
      ((tool==='slide'&&item==='welcome')||/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u.test(item))) {
    return {selection:{kind:tool,id:item}}
  }
  return {}
}

export function workspacePath(languages:string, {tool,selection}:Workspace) {
  const params=new URLSearchParams(languages)
  if (selection) {
    params.set('tool',selection.kind)
    params.set('item',selection.id)
  } else if (tool) params.set('tool',tool)
  return '/staff/family'+(params.size?'?'+params:'')
}
