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
  return (
    <div className="author-order">
      <button type="button" aria-label={`Naikkan ${label}`} aria-disabled={index === 0 || disabled}
        onClick={() => { if (index > 0 && !disabled) onMove(index - 1) }}>Naikkan</button>
      <button type="button" aria-label={`Turunkan ${label}`} aria-disabled={index === count - 1 || disabled}
        onClick={() => { if (index < count - 1 && !disabled) onMove(index + 1) }}>Turunkan</button>
      <button type="button" aria-label={`Buang ${label}`} disabled={disabled} onClick={onRemove}>Buang</button>
    </div>
  )
}

export function GalleryEditor({ record, photos, canUpload, busy, onChange, onUpload, setBusy }: {
  record: number; photos: Photo[]; canUpload: boolean; busy: boolean
  onUpload?: (photo: Photo) => void
  onChange: (photos: Photo[]) => void; setBusy: (busy: boolean) => void
}) {
  const id = useId()
  const picker = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [queue, setQueue] = useState<{ key: string; file: File; alt: string }[]>([])
  const cancelled = useRef(false)
  const [message, setMessage] = useState('')
  const [announcement, setAnnouncement] = useState('')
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
    cancelled.current = false
    setSending(true)
    setBusy(true)
    try {
      if (queue.length + photos.length > 100) { setMessage('Maksimum 100 gambar bagi setiap galeri.'); return }
      const next = [...photos]
      for (const [index, item] of queue.entries()) {
        setProgress((index+1)+' / '+queue.length)
        const result = await uploadStaffFile({ record, alt: item.alt.trim(), file:item.file, kind:'photo' })
        if (cancelled.current) {
          setMessage('Muat naik dihentikan. Gambar yang belum ditambah masih dipilih.')
          return
        }
        if (onUpload) onUpload(result)
        else if (!next.some(photo=>photo.id===result.id)) {
          next.push(result)
          onChange([...next])
        }
        setQueue(rows => rows.filter(row => row.key !== item.key))
      }
      setAnnouncement('Muat naik selesai.')
      if (picker.current) picker.current.value = ''
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Muat naik gagal.')
    } finally {
      setSending(false)
      setBusy(false)
    }
  }

  return (
    <div className="author-gallery" aria-labelledby={id}>
      <h4 id={id} tabIndex={-1} ref={heading}>Galeri gambar</h4>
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
                }
              }} key={`${photo.id}:${photos.slice(0, index).filter((item) => item.id === photo.id).length}`}>
              <span>{index + 1}. {photo.alt}</span>
              <OrderButtons label={`gambar ${index + 1}`} index={index} count={photos.length} disabled={busy}
                onMove={(to) => {
                  onChange(reorder(photos, index, to))
                  setAnnouncement(`Gambar ${index + 1} dipindahkan ke kedudukan ${to + 1}.`)
                }}
                onRemove={() => {
                  onChange(photos.filter((_, position) => position !== index))
                  heading.current?.focus()
                  setAnnouncement(`Gambar ${index + 1} dibuang daripada galeri.`)
                }} />
            </li>
          ))}
        </ol>
      )}
      {canUpload && photos.length < 100 && (
        <div className="author-upload">
          <label>Fail gambar<input type="file" multiple accept="image/jpeg,image/png,image/webp" ref={picker} disabled={busy}
            onChange={event => {
              const files = Array.from(event.target.files ?? [])
              setMessage('')
              if (files.length + photos.length > 100) {
                event.target.value = ''
                setQueue([])
                setMessage('Maksimum 100 gambar bagi setiap galeri.')
                return
              }
              setQueue(files.map(file => ({ key: crypto.randomUUID(), file, alt: '' })))
            }} /></label>
          {queue.map(item => <label key={item.key}>Teks alternatif · {item.file.name}
            <input value={item.alt} onChange={event => {
              const alt = event.currentTarget.value
              setQueue(rows => rows.map(row => row.key === item.key ? { ...row, alt } : row))
            }} maxLength={300} disabled={busy} />
          </label>)}
          {sending && <button type="button" onClick={() => { cancelled.current = true }}>Hentikan muat naik</button>}
          <button type="button" onClick={upload} disabled={busy}>{sending ? 'Memuat naik '+progress : 'Tambah gambar'}</button>
        </div>
      )}
      {message && <p role="alert" className="author-error">{message}</p>}
      <p role="status" className="author-sr-only">{announcement}</p>
    </div>
  )
}
