import { useEffect, useState, type RefObject } from 'react'
import { archiveMatches } from '@/domain/archive-search'
import type { ArchiveChoice, ArchiveSource } from '@/domain/family-archive'
import type { LibraryState } from '@/domain/media-shelf'
import { useLibraryScroll } from './LibrarySession'
import { staffFetch } from '@/lib/staff/session'
import { Thumbnail } from './StudioControls'
import styles from './ArchiveSearch.module.css'

export function ArchiveSearch({tr, copy, library}:{
  tr:(ms:string,en:string,ta:string)=>string; copy:(item:ArchiveChoice)=>void
  library?: Pick<LibraryState,'archive'|'scroll'> & {
    root:RefObject<HTMLDivElement|null>; loaded:boolean; update:(archive:LibraryState['archive'])=>void
  }
}) {
  const [entries, load] = useState<ArchiveChoice[]>()
  const [local,setLocal]=useState({query:'',src:'',limit:12})
  const {query,src,limit}=library?.archive??local
  const update=library?.update??setLocal
  const selection=src?entries?.find(item=>item.src===src):undefined
  useLibraryScroll(!!entries && !!library?.loaded,library?.scroll,library?.root)
  const [allowed, confirm] = useState(false)
  const [error, fail] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(()=>{
    const request = new AbortController()
    staffFetch('/staff/family/upload?source=archive',{signal:request.signal,cache:'no-store'}).then(async response=>{
      if (!response.ok) throw Error()
      const {items} = await response.json()
      if (!request.signal.aborted) load(items)
    }).catch(()=>{ if (!request.signal.aborted) fail(true) })
    return ()=>request.abort()
  },[attempt])
  const matches = entries && archiveMatches(entries,query)
  const sourceLabel = (source:ArchiveSource, index:number) => <span key={index} className={styles.source}>
    <strong>{source.album || source.page}</strong>
    <small>{source.album && source.page + ' · '}{source.path} · {source.date || tr('Tanpa tarikh','Undated','தேதியில்லை')}</small>
    {source.caption && <small>{source.caption}</small>}
  </span>
  if (error) return <button className="fs-action" onClick={()=>{fail(false);retry(n=>n+1)}}>
    {tr('Cuba lagi','Retry','மீண்டும் முயலவும்')}</button>
  if (selection) return <div className="fm-group">
    <button className="fs-action" onClick={()=>update({query,limit,src:''})}>{tr('Kembali','Back to results','முடிவுகளுக்குத் திரும்பு')}</button>
    <div className="fs-picture"><Thumbnail src={selection.src}/></div>
    {selection.sources.map(sourceLabel)}
    <small>{selection.width} × {selection.height} px · {tr('Salinan kekal jika halaman asal ditarik balik.',
      'This copy stays if the source page is withdrawn.','மூலப் பக்கம் நீக்கப்பட்டாலும் இந்த நகல் இருக்கும்.')}</small>
    <label className="fm-check"><input type="checkbox" checked={allowed} onChange={event=>confirm(event.target.checked)}/>
      {tr('Izin guna semula disahkan','Permission to reuse confirmed','மீண்டும் பயன்படுத்த அனுமதி பெறப்பட்டது')}</label>
    <button className="fs-action" disabled={!allowed} onClick={()=>copy(selection)}>
      {tr('Salin ke draf','Copy to draft','வரைவுக்கு நகலெடு')}</button>
  </div>
  return <>
    <label>{tr('Cari halaman atau kapsyen','Search pages or captions','பக்கம் அல்லது படவிளக்கம் தேடு')}
      <input type="search" value={query} onChange={e=>{
        library?.scroll.delete('archive')
        update({query:e.target.value,src:'',limit:12})
      }}/></label>
    <small role="status">{matches ? matches.length + ' · ' + tr('Foto diterbitkan','Published images','வெளியிட்ட படங்கள்') : '…'}</small>
    <div className="fm-matches" ref={node=>{if(node&&library)node.scrollTop=library.scroll.get('archive')??0}}
      onScroll={event=>{library?.scroll.set('archive',event.currentTarget.scrollTop)}}>
      {matches?.slice(0,limit).map(({item,sources})=>
      <button className="fs-list-item" key={item.src} onClick={()=>{confirm(false);update({query,limit,src:item.src})}}>
        <span className="fs-thumb"><Thumbnail src={item.thumb}/></span>
        <span>{sources.map(sourceLabel)}</span>
        <span aria-hidden>›</span>
      </button>
    )}</div>
    {matches && matches.length>limit && <button className="fs-action" onClick={()=>update({query,src:'',limit:limit+12})}>
      {tr('Lagi','More results','மேலும் முடிவுகள்')}</button>}
  </>
}
