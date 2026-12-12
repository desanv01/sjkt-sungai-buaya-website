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

export function GalleryEditor({ record, photos, canUpload, busy, onChange, setBusy }: {
  record: number; photos: Photo[]; canUpload: boolean; busy: boolean
  onChange: (photos: Photo[]) => void; setBusy: (busy: boolean) => void
}) {
  const id = useId()
  const picker = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [alt, setAlt] = useState('')
  const [message, setMessage] = useState('')
  const [announcement, setAnnouncement] = useState('')
  const [progress, setProgress] = useState('')
  const [sending, setSending] = useState(false)

  async function upload() {
    if (busy || photos.length >= 100) return
    const file = picker.current?.files?.[0]
    if (!file || !alt.trim()) {
      setMessage('Pilih fail dan masukkan teks alternatif.')
      if (!file) picker.current?.focus()
      return
    }
    setMessage('')
    setSending(true)
    setBusy(true)
    try {
      const files = Array.from(picker.current?.files ?? [])
      if (files.length + photos.length > 100) { setMessage('Maksimum 100 gambar bagi setiap galeri.'); return }
      const next = [...photos]
      for (const [index, selected] of files.entries()) {
        setProgress((index+1)+' / '+files.length)
        const result = await uploadStaffFile({ record, alt: files.length > 1 ? alt+' '+(index+1) : alt, file:selected, kind:'photo' })
        if (!next.some(photo=>photo.id===result.id)) {
          next.push({id:result.id,alt:result.alt})
          onChange([...next])
        }
      }
      setAnnouncement((next.length-photos.length)+' gambar ditambah.')
      if (picker.current) picker.current.value = ''
      setAlt('')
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
          <label>Fail gambar<input type="file" multiple accept="image/jpeg,image/png,image/webp" ref={picker} disabled={busy} /></label>
          <label>Teks alternatif
            <input value={alt} onChange={(event) => setAlt(event.target.value)} maxLength={300} disabled={busy} />
          </label>
          <button type="button" onClick={upload} disabled={busy}>{sending ? 'Memuat naik '+progress : 'Tambah gambar'}</button>
        </div>
      )}
      {message && <p role="alert" className="author-error">{message}</p>}
      <p role="status" className="author-sr-only">{announcement}</p>
    </div>
  )
}
