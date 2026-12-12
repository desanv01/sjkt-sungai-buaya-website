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
  const [sending, setSending] = useState(false)

  async function upload() {
    if (busy || photos.length >= 100) return
    const file = picker.current?.files?.[0]
    if (!file || !alt.trim()) {
      setMessage('Pilih fail dan masukkan teks alternatif.')
      if (!file) picker.current?.focus()
      return
    }
    const data = new FormData()
    data.set('record', String(record))
    data.set('alt', alt)
    data.set('photo', file)
    setMessage('')
    setSending(true)
    setBusy(true)
    try {
      const response = await fetch('/staff/author/upload', { method: 'POST', body: data })
      const result = await response.json()
      if (!response.ok) {
        setMessage(result.message ?? 'Muat naik gagal. Cuba lagi.')
        return
      }
      if (photos.some((photo) => photo.id === result.id)) {
        setMessage('Gambar ini sudah ada dalam galeri.')
        return
      }
      onChange([...photos, { id: result.id, alt: result.alt }])
      setAnnouncement(`Gambar ${photos.length + 1} ditambah. Simpan draf untuk menyemaknya.`)
      if (picker.current) picker.current.value = ''
      setAlt('')
    } catch {
      setMessage('Muat naik gagal. Fail masih dipilih. Cuba lagi.')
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
            <li key={`${photo.id}:${photos.slice(0, index).filter((item) => item.id === photo.id).length}`}>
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
          <label>Fail gambar<input type="file" accept="image/jpeg,image/png,image/webp" ref={picker} disabled={busy} /></label>
          <label>Teks alternatif
            <input value={alt} onChange={(event) => setAlt(event.target.value)} maxLength={300} disabled={busy} />
          </label>
          <button type="button" onClick={upload} disabled={busy}>{sending ? 'Memuat naik…' : 'Tambah gambar'}</button>
        </div>
      )}
      {message && <p role="alert" className="author-error">{message}</p>}
      <p role="status" className="author-sr-only">{announcement}</p>
    </div>
  )
}
