'use client'

import Link from 'next/link'
import { useContext, type ReactNode } from 'react'
import { RecordsReturn } from './RecordsReturn'
import { usePathname, useSearchParams } from 'next/navigation'
import { StaffNavigation } from './StaffNavigation'
import { language } from '@/domain/family'
import { editorPath, useStaffLanguage } from '@/lib/staff/editor-language'
import { languages, locales } from '../family/labels'
import { studioLabels } from './studio/labels'

export function useStaffText() {
  const params = useSearchParams()
  const [ui, setUI, ready] = useStaffLanguage(language(params.get('ui')))
  const lang = language(params.get('lang'))
  const t = (ms:string, en:string, ta:string) => ({ms,en,ta})[ui]
  return {ui, setUI, ready, lang, t, label:studioLabels(ui)}
}

export function StaffText({children}:{children:[string,string,string]}) {
  const {ui,t} = useStaffText()
  return <span lang={ui}>{t(...children)}</span>
}

export function StaffLink({href,children}:{href:string;children:ReactNode}){
  const {ui,lang}=useStaffText()
  const [path,params]=href.split('?')
  const search=new URLSearchParams(params)
  search.set('ui',ui)
  search.set('lang',lang)
  return <Link href={path+'?'+search} prefetch={false}>{children}</Link>
}

export function StaffLanguage() {
  const {ui,setUI,t,ready} = useStaffText()
  return <label>{t('Bahasa editor','Editor language','தொகுப்பான் மொழி')} <select disabled={!ready} value={ui}
    onChange={event=>setUI(language(event.target.value))}>
    {locales.map(code=><option key={code} value={code} lang={code}>{languages[code]}</option>)}
  </select></label>
}

export function StaffHeader({ title, workspace, records, school, home, owner, canCreate }: {
  title: string | [string,string,string]; workspace?: string; records?: string; school?: string; home?: string; owner?: boolean; canCreate?: boolean
}) {
  const {ui,lang,t,label} = useStaffText()
  const {path}=useContext(RecordsReturn)
  const route=usePathname()
  const active=route==='/staff/site-links'?'navigation':route==='/staff/invitations'?'staff':
    route==='/staff/author'?'pages':route.startsWith('/staff/media/')?'library':
    route.startsWith('/staff/content/')?'history':'records'
  const admin=owner||active==='navigation'||active==='staff'
  const back = workspace ?? t('Ruang kerja guru','Staff workspace','ஆசிரியர் பணியிடம்')
  return (
    <header className="staff-header" lang={ui}>
      <StaffNavigation {...{ui,lang,active}} owner={admin} canCreate={admin||canCreate}/>
      <div>
        <Link href={home ?? editorPath('/staff',ui,lang)} prefetch={false}>{back}</Link>
        <h1>{typeof title === 'string' ? label(title) : t(...title)}</h1>
      </div>
      <nav aria-label={back}>
        <Link href={editorPath(path,ui,lang)} prefetch={false}>{records ?? t('Senarai kandungan','Records','பதிவுகள்')}</Link>
        <Link href={'/?lang='+lang} prefetch={false}>{school ?? t('Laman sekolah','School website','பள்ளித் தளம்')}</Link>
        <StaffLanguage />
      </nav>
    </header>
  )
}
