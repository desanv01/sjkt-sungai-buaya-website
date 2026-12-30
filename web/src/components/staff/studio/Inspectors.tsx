import { useLabels } from './labels'
import { languages, locales } from '@/components/family/labels'
import { useState } from 'react'
import { uploadStaffFile } from '@/lib/staff/upload'
import { Thumbnail } from '@/components/family/StudioControls'
import { normalizeLinks, replaceLink, type Mark, type PictureEdit } from '@/domain/page-design'
import { archiveField, writeArchive, moveTo, photoPosition, restorePicture, validDestination, type CanvasDraft, type Lang, type StudioProps } from './model'

type Update=(fn:(d:CanvasDraft)=>void,layout?:boolean,typing?:boolean)=>void
type Props={draft:CanvasDraft;index:number;update:Update}
export function Position({order,selected,move,label}:{order:string[];selected:string;move:(rows:string[])=>void;label:string}){
  const t=useLabels()
  const index=order.indexOf(selected)
  const jump=(to:number)=>move(moveTo(order,index,to))
  return <div className="st-position">
    <label>{label} · {index+1} / {order.length}
      <select value={index} onChange={e=>jump(Number(e.target.value))}>{order.map((key,i)=><option key={key} value={i}>{i+1}</option>)}</select>
    </label>
    <div className="st-row">
      <button disabled={!index} onClick={()=>jump(index-1)}>{t('Naik')}</button>
      <button disabled={index===order.length-1} onClick={()=>jump(index+1)}>{t('Turun')}</button>
      <button disabled={!index} onClick={()=>jump(0)}>{t('Pertama')}</button>
    </div>
  </div>
}
export function PictureLabel({draft,id,library}:{draft:CanvasDraft;id:string;library:StudioProps['library']}){
  const t=useLabels()
  const {section,gallery,index,count}=photoPosition(draft,id)
  const photo=draft.outline.photos.find(row=>row.key===id)!
  const media=draft.design.pictures?.[id]?.media
  const src=media?library.find(row=>row.id===media)?.src:photo.src
  return <span className="st-picture"><Thumbnail src={src}/>
    <span>{t('Bahagian')} {section} · {gallery>0?t('Galeri')+' '+gallery:t('Gambar bahagian')}
      <small>{t('Gambar')} {index} / {count}{draft.design.pictures?.[id]?.hidden?' · '+t('Tersembunyi'):''}</small>
    </span>
  </span>
}

export function PictureInspector({draft,pageLanguage,index,update,library,busy,uploading,alert,select,uploaded}:Props&{
  pageLanguage:Lang;library:StudioProps['library'];busy:boolean;uploading:(active:boolean)=>void;alert:(s:string)=>void;select:(key:string)=>void;uploaded:(photo:StudioProps["library"][number],file:File)=>void
}){
  const t=useLabels()
  const photo=draft.outline.photos[index]
  const key=photo.key
  const edit=draft.design.pictures?.[key]??{}
  const needsDescription=!(edit.alt?.ms??photo.alt).trim()
  const canRestore=!!(edit.media||edit.crop||edit.hidden)
  const order=draft.design.orders?.[photo.group]??draft.outline.groups[photo.group]
  const captionKey='caption:'+key
  const captionIndex=draft.archive.findIndex(row=>row.key===captionKey)
  function change(fn:(pic:PictureEdit)=>void,typing=false){
    update(d=>{
      const pics=d.design.pictures??={}
      fn(pics[key]??={})
    },true,typing)
  }
  function reorder(rows:string[]){update(d=>{(d.design.orders??={})[photo.group]=rows},true)}
  async function replace(file?:File){
    if(!file || busy)return
    const alt=edit.alt?.ms??photo.alt
    if(!alt.trim()){alert('Masukkan teks alternatif Bahasa Melayu sebelum menggantikan gambar.');return}
    uploading(true)
    try{
      const image=await uploadStaffFile({record:draft.id,kind:'photo',file,alt})
      uploaded(image,file)
      change(pic=>{pic.media=image.id;pic.hidden=false})
    }catch(error){alert(error instanceof Error?error.message:'Muat naik gagal.')}
    finally{uploading(false)}
  }
  return <>
    <strong data-picture-target="" tabIndex={-1}><PictureLabel draft={draft} id={key} library={library}/></strong>
    <small>{t('Perubahan hanya untuk gambar ini. Fail asal dikekalkan.')}</small>
    {order&&<><Position order={order} label={t('Kedudukan gambar')} selected={key} move={reorder}/>
      <details><summary>{t('Susun galeri')}</summary><ol className="st-sort">{order.map((id,n)=><li key={id} draggable
        onDragStart={e=>e.dataTransfer.setData('application/x-photo',id)} onDragOver={e=>e.preventDefault()}
        onDrop={e=>{e.preventDefault();const from=order.indexOf(e.dataTransfer.getData('application/x-photo'));if(from>=0)reorder(moveTo(order,from,n))}}>
        <button aria-pressed={id===key} onClick={()=>select(id)}><PictureLabel draft={draft} id={id} library={library}/></button>
      </li>)}</ol></details></>}
    {(['ms','ta','en'] as const).map(lang=><details key={lang} open={lang===pageLanguage}>
      <summary>{{ms:'Bahasa Melayu',ta:'தமிழ்',en:'English'}[lang]}</summary>
      <label>{t('Teks alternatif')} · {lang}<input lang={lang} maxLength={300} value={edit.alt?.[lang]??(lang==='ms'?photo.alt:'')}
        onChange={e=>change(pic=>{(pic.alt??={})[lang]=e.target.value},true)}/></label>
      <label>{t('Kapsyen')} · {lang}<textarea lang={lang} rows={2} maxLength={lang==='ms'&&captionIndex>=0?20000:5000}
        value={captionIndex>=0?archiveField(draft,captionIndex,lang):edit.caption?.[lang]??(lang==='ms'?photo.caption:'')}
        onChange={e=>{
          const value=e.target.value
          if(captionIndex>=0)update(d=>writeArchive(d,captionIndex,lang,value),true,true)
          else change(pic=>{(pic.caption??={})[lang]=value},true)
        }}/></label>
    </details>)}
    {needsDescription&&draft.canUpload&&<small role="status" className="st-photo-help">{t('Masukkan teks alternatif Bahasa Melayu sebelum menggantikan gambar.')}</small>}
    <label>{t('Ganti daripada rekod ini')}<select value={edit.media??''} onChange={e=>change(pic=>{pic.media=Number(e.target.value)||undefined})}>
      <option value="">{t('Gambar asal')}</option>
      {edit.media&&!library.some(item=>item.id===edit.media)&&<option value={edit.media}>{t('Gambar baharu')}</option>}
      {library.map(item=><option value={item.id} key={item.id}>{item.alt}</option>)}
    </select></label>
    {draft.canUpload&&<label>{t('Ganti daripada peranti')}<input type="file" disabled={busy||needsDescription} accept="image/jpeg,image/png,image/webp"
      onChange={e=>void replace(e.target.files?.[0])}/></label>}
    <button aria-pressed={!!edit.crop} onClick={()=>change(pic=>{pic.crop=pic.crop?undefined:{x:50,y:50}})}>{t('Pangkas 4∶3')}</button>
    {edit.crop&&(['x','y'] as const).map(axis=><label key={axis}>{axis==='x'?t('Mendatar'):t('Menegak')}
      <input type="range" min={0} max={100} value={edit.crop![axis]} onChange={e=>change(pic=>{pic.crop![axis]=Number(e.target.value)},true)}/></label>)}
    <button onClick={()=>change(pic=>{pic.hidden=!pic.hidden})}>{edit.hidden?t('Tunjukkan gambar'):t('Sembunyikan gambar')}</button>
    <small>{t('Imej, pangkasan dan keterlihatan akan dipulihkan. Semua kapsyen dan teks alternatif dikekalkan.')}</small>
    {!canRestore&&<small>{t('Gambar asal sudah digunakan.')}</small>}
    <button disabled={!canRestore||busy} onClick={()=>{
      if(!canRestore||busy)return
      update(d=>restorePicture(d.design,key),true)
      alert('Gambar asal dipulihkan. Teks dikekalkan.')
    }}>{t('Pulihkan gambar asal')}</button>
  </>
}

export function LocalizedFields({draft,index,lang,field,edit}:{
  draft:CanvasDraft;index:number;lang:Lang;field:'title'|'notice'|'section'|'archive'
  edit:(code:Lang,value:string)=>void
}){
  const t=useLabels()
  const codes=[lang,...locales.filter(code=>code!==lang)]
  if(field==='archive')return codes.map(code=>
    <label key={code}>{t(draft.archive[index].label)} · {languages[code]}
      <textarea rows={5} lang={code} data-field={code} value={archiveField(draft,index,code)}
        onChange={e=>edit(code,e.target.value)}/></label>)
  const item=field==='title'?draft.title:field==='notice'?draft.notices[index].title:draft.sections[index].text
  return codes.map(code=>((field==='section'&&code===lang)||(field==='notice'&&code==='en'))?null:
    <label key={code}>{languages[code]}
      <textarea rows={3} lang={code} data-field={code} maxLength={field==='section'?5000:240}
        value={item[code]??''} onChange={e=>edit(code,e.target.value)}/></label>)
}

export function FormatInspector({draft,index,update,lang,edit}:Props&{lang:Lang;edit:(value:string)=>void}){
  const t=useLabels()
  const section=draft.sections[index]
  const [url,setURL]=useState<string>()
  const [message,setMessage]=useState('')
  const text=section.text[lang]??''
  const [range,setRange]=useState([0,0])
  const selected=range[0]<range[1] && range[1]<=text.length
  const [start,end]=selected?range:[0,text.length]
  const current=normalizeLinks(section.design?.marks?.[lang]??[])
  const active=(kind:Mark['kind'])=>current.find(m=>m.kind===kind&&(
    kind==='link'?m.start<=start&&m.end>=end:m.start===start&&m.end===end))
  const destination=url??active('link')?.href??''
  function apply(kind:Mark['kind'],remove=false){
    if(!text){setMessage('Masukkan teks dalam bahasa yang dipilih.');return}
    if(kind==='link'&&!remove&&!validDestination(destination)){setMessage('Masukkan pautan HTTPS atau laluan sekolah.');return}
    const prior=active(kind)
    const next=kind==='link'?replaceLink(current,start,end,remove?undefined:destination)
      :prior?current.filter(mark=>mark!==prior):[...current,{start,end,kind}]
    if(next.length>100){setMessage('Maksimum 100 gaya bagi setiap bahasa.');return}
    setMessage('')
    if(kind==='link')setURL(undefined)
    update(d=>{
      const design=d.sections[index].design??={}
      const marks=design.marks??={}
      marks[lang]=next
    },true)
  }
  return <>
    <label>{{ms:'Bahasa Melayu',ta:'தமிழ்',en:'English'}[lang]}
      <textarea rows={4} lang={lang} maxLength={5000} value={text} data-field={lang}
        onChange={e=>{setURL(undefined);setMessage('');edit(e.target.value)}}
        onSelect={e=>{
          const {selectionStart:a,selectionEnd:b}=e.currentTarget
          if(a!==range[0]||b!==range[1]){setRange([a,b]);setURL(undefined);setMessage('')}
        }}/>
    </label>
    {!['divider','button'].includes(section.layout??'')&&<div className="st-format" role="group" aria-label={t('Format teks')}>
      <strong>{t('Format teks')} · {lang.toUpperCase()}</strong>
      <p>{t('Pilih perkataan dalam kotak teks bahasa aktif. Tanpa pilihan, gaya digunakan pada seluruh teks.')}</p>
      <div className="st-row"><button aria-pressed={!!active('bold')} onClick={()=>apply('bold')}><b>{t('Tebal')}</b></button><button aria-pressed={!!active('italic')} onClick={()=>apply('italic')}><i>{t('Condong')}</i></button></div>
      <label>{t('Destinasi')}<input value={destination} onChange={e=>setURL(e.target.value)} placeholder="https://"/></label>
      <button aria-pressed={!!active('link')} onClick={()=>apply('link')}>{t('Pautan')}</button>
      {active('link')&&<button onClick={()=>apply('link',true)}>{t('Buang pautan')}</button>}
      <button onClick={()=>{setURL(undefined);setMessage('');update(d=>{const marks=d.sections[index].design?.marks;if(marks)delete marks[lang]},true)}}>{t('Kosongkan gaya')}</button>
      {message&&<p role="alert">{t(message)}</p>}
    </div>}
  </>
}

export function BlockStyle({draft,index,update}:Props) {
  const t=useLabels()
  const section=draft.sections[index]
  return <div className="st-style">
    <label>{t('Penjajaran')}<select value={section.design?.align??'start'} onChange={e=>update(d=>{(d.sections[index].design??={}).align=e.target.value as 'start'|'center'|'end'},true)}>
      <option value="start">{t('Kiri')}</option><option value="center">{t('Tengah')}</option><option value="end">{t('Kanan')}</option>
    </select></label>
    <label>{t('Jarak')}<select value={section.design?.spacing??'normal'} onChange={e=>update(d=>{(d.sections[index].design??={}).spacing=e.target.value as 'compact'|'normal'|'airy'},true)}>
      <option value="compact">{t('Padat')}</option><option value="normal">{t('Biasa')}</option><option value="airy">{t('Luas')}</option>
    </select></label>
  </div>
}
