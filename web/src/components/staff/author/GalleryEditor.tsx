import { FilePreview } from '../FilePreview'
import { useStaffText } from '../StaffHeader'
import { Thumbnail } from '@/components/family/StudioControls'
import { useLabels } from '../studio/labels'
import { uploadStaffFile } from '@/lib/staff/upload'
import { useId, useRef, useState } from 'react'
import type { Photo } from './AuthorTypes'

export function reorder<T>(rows: T[], from: number, to: number): T[] {
  const result = [...rows]
  result[from] = rows[to]
  result[to] = rows[from]
  return result
}

export function OrderButtons({ label, index, count, disabled, onMove, onRemove }: {
  label: string; index: number; count: number; disabled?: boolean; onMove: (index: number) => void; onRemove: () => void
}) {
  const t=useLabels()
  return (
    <div className="author-order">
      <button type="button" aria-label={t('Naikkan')+' '+label} aria-disabled={index === 0 || disabled}
        onClick={() => { if (index > 0 && !disabled) onMove(index - 1) }}>{t('Naikkan')}</button>
      <button type="button" aria-label={t('Turunkan')+' '+label} aria-disabled={index === count - 1 || disabled}
        onClick={() => { if (index < count - 1 && !disabled) onMove(index + 1) }}>{t('Turunkan')}</button>
      <button type="button" aria-label={t('Buang')+' '+label} disabled={disabled} onClick={onRemove}>{t('Buang')}</button>
    </div>
  )
}

export type QueuedPhoto = { key:string; file:File; alt:string }

export function GalleryEditor({ record, photos, canUpload, busy, onChange, onUpload, setBusy, queue=[], onQueueChange }: {
  queue?: QueuedPhoto[]
  onQueueChange?: (queue:QueuedPhoto[])=>void
  record: number; photos: Photo[]; canUpload: boolean; busy: boolean
  onUpload?: (photo: Photo, file: File) => void
  onChange: (photos: Photo[]) => void; setBusy: (busy: boolean) => void
}) {
  const t=useLabels()
  const id = useId()
  const picker = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const {t:label}=useStaffText()
  const [local, setLocal]=useState<QueuedPhoto[]>([])
  if (!onQueueChange) queue=local
  const setQueue=onQueueChange??setLocal
  const request = useRef<AbortController|null>(null)
  const [message, setMessage] = useState('')
  const [announcement, announce] = useState<{ids:string;label:string}>()
  const ids=(rows:Photo[])=>rows.map(row=>row.id).join(',')
  function feedback(rows:Photo[],label:string) { announce({ids:ids(rows),label}) }
  const [progress, setProgress] = useState('')
  const [sending, setSending] = useState(false)

  async function upload() {
    if (busy || photos.length >= 100) return
    if (!queue.length || queue.some(item => !item.alt.trim())) {
      setMessage('Pilih fail dan masukkan teks alternatif untuk setiap gambar.')
      if (!queue.length) picker.current?.focus()
      return
    }
    setMessage('')
    const controller=request.current=new AbortController()
    setSending(true)
    setBusy(true)
    try {
      if (queue.length + photos.length > 100) { setMessage('Maksimum 100 gambar bagi setiap galeri.'); return }
      const next = [...photos]
      for (const [index, item] of queue.entries()) {
        setProgress((index+1)+' / '+queue.length)
        const result = await uploadStaffFile({ record, alt: item.alt.trim(), file:item.file, kind:'photo', signal:controller.signal })
        if (controller.signal.aborted) {
          setMessage('Muat naik dihentikan. Gambar yang belum ditambah masih dipilih.')
          return
        }
        if (onUpload) onUpload(result,item.file)
        if (!next.some(photo=>photo.id===result.id)) {
          next.push(onUpload ? result : {...result,file:item.file})
          if(!onUpload) onChange([...next])
        }
        setQueue(queue.slice(index+1))
      }
      feedback(next,'Muat naik selesai.')
      if (picker.current) picker.current.value = ''
    } catch (error) {
      setMessage(controller.signal.aborted ? 'Muat naik dihentikan. Gambar yang belum ditambah masih dipilih.'
        : error instanceof Error ? error.message : 'Muat naik gagal.')
    } finally {
      request.current=null
      setSending(false)
      setBusy(false)
    }
  }

  return (
    <div className="author-gallery" aria-labelledby={id}>
      <h4 id={id} tabIndex={-1} ref={heading}>{t('Galeri gambar')}</h4>
      {photos.length > 0 && (
        <ol>
          {photos.map((photo, index) => (
            <li draggable={!busy} onDragStart={e=>e.dataTransfer.setData('application/x-school-photo',String(index))}
              onDragOver={e=>e.preventDefault()} onDrop={e=>{
                e.preventDefault()
                const from=e.dataTransfer.getData('application/x-school-photo')
                if(!busy && /^\d+$/.test(from) && Number(from)<photos.length) {
                  const sorted=[...photos]
                  sorted.splice(index,0,sorted.splice(Number(from),1)[0])
                  onChange(sorted)
                  feedback(sorted,'Susunan gambar dikemas kini.')
                }
              }} key={`${photo.id}:${photos.slice(0, index).filter((item) => item.id === photo.id).length}`}>
              <span className="st-picture">{photo.file?<FilePreview file={photo.file}/>:photo.src&&<Thumbnail src={photo.src}/>}{photo.alt}
                {!onUpload&&<small>{photo.file?label('Dimuat naik · Simpan draf','Uploaded · Save draft','பதிவேற்றியது · வரைவைச் சேமி'):label('Disimpan','Saved','சேமிக்கப்பட்டது')}</small>}</span>
              <OrderButtons label={t('Gambar')+' '+(index+1)} index={index} count={photos.length} disabled={busy}
                onMove={(to) => {
                  const next=reorder(photos,index,to)
                  onChange(next)
                  feedback(next,'Susunan gambar dikemas kini.')
                }}
                onRemove={() => {
                  const next=photos.filter((_, position) => position !== index)
                  onChange(next)
                  heading.current?.focus()
                  feedback(next,'Gambar dibuang daripada galeri.')
                }} />
            </li>
          ))}
        </ol>
      )}
      {canUpload && photos.length < 100 && (
        <div className="author-upload">
          <label>{t('Fail gambar')}<input type="file" multiple accept="image/jpeg,image/png,image/webp" ref={picker} disabled={busy}
            onChange={event => {
              const files = Array.from(event.target.files ?? [])
              setMessage('');announce(undefined)
              event.target.value = ''
              if (files.length + photos.length + queue.length > 100) {
                setMessage('Maksimum 100 gambar bagi setiap galeri.')
                return
              }
              setQueue([...queue,...files.map(file => ({ key: crypto.randomUUID(), file, alt: '' }))])
            }} /></label>
          {queue.map((item,index) => <div className="staff-queued-file" key={item.key}>
            <FilePreview file={item.file}/>
            <small>{sending&&index===0?t('Memuat naik')+' '+progress:label('Belum dimuat naik','Pending upload','பதிவேற்றப்படவில்லை')}</small>
            <label>{t('Teks alternatif')} · {item.file.name}
            <input value={item.alt} onChange={event => {
              const alt = event.currentTarget.value
              setMessage('')
              setQueue(queue.map(row => row.key === item.key ? { ...row, alt } : row))
            }} maxLength={300} disabled={busy} />
          </label>
            <button type="button" disabled={busy} onClick={()=>{setMessage('');setQueue(queue.filter(row=>row.key!==item.key))}}>
              {label('Batal','Cancel','ரத்து செய்')} · {item.file.name}
            </button>
          </div>)}
          {sending && <button type="button" onClick={() => request.current?.abort()}>{t('Hentikan muat naik')}</button>}
          <button type="button" onClick={upload} disabled={busy}>{sending ? t('Memuat naik')+' '+progress : message&&queue.length ? label('Cuba lagi','Retry upload','மீண்டும் பதிவேற்று') : t('Tambah gambar')}</button>
        </div>
      )}
      {message && <p role="alert" className="author-error">{t(message)}</p>}
      <p role="status" className="author-sr-only">{announcement?.ids===ids(photos)&&t(announcement.label)}</p>
    </div>
  )
}
