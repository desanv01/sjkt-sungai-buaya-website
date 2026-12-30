'use client'

import { useSearchParams } from 'next/navigation'
import { StaffHeader, useStaffText } from '@/components/staff/StaffHeader'
import { localize } from '@/lib/public/content'
import { ScaledFrame } from '@/components/staff/PreviewFrame'
import { DraftGuard, useWorkingCopy } from '@/components/staff/DraftGuard'
import { useEffect, useId, useRef, useState } from 'react'
import { language, type Lang } from '@/domain/family'
import { toolName } from '@/domain/family-route'
import { languages, locales } from '@/components/family/labels'
import { PortalIcon } from '@/components/public/PortalIcon'
import { linkIcons, publicLinkPath, publicShortcutPath } from '@/cms/link-options'
import { staffFetch } from '@/lib/staff/session'
import { compareLinks, LinkComparison, text } from './LinkComparison'
import { LinkSelection } from './LinkSelection'
import { copiedRow, readLinkTarget, resolveLinkTarget, type LinkRow as Row, type LinkMenu as Menu } from './link-selection'
import { editableLinks, proposedLinks, publishedMenuCopy, type LinkContext } from './link-review'
import './link-editor.css'

type Navigation = Pick<Menu,'navigation'|'customNavigation'>
type LinkDraft = { menu:Menu; revision:number; previous?:Navigation | null; previousServices?:Row[] | null }
type Change = (rows:Row[])=>void
const format = (rows:Row[]):Row[] => rows.map(row => ({...row, key:crypto.randomUUID(),
  ...(row.children ? {children:format(row.children)} : {})}))
const clean = (rows:Row[]):Row[] => rows.map(row => ({
  ...(row.id ? {id:row.id} : {}), label:row.label, href:row.href ?? '', hidden:!!row.hidden,
  newTab:!!row.newTab, icon:row.icon ?? '', ...(row.children ? {children:clean(row.children)} : {}),
}))

function incomplete(row:Row, shortcut=false):boolean {
  const path = shortcut ? publicShortcutPath : publicLinkPath
  return !row.label.ms?.trim() || (row.href ? !path(row.href) : !row.children?.some(child=>!child.hidden))
    || !!row.children?.some(child=>incomplete(child))
}

function Links({ rows, change, ui, nested=false, limit=16, shortcut=false, selected }: {
  rows:Row[]; change:Change; ui:Lang; nested?:boolean; limit?:number; shortcut?:boolean; selected?:string
}) {
  const t = text(ui)
  const group=useId()
  const names = {
    school:t('Sekolah','School','பள்ளி'), calendar:t('Kalendar','Calendar','நாட்காட்டி'),
    book:t('Buku','Book','புத்தகம்'), people:t('Kumpulan','Group','குழு'),
    photo:t('Foto','Photo','படம்'), contact:t('Hubungi','Contact','தொடர்பு'), file:t('Fail','File','கோப்பு'),
  }
  return <>
    {rows.map((row,index)=>{
      const target = shortcut ? publicShortcutPath(row.href) : publicLinkPath(row.href)
      const active = selected && selected === row.key
      const invalid = !!row.href && !target
      function update(next:Partial<Row>) { change(rows.map((v,i)=>i===index?{...v,...next}:v)) }
      function move(to:number) {
        if (to < 0 || to >= rows.length || to === index) return
        const copy=rows.slice()
        copy.splice(index,1)
        copy.splice(to,0,row)
        change(copy)
      }
      const name=row.label?.[ui] || row.label?.ms || t('Pautan baharu','New link','புதிய இணைப்பு')
      return <details className="sl-item" key={row.key} name={group} id={row.key} data-link-selected={active || undefined}>
        <summary>{index+1}. {name}
          <small>{row.hidden?t('Tersembunyi','Hidden','மறைவு'):t('Tunjukkan','Visible','காண்பி')}
            {incomplete(row,shortcut)&&<strong> · {t('Perlu pembetulan','Needs correction','திருத்தம் தேவை')}</strong>}
          </small>
        </summary>
        <fieldset><legend className="sl-hidden">{name}</legend>
        {active && <strong className="sl-scope">{shortcut
          ? t('Perkhidmatan · Laman utama','Services · Homepage','சேவைகள் · முகப்புப் பக்கம்')
          : t('Menu · Semua halaman','Menu · All pages','பட்டி · எல்லாப் பக்கங்களும்')}</strong>}
        {locales.map(lang => <label key={lang}>{languages[lang]}{lang === 'ms' && ' *'}
          <input aria-describedby={active?'sl-selection':undefined} required={lang==='ms'} pattern={lang==='ms'?'.*\\S.*':undefined} lang={lang} maxLength={240} value={row.label?.[lang]??''}
            onChange={e=>update({label:{...row.label,[lang]:e.target.value}})}/></label>)}
        <label>{t('Laluan halaman','School page path','பள்ளிப் பக்கப் பாதை')}
          <input aria-describedby={active?'sl-selection':undefined} list="school-pages" placeholder="/kalendar" required={!row.children?.some(child=>!child.hidden)}
            maxLength={240} value={row.href??''} aria-invalid={invalid}
            ref={node=>{node?.setCustomValidity(invalid?t('Gunakan laluan seperti /kalendar.','Use a public path such as /kalendar.','/kalendar போன்ற பொதுப் பாதையை இடவும்.'):'')}}
            onChange={e=>update({href:e.target.value})}/></label>
        {invalid && <small role="alert">{t('Laluan awam sahaja','Public school paths only','பொதுப் பள்ளிப் பாதைகள் மட்டும்')}</small>}
        {target && <a href={target} target="_blank" rel="noopener noreferrer">{t('Buka halaman','Open page','பக்கத்தைத் திற')} ↗</a>}
        <label>{t('Ikon','Icon','சின்னம்')}
          <span className="sl-line">
            <PortalIcon name={linkIcons.find(icon => icon === row.icon) || 'world'}/>
            <select value={row.icon ?? ''} onChange={e=>update({icon:e.target.value})}>
              <option value="">{t('Automatik','Automatic','தானியங்கி')}</option>
              {linkIcons.map(icon=><option key={icon} value={icon}>{names[icon]}</option>)}
            </select>
          </span>
        </label>
        <label><input type="checkbox" checked={!row.hidden} onChange={e=>update({hidden:!e.target.checked})}/>
          {t('Tunjukkan','Visible','காண்பி')}</label>
        <label><input type="checkbox" checked={!!row.newTab} onChange={e=>update({newTab:e.target.checked})}/>
          {t('Buka dalam tab baharu','Open in a new tab','புதிய தாவலில் திற')}</label>
        <div className="sl-line">
          <button type="button" disabled={!index} onClick={()=>move(index-1)}>↑ {t('Naik','Up','மேலே')}</button>
          <button type="button" disabled={index===rows.length-1} onClick={()=>move(index+1)}>↓ {t('Turun','Down','கீழே')}</button>
          <select aria-label={t('Alih ke','Move to','நகர்த்து')} value={index} onChange={e=>move(Number(e.target.value))}>
            {rows.map((_,i)=><option key={i} value={i}>{i+1} / {rows.length}</option>)}
          </select>
          <button type="button" className="sl-remove" onClick={()=>change(rows.filter((_,i)=>i!==index))}>
            {t('Buang','Remove','நீக்கு')}</button>
        </div>
        {nested && <details><summary>{t('Submenu','Submenu','துணைப் பட்டி')} ({row.children?.length??0})</summary>
          <Links ui={ui} selected={selected} rows={row.children??[]} change={children=>update({children})}/></details>}
        </fieldset>
      </details>
    })}
    <button type="button" disabled={rows.length>=limit} onClick={()=>{
      const key=crypto.randomUUID()
      change([...rows,{key,label:{ms:''},href:''}])
      requestAnimationFrame(()=>{
        const row=document.getElementById(key) as HTMLDetailsElement|null
        if(!row)return
        row.open=true
        row.querySelector('input')?.focus()
      })
    }}>
      + {t('Tambah pautan','Add link','இணைப்பைச் சேர்')}</button>
  </>
}

export function LinkEditor({src,api,context}:{src:string;api:string;context:LinkContext}){
  const { defaults, pages } = context
  const [published,setPublished]=useState(context.published)
  const [publicRevision,setPublicRevision]=useState(context.publicRevision)
  const [stale,setStale]=useState(false)
  const {ui,lang:initial}=useStaffText()
  const [lang, setLang] = useState<Lang>(initial)
  const [phone, setPhone] = useState(false)
  const [baseline,setBaseline]=useState<LinkDraft>()
  const copy=useWorkingCopy('links',baseline)
  const data=copy.value?.menu
  const revision=copy.value?.revision??0
  const dirty=copy.dirty
  const target=readLinkTarget(useSearchParams())
  const selection=data && baseline && target!==undefined
    ? resolveLinkTarget(stale || revision!==baseline.revision ? null : target,data,context) : undefined
  const selected=selection?.kind==='saved' ? selection.key : undefined
  const form=useRef<HTMLFormElement>(null)
  const [busy,setBusy]=useState(false)
  const proposed=proposedLinks(data??{},context)
  const removed=compareLinks(published,proposed)
  const singleLink=proposed.navigation.length===1 && !proposed.navigation[0].children?.length
    ? localize(proposed.navigation[0].label,ui) : undefined
  const previous=copy.value?.previous
  const previousServices=copy.value?.previousServices
  const releasedMenu=publishedMenuCopy(published.navigation,context)
  const [acknowledged,setAcknowledged]=useState(false)
  const review=useRef<HTMLDialogElement>(null)
  const reviewButton=useRef<HTMLButtonElement>(null)
  const restore=useRef<HTMLDialogElement>(null)
  const [restoreMenu,setRestoreMenu]=useState(true)
  const restoreButton=useRef<HTMLButtonElement|null>(null)
  const canPublish=!!revision&&!dirty&&!stale&&(!removed.count||acknowledged)
  const previousField=useRef<HTMLElement|null>(null)
  const preview=useRef<HTMLDivElement>(null)
  const previewButton=useRef<HTMLButtonElement>(null)
  const t = text(ui)
  const statuses = {
    path:t('Betulkan laluan halaman. Contoh /kalendar.','Enter a public page path such as /kalendar.','/kalendar போன்ற பொதுப் பாதையை உள்ளிடவும்.'),
    label:t('Masukkan label Bahasa Melayu.','Enter a Malay label.','மலாய் பெயரை உள்ளிடவும்.'),
    saving:t('Menyimpan…','Saving…','சேமிக்கிறது…'),
    loading:t('Memuatkan…','Loading…','ஏற்றுகிறது…'),
    unavailable:t('Log masuk semula.','Sign in again to load links.','மீண்டும் உள்நுழைக.'),
    ready:t('Pratonton menunjukkan versi disimpan.','Preview shows the saved version.','சேமித்த பதிப்பு முன்னோட்டத்தில் உள்ளது.'),
    dirty:t('Belum disimpan','Unsaved changes','சேமிக்கவில்லை'),
    restored:t('Tetapan asal dipilih. Simpan draf dan semak sebelum menerbitkan.',
      'Defaults selected. Save the draft, then review before publishing.',
      'இயல்புநிலை தேர்ந்தெடுக்கப்பட்டது. வரைவைச் சேமித்து, வெளியிடுவதற்கு முன் சரிபார்க்கவும்.'),
    saved:t('Draf disimpan. Semak pratonton.','Draft saved. Check the preview.','வரைவு சேமிக்கப்பட்டது. முன்னோட்டத்தைச் சரிபார்க்கவும்.'),
    published:t('Pautan diterbitkan.','Links published.','இணைப்புகள் வெளியிடப்பட்டன.'),
    stale:t('Versi telah berubah. Salin perubahan sebelum memuat semula.','Version changed. Copy your edits before reloading.','பதிப்பு மாறியது. மீளேற்றுவதற்கு முன் திருத்தங்களை நகலெடுக்கவும்.'),
    missing:t('Pilih halaman yang diterbitkan.','Choose published pages only.','வெளியிட்ட பக்கங்களை மட்டும் தேர்ந்தெடுக்கவும்.'),
    failed:t('Semak label dan laluan.','Check link labels and paths, then retry.','பெயர் மற்றும் பாதையைச் சரிபார்த்து மீண்டும் முயலவும்.'),
  }
  const [status,setStatus]=useState<keyof typeof statuses>('loading')
  useEffect(()=>{
    const abort=new AbortController()
    staffFetch(api,{cache:'no-store',signal:abort.signal}).then(async r=>{
      if(!r.ok)throw Error()
      const {revision,draft,publicRevision}=await r.json()
      if(abort.signal.aborted)return
      setBaseline({revision,menu:{customNavigation:!!draft?.customNavigation,customShortcuts:!!draft?.customShortcuts,
        navigation:format(draft?.navigation??[]),shortcuts:format(draft?.shortcuts??[])}})
      setStale(publicRevision!==context.publicRevision)
      setStatus('ready')
    }).catch(()=>{if(!abort.signal.aborted)setStatus('unavailable')})
    return ()=>abort.abort()
  },[api,context.publicRevision])
  function update(patch:Partial<Menu>,backup=previous,services=previousServices){
    if(data){copy.change({revision,menu:{...data,...patch},previous:backup,previousServices:services});setAcknowledged(false);setStatus('dirty')}
  }
  function swapMenu() {
    if(!data||busy||stale||!baseline)return
    if(previous) update(previous,null)
    else if(releasedMenu) {
      // The checkpoint lives only in the authenticated working copy, outside
      // the menu sent to the server. Restoring it never rolls back services.
      update({customNavigation:true,navigation:format(releasedMenu)},
        {customNavigation:data.customNavigation,navigation:data.navigation})
    }
  }
  function openRestore(button:HTMLButtonElement,menu:boolean){
    restoreButton.current=button
    setRestoreMenu(menu)
    restore.current?.showModal()
  }
  async function send(action:'publish'|'save'){
    if(busy||!baseline||!data||(action==='publish'&&(!review.current?.open||!canPublish)))return
    setBusy(true)
    try{
      const doc={...data,navigation:clean(data.navigation),shortcuts:clean(data.shortcuts)}
      const res=await staffFetch(api,{method:'POST',headers:{'Content-Type':'application/json','If-Match':'"'+revision+'"'},
        body:JSON.stringify(action==='save'?{action,data:doc}:{action,publicRevision,confirmed:true})})
      if(res.status===400 && action==='publish'){setStatus('missing');return}
      if(res.status===412){setStale(true);setStatus('stale');return}
      if(!res.ok)throw Error()
      const saved=await res.json()
      if(action==='publish'){
        setPublicRevision(saved.publicRevision)
        setPublished(proposed)
        review.current?.close()
      }else if(saved.publicRevision!==publicRevision)setStale(true)
      setBaseline({revision:saved.revision,menu:data,previous,previousServices})
      copy.clear()
      setAcknowledged(false)
      setStatus(action==='save'?'saved':'published')
    }catch{setStatus('failed')}
    finally{setBusy(false)}
  }
  const title=toolName(ui,'navigation')
  return <div className="sl-workspace" lang={ui}>
    <StaffHeader title={title}/>
    <DraftGuard dirty={dirty} busy={busy} clear={copy.clear} save={()=>form.current?.requestSubmit()}/>
    <datalist id="school-pages">{pages.map(path=><option key={path} value={path}/>)}</datalist>
    <main className="staff-main link-editor">
      <div>
        {data?<form ref={form} noValidate onKeyDown={event=>{
          if (!selection || event.defaultPrevented || event.nativeEvent.isComposing || !(event.target instanceof HTMLElement)) return
          // Reading a default or fixed label must never submit the form.
          if(event.key==='Enter' && event.target.matches('.sl-source input[readonly]')) event.preventDefault()
          if(event.key!=='Escape' || busy || dirty || event.target.closest('dialog,select,input[list]')) return
          const navigation=(window as Window & {navigation?:{currentEntry?:{index:number};entries:()=>{url?:string}[]}}).navigation
          const from=navigation?.entries()[(navigation.currentEntry?.index ?? 0)-1]?.url
          if(from && new URL(from).origin===location.origin && /^\/staff(?:\/family)?$/.test(new URL(from).pathname)){
            event.preventDefault()
            history.back()
          }
        }} onFocus={e=>{
          if(e.target.closest('.sl-item')) previousField.current=e.target
        }} onSubmit={e=>{
          e.preventDefault()
          const problem=e.currentTarget.querySelector<HTMLInputElement>('input:invalid')
          if(problem) {
            for(let node=problem.parentElement;node;node=node.parentElement){
              if(node instanceof HTMLDetailsElement)node.open=true
            }
            setStatus(problem.hasAttribute('list')?'path':'label')
            problem.focus({preventScroll:true})
            requestAnimationFrame(()=>problem.scrollIntoView({block:'center'}))
            return
          }
          void send('save')
        }}>
          <div className="staff-save-bar">
            <button disabled={busy||!baseline} className="sl-primary" type="submit">{t('Simpan draf','Save draft','வரைவைச் சேமி')}</button>
            {dirty&&<button type="button" disabled={busy||!baseline} onClick={()=>{copy.clear();setStatus('ready')}}>{t('Batal suntingan','Undo edits','திருத்தங்களை மீட்டமை')}</button>}
            <button ref={previewButton} type="button" className="sl-jump" onClick={()=>{
              preview.current?.focus()
              preview.current?.scrollIntoView()
            }}>{t('Pratonton','Preview','முன்னோட்டம்')}</button>
            <span role={['failed','path','label','missing','stale'].includes(status)?'alert':'status'}>
              {busy?statuses.saving:dirty&&status==='ready'?statuses.dirty:statuses[status]}
              {!stale&&removed.count>0&&<strong className="sl-loss" data-menu-loss={removed.count}>
                {t('Pautan yang akan hilang jika diterbitkan','Links lost if published','வெளியிட்டால் நீக்கப்படும் இணைப்புகள்')} · {removed.count}
              </strong>}
            </span>
          </div>
          {selection && target!==undefined && <LinkSelection target={target} selection={selection} ui={ui} busy={busy}
            customize={(items,item)=>{
              if(!target || busy || stale || selection.kind!=='default')return
              const rows=format(items)
              const match=copiedRow(rows,item)
              if(!match)return
              match.copiedFrom=target.link
              if(target.surface==='navigation'){
                const backup=selection.parked ? {customNavigation:false,navigation:data.navigation} : previous
                update({customNavigation:true,navigation:rows},backup)
              }else{
                update({customShortcuts:true,shortcuts:rows},previous,selection.parked ? data.shortcuts : previousServices)
              }
            }}/>}
          {stale&&<p role="alert">{statuses.stale}</p>}
          {!stale&&removed.count>0&&<div className="sl-warning" id="sl-summary">
            <strong>{dirty?t('Perubahan belum disimpan','Unsaved changes','சேமிக்காத மாற்றங்கள்'):t('Draf menu disimpan','Saved menu draft','சேமித்த பட்டி வரைவு')}</strong>
            {singleLink && <span>{t('Hanya satu pautan menu','Only one menu link','ஒரே பட்டி இணைப்பு')} · <bdi lang={singleLink.lang}>{singleLink.text}</bdi></span>}
            <strong>{t('Menu','Menu','பட்டி')} · {removed.navigation.length} / {t('Perkhidmatan','Services','சேவைகள்')} · {removed.shortcuts.length}</strong>
            <details>
              <summary style={{cursor:'pointer',fontWeight:700}}>{t('Lihat destinasi yang terjejas','Show affected destinations','பாதிக்கப்படும் இணைப்புகளைக் காட்டு')}</summary>
              <ul>{[...removed.navigation,...removed.shortcuts].map((item,i)=><li key={i}><span lang={localize(item.label,ui).lang}>{localize(item.label,ui).text}</span> <bdi>{item.href}</bdi></li>)}</ul>
            </details>
            <small>{t('Halaman kekal diterbitkan. Semak pautan yang akan hilang sebelum menerbitkan draf ini.',
              'The pages will stay published. Check which links visitors would lose before publishing this draft.',
              'பக்கங்கள் தொடர்ந்து வெளியிடப்பட்டிருக்கும். இந்த வரைவை வெளியிடும் முன் நீங்கும் இணைப்புகளைச் சரிபார்க்கவும்.')}</small>
            {!!removed.navigation.length&&releasedMenu&&!previous&&<small style={{display:'block',marginTop:6}}>{t(
              'Jika ini sekadar latihan, pilih “Salin menu yang diterbitkan”. Semak senarai sebelum menyimpan draf.',
              'If this was a practice edit, choose “Copy published menu”. Check the list before saving the draft.',
              'இது பயிற்சித் திருத்தம் என்றால் “வெளியிட்ட பட்டியை நகலெடு” என்பதைத் தேர்ந்தெடுக்கவும். வரைவைச் சேமிக்கும் முன் பட்டியலைச் சரிபார்க்கவும்.')}</small>}
          </div>}
          <fieldset disabled={busy||!baseline}>
            <legend>{t('Semua halaman sekolah','All school pages','அனைத்துப் பள்ளிப் பக்கங்கள்')}</legend>
            {!stale&&(previous||releasedMenu)&&<div className="sl-copy">
              <button type="button" id="sl-copy-published" aria-describedby="sl-copy-hint" onClick={swapMenu}>
                {previous?t('Kembalikan cadangan menu saya','Restore my proposed menu','எனது பட்டி வரைவை மீட்டமை'):
                  t('Salin menu yang diterbitkan','Copy published menu','வெளியிட்ட பட்டியை நகலெடு')}
              </button>
              <small id="sl-copy-hint">{previous
                ? t('Semak pautan sebelum menyimpan. Gunakan butang ini untuk mengembalikan cadangan asal semasa sesi ini sahaja. Pautan perkhidmatan tidak berubah.',
                  'Check the links before saving. This button restores your earlier proposal only during this editing session. Service links are unchanged.',
                  'சேமிக்கும் முன் இணைப்புகளைச் சரிபார்க்கவும். இந்தத் தொகுப்பு அமர்வில் மட்டும் இப்பொத்தான் உங்கள் முந்தைய பட்டியை மீட்டமைக்கும். சேவை இணைப்புகள் மாறாது.')
                : t('Salin menu yang dilihat pelawat ke tab ini. Pautan perkhidmatan kekal. Draf hanya berubah selepas disimpan.',
                  'Copy the visitor menu into this tab. Service links stay intact. The saved draft changes only when you save.',
                  'பார்வையாளர் பட்டியை இந்தத் தாவலுக்கு நகலெடுக்கவும். சேவை இணைப்புகள் மாறாது. சேமித்த பிறகே வரைவு மாறும்.')}</small>
            </div>}
            <label><input type="checkbox" id="sl-custom-menu" checked={data.customNavigation} onChange={e=>update({customNavigation:e.target.checked})}/>
              {t('Menu tersuai','Custom navigation','தனிப்பயன் பட்டி')}</label>
            {(data.customNavigation||!!data.navigation.length)&&<button type="button" id="sl-restore-menu"
              onClick={e=>data.customNavigation?openRestore(e.currentTarget,true):update({customNavigation:true})}>
              {data.customNavigation?t('Pulihkan menu asal sekolah','Restore default school menu','இயல்புப் பள்ளிப் பட்டியை மீட்டமை'):
                t('Guna semula menu tersuai','Use custom menu again','தனிப்பயன் பட்டியை மீண்டும் பயன்படுத்து')}
            </button>}
            {data.customNavigation&&!data.navigation.length&&!!defaults.navigation.length&&
              <button type="button" onClick={()=>update({navigation:format(editableLinks(defaults.navigation))})}>{t('Salin menu asal','Copy default menu','இயல்புப் பட்டியை நகலெடு')}</button>}
            {data.customNavigation&&<Links ui={ui} selected={selected} rows={data.navigation} nested change={navigation=>update({navigation})}/>}
            <label><input type="checkbox" id="sl-custom-services" checked={data.customShortcuts} onChange={e=>update({customShortcuts:e.target.checked})}/>
              {t('Pautan utama tersuai','Custom quick services','தனிப்பயன் விரைவுச் சேவைகள்')}</label>
            {previousServices&&<button type="button" id="sl-restore-previous-services"
              onClick={()=>update({customShortcuts:false,shortcuts:previousServices},previous,null)}>
              {t('Kembalikan senarai perkhidmatan saya','Restore my earlier services','எனது முந்தைய சேவைகளை மீட்டமை')}
            </button>}
            {(data.customShortcuts||!!data.shortcuts.length)&&<button type="button" id="sl-restore-services"
              onClick={e=>data.customShortcuts?openRestore(e.currentTarget,false):update({customShortcuts:true})}>
              {data.customShortcuts?t('Pulihkan perkhidmatan asal','Restore default services','இயல்புச் சேவைகளை மீட்டமை'):
                t('Guna semula perkhidmatan tersuai','Use custom services again','தனிப்பயன் சேவைகளை மீண்டும் பயன்படுத்து')}
            </button>}
            {data.customShortcuts&&!data.shortcuts.length&&!!defaults.shortcuts.length&&
              <button type="button" onClick={()=>update({shortcuts:format(editableLinks(defaults.shortcuts))})}>{t('Salin pautan halaman sahaja','Copy page links only','பக்க இணைப்புகளை மட்டும் நகலெடு')}</button>}
            {data.customShortcuts&&<Links ui={ui} selected={selected} shortcut rows={data.shortcuts} limit={25} change={shortcuts=>update({shortcuts})}/>}
            <div className="sl-actions">
              <button type="button" id="sl-review" ref={reviewButton} disabled={dirty||!revision||stale} onClick={()=>{
                setAcknowledged(false)
                setStatus('ready')
                review.current?.showModal()
                if(review.current)review.current.scrollTop=0
              }}>{t('Semak penerbitan','Review publication','வெளியீட்டைச் சரிபார்')}</button>
            </div>
          </fieldset>
          <dialog ref={restore} className="staff-decision sl-restore" aria-labelledby="sl-restore-title"
            onClose={()=>requestAnimationFrame(()=>{
              const button=restoreButton.current
              if(button?.isConnected)button.focus()
              else form.current?.querySelector<HTMLInputElement>(restoreMenu?'#sl-custom-menu':'#sl-custom-services')?.focus()
            })}>
            <h2 id="sl-restore-title">{restoreMenu?t('Pulihkan menu asal sekolah?','Restore the default school menu?','இயல்புப் பள்ளிப் பட்டியை மீட்டமைக்கவா?'):
              t('Pulihkan perkhidmatan asal?','Restore default services?','இயல்புச் சேவைகளை மீட்டமைக்கவா?')}</h2>
            <p>{t('Pautan tersuai disimpan untuk digunakan semula. Perubahan ini hanya berlaku dalam tab ini. Simpan draf dan semak sebelum menerbitkan.',
              'Your custom links stay available to reuse. This only changes this tab. Save the draft and review it before publishing.',
              'தனிப்பயன் இணைப்புகளை மீண்டும் பயன்படுத்தலாம். இந்த மாற்றம் இத்தாவலில் மட்டும் தெரியும். வரைவைச் சேமித்து, வெளியிடும் முன் சரிபார்க்கவும்.')}</p>
            <div className="sl-line">
              <button type="button" onClick={()=>restore.current?.close()}>{t('Batal','Cancel','ரத்து செய்')}</button>
              <button type="button" id="sl-use-defaults" onClick={()=>{
                update(restoreMenu?{customNavigation:false}:{customShortcuts:false})
                setStatus('restored')
                restore.current?.close()
              }}>{t('Guna tetapan asal dalam tab ini','Use defaults in this tab','இத்தாவலில் இயல்புநிலையைப் பயன்படுத்து')}</button>
            </div>
          </dialog>
          <dialog ref={review} aria-labelledby="sl-review-title" className="staff-decision sl-comparison"
            onCancel={event=>{if(busy)event.preventDefault()}}
            onClose={()=>requestAnimationFrame(()=>{(reviewButton.current?.matches(':enabled')?reviewButton.current:preview.current)?.focus()})}>
            <h2 id="sl-review-title">{t('Semak penerbitan','Review publication','வெளியீட்டைச் சரிபார்')}</h2>
            <p>{t('Draf disimpan','Saved draft','சேமித்த வரைவு')} · {revision}</p>
            <LinkComparison published={published} proposed={proposed} removed={removed} ui={ui} />
            {!!removed.count&&<label className="sl-ack">
              <input type="checkbox" id="sl-acknowledge" checked={acknowledged} disabled={busy} onChange={e=>setAcknowledged(e.target.checked)}/>
              {t('Saya bersetuju untuk mengeluarkan pautan yang disenaraikan.',
                'I agree to remove the listed links.',
                'பட்டியலிட்ட இணைப்புகளை நீக்க ஒப்புக்கொள்கிறேன்.')}
            </label>}
            <p>{t('Terbitkan pada semua halaman?','Publish on all school pages?','எல்லாப் பக்கங்களிலும் வெளியிடவா?')}</p>
            {busy?<p role="status">{statuses.saving}</p>:
              ['failed','missing','stale'].includes(status)&&<p role="alert">{statuses[status]}</p>}
            <div className="sl-line">
              <button type="button" disabled={busy} onClick={()=>review.current?.close()}>{t('Batal','Cancel','ரத்து செய்')}</button>
              <button type="button" id="sl-publish" className="sl-primary" disabled={busy||!canPublish} onClick={()=>void send('publish')}>
                {t('Sahkan penerbitan','Confirm publication','வெளியீட்டை உறுதிசெய்')}</button>
            </div>
          </dialog>
        </form>:<p role="status">{statuses[status]}</p>}
      </div>
      <div ref={preview} tabIndex={-1}>
        <div className="staff-preview-controls">
          <button type="button" className="sl-jump" onClick={()=>{
            const node=previousField.current
            const destination=node?.getClientRects().length?node:previewButton.current
            destination?.focus()
            destination?.scrollIntoView({block:'center'})
          }}>{t('Kembali ke suntingan','Back to editing','திருத்தத்திற்குத் திரும்பு')}</button>
          {dirty&&<small>{statuses.ready}</small>}
          <button type="button" aria-pressed={!phone} onClick={()=>setPhone(false)}>{t('Desktop','Desktop','கணினி')}</button>
          <button type="button" aria-pressed={phone} onClick={()=>setPhone(true)}>{t('Telefon','Phone','தொலைபேசி')}</button>
          <select aria-label={t('Bahasa pratonton','Preview language','முன்னோட்ட மொழி')} value={lang} onChange={e=>setLang(language(e.target.value))}>
            {locales.map(code=><option key={code} value={code} lang={code}>{languages[code]}</option>)}
          </select>
          <a href={src+'?lang='+lang} target="_blank" rel="noopener noreferrer">{t('Buka pratonton','Open preview','முன்னோட்டத்தைத் திற')} ↗</a>
        </div>
        <ScaledFrame ui={ui} refresh={revision} phone={phone} title={title} src={src+'?lang='+lang}/>
      </div>
    </main>
  </div>
}
