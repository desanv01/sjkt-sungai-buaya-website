import { useContext, useEffect, useRef, useState } from 'react'
import { staffFetch } from '@/lib/staff/session'
import { shelfView, type AttachmentReview } from '@/domain/media-shelf'
import { words } from '@/domain/family'
import type { LibraryItem } from '@/domain/family-media'
import type { DeskProps } from './Desk'
import { MediaContext, mediaText, uses } from './MediaPicker'
import { ArchiveSearch } from './ArchiveSearch'
import { useLibrary, useLibraryScroll } from './LibrarySession'
import { Icon, Modal, Thumbnail, Tool } from './StudioControls'
import { PermissionNotice } from './PermissionNotice'
import styles from './MediaShelf.module.css'

export function MediaShelf({board,ui,lang,owner,select,add,canAdd}:Pick<DeskProps,'board'|'ui'|'lang'|'owner'|'select'> & {
  add:(items:{src:string;name:string}[],pdf?:boolean)=>void;canAdd:boolean
}) {
  const l=mediaText(ui)
  const {upload,pending,remember}=useContext(MediaContext)!
  const filters={
    recent:l('Terkini','Recent','சமீபத்தியவை'),photos:l('Semua foto','All photos','அனைத்துப் படங்கள்'),
    banners:l('Sepanduk','Banners','பதாகைகள்'),pdf:l('Dokumen','Documents','ஆவணங்கள்'),
    free:l('Tidak digunakan dalam draf ini','Unused in this draft','இந்த வரைவில் பயன்படுத்தாதவை'),archive:l('Arkib sekolah','School archive','பள்ளிக் காப்பகம்')}
  const {state,update}=useLibrary()
  const {tab,term,src,checked,scroll}=state
  const [items,load]=useState<LibraryItem[]>()
  const [failed,flag]=useState(false)
  const [attempt,retry]=useState(0)
  const [review,setReview]=useState<AttachmentReview>()
  const root=useRef<HTMLDivElement>(null)
  useLibraryScroll(!!items && (tab!=='archive' || !canAdd),scroll,root)
  useEffect(()=>{
    const controller=new AbortController()
    staffFetch('/staff/family/upload',{cache:'no-store',signal:controller.signal}).then(async r=>{
      if(!r.ok)throw Error()
      const data=await r.json()
      if(!controller.signal.aborted){remember(data.items);load(data.items)}
    }).catch(()=>{if(!controller.signal.aborted)flag(true)})
    return ()=>controller.abort()
  },[attempt,remember])
  const rows=(items??[]).map(item=>({...item,uses:uses(board,item.src)}))
  const {results,selected,single,batch,hidden}=shelfView(rows,tab,term,src,checked)
  const linked=selected?board.stories.filter(s=>[s.pdf,s.document?.poster,s.video?.poster,...s.photos.map(p=>p.src)].includes(selected.src)):[]
  const trayLabel=l('Foto dipilih','Selected photos','தேர்ந்தெடுத்த படங்கள்')
  const remove=(src:string)=>update({checked:checked.filter(id=>id!==src)})
  const files=(choice:AttachmentReview,editable=false)=><ul className={styles.files}
    ref={node=>{if(node && editable)node.scrollTop=scroll.get('tray')??0}}
    onScroll={event=>{if(editable)scroll.set('tray',event.currentTarget.scrollTop)}}>
    {choice.items.map(item=><li key={item.src}>
      <span className={`fs-thumb ${styles.thumb}`}>{choice.pdf?<Icon name="file"/>:<Thumbnail src={item.src}/>}</span>
      <span><strong>{item.name}</strong>
        <small>{choice.pdf?'PDF':l('Foto','Photo','படம்')} · {Math.ceil(item.bytes/1024)} KB</small>
        {!choice.pdf&&pending.has(item.src)&&<small className={styles.pending}>{l('Izin diperlukan','Permission pending','அனுமதி தேவை')}</small>}
      </span>
      {editable&&<Tool icon="close" label={l('Keluarkan','Remove','நீக்கு')+' · '+item.name} onClick={()=>remove(item.src)}/>}
    </li>)}
  </ul>
  return <div className="fm-shelf" ref={root} onKeyDown={event=>{
    // Let the native dialog handle Escape without also closing the editor panel.
    if(review && event.key==='Escape')event.stopPropagation()
  }}>
    <div className="fm-filters">{(Object.keys(filters) as (keyof typeof filters)[]).map(k=>
      <button key={k} aria-pressed={tab===k} onClick={()=>{
        scroll.delete('results')
        update({tab:k,term:'',src:''})
      }}>{filters[k]}</button>)}</div>
    {canAdd&&batch.items.length>0&&<section className={styles.tray} aria-label={trayLabel}>
      <div className={styles.actions}>
        <div role="status"><strong>{trayLabel} · {batch.items.length}/30</strong><br/>
          <small>{l('Di luar hasil carian','Hidden by filters','வடிகட்டியில் மறைந்தவை')} · {hidden}</small></div>
        <button className="fs-action" onClick={()=>{scroll.delete('tray');update({checked:[]})}}>{l('Kosongkan semua','Clear all','அனைத்தையும் அகற்று')}</button>
      </div>
      {files(batch,true)}
      <button className="fs-action fs-blue" onClick={()=>setReview(batch)}>
        {l('Cipta dengan foto dipilih','Create with selected photos','தேர்ந்தெடுத்த படங்களுடன் உருவாக்கு')} · {batch.items.length}
      </button>
    </section>}
    {canAdd&&review&&<Modal title={l('Semak lampiran','Review attachments','இணைப்புகளைச் சரிபார்')} close={()=>setReview(undefined)}>
      <p>{l('Hanya fail ini akan dilampirkan pada draf baharu.','Only the files listed here will be attached to the new draft.','இங்கு உள்ள கோப்புகள் மட்டுமே புதிய வரைவில் சேர்க்கப்படும்.')}</p>
      {files(review)}
      <div className={styles.actions}>
        <button className="fs-action" onClick={()=>setReview(undefined)}>{l('Batal','Cancel','ரத்து செய்')}</button>
        <button className="fs-action fs-blue" onClick={()=>{setReview(undefined);add(review.items,review.pdf)}}>
          {l('Cipta draf','Create draft','வரைவை உருவாக்கு')} · {review.items.length}
        </button>
      </div>
    </Modal>}
    {tab==='archive' ? canAdd?<ArchiveSearch tr={l} library={{archive:state.archive,scroll,root,loaded:!!items,update:archive=>update({archive})}} copy={item=>upload({
      files:[{archive:item.src,name:item.sources[0].page}],picked:[],pdf:false,apply:add},1)}/>:<small>{l('Gunakan editor siaran.','Use an assigned post to reuse photos.','ஒதுக்கப்பட்ட பதிவைப் பயன்படுத்தவும்.')}</small>
    :tab==='banners'?<div className="fs-album-grid">{board.slides.map((slide,i)=>
      <button key={slide.id} disabled={!owner} onClick={()=>select({kind:'slide',id:slide.id})}>
        <span className="fs-album-cover"><Thumbnail src={slide.src}/></span>
        <strong>{i+1} · {words(slide.alt,lang)||filters.banners}</strong></button>)}</div>
    :<>
    <label>{l('Nama fail, tarikh atau kapsyen','File name, date or caption','கோப்புப்பெயர், தேதி அல்லது தலைப்பு')}
    <input type="search" value={term} onChange={e=>{scroll.delete('results');update({term:e.target.value,src:''})}}/></label>
    {tab==='free'&&<small>{l('Fail ini mungkin digunakan pada halaman lain atau dalam versi terdahulu.',
      'These files may still be used on other pages or in earlier versions.',
      'இந்தக் கோப்புகள் பிற பக்கங்களிலோ முந்தைய பதிப்புகளிலோ இருக்கலாம்.')}</small>}
    {failed?<button onClick={()=>{flag(false);retry(n=>n+1)}}>{l('Cuba lagi','Retry','மீண்டும் முயலவும்')}</button>
    :!items?<small role="status">{l('Memuatkan…','Loading…','ஏற்றுகிறது…')}</small>
    :!selected?<small role="status">{l('Tiada padanan','No matches','பொருத்தங்கள் இல்லை')}</small>
    :<div className="fm-split">
      <div className="fm-results" aria-label={filters[tab]} ref={node=>{if(node)node.scrollTop=scroll.get('results')??0}}
        onScroll={event=>{scroll.set('results',event.currentTarget.scrollTop)}}>
        {results.map(item=><button key={item.src} aria-pressed={item.src===selected.src} onClick={()=>update({src:item.src})}>
          <span className="fs-thumb">{item.pdf?<Icon name="file"/>:<Thumbnail src={item.src}/>}</span>
          <span>{item.name}<small>{item.created.slice(0,10)} {checked.includes(item.src)?'✓':''}</small></span></button>)}
      </div>
      <div className="fm-info" aria-live="polite">
        {selected.pdf?<a href={selected.src} target="_blank" rel="noreferrer">{l('Lihat PDF','Open PDF','PDF திற')} ↗</a>:
          <div className="fs-picture"><Thumbnail src={selected.src}/></div>}
        <strong>{selected.name}</strong>
        <small>{selected.width>0&&selected.width+' × '+selected.height+' · '}{Math.ceil(selected.bytes/1024)} KB · {selected.created.slice(0,10)}</small>
        <small>{l('Penggunaan dalam draf ini','Uses in this draft','இந்த வரைவில் பயன்பாடு')} · {selected.uses.length}</small>
        {pending.has(selected.src)&&<PermissionNotice key={selected.src} item={selected}/>}
        {linked.map(s=><button className="fs-action" key={s.id} onClick={()=>select({kind:'story',id:s.id})}><Icon name="edit"/>{words(s.title,lang)||s.date}</button>)}
        {owner&&board.slides.filter(s=>s.src===selected.src||s.mobile===selected.src).map(s=>
          <button key={s.id} className="fs-action" onClick={()=>select({kind:'slide',id:s.id})}>{filters.banners} · {words(s.alt,lang)}</button>)}
        {canAdd&&!selected.pdf&&<label className="fm-check"><input type="checkbox" checked={checked.includes(selected.src)}
          disabled={checked.length>=30&&!checked.includes(selected.src)}
          onChange={e=>e.target.checked?update({checked:[...checked,selected.src]}):remove(selected.src)}/>
          {l('Pilih untuk album','Select for album','ஆல்பத்திற்குத் தேர்வு')}</label>}
        {canAdd&&single&&<button className="fs-action fs-blue" onClick={()=>setReview(single)}>
          {selected.pdf?l('Cipta daripada PDF ini','Create from this PDF','இந்த PDF மூலம் உருவாக்கு'):
            l('Cipta daripada foto ini','Create from this photo','இந்தப் படத்துடன் உருவாக்கு')}</button>}
      </div>
    </div>}
    </>}
  </div>
}
