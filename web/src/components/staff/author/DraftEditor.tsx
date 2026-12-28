'use client'

import { useEffect, useRef, useState, useTransition, useSyncExternalStore, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createAuthorDraft, saveAuthorDraft } from '@/app/(staff)/staff/author/actions'
import { DraftGuard, useWorkingCopy, useFormReady } from '../DraftGuard'
import { useStaffText } from '../StaffHeader'
import { StudioLanguage } from '../studio/labels'
import { languages, locales } from '../../family/labels'
import type { DraftForm, DraftSection, Bilingual } from './AuthorTypes'
import { GalleryEditor, OrderButtons, reorder, type QueuedPhoto } from './GalleryEditor'

const empty:Bilingual = {ms:'', ta:'', en:''}
function Translations({value,change,field,max,focus,compact}:{value:Bilingual; change:(next:Bilingual)=>void; field:string; max:number; focus?:string; compact?:boolean}) {
  const {t}=useStaffText()
  const fields=locales.map(code=>{
    const attrs={name:field+'-'+code, lang:code, required:code==='ms', maxLength:max, value:value[code]??'',
      onChange:(event:FormEvent<HTMLInputElement|HTMLTextAreaElement>)=>change({...value,[code]:event.currentTarget.value})}
    return <label key={code}>{field==='title'?t('Tajuk','Title','தலைப்பு'):t('Teks','Text','உரை')} · {languages[code]}{code==='ms'&&' *'}
      {field==='title'?<input {...attrs}/>:<textarea {...attrs} id={code==='ms'?focus:undefined}/>}
    </label>
  })
  if (!compact) return fields
  return <>{fields[0]}<details className="author-translations">
    <summary>{t('Terjemahan','Translations','மொழிபெயர்ப்புகள்')} · <span lang="en">English</span> / <span lang="ta">தமிழ்</span></summary>
    {fields.slice(1)}
  </details></>
}

function SaveBar({dirty,busy,undo,children,queued=0,record}:{dirty:boolean; busy:boolean; undo:()=>void; children?:React.ReactNode;queued?:number;record?:string}) {
  const {t}=useStaffText()
  return <div className="staff-save-bar">
    <button className="author-primary" type="submit" disabled={busy||!!queued}>{busy?t('Sila tunggu…','Please wait…','காத்திருக்கவும்…'):t('Simpan draf','Save draft','வரைவைச் சேமி')}</button>
    {dirty && !queued && <button type="button" disabled={busy} onClick={undo}>{t('Batal suntingan','Undo edits','திருத்தங்களை மீட்டமை')}</button>}
    <div className="author-save-state">
      {record && <strong title={record}>{record}</strong>}
      <span role="status">{queued?queued+' · '+t('Tambah atau batalkan gambar','Add or cancel pending photos','நிலுவைப் படங்களைச் சேர் அல்லது ரத்து செய்'):dirty?t('Perubahan belum disimpan','Unsaved changes','சேமிக்காத மாற்றங்கள்'):children}</span>
    </div>
  </div>
}

function ErrorMessage({error}:{error:string}) {
  const {ui,t}=useStaffText()
  if(!error)return null
  return <p role="alert" className="author-error">{ui==='ms'?error:error.includes('sesi lain')
    ?t('','The saved record changed. Compare before retrying.','பதிவு மாறியது. மீண்டும் முயலும் முன் ஒப்பிடவும்.')
    :t('','Could not save. Check your input, access and connection, then retry.','சேமிக்க முடியவில்லை. உள்ளீடு, அனுமதி மற்றும் இணைப்பைச் சரிபார்க்கவும்.')}</p>
}

export function NewDraft({ kind }: { kind: 'notice' | 'activity' }) {
  const {ui,t,lang}=useStaffText()
  const router=useRouter()
  const form=useRef<HTMLFormElement>(null)
  const ready=useFormReady()
  const [message,setMessage]=useState('')
  const [pending,transition]=useTransition()
  const copy=useWorkingCopy('new:'+kind,{title:empty,body:empty,date:''})
  const data=copy.value
  function submit(event:FormEvent) {
    event.preventDefault()
    if(!ready||pending)return
    setMessage('')
    transition(async()=>{
      try {
        const result=await createAuthorDraft({kind,...data})
        if(result.error){setMessage(result.error);return}
        copy.clear()
        router.replace('/staff/author?id='+result.id+'&created=1&ui='+ui+'&lang='+lang)
      } catch {setMessage('Gagal menyimpan. Cuba lagi.')}
    })
  }
  return <div lang={ui}>
    <DraftGuard dirty={copy.dirty} busy={pending} clear={copy.clear} save={()=>form.current?.requestSubmit()}/>
    <h2>{kind==='notice'?t('Notis baharu','New notice','புதிய அறிவிப்பு'):t('Aktiviti baharu','New activity','புதிய செயல்பாடு')}</h2>
    <form className="author-form" ref={form} onSubmit={submit}>
      <SaveBar dirty={copy.dirty} busy={!ready||pending} undo={copy.clear}/>
      <ErrorMessage error={message}/>
      <fieldset disabled={!ready||pending}>
        <legend>{t('Kandungan','Content','உள்ளடக்கம்')}</legend>
        <Translations value={data.title} change={title=>copy.change({...data,title})} field="title" max={180}/>
        <label>{t('Tarikh','Date','தேதி')} *<input type="date" name="date" required value={data.date} onChange={e=>copy.change({...data,date:e.target.value})}/></label>
        <Translations value={data.body} change={body=>copy.change({...data,body})} field="body" max={5000}/>
      </fieldset>
      <p>{t('Simpan draf untuk menambah gambar.','Save the draft to add photos.','படங்களைச் சேர்க்க வரைவைச் சேமிக்கவும்.')}</p>
    </form>
  </div>
}

const phoneForm='(max-width: 704px)'
function watchPhone(refresh:()=>void){
  const media=window.matchMedia(phoneForm)
  media.addEventListener('change',refresh)
  return ()=>media.removeEventListener('change',refresh)
}

export function DraftEditor({draft,saved}:{draft:DraftForm; saved:boolean}) {
  const {ui,t,lang}=useStaffText()
  const router=useRouter()
  const phone=useSyncExternalStore(watchPhone,()=>window.matchMedia(phoneForm).matches,()=>false)
  const copy=useWorkingCopy('author:'+draft.id,draft)
  const data=copy.value
  const sections=data.sections
  const ready=useFormReady()
  const [message,setMessage]=useState('')
  const [announcement,setAnnouncement]=useState('')
  const [uploading,setUploading]=useState(false)
  const [pending,transition]=useTransition()
  const form=useRef<HTMLFormElement>(null)
  const queues=useWorkingCopy<Record<string,QueuedPhoto[]>>('queue:'+draft.id,{})
  const queued=Object.values(queues.value).reduce((n,rows)=>n+rows.length,0)
  function setQueue(key:string,files:QueuedPhoto[]){
    const next={...queues.value,[key]:files}
    if(!files.length)delete next[key]
    if(Object.keys(next).length)queues.change(next)
    else queues.clear()
  }
  const busy=!ready||pending||uploading
  const preview='/staff/preview/'+draft.id+'?from=author&ui='+ui+'&lang='+lang

  // Only store a numeric position for this record in this tab. Keep form
  // contents and private URLs out of storage.
  const returnKey='school-preview-scroll-'+draft.id
  useEffect(()=>{
    try {
      if(!new URLSearchParams(location.search).has('fromPreview'))return
      const y=Number(sessionStorage.getItem(returnKey))
      sessionStorage.removeItem(returnKey)
      if(Number.isFinite(y)&&y>0){
        const timer=requestAnimationFrame(()=>window.scrollTo(0,y))
        return ()=>cancelAnimationFrame(timer)
      }
    } catch { /* The editor remains usable with storage disabled. */ }
  },[returnKey])
  function update(change:Partial<DraftForm>){copy.change({...data,...change})}
  function section(key:string,change:Partial<DraftSection>){
    update({sections:sections.map(row=>row.key===key?{...row,...change}:row)})
  }
  function focus(id:string){
    requestAnimationFrame(()=>{
      const target=document.getElementById(id)
      const fold=target?.closest('details')
      if(fold)fold.open=true
      target?.focus()
    })
  }
  function add() {
    const key=crypto.randomUUID()
    update({sections:[...sections,{key,text:empty,photos:[]}]})
    setAnnouncement(t('Blok ditambah','Block added','தொகுதி சேர்க்கப்பட்டது')+' '+(sections.length+1))
    focus('block-'+key)
  }
  function remove(index:number) {
    const next=sections[index+1]??sections[index-1]
    update({sections:sections.filter((_,at)=>at!==index)})
    setAnnouncement(t('Blok dibuang','Block removed','தொகுதி நீக்கப்பட்டது')+' '+(index+1))
    focus(next?'block-'+next.key:'add-block')
  }
  function move(from:number,to:number) {
    update({sections:reorder(sections,from,to)})
    setAnnouncement(t('Blok','Block','தொகுதி')+' '+(from+1)+' → '+(to+1))
  }
  function jumpToPhotos() {
    const index = sections.findIndex(row=>queues.value[row.key]?.length)
    const first = index>=0 ? index : Math.max(0,sections.findIndex(row=>row.photos.length))
    const heading = form.current?.querySelectorAll<HTMLElement>('.author-gallery h4')[first]
    if (!heading) {
      setAnnouncement(t('Tambah blok untuk memasukkan gambar.','Add a block to include photos.','படங்களைச் சேர்க்க ஒரு தொகுதியைச் சேர்க்கவும்.'))
      focus('add-block')
      return
    }
    const fold=heading.closest('details')
    if (fold) fold.open=true
    heading.focus({preventScroll:true})
    heading.scrollIntoView({block:'start'})
  }
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if(busy||queued)return
    const open=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='preview'
    if(open)try{sessionStorage.setItem(returnKey,String(window.scrollY))}catch{/* Storage is optional. */}
    if(open&&!copy.dirty){router.push(preview);return}
    const changed=data.archive.some((row,index)=>row.value!==draft.archive[index]?.value)
    setMessage('')
    transition(async()=>{
      try {
        const result=await saveAuthorDraft(draft.id,{
          expectedRevision:data.revision,name:data.name,title:data.title,date:data.date,
          sections:sections.map(({id,text,photos})=>({id,text,photos:photos.map(photo=>photo.id)})),
          archiveEdits:changed?data.archive.map(row=>row.value):undefined,
        })
        if(result.error){setMessage(result.error);return}
        copy.clear()
        if(open)router.push(preview+'&revision='+result.revision)
        else router.replace('/staff/author?id='+draft.id+'&saved='+result.revision+'&ui='+ui+'&lang='+lang)
      } catch {setMessage('Gagal menyimpan. Cuba lagi.')}
    })
  }
  return <StudioLanguage.Provider value={ui}><div lang={ui}>
    <DraftGuard dirty={copy.dirty||!!queued} busy={busy} clear={()=>{copy.clear();queues.clear()}}
      hint={queued?t('Gambar dan penerangan belum dimuat naik. Kekalkan dalam tab ini atau buang semua suntingan.',
        'Photos and descriptions are pending. Keep them in this tab or discard all edits.',
        'படங்களும் விளக்கங்களும் நிலுவையில் உள்ளன. இந்தத் தாவலில் வைத்திருங்கள் அல்லது எல்லா மாற்றங்களையும் நீக்குங்கள்.'):undefined}
      save={queued?undefined:()=>form.current?.requestSubmit()}/>
    <form className="author-form author-record" ref={form} onSubmit={submit} onInvalid={event=>{
      const fold=event.target instanceof Element ? event.target.closest('details') : null
      if (fold) fold.open=true
    }}>
      <SaveBar record={data.name.trim() || draft.name} dirty={copy.dirty} busy={busy} undo={()=>{copy.clear();setMessage('')}} queued={queued}>
        {saved?t('Draf disimpan','Draft saved','வரைவு சேமிக்கப்பட்டது'):t('Versi tersimpan','Saved version','சேமித்த பதிப்பு')} #{draft.revision}
      </SaveBar>
      <ErrorMessage error={message}/>
      {message&&<a href={'/staff/author?id='+draft.id} target="_blank" rel="noopener">{t('Bandingkan versi tersimpan','Compare saved version','சேமித்த பதிப்பை ஒப்பிடு')}</a>}
      <p role="status" className="author-sr-only">{announcement}</p>
      <fieldset disabled={busy}>
        <legend>{t('Maklumat halaman','Page details','பக்க விவரங்கள்')}</legend>
        <label>{t('Nama dalam ruang kerja','Workspace name','பணியிடப் பெயர்')}<input name="name" value={data.name} onChange={e=>update({name:e.target.value})} required maxLength={180}/></label>
        <nav className="author-jumps" aria-label={t('Pintasan rekod','Record shortcuts','பதிவுக் குறுக்குவழிகள்')}>
          <button type="button" onClick={jumpToPhotos}>{t('Gambar','Photos','படங்கள்')}</button>
          {draft.canUpload && <Link prefetch={false} href={'/staff/media/'+draft.id+'?from=author&kind=document&ui='+ui+'&lang='+lang}>
            {t('Dokumen','Documents','ஆவணங்கள்')}
          </Link>}
          {draft.canPreview && <button type="submit" value="preview" disabled={busy||!!queued}>
            {copy.dirty?t('Simpan dan buka pratonton penuh','Save and open full preview','சேமித்து முழு முன்னோட்டம் காண்க'):t('Pratonton penuh','Full preview','முழு முன்னோட்டம்')}
          </button>}
        </nav>
        <Translations value={data.title} change={title=>update({title})} field="title" max={240} compact={phone}/>
        <label>{t('Tarikh','Date','தேதி')}<input type="date" name="date" value={data.date} onChange={e=>update({date:e.target.value})}/></label>
        {!!data.archive.length && <details className="author-archive">
          <summary>{t('Teks dan kapsyen arkib','Archive text and captions','காப்பக உரையும் விளக்கங்களும்')}</summary>
          {data.archive.map(({label,value},index)=><label key={index}>{label}<textarea name={'archive-'+index}
            value={value} onChange={e=>update({archive:data.archive.map((row,i)=>index===i?{...row,value:e.target.value}:row)})}/></label>)}
        </details>}
      </fieldset>
      <nav className="author-links">
        <Link href={'/staff/content/'+draft.id+'?ui='+ui+'&lang='+lang} prefetch={false}>{t('Semakan dan sejarah versi','Review and version history','மீளாய்வும் பதிப்பு வரலாறும்')}</Link>
      </nav>
      <h3>{t('Blok halaman','Page blocks','பக்கத் தொகுதிகள்')}</h3>
      <ol className="author-blocks">
        {sections.map((row,index)=><li key={row.key}>
          <fieldset disabled={!ready||pending}>
            <legend>{t('Blok','Block','தொகுதி')} {index+1}</legend>
            <details className="author-fold" open={!phone||index===0||!row.id||!row.text.ms||!!queues.value[row.key]?.length}>
              <summary>{t('Teks dan gambar','Text and photos','உரையும் படங்களும்')} · {row.photos.length}</summary>
            <OrderButtons label={t('blok','block','தொகுதி')+' '+(index+1)} index={index} count={sections.length}
              disabled={uploading||!!queues.value[row.key]?.length} onMove={to=>move(index,to)} onRemove={()=>remove(index)}/>
            <fieldset className="author-section-text" disabled={uploading}>
              <Translations field={'block-'+index} focus={'block-'+row.key} value={row.text} max={5000} change={text=>section(row.key,{text})} compact={phone}/>
            </fieldset>
            <GalleryEditor record={draft.id} canUpload={draft.canUpload} busy={uploading} photos={row.photos}
              queue={queues.value[row.key]??[]} onQueueChange={files=>setQueue(row.key,files)}
              onChange={photos=>section(row.key,{photos})} setBusy={setUploading}/>
            </details>
          </fieldset>
        </li>)}
      </ol>
      <button type="button" id="add-block" onClick={add} disabled={sections.length>=100||busy}>{t('Tambah blok','Add block','தொகுதியைச் சேர்')}</button>
    </form>
  </div></StudioLanguage.Provider>
}
