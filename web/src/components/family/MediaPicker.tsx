import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { Board, Lang } from '@/domain/family'
import { blockedUpload } from '@/domain/family-archive'
import { MediaContext, PermissionNotice, mediaText } from './PermissionNotice'
import { ArchiveSearch } from './ArchiveSearch'
import type { LibraryItem } from '@/domain/family-media'
import { openFamilyUpload, staffFetch } from '@/lib/staff/session'
import { Icon, Thumbnail } from './StudioControls'
import { translator } from './labels'
import { useReviewField } from './ReviewFields'
import './family-media.css'

export { MediaContext, mediaText }
type Choice = Pick<LibraryItem, 'src' | 'name' | 'pending'>
type SelectFiles = (sources: Choice[]) => void
export type Batch = { files: (File | {archive:string; name:string})[]; duplicate?:boolean; picked: Choice[]; apply: SelectFiles; pdf: boolean; request?: XMLHttpRequest }
type Pending = { index: number; length: number; name: string; percent: number; files:Batch['files']; error?: string }


function QueueFile({file,position}:{file:Batch['files'][number];position:number}){
  const preview=useRef<HTMLImageElement>(null)
  useEffect(()=>{
    const image=preview.current
    if(!image||!('size' in file))return
    const url=URL.createObjectURL(file)
    image.src=url
    return ()=>URL.revokeObjectURL(url)
  },[file])
  return <li aria-current={position===0?'step':undefined}>
    {'size' in file&&/^image\/(jpeg|webp|png)$/u.test(file.type)
      // eslint-disable-next-line @next/next/no-img-element
      ? <img ref={preview} alt="" width="36" height="36"/>
      : <Icon name="file"/>}
    <span>{file.name}</span><b>{position<0?'✓':position===0?'…':''}</b>
  </li>
}

export function useUploadQueue(ui: Lang, lock: (busy: boolean) => void, notify: (message: string) => void) {
  const [pending, setPending] = useState<Pending>()
  const [names,setNames]=useState(new Map<string,string>())
  const remember=useCallback((items:Choice[])=>setNames(previous=>{
    const next=new Map(previous)
    for(const item of items) next.set(item.src,item.name)
    return next
  }),[])
  const active = useRef<Batch | null>(null)
  const t = translator(ui)
  const tr = mediaText(ui)
  function cancel() {
    const batch = active.current
    active.current = null
    batch?.request?.abort()
    setPending(undefined)
    lock(false)
  }
  useEffect(() => () => {
    const batch = active.current
    if (batch) {
      active.current = null
      batch.request?.abort()
      lock(false)
    }
  }, [lock])
  function next(batch: Batch) {
    if (active.current !== batch) return
    const index = batch.picked.length
    if (index === batch.files.length) {
      active.current = null
      setPending(undefined)
      lock(false)
      remember(batch.picked)
      batch.apply(batch.picked)
      if (batch.duplicate && !batch.picked.some(item=>item.pending)) notify(tr('Fail yang sama digunakan semula.','Reused an existing file.','ஏற்கெனவே உள்ள கோப்பு பயன்படுத்தப்பட்டது.'))
      return
    }
    const file = batch.files[index]
    const status = { index, length: batch.files.length, name: file.name, percent: 0, files:batch.files }
    setPending(status)
    const data = new FormData()
    if ('archive' in file) {
      data.append('archive',file.archive)
      data.append('permission','confirmed')
    } else data.append('file', file)
    data.append('kind', batch.pdf ? 'pdf' : 'photo')
    const request = openFamilyUpload()
    batch.request = request
    request.timeout = 90000
    request.responseType = 'json'
    request.upload.onprogress = event => {
      if (active.current === batch && event.lengthComputable) {
        setPending({...status, percent: Math.round(event.loaded * 100 / event.total)})
      }
    }
    function failed(reason?: string) {
      if (active.current === batch) setPending({...status, error: reason || t('error')})
    }
    request.onload = () => {
      if (request.status !== 200 || !request.response?.src) return failed(request.response?.error)
      if (request.response.duplicate) batch.duplicate = true
      batch.picked.push({src:request.response.src,name:request.response.name || file.name,pending:request.response.pending})
      next(batch)
    }
    request.onerror = request.ontimeout = () => failed()
    request.send(data)
  }
  function upload(batch: Batch, limit: number) {
    if (active.current || !batch.files.length) return
    if (batch.files.length > limit) return notify(t('photos') + ' · ' + batch.files.length + ' > ' + limit)
    const invalid = batch.files.find(file => 'size' in file && (!file.size || file.size > 10 * 1024 * 1024))
    if (invalid) return notify(invalid.name + ' · ' + t('limit'))
    active.current = batch
    notify('')
    lock(true)
    next(batch)
  }
  const status = pending && <div className="fm-progress">
    <strong role="status">{pending.index + 1} / {pending.length} · {pending.name}</strong>
    {pending.error ? <small role="alert">{pending.error}</small> :
      <progress value={pending.percent} max={100} aria-label={pending.name}/>}
    <ol className="fm-queue">{pending.files.map((file,i)=><QueueFile key={i} file={file} position={i-pending.index}/>)}</ol>
    <div className="fs-between">
      {pending.error && <button className="fs-action" onClick={() => active.current && next(active.current)}>{t('retry')}</button>}
      <button className="fs-action" onClick={cancel}>{tr('Batal','Cancel','ரத்து செய்')}</button>
    </div>
  </div>
  return {upload, status, names, remember}
}

export function uses(board: Board, src: string) {
  const entries: string[] = []
  for (const slide of board.slides) {
    if (slide.src === src || slide.mobile === src) entries.push(Object.values(slide.alt).join(' '))
  }
  for (const story of board.stories) {
    for (const photo of story.photos) {
      if (photo.src === src) entries.push([...Object.values(story.title), ...Object.values(photo.alt), ...Object.values(photo.caption ?? {})].join(' '))
    }
    if (story.pdf === src || story.document?.poster === src) entries.push(Object.values(story.document?.title ?? story.title).join(' '))
    if (story.video?.poster === src) entries.push(Object.values(story.video.title).join(' '))
  }
  if (board.settings?.crest === src) entries.push('Lencana crest')
  return entries
}

export function MediaPicker({text, apply:place, many = 1, pdf = false, gallery = false, direct=false, reviewField}: {
  reviewField?:string
  text: string; apply: SelectFiles; many?: number; pdf?: boolean; gallery?:boolean; direct?:boolean
}) {
  const {upload, board, ui, pending, remember} = useContext(MediaContext)!
  const field=useReviewField()
  const [refused,refuse]=useState<Choice>()
  function apply(items:Choice[]) {
    const blocked=blockedUpload(items,pending,gallery || pdf)
    refuse(blocked)
    if (!blocked) place(items)
  }
  const [open, show] = useState(false)
  const [archive, browseArchive] = useState(false)
  const [query, search] = useState('')
  const [items, load] = useState<LibraryItem[]>()
  const [error, fail] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const tr = mediaText(ui)
  const t = translator(ui)
  async function browse() {
    show(true)
    fail(false)
    load(undefined)
    try {
      const result = await staffFetch('/staff/family/upload', {cache:'no-store'})
      if (!result.ok) throw new Error()
      const {items}: {items:LibraryItem[]} = await result.json()
      remember(items)
      load(items.filter(item => item.src.endsWith(pdf ? '.pdf' : '.webp')))
    } catch { fail(true) }
  }
  const matches = items?.map(item => ({...item, uses:uses(board, item.src)})).filter(item =>
    [item.name, ...item.uses].join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const library = tr('Pustaka','Library','நூலகம்')
  return <div className="fm-picker" onDragOver={event=>{
    if(event.dataTransfer.types.includes('Files')){event.preventDefault();event.currentTarget.dataset.drop='true'}
  }} onDragLeave={event=>{if(!(event.relatedTarget instanceof Node)||!event.currentTarget.contains(event.relatedTarget))delete event.currentTarget.dataset.drop}}
    onDrop={event=>{
      event.preventDefault()
      delete event.currentTarget.dataset.drop
      if(!many||event.currentTarget.closest('fieldset:disabled'))return
      const files=Array.from(event.dataTransfer.files)
      if(files.length)upload({files,picked:[],pdf,apply},many)
    }}>
    <input ref={input} type="file" hidden aria-label={text} multiple={many > 1}
      accept={pdf ? 'application/pdf' : 'image/jpeg,image/png,image/webp'} onChange={event => {
        const files = Array.from(event.currentTarget.files ?? [])
        event.currentTarget.value = ''
        show(false)
        upload({files, picked:[], pdf, apply}, many)
      }}/>
    <div className="fm-actions">
      <button {...(reviewField && field(reviewField))} className="fs-action" title={tr('Pilih atau lepas fail di sini','Choose or drop files here','கோப்பைத் தேர்ந்தெடுக்கவும் அல்லது இங்கே விடவும்')} disabled={many < 1} onClick={() => input.current?.click()}><Icon name="upload"/>{text}</button>
      {!direct&&<button className="fs-action" disabled={many < 1} aria-label={library + ' · ' + text}
        aria-expanded={open} onClick={() => open ? show(false) : void browse()}>{library}</button>}
    </div>
    {refused && <PermissionNotice key={refused.src} item={refused} replace={()=>input.current?.click()}
      resolved={()=>{refuse(undefined);if(open)void browse()}}/>}
    {open && <div className="fm-library">
      {!pdf && <div className="fm-actions">
        <button aria-pressed={!archive} onClick={()=>browseArchive(false)}>{tr('Muat naik','Uploads','பதிவேற்றங்கள்')}</button>
        <button aria-pressed={archive} onClick={()=>browseArchive(true)}>{tr('Arkib sekolah','School archive','பள்ளிக் காப்பகம்')}</button>
      </div>}
      {archive ? <ArchiveSearch tr={tr} copy={item=>{
        show(false)
        upload({files:[{archive:item.src,name:item.sources[0].page}],picked:[],pdf:false,apply},1)
      }}/> : <>
      <label>{tr('Cari fail atau keterangan','Search files or descriptions','கோப்பு அல்லது விளக்கம் தேடு')}
        <input type="search" value={query} onChange={event => search(event.target.value)}/></label>
      {error ? <button className="fs-action" onClick={browse}>{t('retry')}</button>
        : !matches ? <small role="status">{t('wait')}</small>
        : matches.length === 0 ? <small role="status">{tr('Tiada fail','No matching files','கோப்புகள் இல்லை')}</small>
        : <div className="fm-matches">{matches.map(item =>
          <button key={item.src} className="fs-list-item" onClick={() => { show(false); apply([item]) }}>
            <span className="fs-thumb">{pdf ? <Icon name="file"/> : <Thumbnail src={item.src}/>}</span>
            <span><strong>{item.name}</strong>
              {(item.pending || pending.has(item.src)) && <small>{tr('Menunggu izin','Permission pending','அனுமதி நிலுவையில்')}</small>}
              <small>{item.created.slice(0,10)} · {Math.ceil(item.bytes / 1024)} KB</small>
              <small>{item.width > 0 && item.width + '×' + item.height + ' · '}{tr('Digunakan','Uses','பயன்பாடு')} {item.uses.length}</small>
            </span>
            <Icon name={!gallery && (item.pending || pending.has(item.src)) ? 'lock' : 'add'}/>
          </button>)}</div>}
      </>}
    </div>}
  </div>
}
