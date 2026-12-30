'use client'

import { HomeConfirmation, HomeReviewBar } from '@/components/family/HomeReview'
import { StudioLanguage, studioLabels } from './labels'
import { StaffNavigation } from '../StaffNavigation'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { editorPath, useStaffLanguage } from '@/lib/staff/editor-language'
import { language as locale } from '@/domain/family'
import { languages, locales, translator } from '@/components/family/labels'
import { staffFetch } from '@/lib/staff/session'
import { studioCommand } from '@/app/(staff)/staff/studio-actions'
import { useWorkingCopy } from '../DraftGuard'
import { useRouter } from 'next/navigation'
import { normalizeLinks } from '@/domain/page-design'
import { GalleryEditor, type QueuedPhoto } from '../author/GalleryEditor'
import { Dialog } from './Dialog'
import { Conflict } from './Conflict'
import { BlockStyle, FormatInspector, LocalizedFields, PictureInspector, PictureLabel, Position } from './Inspectors'
import { bindCanvas, paintCanvas, reveal } from './canvas'
import { CanvasFrame } from './CanvasFrame'
import { Icon, Tool } from './Tools'
import type { Photo } from '../author/AuthorTypes'
import { fieldSelector, studioDestination, writeArchive, invalidField, validDestination, previewMetrics, validPreviewWidth, type Device, photoTarget, resolvePoint, reference, pageTree, moveTo } from './model'
import type { CanvasDraft, CanvasIntent, Lang, Point, StudioProps } from './model'

type Panel = 'Sisip' | 'Halaman' | 'Tema' | 'Sunting' | 'Tetapan' | 'Sejarah' | 'Baharu' | 'Arkib' | 'Akaun'
const panels = ['Sisip','Halaman','Tema'] as const
import { foreground, paletteKeys, paletteNames, presets, type Palette } from '@/domain/appearance'
const today = () => new Date(Date.now()+28800000).toISOString().slice(0,10)
function blankCreation(kind:string,parent?:number) {
  return {kind,parent,date:today(),title:{ms:'',ta:'',en:''},body:{ms:'',ta:'',en:''}}
}
const shapes = ['Gambar dan teks','Dua lajur','Tiga gambar','Tiga lajur','Dua gambar di sisi','Empat lajur']
const missingItem='Pilihan ini tidak lagi tersedia dalam draf ini. Semak kandungan dan bandingkan dengan versi awam.'
const sharedSetting='Tetapan ini dikongsi oleh semua halaman. Hubungi pentadbir untuk menyuntingnya.'
const finishSaving='Selesaikan simpanan atau muat naik, kemudian pilih semula.'
const group = { date:'Tarikh', title:'Tajuk halaman', section:'Bahagian', notice:'Pengumuman', archive:'Arkib',photo:'Gambar',source:'Bahagian asal' }
const clone = <T,>(value:T) => structuredClone(value)

export function Studio({ initial, pages, role, canCreate, label, history, canSchedule, schedule, schedulingEnabled, family, library:initialLibrary, field:target, language, editorLanguage }: StudioProps) {
  const [library,setLibrary]=useState(initialLibrary)
  const thumbnails=useRef(new Set<string>())
  useEffect(()=>{
    const urls=thumbnails.current
    return ()=>urls.forEach(url=>URL.revokeObjectURL(url))
  },[])
  function uploaded(photo:Photo,file:File) {
    const src=URL.createObjectURL(file)
    thumbnails.current.add(src)
    const image={...photo,src}
    setLibrary(items=>[image,...items.filter(row=>row.id!==image.id)])
    return image
  }
  const [moves,setMoves] = useState([0,0])
  const [revision,setRevision] = useState(initial.revision)
  const [draft, render] = useState(initial)
  const live = useRef(initial), saved = useRef(initial)
  const undo = useRef<CanvasDraft[]>([]), redo = useRef<CanvasDraft[]>([])
  const frame = useRef<HTMLIFrameElement>(null)
  const retryFocusRef = useRef(false)
  const starting=resolvePoint(initial,target)
  const unresolved=!!target && !starting && !['pages','history','notices'].includes(target)
  const [guidance,setGuidance]=useState(missingItem)
  const origin=useRef<HTMLElement|null>(null)
  const navigation=useRef(0)
  const [focusRequest,requestFocus]=useState<Point|'missing'|'notices'|undefined>(
    starting??(unresolved?'missing':target==='notices'?'notices':undefined))
  const [lang,setLang] = useState<Lang>(language??'ms')
  const [ui,setUI,hydrated] = useStaffLanguage(editorLanguage)
  const t=studioLabels(ui)
  const languageLabel=translator(ui)
  const currentLocation = (id:number, staffLanguage = ui) => editorPath('/staff?id='+id, staffLanguage, lang)
  const [panel,setPanel] = useState<Panel>(starting||unresolved?'Sunting':target==='notices'?'Arkib':target==='pages'?'Halaman':target==='history'?'Sejarah':'Sisip')
  const [selection,setSelection] = useState<Point|undefined>(starting)
  const [savedAt,setSavedAt]=useState<Date>()
  const lastSave=savedAt?.toLocaleTimeString(ui+'-MY',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kuala_Lumpur'})
  const [available,setAvailable]=useState(0)
  const [showArchived,setShowArchived]=useState(false)
  const [conflict,setConflict]=useState<CanvasDraft>()
  const [precise,setPrecise]=useState<string>()
  const [custom,setCustom]=useState(1280)
  const [fit,setFit]=useState(true)
  const [expandedDevices,setExpandedDevices]=useState(true)
  const [pinned,setDevice]=useState<Device>()
  const device=pinned??(available<700?'phone':available<1000?'tablet':'desktop')
  const {width,scale}=previewMetrics(device,available,custom,fit)
  const [dismissed,setDismissed]=useState(false)
  const router=useRouter()
  const [seed,setSeed]=useState(()=>blankCreation('page'))
  const creation=useWorkingCopy('studio:new',seed)
  const form=creation.value
  const creationSubmitted=useRef(false)
  const [queues,setQueues]=useState<Record<string,QueuedPhoto[]>>({})
  const queued=Object.values(queues).some(items=>items.length)
  const [discarding,setDiscarding]=useState(false)
  const inspector=useRef<HTMLDivElement>(null)
  const typingGroup=useRef({at:0,key:''})
  const [mode,setMode] = useState<'edit'|'preview'|'review'>('edit')
  const [homeCompanion,setHomeCompanion] = useState<string>()
  const [reviewedBoard,setReviewedBoard] = useState<number>()
  const [reviewed, setReviewed] = useState<number>()
  const [showCurrent,setShowCurrent] = useState(false)
  const [theme,setTheme] = useState<Palette|''>('')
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
  const [drawer,setDrawer] = useState(!!target)
  const sheet=useRef({open:false,top:0,index:-1})
  const input=useRef<HTMLElement|null>(null)
  useEffect(()=>{
    const panel=inspector.current
    if(mode!=='edit'||!panel)return
    if(sheet.current.open){
      panel.scrollTop=sheet.current.top
      const field=panel.querySelectorAll<HTMLElement>('input,textarea,select')[sheet.current.index]
      field?.focus({preventScroll:true})
      sheet.current.open=false
    }else if(drawer && input.current?.isConnected)input.current.focus({preventScroll:true})
  },[mode,drawer])
  const [confirm,setConfirm] = useState<{action:string;version?:number}>()
  const sending = useRef(false), dirty = useRef(false), structure = useRef(false)
  const scroll = useRef(0)
  const admin = role === 'owner', release = role !== 'contributor'
  const editable = ['home','notice','activity','page'].includes(initial.kind)
  const editing = mode === 'edit'
  const frameSrc = '/staff/preview/'+draft.id+'/frame?lang='+lang+'&v='+stamp+(mode==='review'?'&revision='+revision:'')
  const path = draft.publicPath && draft.publicPath + '?lang=' + lang
  const selectPanel = (p:Panel) => {navigation.current++;setPanel(p); setDrawer(true);inspector.current?.scrollTo(0,0)}
  async function copyLink(url:string, label:string) {
    try { await navigator.clipboard.writeText(location.origin+url);setMessage(label) }
    catch { setMessage('Pautan tidak dapat disalin.') }
  }
  const copyReview=()=>void copyLink('/staff/preview/'+draft.id+'?lang='+lang,'Pautan semakan disalin. Akses guru diperlukan.')
  function chooseDevice(next:Device) { setDevice(next);setPrecise(undefined) }
  function focusField(selector:string) {
    requestAnimationFrame(()=>{
      const element=inspector.current?.querySelector<HTMLElement>(selector)
      element?.scrollIntoView({block:'center'})
      element?.focus({preventScroll:true})
    })
  }
  // Focus only on explicit requests, never on autosave, iframe reload or
  // ordinary typing. Reveal the selected field before the phone keyboard opens.
  useLayoutEffect(()=>{
    if(!hydrated || !editing || !drawer || !focusRequest)return
    if(focusRequest!=='notices'&&panel!=='Sunting')return
    const selector=focusRequest==='missing'?'[data-unavailable]':focusRequest==='notices'?'[data-notice-list]':
      fieldSelector(live.current,focusRequest,lang)
    const control=inspector.current?.querySelector<HTMLElement>(selector)
    if(!control)return
    control.focus({preventScroll:true})
    if(control instanceof HTMLTextAreaElement)control.setSelectionRange(control.value.length,control.value.length)
    control.scrollIntoView({block:'nearest',behavior:'instant'})
  },[hydrated,focusRequest,lang,editing,drawer,panel])
  function dismissSelection(){
    navigation.current++
    const doc=frame.current?.contentDocument
    const ref=selection && reference(live.current,selection)
    const item=origin.current?.isConnected?origin.current:
      [...doc?.querySelectorAll<HTMLElement>('[data-studio]')??[]].find(el=>el.dataset.studio===ref)??
      doc?.querySelector<HTMLElement>('.school-inner-banner h1')
    origin.current=null
    setSelection(undefined);requestFocus(undefined);setDrawer(false);setPanel('Sisip')
    requestAnimationFrame(()=>{
      if(!item?.isConnected){frame.current?.focus({preventScroll:true});return}
      item.dataset.returning=''
      item.focus({preventScroll:true})
      delete item.dataset.returning
    })
  }
  function choose(point:Point, open=false, source?:HTMLElement) {
    navigation.current++
    origin.current=source??null
    input.current=null
    requestFocus(open?point:undefined)
    setSelection(point); setPanel('Sunting')
    if(open) {
      setDrawer(true)
      reveal(frame.current?.contentDocument,live.current,point)
    }
    inspector.current?.scrollTo(0,0)
  }
  useEffect(()=>{
    if(!hydrated)return
    const url=new URL(location.href)
    url.searchParams.set('id',String(draft.id))
    url.searchParams.set('lang',lang)
    url.searchParams.set('ui',ui)
    if(panel==='Sejarah')url.searchParams.set('field','history')
    else if(selection&&panel==='Sunting')url.searchParams.set('field',reference(draft,selection))
    else if(panel==='Halaman')url.searchParams.set('field','pages')
    else url.searchParams.delete('field')
    if(url.href!==location.href)window.history.replaceState(window.history.state,'',url)
  },[draft,lang,ui,selection,panel,hydrated])
  useEffect(()=>{
    const element=frame.current?.closest<HTMLElement>('.st-artboard')
    if(!element)return
    const resize=new ResizeObserver(()=>setAvailable(element.clientWidth))
    resize.observe(element)
    return ()=>resize.disconnect()
  },[mode,lang])
  useEffect(() => {
    const viewport = window.visualViewport
    const studio = inspector.current?.closest<HTMLElement>('.studio')
    if (!editing || !drawer || !viewport || !studio) return
    const updateViewport = () => {
      const field = document.activeElement
      const keyboard = viewport.scale === 1 && window.innerHeight - viewport.height > 100 &&
        field instanceof HTMLElement && inspector.current?.contains(field)
      studio.toggleAttribute('data-keyboard', !!keyboard)
      if (!keyboard || !(field instanceof HTMLElement)) return
      studio.style.setProperty('--st-top', viewport.offsetTop+'px')
      studio.style.setProperty('--st-height', viewport.height+'px')
      field.scrollIntoView({block:'nearest'})
    }
    viewport.addEventListener('resize', updateViewport)
    viewport.addEventListener('scroll', updateViewport)
    updateViewport()
    return () => {
      viewport.removeEventListener('resize', updateViewport)
      viewport.removeEventListener('scroll', updateViewport)
      studio.removeAttribute('data-keyboard')
      studio.style.removeProperty('--st-top')
      studio.style.removeProperty('--st-height')
    }
  }, [editing, drawer])
  // Re-centre after responsive panel and keyboard size changes. Avoid disturbing
  // the insertion caret while someone is typing directly on the canvas.
  useEffect(()=>{
    const iframe=frame.current
    if(!editing || !selection || panel!=='Sunting' || !iframe)return
    const resize=new ResizeObserver(()=>{
      if(iframe.clientHeight && (drawer || document.activeElement!==iframe))
        reveal(iframe.contentDocument,live.current,selection)
    })
    resize.observe(iframe)
    return ()=>resize.disconnect()
  },[editing,selection,panel,drawer,stamp,lang])
  function mark(next:CanvasDraft, layout=false) {
    setMoves([undo.current.length,redo.current.length])
    structure.current ||= layout
    live.current = next
    dirty.current = true
    setPending(true); setMessage('');setError('');setDismissed(false);render(next)
  }
  function update(fn:(d:CanvasDraft)=>void, layout=false, typing=false) {
    if (!editable) return
    const previous = live.current
    const next = clone(previous)
    fn(next)
    const key=(selection?reference(previous,selection):panel)+lang
    if (!typing || !dirty.current || !undo.current.length || typingGroup.current.key!==key || Date.now()-typingGroup.current.at>1000) undo.current = [...undo.current.slice(-39),previous]
    typingGroup.current={key,at:typing?Date.now():0}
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
      if(p.type==='title'){
        d.title[language]=value
        if(language==='ms' && d.kind!=='home'){
          const headline=d.archive.find(r=>r.key===d.headline)
          if(headline)headline.value=value
        }
      }
      if(p.type==='archive' && d.archive[p.index]){
        writeArchive(d,p.index,language,value)
      }
      if(p.type==='section' && d.sections[p.index]){
        const row=d.sections[p.index]
        const previous=row.text[language]??''
        row.text[language]=value
        const marks=row.design?.marks?.[language]
        if(marks && previous!==value){
          let start=0,end=0
          while(start<previous.length && previous[start]===value[start])start++
          while(end<Math.min(previous.length,value.length)-start && previous.at(-1-end)===value.at(-1-end))end++
          const delta=value.length-previous.length
          for(const mark of marks) {
            if(mark.start>=previous.length-end)mark.start+=delta
            else if(mark.start>start)mark.start=start
            if(mark.end>=previous.length-end)mark.end+=delta
            else if(mark.end>start)mark.end=value.length-end
          }
          row.design!.marks![language]=normalizeLinks(marks.filter(m=>m.start<m.end))
        }
      }
      if(p.type==='notice' && language!=='en' && d.notices[p.index]) d.notices[p.index].title[language]=value
    },p.type==='section' && (['list','fold','numbered','heading','subheading'].includes(live.current.sections[p.index]?.layout ?? '')||!!live.current.sections[p.index]?.design?.marks),true)
  }
  const refresh = () => {
    scroll.current = frame.current?.contentWindow?.scrollY ?? 0
    setStamp(n=>n+1)
  }
  async function save(automatic=false) {
    if(sending.current || uploadActive.current || conflict) return false
    if(!dirty.current) return true
    const data = live.current
    const invalid=invalidField(data)
    if(invalid) {
      // Allow incomplete input without interrupting typing on autosave.
      if(!automatic) {
        setError(invalid.error);setDismissed(false)
        choose({type:'section',index:invalid.index},true)
        focusField('[data-field="'+invalid.field+'"]')
      }
      return false
    }
    const prior = saved.current
    sending.current = true; setBusy(true); setError('')
    try {
      const result = await studioCommand(data.id,'save',{
        name:data.name, date:data.date, expectedRevision:prior.revision, title:data.title,
        parent:data.parent===prior.parent?undefined:data.parent??null,
        pageDesign:{...data.design,en:data.title.en},
        sections:data.sections.map(row=>({design:{...row.design,en:row.text.en},layout:row.layout,destination:row.destination,id:prior.sections.find(s=>s.key===row.key)?.id,text:row.text,photos:row.photos.map(x=>x.id)})),
        notices:JSON.stringify(prior.notices)===JSON.stringify(data.notices)?undefined:data.notices,
        archiveEdits:data.archive.some((r,i)=>prior.archive[i]?.value!==r.value)?data.archive.map(({key,value})=>({key,value})):undefined,
      })
      if(!('revision' in result) || !result.revision) { if('remote' in result&&result.remote)setConflict({...prior,...result.remote}); setError(('error' in result && result.error) || 'Simpanan gagal.');return false }
      setRevision(result.revision)
      setSavedAt(new Date())
      const noticeKeys=new Map(data.notices.map((row,i)=>[row.key,result.noticeIds?.[i]??row.key]))
      saved.current={...data,revision:result.revision, notices:data.notices.map(row=>({...row,key:noticeKeys.get(row.key)??row.key})),sections:data.sections.map((row,i)=>({...row,id:result.ids?.[i] ?? undefined}))}
      const same=live.current===data
      const merged={...live.current,revision:result.revision,notices:live.current.notices.map(row=>({...row,key:noticeKeys.get(row.key)??row.key})),sections:live.current.sections.map(row=>({...row,id:saved.current.sections.find(s=>s.key===row.key)?.id}))}
      live.current=merged
      render(merged)
      if (same) {
        dirty.current=false; setPending(false)
        if(structure.current){structure.current=false;refresh()}
      }
      return same
    } catch { setError('Sambungan terganggu. Perubahan belum disimpan.'); return false }
    finally { sending.current=false;setBusy(false) }
  }
  useEffect(()=>{
    if(!pending || busy || error || uploading || conflict) return
    const timer=setTimeout(()=>void save(true),1100)
    return ()=>clearTimeout(timer)
  })
  useEffect(()=>{
    function warn(e:BeforeUnloadEvent){if(dirty.current || sending.current || uploading || unplaced.length || queued || (creation.dirty&&!creationSubmitted.current)){e.preventDefault();e.returnValue=true}}
    function keys(e:KeyboardEvent){
      if(confirm||conflict||discarding)return
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){
        e.preventDefault()
        const createForm=inspector.current?.querySelector<HTMLFormElement>('.st-create')
        if(createForm)createForm.requestSubmit()
        else void save()
      }
      if(e.key==='Escape'){
        if(editing&&panel==='Sunting')dismissSelection()
        else {setDrawer(false);setConfirm(undefined);setMode('edit')}
      }
    }
    window.addEventListener('beforeunload',warn);window.addEventListener('keydown',keys)
    return ()=>{window.removeEventListener('beforeunload',warn);window.removeEventListener('keydown',keys)}
  })
  async function go(url:string){
    const ticket=++navigation.current
    if(!await save()||ticket!==navigation.current)return
    const destination=new URL(url,window.location.origin)
    if(destination.pathname.startsWith('/staff/')){
      destination.searchParams.set('ui',ui)
      if(!destination.searchParams.has('lang'))destination.searchParams.set('lang',lang)
    }
    // Keep the authenticated layout (and its temporary draft) on page switches.
    if(creation.dirty && !queued && !unplaced.length && destination.pathname==='/staff' &&
       destination.searchParams.get('id')!==String(initial.id)){
      router.push(destination.pathname+destination.search)
      return
    }
    window.location.assign(destination)
  }
  async function changeMode(next:typeof mode){
    if(!await save())return
    scroll.current=frame.current?.contentWindow?.scrollY??0
    if(editing&&inspector.current){
      const fields=Array.from(inspector.current.querySelectorAll<HTMLElement>('input,textarea,select'))
      sheet.current={open:drawer,top:inspector.current.scrollTop,index:input.current?fields.indexOf(input.current):-1}
    }
    setReviewed(undefined);setReviewedBoard(undefined);setShowCurrent(false);setMode(next);setDrawer(next==='edit' && sheet.current.open)
    if(next==='preview'){
      setFit(true);setExpandedDevices(true)
    }
  }
  async function run(action:string, version?:number, data?:unknown) {
    setConfirm(undefined)
    if(action==='archive'){
      update(d=>{d.design.archived=true},true)
      setMessage('Halaman diarkibkan. Pulihkan daripada Arkib halaman.')
      return
    }
    if (action === 'publish' || action === 'request-review') {
      if (mode !== 'review' || showCurrent || reviewed !== saved.current.revision || dirty.current || sending.current) {
        setConfirm(undefined);setError('Semak versi tersimpan sebelum meneruskan.');return
      }
    } else if(!await save())return
    sending.current = true
    setBusy(true);setError('');setConfirm(undefined)
    try{
      const result=await studioCommand(initial.id,action,data??{companion:homeCompanion,expectedRevision:saved.current.revision,restoreVersion:version})
      if('error' in result){setError(result.error || 'Tindakan gagal.');return}
      if(action==='create'){
        creationSubmitted.current=true
        creation.clear()
        setSeed(blankCreation('page'))
      }
      window.location.assign(currentLocation(result.created??initial.id))
    }catch{setError('Sambungan terganggu. Semak versi tersimpan.')}
    finally{sending.current=false;setBusy(false)}
  }
  useEffect(()=>{
    if(!message || !['Pautan semakan disalin. Akses guru diperlukan.','URL disalin.'].includes(message))return
    const timer=setTimeout(()=>setMessage(''),5000)
    return ()=>clearTimeout(timer)
  },[message])
  function applyTheme(doc:Document) {
    // Review always shows the actual school settings, never a local experiment.
    const value=mode==='review'?'':theme
    if((doc.documentElement.dataset.previewPalette??'')===value)return
    doc.documentElement.dataset.previewPalette=value
    doc.defaultView?.dispatchEvent(new Event('school-theme-change'))
  }
  useEffect(()=>{
    const doc=frame.current?.contentDocument
    if(!doc)return
    if(!doc.querySelector('[data-preview-ready]'))return
    applyTheme(doc)
    if(editing)paintCanvas(doc,draft,lang,ui,selection)
  })
  function routeCanvas(intent:CanvasIntent|null, source:HTMLElement){
    navigation.current++
    origin.current=source
    input.current=null
    setSelection(undefined)
    selectPanel('Sunting')
    requestFocus('missing')
    if(intent && !admin && !['source','story','fixed'].includes(intent.tool)){
      setGuidance(sharedSetting);return
    }
    const destination=intent&&studioDestination(intent,pages,ui,lang,admin)
    if(!destination){setGuidance(missingItem);return}
    if(!family&&destination.startsWith('/staff/family')){
      setGuidance(sharedSetting);return
    }
    setGuidance(finishSaving)
    void go(destination)
  }
  // The iframe persists across UI language changes, saves and pending uploads.
  // Its callbacks must act on the current form, access state and navigation guard.
  const handlers=useRef({routeCanvas,choose,editText,save,dismissSelection})
  useLayoutEffect(()=>{handlers.current={routeCanvas,choose,editText,save,dismissSelection}})
  function loaded(doc:Document|null) {
    const ready = doc?.querySelector<HTMLElement>('[data-preview-ready]')
    if(mode==='review') {
      const boardRevision=doc?.querySelector<HTMLElement>('[data-home-board]')?.dataset.homeBoard
      setReviewedBoard(boardRevision===undefined?undefined:Number(boardRevision))
      setReviewed(ready?.dataset.revision===String(revision)?revision:undefined)
    }
    if(!doc || !ready)return false
    if(doc.documentElement.dataset.studioBound)return true
    applyTheme(doc)
    frame.current?.contentWindow?.scrollTo(0,scroll.current)
    if(!editing || !editable)return true
    bindCanvas(doc,()=>live.current,lang,
      (p,open,source)=>handlers.current.choose(p,open,source),
      (p,v)=>handlers.current.editText(p,v,lang),
      (intent,source)=>handlers.current.routeCanvas(intent,source),
      ()=>handlers.current.dismissSelection())
    paintCanvas(doc,live.current,lang,ui,selection)
    if(selection)reveal(doc,live.current,selection)
    doc.addEventListener('keydown',e=>{
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'){e.preventDefault();void handlers.current.save()}
    })
    doc.documentElement.dataset.studioBound='true'
    return true
  }
  function insert(type:'section'|'notice', layout='plain', at?:number, photo=false) {
    const index=type==='section'?at??live.current.sections.length:0
    update(d=>{
      if(type==='notice') d.notices.unshift({ key:crypto.randomUUID(),title:{ms:'Pengumuman baharu',ta:''},date:today(),year:Number(today().slice(0,4)),href:'' })
      else d.sections.splice(index,0,{key:crypto.randomUUID(),layout,destination:'',text:{ms:layout==='divider'?'Pemisah':'',ta:''},photos:[]})
    },true)
    choose({type,index},true)
    if(type==='section')focusField(photo?'.author-upload input[type=file], [data-library]':'[data-field=ms]')
  }
  function arrange(operation:string) {
    if(!selection)return
    const {type,index}=selection
    if(type!=='section' && type!=='notice')return
    if(type==='section' && operation==='delete' && queues[draft.sections[index].key]?.length){
      setMessage('Muat naik atau batalkan gambar dahulu.')
      focusField('.staff-queued-file input')
      return
    }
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
    if(operation==='delete'){setSelection(undefined);setPanel('Sisip');setMessage('Bahagian dibuang.')}else choose({...selection,index:next})
  }
  const i=selection?.index??0
  const field=selection?.type
  const section=field==='section'?draft.sections[i]:undefined
  const notice=field==='notice'?draft.notices[i]:undefined
  const item=field==='title'?draft.title:notice?.title??section?.text
  const create=(kind:string,parent?:number)=>{
    if(!creation.dirty)setSeed(blankCreation(kind,parent))
    selectPanel('Baharu')
  }
  const status = busy?'Menyimpan…':error?'Gagal disimpan':pending?'Belum disimpan':!lastSave?initial.state:'Disimpan '+lastSave
  const home = draft.kind==='home'
  const confirmHome=family && home && (confirm?.action==='publish'||confirm?.action==='request-review')
  const actionLabel=release?'Terbitkan':'Minta semakan'
  const controlsDisabled=!hydrated||busy||uploading||(mode==='review'&&(showCurrent||reviewed!==revision))
  const sideTitle=panels.some(p=>p===panel)?null:panel
  const currentRow=pages.find(p=>p.id===draft.id)
  const children=pages.filter(p=>p.parent===draft.id)
  const tree=pageTree(pages.map(row=>row.id===draft.id?{...row,parent:draft.parent,archived:!!draft.design.archived}:row),filter)
  const matches=tree.filter(({row})=>!!row.archived===showArchived)
  const parentRow=pages.find(p=>p.id===draft.parent)
  const proposedPath=pages.find(p=>p.id===form.parent)?.path
  const changeLabel=(h:StudioProps['history'][number])=>h.change&&<small className="st-diff">
    {[h.section&&t('Bahagian')+' '+h.section,t(h.change),h.lang?.toUpperCase()].filter(Boolean).join(' · ')}
  </small>
  const version=history.find(h=>h.id===confirm?.version)
  const pick=(key:string)=>{const point=resolvePoint(draft,key);if(point)choose(point,true)}
  const publicPage= path ? <iframe title={t('Versi semasa')} src={path} /> :
    <p className="st-info">{t(history.some(h=>h.published) ? 'Penerbitan telah ditarik balik. Lihat sejarah versi.' : 'Belum ada versi awam.')}</p>
  return <StudioLanguage.Provider value={ui}><main lang={ui} data-page-language={lang} className={'studio st-'+mode}>
    <header className="st-bar" inert={!hydrated} aria-busy={!hydrated}>
      {editing?<><StaffNavigation {...{ui,lang,canCreate}} owner={admin} disabled={controlsDisabled}
        active={panel==='Sejarah'?'history':'pages'}
        navigate={url=>void go(editorPath(url,ui,lang))}
        actions={{create:()=>create('page'),pages:()=>selectPanel('Halaman'),history:()=>selectPanel('Sejarah')}}/>
      <button className="st-brand" title={t('Buka senarai halaman')} onClick={()=>selectPanel('Halaman')}><Icon name="school" size={26}/></button>
      {family && <button className="st-family" onClick={()=>void go(editorPath('/staff/family', ui, lang))}><Icon name="home"/><span>{t('Editor utama')}</span></button>}
      <div className="st-name"><strong title={draft.name}>{home?'SJK(T) Sungai Buaya':draft.name}</strong>
        <span>{home?t('Utama'):parentRow?.name||t('Peringkat utama')} · {t(pending||savedAt?'Draf':initial.state)} · {t(label)}</span></div>
      <button className="st-state" onClick={()=>pending?void save():selectPanel('Sejarah')} aria-live="polite"><Icon name={pending?'history':'check'} size={17}/>{lastSave&&status.startsWith('Disimpan ')?t('Disimpan')+' '+lastSave:t(status)}</button>
      <div className="st-cluster st-history">
        <Tool icon="undo" label={t('Buat asal')} disabled={!moves[0]} onClick={()=>travel(true)}/>
        <Tool icon="redo" label={t('Buat semula')} disabled={!moves[1]} onClick={()=>travel(false)}/>
      </div>
      <Tool icon="preview" label={t('Pratonton')} disabled={controlsDisabled} onClick={()=>void changeMode('preview')}/>
      <div className="st-cluster">
        <Tool icon="link" label={t('Salin pautan semakan peribadi')} onClick={copyReview}/>
        {admin&&<Tool icon="people" label={t('Akses guru')} onClick={()=>void go('/staff/invitations')}/>}
        <Tool icon="settings" label={t('Tetapan')} onClick={()=>selectPanel('Tetapan')}/>
      </div>
      <Tool icon="more" label={t('Pilihan lain')} onClick={()=>selectPanel('Akaun')}/>
      <button className="st-primary" disabled={controlsDisabled} onClick={()=>void changeMode('review')}>{t('Semak perubahan')}</button>
      <button className="st-avatar" aria-label={t('Akaun')} onClick={()=>selectPanel('Akaun')}>{t(label).charAt(0)}</button></>
      :<><button className="st-back" onClick={()=>void changeMode('edit')}><Icon name="back"/>{t('Sunting')}</button>
        <strong>{mode==='preview'?t('Pratonton'):t('Semak perubahan')}</strong>
        <span className="st-spacer"/>
        {mode==='review'&&<button className="st-primary" disabled={controlsDisabled} onClick={()=>{setHomeCompanion(undefined);setConfirm({action:release?'publish':'request-review'})}}>{t(actionLabel)} #{revision}</button>}
      </>}
    </header>
    <div className="st-notifications">
    {family && home && mode!=='preview' && <HomeReviewBar source="page" ui={ui} lang={lang} revision={revision}
      disabled={controlsDisabled||!!conflict} save={()=>save()} go={go}/>}
    {!hydrated && <div role="status" className="st-alert">{t('Memuatkan halaman…')}</div>}
    {!conflict&&((error&&!dismissed)||message)&&<div className={'st-alert '+(error&&!dismissed?'danger':'')} role={error&&!dismissed?'alert':'status'}><span>{t(error&&!dismissed?error:message)}</span>
      {message==='Bahagian dibuang.'&&<button onClick={()=>travel(true)}>{t('Buat asal')}</button>}
      {error&&!dismissed && <><button onClick={()=>void save()}>{t('Cuba lagi')}</button><a href={currentLocation(initial.id)} target="_blank" rel="noreferrer">{t('Buka versi tersimpan')}</a></>}
      <Tool icon="close" label={t('Tutup')} onClick={()=>{setMessage('');setDismissed(true)}}/></div>}
    </div>
    <div className={'st-stage'+(showCurrent?' st-current':'')} inert={!hydrated}>
      {mode==='review'&&<div className="st-review-tabs">
        <button aria-pressed={!showCurrent} onClick={()=>setShowCurrent(false)}>{t('Draf')}</button>
        <button aria-pressed={showCurrent} onClick={()=>setShowCurrent(true)}>{t('Versi semasa')}</button>
      </div>}
      <div className="st-artboard">
        {editing&&<div className="st-ruler"/>}
        {mode==='review'&&<b>{t('Draf')} #{revision} · {draft.name}</b>}
        <CanvasFrame key={mode+frameSrc} frame={frame} src={frameSrc} width={mode==='preview'?width:0} scale={mode==='preview'?scale:1}
          editing={editing&&editable} bind={loaded} retryFocusRef={retryFocusRef} retry={()=>setStamp(n=>n+1)}/>
      </div>
      {mode==='review'&&<div className="st-artboard"><b>{t('Versi semasa')} {draft.publicPath}</b>{publicPage}</div>}
      {mode==='preview'&&<div className="st-devices">
        <button aria-expanded={expandedDevices} onClick={()=>setExpandedDevices(!expandedDevices)}>{t('Saiz pratonton')} {width} px · {Math.round(scale*100)}%</button>
        {expandedDevices&&<>
          {([['phone','Telefon'],['tablet','Tablet'],['desktop','Desktop']] as const).map(([icon,label])=>
            <Tool key={icon} icon={icon} label={t(label)} active={device===icon} onClick={()=>chooseDevice(icon)}/>)}
          <button type="button" aria-pressed={device==='half'} onClick={()=>chooseDevice('half')}>½</button>
          <form onSubmit={event=>{
            event.preventDefault()
            if(!validPreviewWidth(precise??String(width)))return
            setCustom(Number(precise??width));chooseDevice('custom')
          }}>
            <input type="number" aria-label={t('Lebar pratonton')} min="320" max="2560" step="1" value={precise??width} onChange={e=>setPrecise(e.target.value)}/>
            <button disabled={!validPreviewWidth(precise??String(width))}>{t('Tetap')}</button>
          </form>
          <button aria-pressed={!fit} onClick={()=>setFit(!fit)}>{fit?'100%':t('Muat skrin')}</button>
        </>}
        <Tool icon="close" label={t('Tutup pratonton')} onClick={()=>void changeMode('edit')}/></div>}
    </div>
    {editing&&<>
      <button className="st-drawer-btn" aria-expanded={drawer} aria-label={drawer?t('Tutup'):t(panel)} onClick={()=>drawer&&panel==='Sunting'?dismissSelection():setDrawer(!drawer)}><Icon name={drawer?'close':'menu'}/>{t(panel)}</button>
      <aside className={'st-panel '+(drawer?'open':'')}>
        <nav>{panels.map(p=><button key={p} aria-pressed={panel===p} onClick={()=>{selectPanel(p);setSelection(undefined)}}>{t(p)}</button>)}</nav>
        <div className="st-scroll" ref={inspector} onFocusCapture={event=>{
          if(event.target.matches('input,textarea,select')) input.current=event.target
        }}>
        {sideTitle&&<div className="st-side-title"><Tool icon="back" label={t('Kembali')} onClick={()=>panel==='Sunting'?dismissSelection():setPanel('Sisip')}/>{t(sideTitle)}</div>}
        {panel==='Sisip'&&<>
          {editable?<><div className="st-grid">
          <button onClick={()=>insert('section')}><Icon name="text" size={26}/>{t('Kotak teks')}</button>
          <button onClick={()=>insert('section','plain',undefined,true)}><Icon name="photo" size={26}/>{t('Gambar')}</button>
          <button onClick={()=>selectPanel('Arkib')}><Icon name="embed" size={26}/>{t('Kandungan')}</button>
          <button onClick={()=>void go('/staff/media/'+draft.id)}><Icon name="folder" size={26}/>{t('Pengurus media')}</button>
          </div>
          <button className="st-heading" onClick={()=>setExpanded(!expanded)} aria-expanded={expanded}>{t('Blok kandungan')}<Icon name={expanded?'up':'down'} size={16}/></button>
          {expanded&&<p className="st-info">{t('Teks mengalir antara lajur. Tambahkan gambar dalam galeri bahagian.')}</p>}
          {expanded&&<div className="st-layouts">{shapes.map((shape,n)=>
            <button key={shape} aria-label={t(shape)} title={t(shape)} onClick={()=>insert('section',['feature','pair','photos','columns','sides','four'][n])}>
              {Array.from({length:[1,2,3,3,2,4][n]},(_,j)=><span key={j}><Icon name="photo" size={n===0?22:14}/>{n!==2&&<i/>}</span>)}
            </button>)}</div>}
          </>:<p className="st-info">{t('Gunakan butiran rekod untuk menyunting maklumat khusus.')}</p>}
          <div className="st-list">
            {home&&<button onClick={()=>insert('notice')}><Icon name="bell"/>{t('Pengumuman baharu')}</button>}
            {canCreate&&<button onClick={()=>create('activity')}><Icon name="book"/>{t('Aktiviti baharu')}</button>}
            {editable&&<button onClick={()=>insert('section','plain',undefined,true)}><Icon name="photo"/>{t('Galeri gambar')}</button>}
            <button onClick={()=>selectPanel('Arkib')}><Icon name="file"/>{t('Kandungan halaman')}</button>
            <button onClick={()=>selectPanel('Sejarah')}><Icon name="history"/>{t('Sejarah versi')}</button>
            <button onClick={()=>selectPanel('Tetapan')}><Icon name="settings"/>{t('Tetapan halaman')}</button>
          </div>
        </>}
        {panel==='Halaman'&&<div className="st-list st-pages">
          <input type="search" placeholder={t('Cari halaman')} aria-label={t('Cari halaman')} value={filter} onChange={e=>setFilter(e.target.value)}/>
          {canCreate&&<button aria-label={t('Cipta kandungan')} onClick={()=>create('page')}><Icon name="add"/><span>{t('Cipta kandungan')}</span>{creation.dirty&&<small>{t('Belum disimpan')}</small>}</button>}
          <button aria-pressed={showArchived} onClick={()=>setShowArchived(!showArchived)}><Icon name="folder"/>{showArchived?t('Semua halaman'):t('Arkib halaman')}</button>
          <div className="st-results"><span role="status">{matches.length?matches.length+' · '+t('Hasil carian'):t('Tiada hasil.')}</span>
            {filter&&<button onClick={()=>setFilter('')}>{t('Kosongkan carian')}</button>}</div>
          {matches.map(({row:p,depth})=>
          <button key={p.id} data-page-id={p.id} data-path={p.path} aria-current={p.id===draft.id?'page':undefined} style={{paddingLeft:14+Math.min(6,depth)*14}} onClick={()=>void go(p.path?currentLocation(p.id):'/staff/content/'+p.id)}>
            <Icon name={p.kind==='home'?'home':'file'} size={18}/><span>{p.kind==='home'?t('Utama'):p.name}<small>{t(p.state)}</small></span></button>)}
        </div>}
        {panel==='Halaman'&&<div className="st-form">
          <strong>{t('Rekod semasa')} · {draft.name}</strong>
          <small>{t('Tajuk halaman')} · {draft.title[lang]||draft.title.ms}</small>
          <button onClick={()=>selectPanel('Tetapan')}>{t('Urus halaman ini')}</button>
          {canCreate&&['home','page'].includes(draft.kind)&&!draft.design.archived&&<button onClick={()=>create('page',draft.id)}>{t('Cipta halaman anak')}</button>}
          {canCreate&&editable&&!home&&<button onClick={()=>setConfirm({action:'duplicate'})}>{t('Salin sebagai draf')}</button>}
        </div>}
        {panel==='Tema'&&<div className="st-themes">
          <p>{t('Pratonton sahaja. Pilihan warna pelawat dikekalkan.')}</p>
          {family && <button type="button" onClick={()=>void go(editorPath('/staff/family?tool=theme',ui,lang))}>
            {{ms:'Ubah fon, warna dan susun atur',en:'Edit fonts, colours and layout',ta:'எழுத்துரு, நிறம், தளவமைப்பை மாற்று'}[ui]}
          </button>}
          <button onClick={()=>setTheme('')} aria-pressed={!theme}>{t('Kembali ke tema asal')}</button>
          {theme && family && <button onClick={()=>void go(editorPath('/staff/family?tool=theme&palette='+theme,ui,lang))}>
            {{ms:'Buka dalam draf sekolah',en:'Open in school draft',ta:'பள்ளி வரைவில் திற'}[ui]} · {paletteNames[theme][ui]}
          </button>}
          {paletteKeys.map(key=>
          <button key={key} onClick={()=>setTheme(key)} aria-pressed={theme===key}>
            <span style={{background:presets[key].bar,color:foreground(presets[key].bar),borderBottomColor:presets[key].accent}}><Icon name="school" size={29}/>SJK(T) Sungai Buaya</span>
            <strong>{paletteNames[key][ui]}</strong>{theme===key&&<Icon name="check" size={16}/>}</button>)}
          </div>}
        {panel==='Arkib'&&<div className="st-list">
          {editable&&<button onClick={()=>choose({type:'title',index:0})}><Icon name="text"/>{t('Tajuk halaman')}</button>}
          {home&&<strong data-notice-list="" tabIndex={-1}>{t('Pengumuman')}</strong>}
          {draft.notices.map((n,index)=><button key={n.key} onClick={()=>choose({type:'notice',index})}><Icon name="bell"/>{n.title.ms}</button>)}
          {draft.sections.map((n,index)=><button key={n.key} draggable onDragStart={e=>e.dataTransfer.setData('application/x-block',n.key)}
            onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault()
              const key=e.dataTransfer.getData('application/x-block')
              const from=draft.sections.findIndex(row=>row.key===key)
              if(from>=0){update(d=>{d.sections=moveTo(d.sections,from,index)},true);choose({type:'section',index})}
            }} onClick={()=>choose({type:'section',index},true)}><Icon name="book"/>{(n.text[lang]||n.text.ms||t('Tambah teks')).slice(0,58)}</button>)}
          {(draft.design.sectionOrder??draft.outline.sections.map(r=>r.key)).map((id,n)=>{
            const index=draft.outline.sections.findIndex(row=>row.key===id)
            const row=draft.outline.sections[index]
            const photos=draft.outline.photos.filter(pic=>pic.section===id)
            const ids=photos.flatMap(pic=>!pic.group?[pic.key]:draft.outline.groups[pic.group][0]===pic.key
              ?draft.design.orders?.[pic.group]??draft.outline.groups[pic.group]:[])
            return <details key={id}><summary>{t('Bahagian asal')} {n+1}{!/^Bahagian asal \d+$/.test(row.label)&&' · '+row.label}</summary>
              <button onClick={()=>choose({type:'source',index},true)}>{t('Susun bahagian')}</button>
              {ids.map(key=><button key={key} onClick={()=>pick('photo:'+key)}>
                <PictureLabel draft={draft} id={key} library={library}/></button>)}
            </details>
          })}
          {draft.archive.map((n,index)=>!n.key?.startsWith('caption:')&&<button key={n.key} onClick={()=>choose({type:'archive',index},true)}><Icon name="file"/><span>{t(n.label)}<small>{n.value.slice(0,55)}</small></span></button>)}
        </div>}
        {panel==='Sunting'&&!selection&&<div className="st-form">
          <p data-unavailable="" role="status" tabIndex={-1}>{t(guidance)}</p>
          <button onClick={()=>selectPanel('Arkib')}>{t('Kandungan halaman')}</button>
          {path&&<a href={path} target="_blank" rel="noreferrer">{t('Versi semasa')}</a>}
        </div>}
        {panel==='Sunting'&&selection&&<div className="st-form st-inspector">
          {field!=='photo'&&<strong className="st-block-title">{t(group[selection.type])} {field!=='title'&&field!=='date'&&i+1} · {t('Halaman ini')}</strong>}
          {field==='date'&&<>
            <label>{t('Tarikh')} · {draft.title[lang]||draft.title.ms}
              <input data-field="date" type="date" value={draft.date} onChange={e=>update(d=>{d.date=e.target.value},true)}/>
            </label>
            {draft.headline&&<small>{t('Tarikh ini digunakan pada kad berita. Teks arkib asal dikekalkan.')}</small>}
          </>}
          {notice&&<>
            {!notice.date&&<label>{t('Tahun sahaja')} · {(lang==='ta'&&notice.title.ta)||notice.title.ms}
              <input data-field="year" type="number" min={1900} max={2200} value={notice.year||''}
                onChange={e=>update(d=>{d.notices[i].year=Number(e.target.value)},true,true)}/>
            </label>}
            <label>{t('Tarikh')}<input type="date" data-field="date" value={notice.date} onChange={e=>update(d=>{
              d.notices[i].date=e.target.value
              if(e.target.value)d.notices[i].year=Number(e.target.value.slice(0,4))
            },true)}/></label>
          </>}
          {field==='photo'&&<PictureInspector key={draft.outline.photos[i].group} uploaded={uploaded} pageLanguage={lang} draft={draft} index={i} library={library} busy={busy||uploading}
            update={update} uploading={active=>{uploadActive.current=active;setUploading(active)}} alert={setMessage} select={key=>{const point=resolvePoint(draft,'photo:'+key);if(point)choose(point,true)}}/>}
          {field==='source'&&<Position label={t('Kedudukan bahagian')} order={draft.design.sectionOrder??draft.outline.sections.map(r=>r.key)}
            selected={draft.outline.sections[i].key} move={rows=>update(d=>{d.design.sectionOrder=rows},true)}/>}
          {section&&section.layout!=='divider'&&<FormatInspector key={section.key+lang} index={i} draft={draft} update={update} lang={lang} edit={value=>editText(selection,value,lang)}/>}
          {(item||field==='archive'&&draft.archive[i])&&section?.layout!=='divider'&&field&&field!=='source'&&field!=='photo'&&field!=='date'&&
            <LocalizedFields draft={draft} index={i} lang={lang} field={field} edit={(code,value)=>editText(selection,value,code)}/>}
          {section&&section.layout!=='divider'&&!section.text.ms.trim()&&<small className="st-help">{t('Masukkan teks Bahasa Melayu untuk bahagian ini.')}</small>}
          <button onClick={()=>reveal(frame.current?.contentDocument,draft,selection)}>{t('Pergi ke pilihan')}</button>
          {(notice||section)&&<div className="st-row">
            <Tool icon="up" label={t('Naikkan')} disabled={i===0} onClick={()=>arrange('up')}/>
            <Tool icon="down" label={t('Turunkan')} disabled={i+1===(notice?draft.notices.length:draft.sections.length)} onClick={()=>arrange('down')}/>
            <Tool icon="copy" label={t('Duplikasi')} onClick={()=>arrange('copy')}/>
            <Tool icon="trash" label={t('Buang')} onClick={()=>arrange('delete')}/></div>}
          {section&&<><label>{t('Susun atur')}<select value={section.layout || 'plain'} onChange={e=>update(d=>{const row=d.sections[i];if(row.layout==='divider'&&row.text.ms==='Pemisah')row.text.ms=''
              row.layout=e.target.value;if(row.layout==='divider'&&!row.text.ms.trim())row.text.ms='Pemisah'},true)}>
            {Object.entries({plain:'Teks dan galeri',feature:'Gambar di sisi',pair:'Dua lajur',photos:'Tiga gambar',columns:'Tiga lajur',sides:'Dua gambar di sisi',four:'Empat lajur',heading:'Tajuk H2',subheading:'Tajuk H3',numbered:'Senarai bernombor',toc:'Isi kandungan',quote:'Petikan',button:'Butang pautan',divider:'Pemisah',list:'Senarai',fold:'Boleh dikembangkan'}).map(([k,v])=><option key={k} value={k}>{t(v)}</option>)}</select></label>
            {section.layout==='button'&&<label>{t('Pautan HTTPS atau laluan sekolah')}<input type="text" data-field="destination" aria-invalid={!validDestination(section.destination)} aria-describedby="st-target-help" value={section.destination || ''} onChange={e=>{setError('');update(d=>{d.sections[i].destination=e.target.value},true)}}/>
              <small id="st-target-help" className="st-help">{!validDestination(section.destination)&&t('Masukkan pautan HTTPS atau laluan sekolah.')}</small></label>}</>}
          {section?.layout==='toc'&&<small>{t('Tambah tajuk H2 atau H3 untuk menghasilkan isi kandungan.')}</small>}
          {notice&&<><label>{t('Pautan halaman')}<select value={notice.href} onChange={e=>update(d=>{d.notices[i].href=e.target.value},true)}>
            {notice.href && !pages.some(p=>p.publicPath===notice.href) && <option value={notice.href}>{notice.href} · {t('Semak pautan')}</option>}
            <option value="">{t('Tanpa pautan')}</option>{pages.filter(p=>p.publicPath).map(p=><option value={p.publicPath} key={p.id}>{p.name}</option>)}</select></label></>}
          {section&&<>
            {section.layout!=='divider'&&<BlockStyle index={i} draft={draft} update={update}/>}
            <Position order={draft.sections.map(row=>row.key)} selected={section.key} label={t('Kedudukan blok')}
              move={rows=>{const to=rows.indexOf(section.key);update(d=>{d.sections=moveTo(d.sections,i,to)},true);choose({type:'section',index:to})}}/>
            <button onClick={()=>insert('section','plain',i)}>{t('＋ Sisip sebelum')}</button>
            <button onClick={()=>insert('section','plain',i+1)}>{t('＋ Sisip selepas')}</button>
            {library.length>0&&<label>{t('Gambar rekod')}<select data-library value="" onChange={e=>{const image=library.find(p=>p.id===Number(e.target.value));if(image)attach(section.key,image)}}>
              <option value="">{t('Pilih gambar')}</option>{library.map(p=><option key={p.id} value={p.id}>{p.alt}</option>)}
            </select></label>}
          </>}
          {section&&<GalleryEditor key={section.key} record={draft.id}
            queue={queues[section.key]??[]} onQueueChange={items=>setQueues(all=>({...all,[section.key]:items}))} photos={section.photos} canUpload={draft.canUpload} busy={uploading||busy}
            onUpload={(photo,file)=>attach(section.key,uploaded(photo,file))}
            onChange={photos=>update(d=>{
              const row=d.sections.find(row=>row.key===section.key)
              if(row)row.photos=photos
            },true)} setBusy={active=>{uploadActive.current=active;setUploading(active)}}/>}
          <button className="st-primary" disabled={controlsDisabled} onClick={()=>void save()}>{t('Simpan draf')}</button>
        </div>}
        {panel==='Tetapan'&&<div className="st-form">
          {editable&&<><label>{t('Nama rekod')}<input value={draft.name} onChange={e=>update(d=>{d.name=e.target.value},false,true)}/></label>
          <label>{t('Tarikh')}<input type="date" value={draft.date} onChange={e=>update(d=>{d.date=e.target.value},true)}/></label></>}
          {!home&&editable&&<>
            <strong>{parentRow?.name||t('Peringkat utama')} › {draft.name}</strong>
            <details><summary>URL</summary><p>{draft.path}</p><small>{t('URL dikekalkan apabila dipindahkan. Tiada lencongan baharu.')}</small></details>
            <button onClick={()=>draft.publicPath?void copyLink(draft.publicPath,'URL disalin.'):copyReview()}>{draft.publicPath?t('Salin URL'):t('Salin pautan semakan peribadi')}</button>
            <small>{t('Halaman anak')} · {children.map(p=>p.name).join(', ')||t('Tiada')}</small>
            <small>{t('Pautan daripada rekod')} · {currentRow?.inbound?.join(', ')||t('Tiada')}</small>
            {admin?<><label>{t('Halaman induk')}<select value={draft.parent??''} onChange={e=>update(d=>{d.parent=Number(e.target.value)||undefined},true)}>
              <option value="">{t('Peringkat utama')}</option>{pages.filter(p=>p.id!==draft.id&&!p.archived&&['home','page'].includes(p.kind)).map(p=><option value={p.id} key={p.id}>{p.name}</option>)}
            </select></label>
            <button aria-pressed={!!draft.design.hideFromNavigation} onClick={()=>update(d=>{d.design.hideFromNavigation=!d.design.hideFromNavigation},true)}>
              {draft.design.hideFromNavigation?t('Tunjukkan dalam menu'):t('Sembunyikan daripada menu')}</button>
            <button disabled={!draft.design.archived&&(!!draft.publicPath||!!children.length)} onClick={()=>draft.design.archived?update(d=>{d.design.archived=false},true):setConfirm({action:'archive'})}>
              {draft.design.archived?t('Pulihkan halaman'):t('Arkibkan halaman')}</button>
            {draft.publicPath&&<small>{t('Tarik balik penerbitan sebelum mengarkibkan.')}</small>}
            {!!children.length&&<small>{t('Pindahkan halaman anak sebelum mengarkibkan.')}</small>}</>:<small>{t('Hanya pentadbir boleh memindah atau mengarkib halaman.')}</small>}
          </>}
          <button onClick={()=>void go('/staff/content/'+draft.id)}>{t('Butiran rekod')}</button>
          {admin&&<button onClick={()=>void go('/staff/site-links')}>{t('Navigasi dan pautan')}</button>}
          {release&&!canSchedule&&<p>{t(schedulingEnabled?'Penjadualan memerlukan laluan halaman yang layak.':'Penjadualan penerbitan belum diaktifkan. Hubungi pentadbir.')}</p>}
          {release&&schedule&&<p>{t(schedule.withdraw?'Penarikan berjadual':'Penerbitan berjadual')} · {new Date(schedule.dueAt).toLocaleString(ui+'-MY',{timeZone:'Asia/Kuala_Lumpur'})} MYT</p>}
          {release&&canSchedule&&<button onClick={()=>void go('/staff/schedule/'+draft.id)}>{t('Jadual penerbitan')}</button>}
          {release&&!home&&draft.publicPath&&<button onClick={()=>setConfirm({action:'unpublish'})}>{t('Tarik balik penerbitan')}</button>}
        </div>}
        {panel==='Akaun'&&<div className="st-list">
          <p className="st-info">{t(label)} · SJK(T) Sungai Buaya</p>
          {!!unplaced.length && <><h3>{t('Gambar belum diletakkan')}</h3>
            {!section && <p>{t('Pilih bahagian dalam Kandungan halaman dahulu.')}</p>}
            {unplaced.map(photo=><div key={photo.id}>
              <p>{photo.alt}</p>
              <button disabled={!section||uploading} onClick={()=>section&&attach(section.key,photo)}>{t('Tambah ke bahagian')} {section && i+1}</button>
              <button onClick={()=>setUnplaced(rows=>rows.filter(row=>row.id!==photo.id))}>{t('Abaikan gambar')}</button>
            </div>)}</>}
          <button onClick={copyReview}><Icon name="link"/>{t('Salin pautan semakan peribadi')}</button>
          <button onClick={()=>selectPanel('Sejarah')}><Icon name="history"/>{t('Sejarah versi')}</button>
          <button onClick={()=>void save()}><Icon name="check"/>{t('Simpan draf')}</button>
          <button onClick={()=>selectPanel('Tetapan')}><Icon name="settings"/>{t('Tetapan')}</button>
          <button onClick={()=>void go('/staff/records')}><Icon name="grid"/>{t('Semua rekod')}</button>
          {admin&&<button onClick={()=>void go('/staff/invitations')}><Icon name="people"/>{t('Akses guru')}</button>}
          <button onClick={()=>void go('/?lang='+lang)}><Icon name="world"/>{t('Laman sekolah')}</button>
          <button onClick={async()=>{
            if((creation.dirty||queued||unplaced.length)&&!window.confirm(t('Buang perubahan dan log keluar?')))return
            if(!await save())return
            const response=await staffFetch('/api/school-staff/logout',{method:'POST'})
            if(!response.ok)setError('Log keluar gagal.')
          }}><Icon name="exit"/>{t('Log keluar')}</button>
        </div>}
        {panel==='Sejarah'&&<div className="st-list st-history-list">
          <button onClick={()=>void go(currentLocation(draft.id)+'&field=history')}><Icon name="history"/>{t('Muat semula sejarah')}</button>
          {history.map(h=><button key={h.id} disabled={!release||h.id===revision} onClick={()=>setConfirm({action:'restore',version:h.id})}>
            <span>{new Date(h.time).toLocaleString(ui+'-MY',{timeZone:'Asia/Kuala_Lumpur',dateStyle:'medium',timeStyle:'medium'})}
            <small>#{h.id} · {h.published?t('Diterbitkan'):t('Draf')}</small><small>{h.title}</small>{changeLabel(h)}<small>{h.excerpt}</small></span></button>)}
        </div>}
        {panel==='Baharu'&&canCreate&&<form className="st-form st-create" onSubmit={e=>{
          e.preventDefault()
          if(!controlsDisabled)void run('create',undefined,form)
        }}>
          <fieldset disabled={controlsDisabled}>
            {creation.dirty&&<div className="st-working" role="status">
              <strong>{t('Belum disimpan')}</strong>
              <small>{t('Salinan sementara dalam tab ini sehingga muat semula atau log keluar.')}</small>
            </div>}
            <label>{t('Jenis')}<select value={form.kind} onChange={e=>creation.change({...form,kind:e.target.value})}><option value="notice">{t('Pengumuman')}</option><option value="activity">{t('Aktiviti')}</option><option value="page">{ui==='en'?'Page':ui==='ta'?'பக்கம்':'Halaman'}</option></select></label>
            {form.kind==='page'&&<label>{t('Halaman induk')}<select name="parent" value={form.parent??''} onChange={e=>creation.change({...form,parent:Number(e.target.value)||undefined})}><option value="">{t('Peringkat utama')}</option>{pages.filter(p=>!p.archived&&(p.kind==='page'||p.kind==='home')).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
            {form.kind==='page'&&<small>{proposedPath&&proposedPath!=='/'?proposedPath:'/halaman'}/…</small>}
            <label>{t('Tarikh')}<input name="date" type="date" required value={form.date} onChange={e=>creation.change({...form,date:e.target.value})}/></label>
            {locales.map(code=><div key={code}>
              <strong lang={code}>{languages[code]}</strong>
              <label>{t('Tajuk')}<input lang={code} name={code==='ms'?'title':'title-'+code} required={code==='ms'} maxLength={180} value={form.title[code]}
                onChange={e=>creation.change({...form,title:{...form.title,[code]:e.target.value}})}/></label>
              <label>{t('Teks')}<textarea lang={code} name={code==='ms'?'body':'body-'+code} rows={code==='ms'?5:3} required={code==='ms'} maxLength={5000} value={form.body[code]}
                onChange={e=>creation.change({...form,body:{...form.body,[code]:e.target.value}})}/></label>
            </div>)}
            <button className="st-primary">{t('Cipta draf')}</button>
            {creation.dirty&&<button type="button" onClick={()=>setDiscarding(true)}>{t('Buang perubahan')}</button>}
          </fieldset>
        </form>}
        </div>
        <div className="st-footer">
          <label>{languageLabel('interface')}
            <select name="ui" disabled={!hydrated} aria-label={languageLabel('interface')} value={ui} onChange={e=>setUI(locale(e.target.value))}>
              {locales.map(code=><option key={code} value={code} lang={code}>{languages[code]}</option>)}
            </select>
          </label>
          <label>{languageLabel('content')}
            <select name="lang" aria-label={languageLabel('content')} value={lang} disabled={controlsDisabled}
              onChange={async e=>{
                const next=locale(e.target.value)
                if(await save())setLang(next)
              }}>
              {locales.map(code=><option key={code} value={code} lang={code}>{code.toUpperCase()}</option>)}
            </select>
          </label>
        </div>
      </aside>
    </>}
    {discarding&&<Dialog label={t('Buang perubahan')} cancel={()=>setDiscarding(false)}>
      <h2>{t('Buang kandungan baharu?')}</h2>
      <p>{form.title[lang]||form.title.ms||t('Belum disimpan')}</p>
      <div className="st-row">
        <button data-safe onClick={()=>setDiscarding(false)}>{t('Batal')}</button>
        <button className="st-primary" onClick={()=>{creation.clear();setDiscarding(false);selectPanel('Halaman')}}>{t('Buang perubahan')}</button>
      </div>
    </Dialog>}
    {conflict&&<Conflict cancel={()=>{setConflict(undefined);setError('Versi tersimpan berubah')}} local={draft} remote={conflict} resolve={chosen=>{
      saved.current=conflict
      setRevision(conflict.revision)
      setConflict(undefined);setError('');setSelection(undefined);setPanel('Sisip')
      undo.current=[live.current];redo.current=[]
      if(JSON.stringify(chosen)!==JSON.stringify(conflict))mark(chosen,true)
      else{
        live.current=chosen;dirty.current=false;setPending(false);setMoves([1,0]);render(chosen);refresh()
      }
    }}/>}
    {confirm&&<Dialog label={t('Pengesahan')} cancel={()=>setConfirm(undefined)}>
      <h2>{confirm.action==='archive'?t('Arkibkan halaman'):confirm.action==='duplicate'?t('Salin sebagai draf peribadi?'):confirm.action==='restore'?t('Pulihkan sebagai draf?'):confirm.action==='unpublish'?t('Tarik balik penerbitan?'):confirm.action==='publish'?t('Terbitkan perubahan?'):t('Hantar untuk semakan?')}</h2>
      <p>{draft.name} · {t('Versi')} {confirm.version??revision}</p>
      {confirmHome && <HomeConfirmation source="page" ui={ui} lang={lang} revision={revision} expectedBoard={reviewedBoard} confirm={setHomeCompanion}/>}
      {version&&<div className="st-history-card"><strong>{version.title}</strong>{changeLabel(version)}<p>{version.excerpt}</p><small>{t('Bahagian')} · {version.count}</small></div>}
      <p>{confirm.action==='archive'?t('Pulihkan daripada Arkib halaman.'):confirm.action==='duplicate'?t('Teks dan gambar asal arkib akan disalin. Muat naik peribadi perlu dilampirkan semula.'):confirm.action==='publish'?t('Perubahan akan dipaparkan kepada pelawat dalam persekitaran ini.'):confirm.action==='unpublish'?t('Kandungan akan dikeluarkan daripada laman.'):t('Perubahan ini kekal peribadi.')}</p>
      <div className="st-row"><button data-safe onClick={()=>setConfirm(undefined)}>{t('Batal')}</button><button className="st-primary" disabled={controlsDisabled || (confirmHome && !homeCompanion)} onClick={()=>void run(confirm.action,confirm.version)}>{t('Sahkan')}</button></div>
    </Dialog>}
  </main></StudioLanguage.Provider>
}
