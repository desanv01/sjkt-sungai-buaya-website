'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Lang } from '@/domain/family'
import { editorPath } from '@/lib/staff/editor-language'
import { languages, locales, translator } from '../family/labels'
import { studioLabels } from './studio/labels'
import { Icon } from './studio/Tools'
import styles from './SavedPreview.module.css'
import { StaffHeader, useStaffText } from './StaffHeader'

// Mount a new document for each request, preserving the parent history. Leave a
// loading frame alone until its React stream has finished. Only the most recent
// intent should be presented to a teacher.
type Load = { id:string; src:string; phase:'loading'|'ready'|'failed' }
export function ScaledFrame({src,phone,title,ui='ms',refresh=0,fullWindow=false}:{src:string;phone:boolean;title:string;ui?:Lang;refresh?:number;fullWindow?:boolean}) {
  const container=useRef<HTMLDivElement>(null)
  const element=useRef<HTMLIFrameElement>(null)
  const [available,measure]=useState(0)
  const [attempt,retry]=useState(0)
  const id=src+'#'+refresh+'-'+attempt
  const [doc,setDoc]=useState<Load>(()=>({id,src,phase:'loading'}))
  const lang=new URLSearchParams(src.split('?')[1]).get('lang') as Lang
  const requested=languages[lang]??languages.ms
  const pending=doc.id!==id||doc.phase==='loading'
  const failed=doc.id===id&&doc.phase==='failed'
  const t=(ms:string,en:string,ta:string)=>({ms,en,ta})[ui]
  useEffect(()=>{
    const parent=container.current!
    const observer=new ResizeObserver(([entry])=>measure(entry.contentRect.width))
    observer.observe(parent)
    return ()=>observer.disconnect()
  },[])
  useEffect(()=>{
    if(doc.id===id||doc.phase==='loading')return
    const timer=setTimeout(()=>setDoc({id,src,phase:'loading'}),120)
    return ()=>clearTimeout(timer)
  },[doc.id,doc.phase,id,src])
  useEffect(()=>{
    if(doc.phase!=='loading')return
    const node=element.current
    if(!node)return
    const target=new URL(doc.src,location.origin)
    const expected=target.searchParams.get('revision')
    const finalize=(phase:'ready'|'failed')=>setDoc(old=>old.id===doc.id&&old.phase==='loading'?{...old,phase}:old)
    function verify(){
      const page=node?.contentDocument
      if(!page || page.readyState!=='complete'||page.URL==='about:blank')return
      if(new URL(page.URL).pathname!==target.pathname){finalize('failed');return}
      const screen=page.querySelector<HTMLElement>('.school-ui')
      const marker=page.querySelector<HTMLElement>('[data-preview-ready]')
      if(!screen&&page.querySelector('[role=alert]')){finalize('failed');return}
      if(screen?.lang!==target.searchParams.get('lang'))return
      if(target.pathname.startsWith('/staff/preview/')&&(!marker||expected&&expected!==marker.dataset.revision))return
      finalize('ready')
    }
    // Load and hydration can complete in either order. Inspection is confined
    // to the same-origin document and stops at success, timeout or unmount.
    const timer=setTimeout(()=>finalize('failed'),20000)
    const poll=setInterval(verify,90)
    node.addEventListener('load',verify)
    return ()=>{clearTimeout(timer);clearInterval(poll);node.removeEventListener('load',verify)}
  },[doc.id,doc.src,doc.phase])
  const width=fullWindow && available ? available : phone?390:1440
  const scale=available?Math.min(1,available/width):1
  return <div className="staff-canvas" ref={container} style={{position:'relative'}} aria-busy={pending} data-load={failed?'failed':pending?'loading':'ready'}>
    {(pending||failed)&&<div lang={ui} style={{position:'absolute',inset:0,display:'grid',placeContent:'center',background:'#f1f6f7',padding:16,zIndex:1,color:'#152f42',textAlign:'center'}}>
      {failed?<div role="alert"><p>{t('Pratonton gagal dimuatkan. Semak versi tersimpan.','Preview unavailable. Check the saved revision or retry.','முன்னோட்டத்தை ஏற்ற முடியவில்லை. சேமித்த பதிப்பைச் சரிபார்க்கவும்.')}</p>
        <button type="button" className="staff-action" onClick={()=>retry(n=>n+1)}>{t('Cuba lagi','Retry','மீண்டும் முயல்க')}</button></div>
        :<strong role="status">{t('Memuatkan pratonton','Loading preview','முன்னோட்டம் ஏற்றப்படுகிறது')} · {requested}…</strong>}
    </div>}
    <div inert={pending||failed} style={{width:width*scale,overflow:'hidden',visibility:pending||failed?'hidden':'visible'}}>
      <iframe key={doc.id} ref={element} className="staff-frame" data-phone={phone} title={title} src={doc.src} referrerPolicy="same-origin"
        style={{width,maxWidth:'none',height:100/scale+'%',border:0,transform:'scale('+scale+')',transformOrigin:'top left'}}/>
    </div>
  </div>
}

const compactScreen = '(max-width: 699px)'
function watchWidth(listener:()=>void) {
  const media=window.matchMedia(compactScreen)
  media.addEventListener('change',listener)
  return ()=>media.removeEventListener('change',listener)
}

export function PreviewFrame({ src, title = 'Pratonton laman utama sekolah', revision, initialLanguage = 'ms', record }: {
  src: string; title?: string; revision?: number; initialLanguage?: Lang
  record?: { author?:boolean; id: number; name: string; published: boolean; title: string }
}) {
  const narrow=useSyncExternalStore(watchWidth,()=>window.matchMedia(compactScreen).matches,()=>false)
  const [pinned, setPhone] = useState<boolean>()
  const phone=pinned??narrow
  const [lang, setLang] = useState(initialLanguage)
  const [reload, setReload] = useState(0)
  const [more,setMore]=useState(false)
  const [fullWindow,setFullWindow]=useState(false)
  const expand=useRef<HTMLButtonElement>(null)
  const exit=useRef<HTMLButtonElement>(null)
  const options=useRef<HTMLButtonElement>(null)
  const {ui,ready,t:phrase} = useStaffText()
  const t = studioLabels(ui)

  // Escape should also work after keyboard focus moves inside the preview.
  useEffect(()=>{
    if(!fullWindow)return
    const opener=expand.current
    exit.current?.focus()
    const iframe=exit.current?.closest('main')?.querySelector('iframe')
    let page:Document|null=null
    function escape(event:KeyboardEvent) {
      if(event.key==='Escape'&&!event.defaultPrevented&&!page?.querySelector('dialog[open]'))setFullWindow(false)
    }
    function bind() {
      page?.removeEventListener('keydown',escape)
      page=iframe?.contentDocument??null
      page?.addEventListener('keydown',escape)
    }
    bind()
    iframe?.addEventListener('load',bind)
    window.addEventListener('keydown',escape)
    return ()=>{
      window.removeEventListener('keydown',escape)
      iframe?.removeEventListener('load',bind)
      page?.removeEventListener('keydown',escape)
      opener?.focus({preventScroll:true})
    }
  },[fullWindow])

  function switchLanguage(next: Lang) {
    setLang(next)
    if (record) {
      const url = new URL(location.href)
      url.searchParams.set('lang', next)
      window.history.replaceState(null, '', url)
    }
  }

  const back=phrase('Kembali ke penyunting','Back to editor','திருத்திக்குத் திரும்பு')
  const backHref=record?editorPath((record.author?'/staff/author?id=':'/staff?id=')+record.id+'&fromPreview=1',ui,lang):''
  const focusLabel=phrase('Tetingkap penuh','Full window','முழுச் சாளரம்')
  const moreLabel=phrase('Pilihan pratonton','Preview options','முன்னோட்ட விருப்பங்கள்')
  const controls=<div className="staff-preview-controls" lang={ui} inert={!ready} aria-busy={!ready}>
      <fieldset>
        <legend>{t('Saiz pratonton')}</legend>
        <button type="button" aria-pressed={!phone} onClick={() => setPhone(false)}>{t('Desktop')}</button>
        <button type="button" aria-pressed={phone} onClick={() => setPhone(true)}>{t('Telefon')}</button>
      </fieldset>
      <fieldset>
        <legend>{translator(ui)('content')}</legend>
        {locales.map(code => <button key={code} type="button" lang={code} aria-pressed={lang === code}
          onClick={() => switchLanguage(code)}>{code === 'ms' ? 'Melayu' : languages[code]}</button>)}
      </fieldset>
      <button type="button" onClick={() => setReload(value => value + 1)}>{t('Muat semula')}</button>
    </div>
  const canvas=<ScaledFrame refresh={reload} ui={ui} phone={phone} fullWindow={fullWindow}
      title={record ? t('Pratonton') + ' ' + record.name : title}
      src={src+'?lang='+lang+(revision?'&revision='+revision:'')}/>

  if (!record) return <>{controls}{canvas}</>
  const compact=narrow||fullWindow
  return <div className={`staff-workspace ${styles.saved}`} lang={ui} data-focus={fullWindow}
    onKeyDown={event=>{
      if(event.key==='Escape'&&more&&!event.defaultPrevented){setMore(false);options.current?.focus()}
    }}>
    {compact && <div className={styles.toolbar} aria-label={t(record.title)} role="group" inert={!ready}>
      <Link prefetch={false} href={backHref} aria-label={back} title={back}><Icon name="back"/></Link>
      <div role="group" aria-label={t('Saiz pratonton')}>
        <button type="button" aria-label={t('Desktop')} title={t('Desktop')} aria-pressed={!phone} onClick={()=>setPhone(false)}><Icon name="desktop"/></button>
        <button type="button" aria-label={t('Telefon')} title={t('Telefon')} aria-pressed={phone} onClick={()=>setPhone(true)}><Icon name="phone"/></button>
      </div>
      <select value={lang} aria-label={translator(ui)('content')} title={languages[lang]} onChange={event=>switchLanguage(event.target.value as Lang)}>
        {locales.map(code=><option key={code} value={code} lang={code} aria-label={languages[code]}>{code.toUpperCase()}</option>)}
      </select>
      <button type="button" ref={expand} aria-label={focusLabel} title={focusLabel} onClick={()=>{setMore(false);setFullWindow(true)}}><Icon name="expand"/></button>
      <button type="button" ref={options} aria-label={moreLabel} title={moreLabel} aria-expanded={more} aria-controls="preview-options" onClick={()=>setMore(!more)}><Icon name={more?'close':'more'}/></button>
    </div>}
    <div id="preview-options" className={styles.options} hidden={compact&&!more}>
      <StaffHeader title={t(record.title)} workspace={t('Ruang kerja guru')} records={t('Senarai kandungan')}
        school={t('Laman sekolah')} home={editorPath('/staff', ui, lang)} />
      <div className="staff-preview-heading">
        <div>
          <h2>{record.name}</h2>
          <p>{t('Versi tersimpan')} · {t(record.published ? 'Diterbitkan' : 'Draf')}</p>
        </div>
        {compact?<button type="button" onClick={()=>{setReload(value=>value+1);setMore(false);options.current?.focus()}}>{t('Muat semula')}</button>:
          <Link prefetch={false} href={backHref}>{back}</Link>}
      </div>
    </div>
    <main className="staff-preview" aria-label={t(record.title)+' · '+record.name}>
      {!compact&&controls}
      {fullWindow&&<button type="button" ref={exit} className={styles.exit} onClick={()=>setFullWindow(false)}>
        <Icon name="exit"/>{phrase('Kembali','Exit full window','திரும்பு')}
      </button>}
      {canvas}
    </main>
  </div>
}
