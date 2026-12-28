'use client'

import Link from 'next/link'
import Form from 'next/form'
import { useContext, useEffect, useState } from 'react'
import type { RecordMatch } from '@/lib/staff/record-match'
import { RecordsReturn } from '@/components/staff/RecordsReturn'
import { StaffHeader, useStaffText } from '@/components/staff/StaffHeader'
import { editorPath } from '@/lib/staff/editor-language'
import { PortalIcon } from '@/components/public/PortalIcon'

type Props={
  role:string; home?:number; actions:{href:string;label:string;icon:string}[]
  keyword:string; kind?:string; status:string; page:number; totalPages:number
  statuses:string[]; categories:{key:string;icon:string}[]
  records:{id:number;name:string;kind:string;status:string;title:string;preview:boolean;match?:RecordMatch}[]
}
export function RecordsView({role,home,actions,keyword,kind,status,page,totalPages,statuses,categories,records}:Props){
  const {ui,lang,t}=useStaffText()
  const [expanded,setExpanded]=useState(false)
  const {remember}=useContext(RecordsReturn)
  const labels:Record<string,string>={
    name:t('Nama dalam ruang kerja','Workspace name','பணியிடப் பெயர்'),
    ms:t('Tajuk Bahasa Melayu','Malay title','மலாய் தலைப்பு'),
    ta:t('Tajuk Tamil','Tamil title','தமிழ்த் தலைப்பு'),
    en:t('Tajuk Bahasa Inggeris','English title','ஆங்கிலத் தலைப்பு'),
    notice:t('Pengumuman','Announcements','அறிவிப்புகள்'),
    activity:t('Berita dan Aktiviti','News and activities','செய்திகளும் செயல்பாடுகளும்'),
    page:t('Halaman','Pages','பக்கங்கள்'),
    home:t('Laman utama','Home','முகப்பு'),
    profile:t('Profil','Profiles','சுயவிவரங்கள்'),
    event:t('Acara kalendar','Calendar','நாட்காட்டி'),
    draft:t('Draf','Draft','வரைவு'),
    published:t('Diterbitkan','Published','வெளியிடப்பட்டது'),
    review:t('Dalam semakan','In review','மீளாய்வில்'),
    all:t('Semua','All','அனைத்தும்'),
    'Tambah pengumuman':t('Tambah pengumuman','Add announcement','அறிவிப்பைச் சேர்'),
    'Tulis berita atau aktiviti':t('Tulis berita atau aktiviti','New activity','புதிய செயல்பாடு'),
    'Sunting halaman dan gambar':t('Sunting halaman dan gambar','Edit pages and photos','பக்கங்களையும் படங்களையும் திருத்து'),
    'Cipta kandungan lain':t('Cipta kandungan lain','Advanced creation','மேம்பட்ட உருவாக்கம்'),
  }
  const title=t('Senarai kandungan','Records','பதிவுகள்')
  const search=t('Carian kandungan','Search records','பதிவுகளைத் தேடு')
  function href(changes:{kind?:string;status?:string;page?:number}){
    const params=new URLSearchParams({ui,lang})
    const selected=changes.kind??kind
    const filter=changes.status??status
    if(selected)params.set('kind',selected)
    if(filter!=='all')params.set('status',filter)
    if(keyword)params.set('q',keyword)
    if(changes.page)params.set('page',String(changes.page))
    return '/staff/records?'+params+'#kandungan'
  }
  const path=(url:string)=>editorPath(url,ui,lang)
  const current=href({page:page>1?page:undefined}).split('#')[0]
  useEffect(()=>{remember(current)},[remember,current])
  const filtered=!!(keyword||kind||status!=='all')
  return <div className="staff-workspace staff-dashboard" lang={ui}>
    <StaffHeader title={title} owner={role==='owner'} canCreate={actions.some(item=>item.href.startsWith('/staff/author?new='))}/>
    <div className="dashboard-layout">
      <aside className="dashboard-sidebar">
        <button type="button" className="dashboard-toggle" aria-expanded={expanded}
          aria-controls="records-destinations" onClick={()=>setExpanded(!expanded)}>
          <PortalIcon name="grid"/>{t('Kategori dan alatan','Categories and tools','வகைகளும் கருவிகளும்')}
          <span aria-hidden="true">{expanded?'−':'+'}</span>
        </button>
        <nav id="records-destinations" data-open={expanded} aria-label={title}
          onClick={()=>setExpanded(false)} onKeyDown={e=>{
            if(e.key==='Escape'){
              setExpanded(false)
              e.currentTarget.parentElement?.querySelector('button')?.focus()
            }
          }}>
          <Link href={path('/staff/records')} prefetch={false} aria-current={!kind?'page':undefined}><PortalIcon name="grid"/>{labels.all}</Link>
          {categories.map(({key,icon})=><Link key={key} href={href({kind:key})} prefetch={false} aria-current={kind===key?'page':undefined}>
            <PortalIcon name={icon}/>{labels[key]}</Link>)}
          {role==='owner'&&<>
            <Link href={path('/staff/site-links')} prefetch={false}><PortalIcon name="tree"/>{t('Menu dan perkhidmatan','Menus and services','பட்டிகளும் சேவைகளும்')}</Link>
            <Link href={path('/staff/invitations')} prefetch={false}><PortalIcon name="people"/>{t('Jemput kakitangan','Invite staff','ஊழியர்களை அழை')}</Link>
            <Link href="/admin" prefetch={false}><PortalIcon name="contact"/>{t('Pentadbiran lanjutan','Advanced administration','மேம்பட்ட நிர்வாகம்')}</Link>
          </>}
        </nav>
      </aside>
      <main className="dashboard-main" id="kandungan" tabIndex={-1}>
        <section className="dashboard-content">
          <div className="dashboard-heading">
            <h2>{kind?labels[kind]:t('Kandungan sekolah','School content','பள்ளி உள்ளடக்கம்')}</h2>
            <Form className="dashboard-search" action="/staff/records" prefetch={false} role="search" aria-label={search}>
              {kind&&<input type="hidden" name="kind" value={kind}/>}
              {status!=='all'&&<input type="hidden" name="status" value={status}/>}
              <input type="hidden" name="ui" value={ui}/><input type="hidden" name="lang" value={lang}/>
              <input key={keyword} aria-label={search} name="q" type="search" maxLength={100} placeholder={search} defaultValue={keyword}/>
              <button type="submit" aria-label={search}><PortalIcon name="search" size={18}/></button>
            </Form>
          </div>
          <nav className="dashboard-filters" aria-label={t('Status penerbitan','Publication status','வெளியீட்டு நிலை')}>
            {statuses.map(key=><Link key={key} href={href({status:key})} aria-current={status===key?'page':undefined} prefetch={false}>{labels[key]}</Link>)}
          </nav>
          <nav className="dashboard-filters" aria-label={t('Tindakan kandungan','Content actions','உள்ளடக்கச் செயல்கள்')}>
            {actions.map(action=><Link key={action.href} href={path(action.href)} prefetch={false}>{labels[action.label]}</Link>)}
            {home&&<Link href={'/staff/preview/'+home+'?ui='+ui+'&lang='+lang} prefetch={false}>{t('Pratonton portal','Preview homepage','முகப்பு முன்னோட்டம்')}</Link>}
          </nav>
          {!!records.length?<ul className="staff-records dashboard-records">
            {records.map(doc=>{
              const history=path('/staff/content/'+doc.id)
              const edit=['home','page','notice','activity'].includes(doc.kind)?path('/staff?id='+doc.id):history
              return <li key={doc.id}>
                <strong>{doc.name}
                  {doc.match?<span className="dashboard-match">{labels[doc.match.field]} · <bdi lang={doc.match.field==='name'?undefined:doc.match.field}>{doc.match.text}</bdi></span>
                    :doc.title!==doc.name&&<span lang="ms">{doc.title}</span>}
                </strong>
                <span className="dashboard-kind">{labels[doc.kind]}</span>
                <span className="dashboard-status" data-status={doc.status}>{labels[doc.status]}</span>
                <div className="dashboard-row-actions">
                  <Link href={edit} prefetch={false}>{t('Sunting','Edit','திருத்து')}</Link>
                  {edit!==history&&<Link href={history} prefetch={false}>{t('Semakan dan sejarah','Review and history','மீளாய்வும் வரலாறும்')}</Link>}
                  <Link href={path('/staff/media/'+doc.id)} prefetch={false}>{t('Media','Media','ஊடகம்')}</Link>
                  {doc.preview&&<Link href={'/staff/preview/'+doc.id+'?ui='+ui+'&lang='+lang} prefetch={false}>{t('Pratonton','Preview','முன்னோட்டம்')}</Link>}
                </div>
              </li>
            })}
          </ul>:<p>{t('Tiada rekod ditemui.','No matching records.','பதிவுகள் இல்லை.')}</p>}
          <nav className="dashboard-pagination" aria-label={t('Halaman rekod','Record pages','பதிவுப் பக்கங்கள்')}>
            {filtered&&<Link href={path('/staff/records')} prefetch={false}>{t('Kosongkan tapisan','Clear filters','வடிகட்டிகளை நீக்கு')}</Link>}
            {page>1&&<Link href={href({page:Math.min(page-1,Math.max(totalPages,1))})} prefetch={false}>{t('Sebelumnya','Previous','முந்தையது')}</Link>}
            {page<totalPages&&<Link href={href({page:page+1})} prefetch={false}>{t('Seterusnya','Next','அடுத்தது')}</Link>}
          </nav>
        </section>
      </main>
    </div>
  </div>
}
