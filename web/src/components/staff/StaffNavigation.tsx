'use client'

import Link from 'next/link'
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Lang } from '@/domain/family'
import { toolName } from '@/domain/family-route'
import { editorPath } from '@/lib/staff/editor-language'
import './staff-workspace.css'

const FamilyEnabled = createContext(false)
export function StaffTools({family,children}:{family:boolean;children:ReactNode}) {
  return <FamilyEnabled.Provider value={family}>{children}</FamilyEnabled.Provider>
}

const icons = {
  create:'M4 12h16M12 4v16',
  home:'M3 10 12 3l9 7v10H3z M9 20v-7h6v7',
  pages:'M6 3h10l4 4v14H6z M14 3v6h6M9 13h7M9 17h5',
  library:'M3 4h18v16H3z M3 17l5-5 4 4 4-6 5 7M8 8h.2',
  records:'M4 4h16v16H4z M4 9h16M9 9v11M9 14h11',
  theme:'M4 8h16M4 16h16M8 5v6M16 13v6',
  navigation:'M4 5h16M4 12h16M4 19h16',
  staff:'M3 19c0-4 3-6 7-6s7 2 7 6M6 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M20 6v6m-3-3h6',
  history:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l4 2',
  close:'M5 5l14 14m0-14L5 19',
}
type Item = Exclude<keyof typeof icons,'close'>
function SymbolIcon({name}:{name:keyof typeof icons}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" strokeWidth="1.8"
    fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>
}

const narrow='(max-width: 1179px)'
function subscribe(refresh:()=>void){
  const media=window.matchMedia(narrow)
  media.addEventListener('change',refresh)
  return ()=>media.removeEventListener('change',refresh)
}
const densityKey='school-staff-compact'

type NavProps={
  ui:Lang; lang:Lang; active:Item; owner?:boolean; canCreate?:boolean; disabled?:boolean
  navigate?:(href:string)=>void; actions?:Partial<Record<Item,()=>void>>
}

export function StaffNavigation({ui,lang,active,owner,canCreate,disabled,navigate,actions}:NavProps) {
  const mobile=useSyncExternalStore(subscribe,()=>window.matchMedia(narrow).matches,()=>false)
  const family=useContext(FamilyEnabled)
  const dialog=useRef<HTMLDialogElement>(null)
  const [compact,setCompact]=useState(false)
  useEffect(()=>{
    try { if(localStorage.getItem(densityKey)==='1') queueMicrotask(()=>setCompact(true)) }
    catch { /* The preference is optional. */ }
  },[])
  const t=(ms:string,en:string,ta:string)=>({ms,en,ta})[ui]
  const menu=t('Menu ruang kerja','Workspace menu','பணியிடப் பட்டியல்')
  const close=()=>dialog.current?.close()
  const pages='/staff?pages=1&field=pages'
  const destinations:Record<Item,[string,string]>={
    create:[t('Cipta kandungan','Create content','உள்ளடக்கம் உருவாக்கு'), family?'/staff/family?tool=desk':'/staff/author?new=notice'],
    home:[t('Editor utama','Home editor','முகப்புத் தொகுப்பான்'),'/staff'],
    pages:[t('Halaman dan siaran','Pages & posts','பக்கங்களும் பதிவுகளும்'),pages],
    library:[t('Pustaka media','Media library','ஊடக நூலகம்'),'/staff/family?tool=library'],
    records:[t('Semua rekod','All records','எல்லாப் பதிவுகளும்'),'/staff/records'],
    theme:[t('Penampilan','Appearance','தோற்றம்'),'/staff/family?tool=theme'],
    navigation:[toolName(ui,'navigation'),'/staff/site-links'],
    staff:[t('Staf dan akses','Staff & access','ஊழியர் அணுகல்'),'/staff/invitations'],
    history:[t('Sejarah','History','வரலாறு'),family?'/staff/family?tool=history':'/staff?pages=1&field=history'],
  }
  function item(key:Item) {
    const [text,path]=destinations[key]
    const props={
      className:key==='create'?'sw-item sw-create':'sw-item',
      'aria-current':active===key?'page' as const:undefined,
      'aria-label':t('Buka','Open','திற')+' · '+text,
    }
    const content=<><SymbolIcon name={key}/><span>{text}</span></>
    const action=actions?.[key]
    return navigate || action
      ? <button {...props} type="button" disabled={disabled} onClick={event=>{event.currentTarget.closest('dialog')?.close(); if(action)action(); else navigate?.(path)}}>{content}</button>
      : <Link {...props} href={editorPath(path,ui,lang)} prefetch={false} onClick={event=>event.currentTarget.closest('dialog')?.close()}>{content}</Link>
  }
  const rail=<div className="sw-rail" data-compact={compact} lang={ui}>
    <div className="sw-brand">
      {/* The school crest is already optimized and served locally. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt="" src="/school-crest.png" width="42" height="48"/>
      <div>SJK(T) Sungai&nbsp;Buaya<small>{t('Ruang kerja guru','Staff workspace','ஆசிரியர் பணியிடம்')}</small></div>
      {mobile&&<button className="sw-dismiss" type="button" onClick={close} aria-label={t('Tutup menu','Close menu','பட்டியலை மூடு')}><SymbolIcon name="close"/></button>}
    </div>
    <nav className="sw-links" aria-label={menu}>
      {canCreate&&item('create')}
      <div className="sw-group">{t('Ruang kerja','Workspace','பணியிடம்')}</div>
      {item('home')}{item('pages')}{family&&item('library')}{item('records')}
      <div className="sw-group">{t('Pengurusan','Management','நிர்வாகம்')}</div>
      {family&&item('theme')}{owner&&item('navigation')}{owner&&item('staff')}{item('history')}
    </nav>
    <button type="button" className="sw-density" role="switch" aria-checked={compact} onClick={()=>{
        const value=!compact
        setCompact(value)
        try {localStorage.setItem(densityKey,value?'1':'0')} catch { /* Current view only */ }
      }}>
      {t('Jarak padat','Compact spacing','குறைந்த இடைவெளி')}
    </button>
  </div>
  return mobile ? <>
    <button type="button" disabled={disabled} className="sw-open" aria-haspopup="dialog" aria-label={menu} title={menu}
      onClick={()=>dialog.current?.showModal()}><SymbolIcon name="navigation"/></button>
    <dialog className="sw-drawer" ref={dialog} aria-label={menu} onKeyDown={e=>e.stopPropagation()}
      onClick={event=>{if(event.target===event.currentTarget) close()}}>{rail}</dialog>
  </> : rail
}
