'use client'

import { useId, useState, type CSSProperties } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  activeScheme, choices, colourIssue, colours, contrastPairs, isHex, isPalette,
  maxSchemes, paletteKeys, paletteNames, presets, suggestedColour, validName,
  defaultDesign, designKeys, designVariables, recolour, resolveScheme,
  type AppearanceSettings, type Colour, type DesignKey, type Palette, type Scheme,
} from '@/domain/appearance'
import { schoolDefaults } from '@/domain/school-settings'
import type { Lang } from '@/domain/family'
import { useReviewField } from './ReviewFields'
import { pickFor } from './Appearance'
import '../public/school-fonts.css'
import styles from './SchoolAppearance.module.css'

const fields=[...colours,...designKeys] as const
function labels(ui:Lang) {
  const l=pickFor(ui)
  return {
    bar:l('Pengepala','Header','தலைப்புப் பட்டை'), ink:l('Teks','Text','உரை'),
    link:l('Pautan','Links','இணைப்புகள்'), accent:l('Penegasan','Accent','சிறப்பு நிறம்'),
    mist:l('Latar halaman','Page background','பக்கப் பின்னணி'),
    size:l('Saiz teks','Body size','உரை அளவு'), heading:l('Tajuk','Headings','தலைப்புகள்'),
    body:l('Fon isi','Body font','உரை எழுத்துரு'), tamil:l('Fon Tamil','Tamil font','தமிழ் எழுத்துரு'),
    headingScale:l('Saiz tajuk','Heading scale','தலைப்பு அளவு'),
    weight:l('Ketebalan isi','Body weight','உரைத் தடிமன்'),
    headingWeight:l('Ketebalan tajuk','Heading weight','தலைப்புத் தடிமன்'),
    leading:l('Jarak baris','Line height','வரி உயரம்'),
    tracking:l('Jarak huruf Latin','Latin letter spacing','லத்தீன் எழுத்து இடைவெளி'),
    gap:l('Jarak blok','Block spacing','பகுதி இடைவெளி'), radius:l('Bucu','Corners','மூலைகள்'),
    width:l('Lebar maksimum','Content width','உள்ளடக்க அகலம்'),
    layout:l('Panel halaman utama','Home panels','முகப்புப் பகுதிகள்'),
    cards:l('Gaya kad','Card style','அட்டை வடிவம்'),
    links:l('Pautan teks','Text links','உரை இணைப்புகள்'),
    published:l('Diterbitkan','Published','வெளியிடப்பட்டது'), draft:l('Draf sekolah','School draft','பள்ளி வரைவு'),
    saved:l('Skema tersimpan','Saved schemes','சேமித்த வண்ணங்கள்'),
  }
}

function optionText(ui:Lang,key:keyof Scheme,value:number|string) {
  const l=pickFor(ui)
  const options:Record<string,string>={
    balanced:l('Sama lebar','Even columns','சம அகலம்'),
    notices:l('Pengumuman lebih lebar','Wider notices','அகலமான அறிவிப்புகள்'),
    information:l('Maklumat lebih lebar','Wider information','அகலமான தகவல்கள்'),
    stack:l('Satu lajur','One column','ஒரு நெடுவரிசை'),
    shadow:l('Bayang','Shadow','நிழல்'), outline:l('Garis tepi','Outline','விளிம்பு'),
    flat:l('Rata','Flat','சமதளம்'), accent:l('Jalur warna','Accent stripe','வண்ணப் பட்டை'),
    plain:l('Asal','Standard','வழக்கமானது'), underline:l('Garis bawah','Underlined','அடிக்கோடு'),
    bold:l('Tebal','Bold','தடிமன்'),
    400:l('Biasa','Regular','இயல்பு'), 500:l('Sederhana','Medium','நடுத்தரம்'),
    600:l('Separa tebal','Semibold','சற்றுத் தடிமன்'), 700:l('Tebal','Bold','தடிமன்'),
    800:l('Sangat tebal','Extra bold','மிகத் தடிமன்'),
  }
  if(typeof value==='string')return options[value]??value
  if(key==='weight'||key==='headingWeight')return options[value]+' · '+value
  if(key==='headingScale')return value+'%'
  if(key==='leading')return value.toFixed(1)+' ×'
  if(key==='tracking')return Math.round(value*100)+'%'
  return value+' px'
}

function TypeSample({scheme,ui}:{scheme:Scheme;ui:Lang}) {
  const l=pickFor(ui)
  return <div className={styles.sample} data-appearance-sample="" style={{
    ...designVariables(scheme),color:scheme.ink,background:scheme.mist,
  } as CSSProperties}>
    <strong lang="ms">SJK(T) Sungai Buaya</strong>
    <span lang="ta">பள்ளிச் செய்திகள்</span>
    <span lang="ms">Berita sekolah</span>
    <span lang="en">School news</span>
    <span style={{color:scheme.link}}>{l('Lihat semua','View all','அனைத்தையும் காண்க')}</span>
  </div>
}

function describe(s:AppearanceSettings,ui:Lang) {
  const name=paletteNames[s.theme][ui]
  return s.appearance ? pickFor(ui)('Suai khas','Custom','தனிப்பயன்')+' · '+name : name
}
function Swatch({scheme}:{scheme:Scheme}) {
  return <i aria-hidden="true" style={{background:'linear-gradient(115deg,'+scheme.bar+' 60%,'+scheme.accent+' 60%)'}}/>
}

function ColourInput({field,ui,value,weak,update}:{
  field:Colour; ui:Lang; value:string; weak:boolean; update:(next:string)=>void
}) {
  const [partial,setPartial]=useState<string>()
  const l=pickFor(ui), id=useId(), review=useReviewField(), name=labels(ui)[field]
  return <>
    <div className={styles.row}>
      <input type="color" id={id} value={value} onChange={e=>{setPartial(undefined);update(e.target.value)}}/>
      <label htmlFor={id}>{name}</label>
      <input type="text" spellCheck={false} autoComplete="off" maxLength={7} pattern="#[0-9A-Fa-f]{6}"
        aria-label={name+' · HEX'} {...review('scheme-'+field)}
        aria-invalid={partial!==undefined || weak}
        aria-describedby={partial!==undefined ? id+'-format' : weak?'school-field-warning':undefined}
        value={partial??value} onBlur={()=>setPartial(undefined)} onChange={e=>{
          const next=e.target.value
          if(!isHex(next)){setPartial(next);return}
          setPartial(undefined)
          update(next)
        }}/>
    </div>
    {partial!==undefined && <small role="status" id={id+'-format'}>
      {l('Masukkan # dan enam digit heksadesimal. Warna lama dikekalkan sehingga lengkap.',
        'Use # and six hex digits. The previous colour stays until the code is complete.',
        '# உடன் ஆறு பதினறும இலக்கங்களை உள்ளிடவும். அதுவரை முந்தைய நிறம் இருக்கும்.')} · #00766E
    </small>}
  </>
}

type Props = {
  ui:Lang; settings:AppearanceSettings; published?:AppearanceSettings
  patch:(update:Partial<AppearanceSettings>,group?:string)=>void
}
export function SchoolAppearance({settings,ui,published=schoolDefaults,patch}:Props) {
  const l=pickFor(ui), names=labels(ui), scheme=activeScheme(settings), saved=settings.schemes??[]
  const [copy,setCopy]=useState('')
  const [expanded,expand]=useState(!paletteKeys.slice(0,3).includes(settings.theme))
  const shortlist=paletteKeys.slice(0,3)
  if (!shortlist.includes(settings.theme)) shortlist[2]=settings.theme
  const requested=useSearchParams().get('palette')
  const issue=colourIssue(scheme), pairs=contrastPairs(scheme)
  const next=issue && suggestedColour(scheme,issue)
  const name=copy.trim()
  const duplicate=saved.some(s=>s.name.normalize().toLowerCase()===name.normalize().toLowerCase())
  const valid=validName(name) && !duplicate && saved.length<maxSchemes
  const design=resolveScheme(scheme)
  const changedDesign=designKeys.some(key=>design[key]!==defaultDesign[key])
  const changedColours=colours.some(key=>scheme[key]!==presets[settings.theme][key])
  function choose(theme:Palette) {patch(recolour(scheme,theme))}
  function change(key:keyof Scheme,value:string|number) {
    patch({appearance:{...scheme,[key]:value}},colours.some(k=>k===key)?'colour/'+key:undefined)
  }
  function control(key:DesignKey) {
    return <label className={styles.layout}>{names[key]}
      <span aria-hidden="true">{optionText(ui,key,design[key])}</span>
      <select data-appearance={key} value={design[key]} onChange={e=>change(key,choices[key][e.target.selectedIndex])}>
        {choices[key].map(value=><option key={value} value={value}>
          {optionText(ui,key,value)}
        </option>)}
      </select>
    </label>
  }
  return <section className={styles.editor}>
    <h3>{l('Reka bentuk sekolah','School appearance','பள்ளித் தோற்றம்')}</h3>
    <p>{names.draft} · <strong>{describe(settings,ui)}</strong></p>
    <small>{names.published} · {describe(published,ui)}. {l(
      'Hanya pemilik boleh menerbitkan. Pilihan peribadi pelawat dikekalkan.',
      'Only an owner can publish. Visitors keep their personal preferences.',
      'உரிமையாளர் மட்டுமே வெளியிட முடியும். பார்வையாளரின் தனிப்பட்ட தேர்வு மாறாது.')}</small>
    {isPalette(requested) && (settings.theme!==requested || settings.appearance) &&
      <button type="button" className={styles.action} onClick={()=>patch({theme:requested,appearance:undefined})}>
        {l('Gunakan pratonton halaman','Apply page preview','பக்க முன்னோட்டத்தைப் பயன்படுத்து')} · {paletteNames[requested][ui]}
      </button>}
    <div className={styles.title}><b>{l('Palet','Palette','வண்ணத் தொகுப்பு')}</b>
      <button type="button" aria-expanded={expanded} onClick={()=>expand(!expanded)}>
        {expanded?l('Tunjuk 3','Show 3','3 மட்டும்'):l('Lihat semua '+paletteKeys.length,'See all '+paletteKeys.length,paletteKeys.length+' அனைத்தையும் காட்டு')}
      </button>
    </div>
    <div className={styles.presets}>
      {(expanded?paletteKeys:shortlist).map(key=><button key={key} type="button" data-shade={key}
        aria-pressed={settings.theme===key && !changedColours} onClick={()=>choose(key)}>
        <Swatch scheme={presets[key]}/>{paletteNames[key][ui]}
      </button>)}
    </div>
    <details data-design-group="type">
      <summary>{l('Tipografi','Typography','எழுத்தமைப்பு')}</summary>
      <TypeSample scheme={scheme} ui={ui}/>
      {control('body')}{control('heading')}{control('tamil')}
      <small>{l('Fon peranti mungkin berbeza. Noto Sans Tamil digunakan jika fon Tamil yang dipilih tiada.',
        'Device fonts can vary. Noto Sans Tamil is included as a fallback.',
        'சாதனத்தைப் பொறுத்து எழுத்துருக்கள் மாறலாம். மாற்றாக Noto Sans Tamil உள்ளது.')}</small>
      {control('size')}{control('headingScale')}{control('weight')}{control('headingWeight')}
      {control('leading')}{control('tracking')}
    </details>
    <details data-design-group="layout">
      <summary>{l('Susun atur dan gaya','Layout and style','தளவமைப்பும் பாணியும்')}</summary>
      {control('width')}{control('layout')}
      <small>{l('Panel disusun dalam satu lajur pada skrin kecil.',
        'Panels stack on small screens.','சிறிய திரைகளில் பகுதிகள் ஒன்றன் கீழ் ஒன்றாகத் தோன்றும்.')}</small>
      {control('gap')}{control('radius')}{control('cards')}{control('links')}
    </details>
    <button type="button" className={styles.action} data-design-reset="" disabled={!changedDesign} onClick={()=>{
      const appearance={...presets[settings.theme]}
      for(const key of colours) appearance[key]=scheme[key]
      patch({appearance:changedColours?appearance:undefined})
    }}>
      {l('Tetapkan semula fon dan susun atur','Reset fonts and layout','எழுத்துரு, தளவமைப்பை மீட்டமை')}
    </button>
    <b className={styles.title}>{l('Warna tersuai','Custom colours','தனிப்பயன் நிறங்கள்')}</b>
    {colours.map(key=><ColourInput key={key} field={key} value={scheme[key]} ui={ui} weak={issue===key} update={value=>change(key,value)}/>)}
    <div className={issue?styles.warning:styles.pass} role="status">
      {issue ? <>
        <strong>{names[issue]} · {l('Kontras tidak mencukupi','Insufficient contrast','நிற வேறுபாடு போதாது')}</strong>
        <button type="button" onClick={()=>patch({appearance:{...scheme,[issue]:next}})}>
          {l('Gunakan','Use','பயன்படுத்து')} {next}
        </button>
      </>:l('Semakan kontras lulus','Contrast checks passed','நிற வேறுபாட்டுச் சோதனை வெற்றி')} · 4.5∶1
    </div>
    <small>{Object.entries(pairs).map(([k,v])=>names[k as Colour]+' '+(Math.floor(v*100)/100).toFixed(2)).join(' · ')}</small>
    <small>{l('Teks dan pautan diuji pada putih dan latar halaman. Warna tulisan untuk pengepala dan penegasan dipilih secara automatik.',
      'Text and links are checked on white and the page background. Header and accent lettering adjust automatically.',
      'உரையும் இணைப்புகளும் வெள்ளை மற்றும் பக்கப் பின்னணியில் சோதிக்கப்படும். பட்டைகளின் எழுத்து நிறம் தானாக அமையும்.')}</small>
    <details>
      <summary>{names.saved} · {saved.length}/{maxSchemes}</summary>
      {saved.map((item,index)=><div className={styles.saved} key={item.name}>
        <button type="button" onClick={()=>patch({theme:item.theme,appearance:item.appearance})}>
          <Swatch scheme={item.appearance}/>{item.name}
        </button>
        <button type="button" onClick={()=>patch({schemes:saved.filter((_,i)=>i!==index)})}
          aria-label={l('Keluarkan','Remove','நீக்கு')+' '+item.name}>{l('Keluarkan','Remove','நீக்கு')}</button>
      </div>)}
      <label>{l('Nama salinan','Copy name','நகல் பெயர்')}
        <input value={copy} maxLength={48} onChange={e=>setCopy(e.target.value)}/>
      </label>
      {!!name && !valid && <small role="status">{saved.length>=maxSchemes ?
        l('Keluarkan satu salinan dahulu.','Remove a copy first.','முதலில் ஒரு நகலை நீக்கவும்.'):
        l('Gunakan nama lain.','Choose a different name.','வேறு பெயரைப் பயன்படுத்தவும்.')}</small>}
      <button type="button" className={styles.action} disabled={!!issue || !valid}
        onClick={()=>{patch({schemes:[...saved,{theme:settings.theme,appearance:scheme,name}]});setCopy('')}}>
        {l('Simpan sebagai salinan','Save as a copy','நகலாகச் சேமி')}
      </button>
    </details>
    <button type="button" className={styles.action} onClick={()=>patch({theme:published.theme,appearance:published.appearance})}>
      {l('Kembali ke tema diterbitkan','Reset to published','வெளியிட்ட தோற்றத்திற்கு மீட்டமை')}
    </button>
  </section>
}

export function ThemeComparison({draft=schoolDefaults,published=schoolDefaults,ui}:{
  draft?:AppearanceSettings; published?:AppearanceSettings; ui:Lang
}) {
  const names=labels(ui), before=resolveScheme(activeScheme(published)), after=resolveScheme(activeScheme(draft))
  const changed=fields.filter(k=>before[k]!==after[k])
  const library=[published,draft].map(item=>item.schemes?.map(s=>s.name).join(', ')||'—')
  if(!changed.length && describe(draft,ui)===describe(published,ui) && library[0]===library[1])return null
  return <div className={styles.comparison}>
    <b>{names.published} · {describe(published,ui)}</b><Swatch scheme={before}/>
    <b>{names.draft} · {describe(draft,ui)}</b><Swatch scheme={after}/>
    {changed.map(k=><p key={k}>{names[k]} · <del>{optionText(ui,k,before[k])}</del> → <ins>{optionText(ui,k,after[k])}</ins></p>)}
    {library[0]!==library[1] && <p>{names.saved} · <del>{library[0]}</del> → <ins>{library[1]}</ins></p>}
  </div>
}
