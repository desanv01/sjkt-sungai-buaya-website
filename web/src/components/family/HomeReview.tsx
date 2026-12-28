'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { staffFetch } from '@/lib/staff/session'
import { companionStamp, homeStamp, homeVersions, type HomeReview, type HomeSource, type HomeView } from '@/domain/home-review'
import type { Lang } from '@/domain/family'
import { languages, locales } from './labels'
import type { Change } from '@/domain/home-changes'
import { ReviewSummary } from './ReviewSummary'
import styles from './HomeReview.module.css'

type Context = {ui:Lang; lang:Lang; source:HomeSource; revision:number}
const copy = (ui:Lang) => (ms:string,en:string,ta:string) => ({ms,en,ta})[ui]
function labels(ui:Lang) {
  const t = copy(ui)
  return {
    board:t('Tetapan & siaran laman utama','Homepage settings & posts','முகப்பு அமைப்புகளும் பதிவுகளும்'),
    home:t('Laman utama','Homepage','முகப்பு'),
    page:t('Kandungan halaman','Page content','பக்க உள்ளடக்கம்'),
    live:t('Paparan semasa','Live now','தற்போதைய தளம்'),
    both:t('Kedua-dua draf','Both drafts','இரு வரைவுகளும்'),
    compare:t('Semak kedua-dua draf','Review both drafts','இரு வரைவுகளையும் பார்'),
    close:t('Tutup','Close','மூடு'),
    changes:t('Perubahan','Changes','மாற்றங்கள்'),
    preview:t('Pratonton','Preview','முன்னோட்டம்'),
    base:t('Asal','Original','அசல்'),
    loading:t('Memuatkan pratonton…','Loading preview…','முன்னோட்டம் ஏற்றப்படுகிறது…'),
    failed:t('Pratonton tidak dapat disahkan.','Could not verify this preview.','முன்னோட்டத்தைச் சரிபார்க்க முடியவில்லை.'),
    retry:t('Cuba lagi','Retry','மீண்டும் முயல்'),
    changed:t('Versi berubah. Tutup dan muat semula editor sebelum menyemak.','A version changed. Close and reload the editor before reviewing.','பதிப்பு மாறிவிட்டது. மூடிவிட்டு தொகுப்பானை மீண்டும் ஏற்றவும்.'),
    scope:t('Hanya draf ini akan diterbitkan. Terbitkan draf lain secara berasingan.', 'Only this draft will be published. Publish the other draft separately.', 'இந்த வரைவு மட்டும் வெளியிடப்படும். மற்ற வரைவைத் தனியாக வெளியிடவும்.'),
  }
}

type FrameProps = Context & {confirm?: (token?:string)=>void; go?: (href:string)=>void; expectedBoard?:number}
function ReviewPanel({ui,lang,source,revision,confirm,go,expectedBoard}:FrameProps) {
  const t = copy(ui), l = labels(ui)
  const [locale,setLocale] = useState(lang)
  const [view,select] = useState<HomeView>(confirm ? source : 'both')
  const [attempt,retry] = useState(0)
  const [data,setData] = useState<HomeReview>()
  const [status,report] = useState<'loading'|'ready'|'changed'|'failed'>('loading')
  const [changes,setChanges]=useState<Change[]>([])
  const [counts,count] = useState({notices:0,banners:0})
  const frame = useRef<HTMLIFrameElement>(null)
  const stamp = data && homeStamp(data)
  const changed = data && (data[source]!==revision || (expectedBoard!==undefined && data.liveBoard!==expectedBoard))
  const state = changed ? 'changed' : status
  useEffect(()=>{
    const request = new AbortController()
    staffFetch('/staff/family/change?review=home',{cache:'no-store',signal:request.signal})
      .then(async response=>{
        if (!response.ok) throw new Error()
        const result: HomeReview = await response.json()
        if (!result.record || !result.page) throw new Error()
        if (!request.signal.aborted) setData(result)
      })
      .catch(()=>{if (!request.signal.aborted) report('failed')})
    return ()=>request.abort()
  },[attempt])
  useEffect(()=>{
    if (state!=='loading') return
    const timer=window.setTimeout(()=>report('failed'),20000)
    return ()=>window.clearTimeout(timer)
  },[state,view,locale,attempt])
  useEffect(()=>{
    confirm?.(state==='ready' && data && view===source ? companionStamp(data,source) : undefined)
    return ()=>confirm?.(undefined)
  },[confirm,state,data,view,source])
  function loaded(node:HTMLIFrameElement) {
    if (node!==frame.current) return
    const doc=node.contentDocument
    const marker=doc?.querySelector<HTMLElement>('[data-home-outcome]')?.dataset
    if (!doc || !marker || marker.homeOutcome!==stamp || marker.view!==view || marker.lang!==locale || !doc.querySelector('.portal-home')) {
      report(doc?.querySelector('[data-home-stale]')?'changed':'failed')
      return
    }
    // Keep comparisons on this exact revision while allowing disclosure and carousel controls.
    doc.addEventListener('click',event=>{
      if ((event.target as Element)?.closest('a')) {event.preventDefault();event.stopPropagation()}
    },true)
    doc.addEventListener('submit',e=>{e.preventDefault();e.stopPropagation()},true)
    const summary=doc.querySelector<HTMLElement>('[data-home-changes]')?.dataset.homeChanges
    if(!summary) {report('failed'); return}
    setChanges(JSON.parse(summary) as Change[])
    count({notices:doc.querySelectorAll('.school-notices li[id]').length,banners:doc.querySelectorAll('.edition-slide').length})
    report('ready')
  }
  const version=(id:number)=>id?'#'+id:l.base
  const versions=data && homeVersions(data,view)
  const alternate=source==='board'?'page':'board'
  return <section className={styles.panel}>
    <div className={styles.details}>
    {confirm && <p><strong>{l[source]} #{revision}</strong> · {l.scope}</p>}
    {data && <div className={styles.sources}>
      {(['board','page'] as const).map(key=>{
        const owner=key==='board'?data.boardOwner:data.pageOwner
        const live=key==='board'?data.liveBoard:data.livePage
        const included=view===key||view==='both'
        const savedBy=owner && !/^#\d+$/.test(owner) ? owner : undefined
        return <div key={key} data-source={key} data-draft={included && live!==data[key]}>
          <strong>{l[key]} · {included && data[key]!==live?t('Draf','Draft','வரைவு'):l.live} {version(included?data[key]:live)}</strong>
          {data[key]!==live && <span>{included && savedBy && <>{savedBy} · </>}{included?l.live:t('Disimpan','Saved','சேமித்தது')} · {version(included?live:data[key])}</span>}
          {included&&state==='ready'&&<span>{l.changes} · {changes.filter(change=>change.source===key).length}</span>}
        </div>
      })}
    </div>}
    {!confirm && <>
      <div className={styles.row}>
        <select aria-label={t('Hasil penerbitan','Publication outcome','வெளியீட்டு முடிவு')} value={view}
          onChange={e=>{if(e.target.value!==view){report('loading');select(e.target.value as HomeView)}}}>
          <option value="both">{l.both}</option>
          <option value="board">{t('Draf laman utama sahaja','Homepage draft only','முகப்பு வரைவு மட்டும்')}</option>
          <option value="page">{t('Draf halaman sahaja','Page draft only','பக்க வரைவு மட்டும்')}</option>
          <option value="live">{l.live}</option>
        </select>
        <select aria-label={t('Bahasa halaman','Page language','பக்க மொழி')} value={locale}
          onChange={e=>{if(e.target.value!==locale){report('loading');setLocale(e.target.value as Lang)}}}>
          {locales.map(code=><option key={code} value={code}>{languages[code]}</option>)}
        </select>
        {data && go && <button type="button" onClick={()=>go(alternate==='page'?'/staff?id='+data.record:'/staff/family')}>
          {t('Sunting','Edit','திருத்து')} · {l[alternate]} →
        </button>}
      </div>
      {view==='both' && <p data-review-scope="both">{t(
        'Pratonton sahaja. Terbitkan setiap draf secara berasingan dalam editornya. Semak tarikh dan terjemahan pengumuman dalam draf halaman.',
        'Preview only. Publish each draft separately in its own editor. Check announcement dates and translations in the page draft.',
        'இது முன்னோட்டம் மட்டுமே. ஒவ்வொரு வரைவையும் அதன் தொகுப்பானில் தனியாக வெளியிடவும். பக்க வரைவில் அறிவிப்புத் தேதிகளையும் மொழிபெயர்ப்புகளையும் சரிபார்க்கவும்.')}</p>}
    </>}
    {state==='ready' && versions && <p role="status">{l.board} {version(versions.board)} · {l.page} {version(versions.page)} · {t('Pengumuman','Notices','அறிவிப்புகள்')} {counts.notices} · {t('Sepanduk','Banners','பதாகைகள்')} {counts.banners}</p>}
    {state==='ready' && view!=='live' && <ReviewSummary key={view+locale} changes={changes} ui={ui} lang={locale} expanded={!confirm}/>}
    </div>
    {state!=='ready' && <p role="status">{l[state]} {state==='failed' && <button type="button" onClick={()=>{
        setData(undefined); report('loading'); retry(n=>n+1)
      }}>{l.retry}</button>}</p>}
    {stamp && state!=='changed' && state!=='failed' && <iframe ref={frame} key={[stamp,locale,view,attempt].join('/')}
      className={confirm?styles.small:styles.large} title={l[view]+' · '+languages[locale]} onLoad={e=>loaded(e.currentTarget)}
      style={{visibility:state==='ready'?'visible':'hidden'}} src={'/staff/family/frame?view='+view+'&stamp='+stamp+'&lang='+locale}/>}
  </section>
}

export function HomeConfirmation(props:FrameProps & {confirm:(token?:string)=>void}) {
  return <ReviewPanel key={props.revision+'/'+props.lang} {...props}/>
}

function Comparison({close,go,...props}:FrameProps & {close:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const [pane,setPane]=useState<'changes'|'preview'>('changes')
  const l=labels(props.ui)
  useLayoutEffect(()=>{
    const node=dialog.current!
    node.showModal()
    return ()=>node.close()
  },[])
  return <dialog ref={dialog} className={styles.dialog} aria-label={l.compare} data-review-pane={pane}
    onKeyDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();close()}}>
    <div className={styles.heading}>
      <h2>{l.compare}</h2>
      {(['changes','preview'] as const).map(key=><button key={key} type="button" data-review-view={key}
        aria-pressed={pane===key} onClick={()=>setPane(key)}>{l[key]}</button>)}
      <button type="button" onClick={close}>{l.close}</button>
    </div>
    <ReviewPanel {...props} go={url=>{close();go?.(url)}}/>
  </dialog>
}

export function HomeReviewBar({save,disabled,go,...props}:Context & {save:()=>Promise<boolean>;disabled:boolean;go:(href:string)=>void}) {
  const [open,setOpen]=useState(false)
  const l=labels(props.ui)
  return <div data-home-review="" className={styles.bar}>
    <span>{props.source==='board'?l.home:l.page} #{props.revision}<span className={styles.detail}> · {copy(props.ui)('Semak draf berasingan','Separate drafts','தனித்தனி வரைவுகள்')}</span></span>
    <button type="button" disabled={disabled} onClick={async()=>{if(await save())setOpen(true)}}>{l.compare}</button>
    {open && <Comparison {...props} go={go} close={()=>setOpen(false)}/>}
  </div>
}
