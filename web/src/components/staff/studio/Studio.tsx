'use client'

import { useEffect, useRef, useState } from 'react'
import { studioCommand } from '@/app/(staff)/staff/studio-actions'
import { GalleryEditor } from '../author/GalleryEditor'
import { bindCanvas, paintCanvas } from './canvas'
import { Icon, Tool } from './Tools'
import type { Photo } from '../author/AuthorTypes'
import { photoTarget } from './model'
import type { CanvasDraft, Lang, Point, StudioProps } from './model'

type Panel = 'Sisip' | 'Halaman' | 'Tema' | 'Sunting' | 'Tetapan' | 'Sejarah' | 'Baharu' | 'Arkib' | 'Akaun'
const panels = ['Sisip','Halaman','Tema'] as const
const palettes = [['johor','Johor Blue','#0a3885','#cc243b'],['navy','Navy & Teal','#082543','#008577'],['green','Green & Gold','#14553a','#daaa35']]
const today = () => new Date(Date.now()+28800000).toISOString().slice(0,10)
const shapes = ['Gambar dan teks','Dua lajur','Tiga gambar','Tiga lajur','Dua bahagian','Empat lajur']
const group = { title:'Tajuk halaman', section:'Bahagian', notice:'Pengumuman', archive:'Arkib' }
const currentLocation = (id:number) => '/staff?id='+id
const clone = <T,>(value:T) => structuredClone(value)

export function Studio({ initial, pages, role, canCreate, label, history, canSchedule, family }: StudioProps) {
  const [moves,setMoves] = useState([0,0])
  const [revision,setRevision] = useState(initial.revision)
  const [draft, render] = useState(initial)
  const live = useRef(initial), saved = useRef(initial)
  const undo = useRef<CanvasDraft[]>([]), redo = useRef<CanvasDraft[]>([])
  const frame = useRef<HTMLIFrameElement>(null)
  const [lang,setLang] = useState<Lang>('ms')
  const [panel,setPanel] = useState<Panel>('Sisip')
  const [selection,setSelection] = useState<Point>()
  const [mode,setMode] = useState<'edit'|'preview'|'review'>('edit')
  const [reviewed, setReviewed] = useState<number>()
  const [showCurrent,setShowCurrent] = useState(false)
  const [width,setWidth] = useState(0)
  const [theme,setTheme] = useState('')
  const [filter,setFilter] = useState('')
  const [expanded,setExpanded] = useState(true)
  const [busy,setBusy] = useState(false)
  const [unplaced, setUnplaced] = useState<Photo[]>([])
  const uploadActive = useRef(false)
  const [uploading,setUploading] = useState(false)
  const [message,setMessage] = useState('')
  const [error,setError] = useState('')
  const [pending,setPending] = useState(false)
  const [stamp,setStamp] = useState(0)
  const [newKind,setNewKind] = useState('notice')
  const [drawer,setDrawer] = useState(false)
  const [confirm,setConfirm] = useState<{action:string;version?:number}>()
  const sending = useRef(false), dirty = useRef(false), structure = useRef(false)
  const scroll = useRef(0)
  const admin = role === 'owner', release = role !== 'contributor'
  const editable = ['home','notice','activity','page'].includes(initial.kind)
  const editing = mode === 'edit'
  const frameSrc = '/staff/preview/'+draft.id+'/frame?lang='+lang+'&v='+stamp+(mode==='review'?'&revision='+revision:'')
  const path = draft.publicPath && draft.publicPath + '?lang=' + lang
  const selectPanel = (p:Panel) => {setPanel(p); setDrawer(true)}
  function choose(point:Point, open=false) {
    setSelection(point); setPanel('Sunting')
    if(open) setDrawer(true)
  }
  function mark(next:CanvasDraft, layout=false) {
    setMoves([undo.current.length,redo.current.length])
    structure.current ||= layout
    live.current = next
    dirty.current = true
    setPending(true); setMessage(''); render(next)
  }
  function update(fn:(d:CanvasDraft)=>void, layout=false, typing=false) {
    if (!editable) return
    const previous = live.current
    const next = clone(previous)
    fn(next)
    if (!typing || !dirty.current || !undo.current.length) undo.current = [...undo.current.slice(-39),previous]
    redo.current = []
    mark(next,layout)
  }
  function attach(key: string, photo: Photo) {
    const target = photoTarget(live.current.sections, key, photo)
    if (target === 'removed' || target === 'full') {
      setUnplaced(rows=>rows.some(row=>row.id===photo.id) ? rows : [...rows,photo])
      setMessage('Gambar belum diletakkan. Pilih bahagian dan buka panel Akaun.')
      return
    }
    if (target !== 'duplicate') update(d=>{d.sections.find(row=>row.key===key)!.photos.push(photo)},true)
    setUnplaced(rows=>rows.filter(row=>row.id!==photo.id))
  }
  function travel(back:boolean) {
    const source = back ? undo : redo
    const item = source.current.pop()
    if(!item) return
    ;(back?redo:undo).current.push(live.current)
    mark(clone(item),true); setSelection(undefined); setPanel('Sisip')
  }
  function editText(p:Point,value:string,language:Lang) {
    update(d => {
      if(p.type==='title') d.title[language]=value
      if(p.type==='archive' && d.archive[p.index]) d.archive[p.index].value=value
      if(p.type==='section' && d.sections[p.index]) d.sections[p.index].text[language]=value
      if(p.type==='notice' && d.notices[p.index]) d.notices[p.index].title[language]=value
    },p.type==='section' && ['list','fold'].includes(live.current.sections[p.index]?.layout ?? ''),true)
  }
  const refresh = () => {
    scroll.current = frame.current?.contentWindow?.scrollY ?? 0
    setStamp(n=>n+1)
  }
  async function save() {
    if(sending.current || uploadActive.current) return false
    if(!dirty.current) return true
    const data = live.current
    const prior = saved.current
    sending.current = true; setBusy(true); setError('')
    try {
      const result = await studioCommand(data.id,'save',{
        name:data.name, date:data.date, expectedRevision:prior.revision, title:data.title,
        sections:data.sections.map(row=>({layout:row.layout,destination:row.destination,id:prior.sections.find(s=>s.key===row.key)?.id,text:row.text,photos:row.photos.map(x=>x.id)})),
        notices:JSON.stringify(prior.notices)===JSON.stringify(data.notices)?undefined:data.notices,
        archiveEdits:data.archive.some((r,i)=>prior.archive[i]?.value!==r.value)?data.archive.map(x=>x.value):undefined,
      })
      if(!('revision' in result) || !result.revision) { setError(('error' in result && result.error) || 'Simpanan gagal.');return false }
      setRevision(result.revision)
      saved.current={...data,revision:result.revision, sections:data.sections.map((row,i)=>({...row,id:result.ids?.[i] ?? undefined}))}
      if (live.current===data) {
        dirty.current=false; setPending(false)
        if(structure.current){structure.current=false;refresh()}
      }
      return live.current===data
    } catch { setError('Sambungan terganggu. Perubahan belum disimpan.'); return false }
    finally { sending.current=false;setBusy(false) }
  }
  useEffect(()=>{
    if(!pending || busy || error || uploading) return
    const timer=setTimeout(()=>void save(),1100)
    return ()=>clearTimeout(timer)
  })
  useEffect(()=>{
    function warn(e:BeforeUnloadEvent){if(dirty.current || sending.current || uploading || unplaced.length){e.preventDefault();e.returnValue=true}}
    function keys(e:KeyboardEvent){
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();void save()}
      if(e.key==='Escape'){setDrawer(false);setConfirm(undefined);setMode('edit')}
    }
    window.addEventListener('beforeunload',warn);window.addEventListener('keydown',keys)
    return ()=>{window.removeEventListener('beforeunload',warn);window.removeEventListener('keydown',keys)}
  })
  async function go(url:string){if(await save()) window.location.assign(url)}
  async function changeMode(next:typeof mode){
    if(!await save())return
    scroll.current=frame.current?.contentWindow?.scrollY??0
    setReviewed(undefined);setShowCurrent(false);setMode(next);setDrawer(false);setWidth(0)
  }
  async function run(action:string, version?:number, data?:unknown) {
    if (action === 'publish' || action === 'request-review') {
      if (mode !== 'review' || reviewed !== saved.current.revision || dirty.current || sending.current) {
        setConfirm(undefined);setError('Semak versi tersimpan sebelum meneruskan.');return
      }
    } else if(!await save())return
    sending.current = true
    setBusy(true);setError('');setConfirm(undefined)
    try{
      const result=await studioCommand(initial.id,action,data??{expectedRevision:saved.current.revision,restoreVersion:version})
      if('error' in result){setError(result.error || 'Tindakan gagal.');return}
      window.location.assign(currentLocation(result.created??initial.id))
    }catch{setError('Sambungan terganggu. Semak versi tersimpan.')}
    finally{sending.current=false;setBusy(false)}
  }
  function applyTheme(doc:Document) {
    const root = doc.querySelector<HTMLElement>('.school-ui')
    if(root && theme) root.dataset.theme = theme
  }
  useEffect(()=>{
    const doc=frame.current?.contentDocument
    if(!doc)return
    if(!doc.querySelector('[data-preview-ready]'))return
    applyTheme(doc)
    if(editing)paintCanvas(doc,draft,lang,selection)
  })
  function loaded() {
    const doc=frame.current?.contentDocument
    const ready = doc?.querySelector<HTMLElement>('[data-preview-ready]')
    if(mode==='review') {
      setReviewed(ready?.dataset.revision===String(revision)?revision:undefined)
    }
    if(!doc || !ready || doc.querySelector('[data-studio]'))return
    applyTheme(doc)
    frame.current?.contentWindow?.scrollTo(0,scroll.current)
    if(!editing || !editable)return
    bindCanvas(doc,live.current,lang,p=>choose(p),(p,v)=>editText(p,v,lang),url=>{
      const target=pages.find(p=>p.path===url)
      if(target)void go(currentLocation(target.id))
      else {
        setSelection(undefined);selectPanel('Halaman')
        setMessage('Pautan ini tidak boleh disunting melalui akaun anda. Gunakan Pratonton untuk membukanya.')
      }
    })
    paintCanvas(doc,live.current,lang,selection)
    doc.addEventListener('keydown',e=>{
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'){e.preventDefault();void save()}
    })
  }
  useEffect(()=>{
    function ready(event:MessageEvent) {
      if(event.origin===location.origin && event.source===frame.current?.contentWindow && event.data==='school-preview-ready') loaded()
    }
    window.addEventListener('message',ready)
    return ()=>window.removeEventListener('message',ready)
  })
  function insert(type:'section'|'notice', layout='plain') {
    const index=type==='section'?live.current.sections.length:0
    update(d=>{
      if(type==='notice') d.notices.unshift({ title:{ms:'Pengumuman baharu',ta:''},date:today(),year:Number(today().slice(0,4)),href:'' })
      else d.sections.push({key:crypto.randomUUID(),layout,destination:'',text:{ms:layout==='divider'?'Pemisah':'Teks baharu',ta:''},photos:[]})
    },true)
    choose({type,index},true)
  }
  function arrange(operation:string) {
    if(!selection)return
    const {type,index}=selection
    if(type!=='section' && type!=='notice')return
    const next=operation==='up'?index-1:index+1
    update(d=>{
      function move<T>(rows:T[]){
        if(operation==='delete')rows.splice(index,1)
        else if(operation==='copy')rows.splice(index+1,0,{...clone(rows[index]),key:crypto.randomUUID(),id:undefined})
        else rows.splice(next,0,rows.splice(index,1)[0])
      }
      if(type==='section')move(d.sections)
      else move(d.notices)
    },true)
    if(operation==='delete'){setSelection(undefined);setPanel('Sisip')}else choose({type,index:next})
  }
  const i=selection?.index??0
  const field=selection?.type
  const section=field==='section'?draft.sections[i]:undefined
  const notice=field==='notice'?draft.notices[i]:undefined
  const item=field==='title'?draft.title:notice?.title??section?.text
  const create=(kind:string)=>{setNewKind(kind);selectPanel('Baharu')}
  const status = busy?'Menyimpan…':error?'Gagal disimpan':pending?'Belum disimpan':draft===initial?initial.state:'Draf disimpan'
  const home = draft.kind==='home'
  const actionLabel=release?'Terbitkan':'Minta semakan'
  const controlsDisabled=busy||uploading||(mode==='review'&&reviewed!==revision)
  const sideTitle=panels.some(p=>p===panel)?null:panel
  const publicPage= path ? <iframe title="Versi semasa" src={path} /> :
    <p className="st-info">{history.some(h=>h.published) ? 'Penerbitan telah ditarik balik. Lihat sejarah versi.' : 'Belum ada versi awam.'}</p>
  return <main className={'studio st-'+mode}>
    <header className="st-bar">
      {editing?<><button className="st-brand" title="Buka senarai halaman" onClick={()=>selectPanel('Halaman')}><Icon name="school" size={26}/></button>
      {family && <button className="st-family" onClick={()=>void go('/staff/family')}>Editor utama</button>}
      <div className="st-name"><strong>{home?'SJK(T) Sungai Buaya':draft.name}</strong><span>{home?'Utama':draft.path} · {label}</span></div>
      <button className="st-state" onClick={()=>pending?void save():selectPanel('Sejarah')} aria-live="polite"><Icon name={pending?'history':'check'} size={17}/>{status}</button>
      <div className="st-cluster">
        <Tool icon="undo" label="Buat asal" disabled={!moves[0]} onClick={()=>travel(true)}/>
        <Tool icon="redo" label="Buat semula" disabled={!moves[1]} onClick={()=>travel(false)}/>
      </div>
      <Tool icon="preview" label="Pratonton" disabled={controlsDisabled} onClick={()=>void changeMode('preview')}/>
      <div className="st-cluster">
        <Tool icon="link" label="Salin pautan semakan peribadi" onClick={()=>void navigator.clipboard.writeText(location.origin+'/staff/preview/'+draft.id).then(()=>setMessage('Pautan semakan disalin. Akses guru diperlukan.')).catch(()=>setMessage('Pautan tidak dapat disalin.'))}/>
        {admin&&<Tool icon="people" label="Akses guru" onClick={()=>void go('/staff/invitations')}/>}
        <Tool icon="settings" label="Tetapan" onClick={()=>selectPanel('Tetapan')}/>
      </div>
      <Tool icon="more" label="Pilihan lain" onClick={()=>selectPanel('Akaun')}/>
      <button className="st-primary" disabled={controlsDisabled} onClick={()=>void changeMode('review')}>{actionLabel}</button>
      <button className="st-avatar" aria-label="Akaun" onClick={()=>selectPanel('Akaun')}>{label.charAt(0)}</button></>
      :<><button className="st-back" onClick={()=>void changeMode('edit')}><Icon name="back"/>Sunting</button>
        <strong>{mode==='preview'?'Pratonton':'Semak perubahan'}</strong>
        <span className="st-spacer"/>
        {mode==='review'&&<button className="st-primary" disabled={controlsDisabled} onClick={()=>setConfirm({action:release?'publish':'request-review'})}>{actionLabel}</button>}
      </>}
    </header>
    {(error||message)&&<div className={'st-alert '+(error?'danger':'')} role="alert">{error||message}
      {error && <><button onClick={()=>void save()}>Cuba lagi</button><a href={currentLocation(initial.id)} target="_blank" rel="noreferrer">Buka versi tersimpan</a></>}
      <Tool icon="close" label="Tutup" onClick={()=>{setMessage('');if(!pending)setError('')}}/></div>}
    <div className={'st-stage'+(showCurrent?' st-current':'')}>
      {mode==='review'&&<div className="st-review-tabs">
        <button aria-pressed={!showCurrent} onClick={()=>setShowCurrent(false)}>Draf</button>
        <button aria-pressed={showCurrent} onClick={()=>setShowCurrent(true)}>Versi semasa</button>
      </div>}
      <div className="st-artboard">
        {editing&&<div className="st-ruler"/>}
        {mode==='review'&&<b>Draf #{revision} · {draft.name}</b>}
        <iframe key={mode+lang} ref={frame} title="Laman sekolah" src={frameSrc} onLoad={loaded}
          style={width?{width}:undefined}/>
      </div>
      {mode==='review'&&<div className="st-artboard"><b>Versi semasa {draft.publicPath}</b>{publicPage}</div>}
      {mode==='preview'&&<div className="st-devices">
        {([['phone',390,'Telefon'],['tablet',768,'Tablet'],['desktop',0,'Desktop']] as const).map(([icon,w,label])=>
          <Tool key={icon} icon={icon} label={label} active={width===w} onClick={()=>setWidth(w)}/>)}
        <Tool icon="close" label="Tutup pratonton" onClick={()=>void changeMode('edit')}/></div>}
    </div>
    {editing&&<>
      <button className="st-drawer-btn" onClick={()=>setDrawer(!drawer)}><Icon name={drawer?'close':'menu'}/>{panel}</button>
      <aside className={'st-panel '+(drawer?'open':'')}>
        <nav>{panels.map(p=><button key={p} aria-pressed={panel===p} onClick={()=>{setPanel(p);setSelection(undefined)}}>{p}</button>)}</nav>
        <div className="st-scroll">
        {sideTitle&&<div className="st-side-title"><Tool icon="back" label="Kembali" onClick={()=>setPanel('Sisip')}/>{sideTitle}</div>}
        {panel==='Sisip'&&<>
          {editable?<><div className="st-grid">
          <button onClick={()=>insert('section')}><Icon name="text" size={26}/>Kotak teks</button>
          <button onClick={()=>{if(draft.sections.length)choose({type:'section',index:draft.sections.length-1},true);else insert('section')}}><Icon name="photo" size={26}/>Gambar</button>
          <button onClick={()=>selectPanel('Arkib')}><Icon name="embed" size={26}/>Kandungan</button>
          <button onClick={()=>void go('/staff/media/'+draft.id)}><Icon name="folder" size={26}/>Fail</button>
          </div>
          <button className="st-heading" onClick={()=>setExpanded(!expanded)} aria-expanded={expanded}>Blok kandungan<Icon name={expanded?'up':'down'} size={16}/></button>
          {expanded&&<div className="st-layouts">{shapes.map((shape,n)=>
            <button key={shape} aria-label={shape} title={shape} onClick={()=>insert('section',['feature','pair','photos','columns','sides','four'][n])}>
              {Array.from({length:[1,2,3,3,2,4][n]},(_,j)=><span key={j}><Icon name="photo" size={n===0?22:14}/>{n!==2&&<i/>}</span>)}
            </button>)}</div>}
          </>:<p className="st-info">Gunakan butiran rekod untuk menyunting maklumat khusus.</p>}
          <div className="st-list">
            {home&&<button onClick={()=>insert('notice')}><Icon name="bell"/>Pengumuman baharu</button>}
            {canCreate&&<button onClick={()=>create('activity')}><Icon name="book"/>Aktiviti baharu</button>}
            {editable&&<button onClick={()=>insert('section')}><Icon name="photo"/>Galeri gambar</button>}
            <button onClick={()=>selectPanel('Arkib')}><Icon name="file"/>Kandungan halaman</button>
            <button onClick={()=>selectPanel('Sejarah')}><Icon name="history"/>Sejarah versi</button>
            <button onClick={()=>selectPanel('Tetapan')}><Icon name="settings"/>Tetapan halaman</button>
          </div>
        </>}
        {panel==='Halaman'&&<div className="st-list st-pages">
          <input type="search" placeholder="Cari halaman" aria-label="Cari halaman" value={filter} onChange={e=>setFilter(e.target.value)}/>
          {canCreate&&<button onClick={()=>create('page')}><Icon name="add"/>Cipta kandungan</button>}
          {[...pages].sort((a,b)=>a.path.localeCompare(b.path)).filter(x=>(x.name+x.path).toLowerCase().includes(filter.toLowerCase())).map(p=>
          <button key={p.id} aria-current={p.id===draft.id?'page':undefined} style={{paddingLeft:p.parent?30:14}} onClick={()=>void go(p.path?currentLocation(p.id):'/staff/content/'+p.id)}>
            <Icon name={p.kind==='home'?'home':'file'} size={18}/><span>{p.kind==='home'?'Utama':p.name}<small>{p.state}</small></span></button>)}
        </div>}
        {panel==='Tema'&&<div className="st-themes">{palettes.map(([key,name,base,accent])=>
          <button key={key} onClick={()=>setTheme(key)} aria-pressed={theme===key}>
            <span style={{background:base,borderBottomColor:accent}}><Icon name="school" size={29}/>SJK(T) Sungai Buaya</span>
            <strong>{name}</strong>{theme===key&&<Icon name="check" size={16}/>}</button>)}
          <p>Pratonton sahaja. Pilihan warna pelawat dikekalkan.</p></div>}
        {panel==='Arkib'&&<div className="st-list">
          {editable&&<button onClick={()=>choose({type:'title',index:0})}><Icon name="text"/>Tajuk halaman</button>}
          {draft.notices.map((n,index)=><button key={index} onClick={()=>choose({type:'notice',index})}><Icon name="bell"/>{n.title.ms}</button>)}
          {draft.sections.map((n,index)=><button key={index} onClick={()=>choose({type:'section',index})}><Icon name="book"/>{n.text.ms.slice(0,58)}</button>)}
          {draft.archive.map((n,index)=><button key={index} onClick={()=>choose({type:'archive',index})}><Icon name="file"/><span>{n.label}<small>{n.value.slice(0,55)}</small></span></button>)}
        </div>}
        {panel==='Sunting'&&selection&&<div className="st-form">
          <strong>{group[selection.type]} {field!=='title'&&i+1}</strong>
          {(notice||section)&&<div className="st-row">
            <Tool icon="up" label="Naikkan" disabled={i===0} onClick={()=>arrange('up')}/>
            <Tool icon="down" label="Turunkan" disabled={i+1===(notice?draft.notices.length:draft.sections.length)} onClick={()=>arrange('down')}/>
            <Tool icon="copy" label="Duplikasi" onClick={()=>arrange('copy')}/>
            <Tool icon="trash" label="Buang" onClick={()=>arrange('delete')}/></div>}
          {item&&<>
            <label>Bahasa Melayu<textarea rows={4} lang="ms" value={item.ms} onChange={e=>editText(selection,e.target.value,'ms')}/></label>
            <label>தமிழ்<textarea rows={4} lang="ta" value={item.ta} onChange={e=>editText(selection,e.target.value,'ta')}/></label>
          </>}
          {field==='archive'&&draft.archive[i]&&<label>{draft.archive[i].label}<textarea rows={9} value={draft.archive[i].value} onChange={e=>editText(selection,e.target.value,lang)}/></label>}
          {notice&&<><label>Tarikh<input type="date" value={notice.date} onChange={e=>update(d=>{d.notices[i].date=e.target.value},true)}/></label>
            <label>Pautan halaman<select value={notice.href} onChange={e=>update(d=>{d.notices[i].href=e.target.value},true)}>
            {notice.href && !pages.some(p=>p.publicPath===notice.href) && <option value={notice.href}>{notice.href} · Semak pautan</option>}
            <option value="">Tanpa pautan</option>{pages.filter(p=>p.publicPath).map(p=><option value={p.publicPath} key={p.id}>{p.name}</option>)}</select></label></>}
          {section&&<><label>Susun atur<select value={section.layout || 'plain'} onChange={e=>update(d=>{d.sections[i].layout=e.target.value},true)}>
            {Object.entries({plain:'Teks dan galeri',feature:'Gambar di sisi',pair:'Dua lajur',photos:'Tiga gambar',columns:'Tiga lajur',sides:'Dua gambar di sisi',four:'Empat lajur',heading:'Tajuk',quote:'Petikan',button:'Butang pautan',divider:'Pemisah',list:'Senarai',fold:'Boleh dikembangkan'}).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
            {section.layout==='button'&&<label>Pautan HTTPS atau laluan sekolah<input type="text" value={section.destination || ''} onChange={e=>{setError('');update(d=>{d.sections[i].destination=e.target.value},true)}}/></label>}</>}
          {section&&<GalleryEditor key={section.key} record={draft.id} photos={section.photos} canUpload={draft.canUpload} busy={uploading||busy}
            onUpload={photo=>attach(section.key,photo)}
            onChange={photos=>update(d=>{
              const row=d.sections.find(row=>row.key===section.key)
              if(row)row.photos=photos
            },true)} setBusy={active=>{uploadActive.current=active;setUploading(active)}}/>}
          <button className="st-primary" disabled={controlsDisabled} onClick={()=>void save()}>Simpan draf</button>
        </div>}
        {panel==='Tetapan'&&<div className="st-form">
          {editable&&<><label>Nama rekod<input value={draft.name} onChange={e=>update(d=>{d.name=e.target.value},false,true)}/></label>
          <label>Tarikh<input type="date" value={draft.date} onChange={e=>update(d=>{d.date=e.target.value},true)}/></label></>}
          <button onClick={()=>void go('/staff/content/'+draft.id)}>Butiran rekod</button>
          {admin&&<button onClick={()=>void go('/staff/site-links')}>Navigasi dan pautan</button>}
          {release&&!canSchedule&&<p>Penjadualan tidak tersedia untuk halaman ini.</p>}
          {release&&canSchedule&&<button onClick={()=>void go('/staff/schedule/'+draft.id)}>Jadual penerbitan</button>}
          {release&&<button onClick={()=>setConfirm({action:'unpublish'})}>Tarik balik penerbitan</button>}
        </div>}
        {panel==='Akaun'&&<div className="st-list">
          <p className="st-info">{label} · SJK(T) Sungai Buaya</p>
          {!!unplaced.length && <><h3>Gambar belum diletakkan</h3>
            {!section && <p>Pilih bahagian dalam Kandungan halaman dahulu.</p>}
            {unplaced.map(photo=><div key={photo.id}>
              <p>{photo.alt}</p>
              <button disabled={!section||uploading} onClick={()=>section&&attach(section.key,photo)}>Tambah ke bahagian {section && i+1}</button>
              <button onClick={()=>setUnplaced(rows=>rows.filter(row=>row.id!==photo.id))}>Abaikan gambar</button>
            </div>)}</>}
          <button onClick={()=>void save()}><Icon name="check"/>Simpan draf</button>
          <button onClick={()=>selectPanel('Tetapan')}><Icon name="settings"/>Tetapan</button>
          <button onClick={()=>void go('/staff/records')}><Icon name="grid"/>Semua rekod</button>
          {admin&&<button onClick={()=>void go('/staff/invitations')}><Icon name="people"/>Akses guru</button>}
          <button onClick={()=>void go('/')}><Icon name="world"/>Laman sekolah</button>
          <button onClick={async()=>{if(!await save())return
            const response=await fetch('/api/school-staff/logout',{method:'POST'})
            if(response.ok)location.replace('/staff/sign-in');else setError('Log keluar gagal.')
          }}><Icon name="exit"/>Log keluar</button>
        </div>}
        {panel==='Sejarah'&&<div className="st-list">
          <button onClick={()=>void go(currentLocation(draft.id))}><Icon name="history"/>Muat semula sejarah</button>
          {history.map(h=><button key={h.id} disabled={!release||h.id===revision} onClick={()=>setConfirm({action:'restore',version:h.id})}>
            <span>{new Date(h.time).toLocaleString('ms-MY',{timeZone:'Asia/Kuala_Lumpur',dateStyle:'medium',timeStyle:'short'})}
            <small>#{h.id} · {h.published?'Diterbitkan':'Draf'}</small></span></button>)}
        </div>}
        {panel==='Baharu'&&<form className="st-form" onSubmit={e=>{
          e.preventDefault()
          const v=new FormData(e.currentTarget)
          void run('create',undefined,{kind:newKind,parent:v.get('parent'),title:{ms:v.get('title')},body:{ms:v.get('body')},date:v.get('date')})
        }}>
          <label>Jenis<select value={newKind} onChange={e=>setNewKind(e.target.value)}><option value="notice">Pengumuman</option><option value="activity">Aktiviti</option><option value="page">Halaman</option></select></label>
          {newKind==='page'&&<label>Halaman induk<select name="parent" defaultValue={draft.kind==='page'?draft.id:''}><option value="">Peringkat utama</option>{pages.filter(p=>p.kind==='page'||p.kind==='home').map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
          <label>Tajuk<input name="title" required maxLength={180}/></label><label>Tarikh<input name="date" type="date" required defaultValue={today()}/></label>
          <label>Teks<textarea name="body" rows={7} required/></label><button className="st-primary" disabled={controlsDisabled}>Cipta draf</button>
        </form>}
        </div>
        <div className="st-footer">
          {(['ms','ta'] as const).map(k=><button key={k} aria-pressed={lang===k} onClick={async()=>{if(await save()){setLang(k);setDrawer(false)}}}>{k==='ms'?'Bahasa Melayu':'தமிழ்'}</button>)}
        </div>
      </aside>
    </>}
    {confirm&&<div className="st-shade"><div role="alertdialog" aria-modal="true" aria-label="Pengesahan" className="st-confirm">
      <h2>{confirm.action==='restore'?'Pulihkan sebagai draf?':confirm.action==='unpublish'?'Tarik balik penerbitan?':confirm.action==='publish'?'Terbitkan perubahan?':'Hantar untuk semakan?'}</h2>
      <p>{draft.name} · Versi {confirm.version??revision}</p>
      <p>{confirm.action==='publish'?'Perubahan akan dipaparkan kepada pelawat dalam persekitaran ini.':confirm.action==='unpublish'?'Kandungan akan dikeluarkan daripada laman.':'Perubahan ini kekal peribadi.'}</p>
      <div className="st-row"><button onClick={()=>setConfirm(undefined)}>Batal</button><button className="st-primary" disabled={controlsDisabled} onClick={()=>void run(confirm.action,confirm.version)}>Sahkan</button></div>
    </div></div>}
  </main>
}
