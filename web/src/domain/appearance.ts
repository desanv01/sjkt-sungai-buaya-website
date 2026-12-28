import type { Lang } from './family'

export const colours = ['bar','ink','link','accent','mist'] as const
export type Colour = typeof colours[number]
const faces = ['Manrope','Arial','Segoe UI','Verdana','Trebuchet MS','Georgia','Cambria','Palatino Linotype','Times New Roman'] as const
export const choices = {
  body:faces, heading:faces, tamil:['Noto Sans Tamil','Nirmala UI'],
  size:[15,16,17,18,19,20,21,22], headingScale:[90,100,110,120,130,140],
  weight:[400,500,600], headingWeight:[500,600,700,800],
  leading:[1.5,1.6,1.7,1.8,1.9,2], tracking:[0,.01,.02,.03,.04,.05,.06],
  gap:[10,14,18,22,26,30,34,40], radius:[0,4,8,10,12,16,20,24,28],
  width:[960,1120,1240,1360,1520], layout:['balanced','notices','information','stack'],
  cards:['shadow','outline','flat','accent'], links:['plain','underline','bold'],
} as const
export type DesignKey = keyof typeof choices
type Design = { [K in DesignKey]: typeof choices[K][number] }
export const designKeys = Object.keys(choices) as DesignKey[]
// Previously published schemes contain exactly these four design fields.
const originalKeys = ['size','heading','gap','radius'] as const
export type Scheme = Record<Colour,string> & Pick<Design,typeof originalKeys[number]> & Partial<Design>
export const defaultDesign:Design = {
  body:'Manrope',heading:'Manrope',tamil:'Noto Sans Tamil',size:16,headingScale:100,
  weight:400,headingWeight:800,leading:1.6,tracking:0,gap:22,radius:10,
  width:1360,layout:'balanced',cards:'shadow',links:'plain',
}
export function resolveScheme(scheme:Scheme) {
  return {...defaultDesign,...scheme}
}

// Only known family names reach CSS. Tamil faces have a Unicode range, so
// mixed-script school names retain their selected Latin family as well.
const stacks:Record<Design['body'],string> = {
  Manrope:'"School Manrope", Arial, sans-serif',
  Arial:'Arial, Helvetica, sans-serif',
  'Segoe UI':'"Segoe UI", system-ui, sans-serif',
  Verdana:'Verdana, Geneva, sans-serif',
  'Trebuchet MS':'"Trebuchet MS", "Gill Sans", sans-serif',
  Georgia:'Georgia, "Times New Roman", serif',
  Cambria:'Cambria, "Charter", serif',
  'Palatino Linotype':'"Palatino Linotype", Palatino, "Book Antiqua", serif',
  'Times New Roman':'"Times New Roman", Times, serif',
}
export function designVariables(scheme:Scheme) {
  const s=resolveScheme(scheme)
  const tamil=s.tamil==='Nirmala UI' ? '"School Nirmala", "School Tamil"' : '"School Tamil"'
  return {
    '--scheme-body':tamil+', '+stacks[s.body],
    '--scheme-heading':tamil+', '+stacks[s.heading],
    '--scheme-size':s.size/16+'rem',
    '--scheme-scale':s.headingScale/100,
    '--scheme-weight':s.weight,
    '--scheme-heading-weight':s.headingWeight,
    '--scheme-leading':s.leading,
    '--scheme-tracking':s.tracking+'em',
    '--scheme-gap':s.gap+'px',
    '--scheme-radius':s.radius+'px',
    '--scheme-width':s.width+'px',
  }
}

function preset(bar:string,ink:string,link:string,accent:string,mist:string): Scheme {
  const {size,heading,gap,radius}=defaultDesign
  return {bar,ink,link,accent,mist,size,heading,gap,radius}
}
export const presets = {
  johor:preset('#22326e','#15124a','#105fec','#126bf3','#f6f8fb'),
  navy:preset('#0a354e','#092e43','#00766e','#00877d','#f0f7f7'),
  green:preset('#0b4936','#103e30','#895a00','#efb93c','#f7f8f1'),
  burgundy:preset('#5f1733','#37182b','#943154','#bd7430','#faf4ef'),
  coastal:preset('#123f54','#153443','#086783','#77d6cf','#eff8fb'),
  indigo:preset('#2b2658','#231941','#5145a7','#f0bd55','#f5f4fc'),
  terracotta:preset('#733726','#41261a','#9b3b1f','#c15635','#fbf1e9'),
  rainforest:preset('#104a3b','#173531','#106558','#93cd90','#f2f8f1'),
  graphite:preset('#212833','#162535','#244c8f','#4075c5','#f0f3f8'),
  orchid:preset('#592467','#361841','#783487','#dc9de3','#fbf5fd'),
  sunflower:preset('#ffdb56','#362c12','#704309','#633c11','#fffae6'),
  cherry:preset('#991d38','#401d2a','#a5103b','#fca1a5','#fff4f7'),
  lagoon:preset('#00666b','#113b3a','#005a63','#ff9762','#effbfa'),
  cocoa:preset('#54342b','#38281f','#794021','#e0ac76','#f9f6ef'),
  monochrome:preset('#000000','#151515','#343434','#474747','#f4f4f4'),
}
export type Palette = keyof typeof presets
export const paletteKeys = Object.keys(presets) as Palette[]
export const paletteNames:Record<Palette,Record<Lang,string>> = {
  johor:{ms:'Biru Johor',en:'Johor Blue',ta:'ஜொகூர் நீலம்'},
  navy:{ms:'Biru laut dan firus',en:'Navy & Teal',ta:'கருநீலமும் மயில் நீலமும்'},
  green:{ms:'Hijau dan emas',en:'Green & Gold',ta:'பச்சையும் பொன்னும்'},
  burgundy:{ms:'Merah hati',en:'Burgundy',ta:'அடர் சிவப்பு'},
  coastal:{ms:'Pesisir',en:'Coastal',ta:'கடற்கரை'},
  indigo:{ms:'Nila',en:'Indigo',ta:'கருநீலம்'},
  terracotta:{ms:'Tanah liat',en:'Terracotta',ta:'செம்மண்'},
  rainforest:{ms:'Hutan hujan',en:'Rainforest',ta:'மழைக்காடு'},
  graphite:{ms:'Grafit',en:'Graphite',ta:'காரீயம்'},
  orchid:{ms:'Orkid',en:'Orchid',ta:'ஆர்க்கிட்'},
  sunflower:{ms:'Bunga matahari',en:'Sunflower',ta:'மஞ்சள்'},
  cherry:{ms:'Ceri',en:'Cherry',ta:'செர்ரி'},
  lagoon:{ms:'Lagun',en:'Lagoon',ta:'காயல்'},
  cocoa:{ms:'Koko',en:'Cocoa',ta:'கோகோ'},
  monochrome:{ms:'Hitam putih',en:'Black & White',ta:'கருப்பு வெள்ளை'},
}
export function isPalette(value:unknown): value is Palette {
  return typeof value==='string' && Object.hasOwn(presets,value)
}
export const maxSchemes = 12
export type SavedScheme = {name:string; theme:Palette; appearance:Scheme}
export type AppearanceSettings = {theme:Palette; appearance?:Scheme; schemes?:SavedScheme[]}
export const isHex = (value:unknown):value is string => typeof value==='string' && /^#[0-9a-f]{6}$/iu.test(value)
export function isScheme(value:unknown):value is Scheme {
  if(!value || typeof value!=='object' || Array.isArray(value)) return false
  return colours.every(key=>Object.hasOwn(value,key) && isHex(Reflect.get(value,key))) &&
    originalKeys.every(key=>Object.hasOwn(value,key)) &&
    Object.keys(value).every(key=>colours.some(k=>k===key) ||
      (Object.hasOwn(choices,key) && choices[key as DesignKey].some(option=>option===Reflect.get(value,key))))
}

function luminance(hex:string) {
  return [.2126,.7152,.0722].reduce((total,weight,i)=>{
    const v=parseInt(hex.slice(i*2+1,i*2+3),16)/255
    return total+weight*(v<=.04045 ? v/12.92 : ((v+.055)/1.055)**2.4)
  },0)
}
export function contrast(a:string,b:string) {
  const x=luminance(a),y=luminance(b)
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)
}
export const foreground=(background:string)=>contrast(background,'#000000')>contrast(background,'#ffffff')?'#000000':'#ffffff'
export function contrastPairs(s:Scheme) {
  return {
    ink:Math.min(contrast(s.ink,s.mist),contrast(s.ink,'#ffffff')),
    link:Math.min(contrast(s.link,s.mist),contrast(s.link,'#ffffff')),
    bar:contrast(s.bar,foreground(s.bar)),
    accent:contrast(s.accent,foreground(s.accent)),
  }
}
export function colourIssue(s:Scheme): Colour | undefined {
  if(contrast(s.mist,'#000000')<4.5) return 'mist'
  const pairs=contrastPairs(s)
  if(pairs.ink<4.5) return 'ink'
  if(pairs.link<4.5) return 'link'
}
export function suggestedColour(s:Scheme,key:Colour) {
  if(key==='mist') return '#ffffff'
  // Darken just the failing text colour until it works on white and the page.
  const channels=[1,3,5].map(start=>parseInt(s[key].slice(start,start+2),16))
  for(let percent=99;percent>=0;percent--){
    const next='#'+channels.map(n=>Math.floor(n*percent/100).toString(16).padStart(2,'0')).join('')
    if(contrast(next,s.mist)>=4.5 && contrast(next,'#ffffff')>=4.5) return next
  }
  return '#000000'
}
export function validName(value:unknown):value is string {
  return typeof value==='string' && value.length<=48 && !!value && value===value.trim() &&
    !/[<>\p{Cc}\p{Bidi_Control}]/u.test(value)
}
export function validSchemes(value:unknown):value is SavedScheme[] {
  if(!Array.isArray(value)||value.length>maxSchemes)return false
  const names = new Set<string>()
  for(const item of value){
    if(!item || typeof item!=='object' || Object.keys(item).length!==3 || !validName(item.name) ||
       !isPalette(item.theme) || !isScheme(item.appearance) || colourIssue(item.appearance)) return false
    const name=item.name.normalize().toLowerCase()
    if(names.has(name))return false
    names.add(name)
  }
  return true
}
// A colour change in the editor should not discard typography or layout.
export function recolour(scheme:Scheme,theme:Palette) {
  const design=resolveScheme(scheme)
  if(designKeys.every(key=>design[key]===defaultDesign[key])) return {theme,appearance:undefined}
  const appearance={...scheme}
  for(const key of colours) appearance[key]=presets[theme][key]
  return {theme,appearance}
}

export function activeScheme(settings:AppearanceSettings,override?:unknown): Scheme {
  if(isPalette(override)) return presets[override]
  if(isScheme(settings.appearance)) return settings.appearance
  return presets[isPalette(settings.theme)?settings.theme:'johor']
}
