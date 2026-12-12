'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'

const retryMessage = 'Muat naik gagal. Fail masih dipilih. Cuba lagi.'

export function PrivateMediaUpload({ recordId, firstPage }: { recordId: number | string; firstPage: boolean }) {
  const router = useRouter()
  const [kind, setKind] = useState<'photo' | 'document'>('photo')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ message: string; failed: boolean }>()
  const isDocument = kind === 'document'

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const fields = new FormData(form)
    fields.delete('kind')
    setBusy(true)
    setResult(undefined)
    try {
      const response = await fetch('/staff/author/upload', { method: 'POST', body: fields })
      const data = await response.json().catch(() => undefined)
      if (!response.ok || !Number.isSafeInteger(data?.id)) {
        setResult({ message: typeof data?.message === 'string' ? data.message : retryMessage, failed: true })
        return
      }
      form.reset()
      setResult({ message: 'Fail disimpan dalam media persendirian.', failed: false })
      if (firstPage) router.refresh()
      else router.replace(`/staff/media/${recordId}`)
    } catch {
      setResult({ message: retryMessage, failed: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form action="/staff/author/upload" method="post" encType="multipart/form-data" onSubmit={upload} aria-busy={busy}>
      <input type="hidden" name="record" value={recordId} />
      <label>
        <span id="staff-media-kind-label">Jenis fail</span>
        <select name="kind" value={kind} disabled={busy} aria-labelledby="staff-media-kind-label"
          onChange={(event) => { setKind(event.target.value === 'document' ? 'document' : 'photo'); setResult(undefined) }}>
          <option value="photo">Gambar</option>
          <option value="document">Dokumen PDF</option>
        </select>
      </label>
      <label>
        {isDocument ? 'Pilih dokumen PDF' : 'Pilih gambar'}
        <input key={kind} name={kind} type="file" required disabled={busy}
          aria-describedby="staff-media-size"
          accept={isDocument ? 'application/pdf,.pdf' : 'image/jpeg,image/png,image/webp'} />
      </label>
      <p id="staff-media-size">Saiz maksimum 10 MB.</p>
      <label>
        {isDocument ? 'Tajuk dokumen' : 'Teks alternatif gambar'}
        <input key={`text-${kind}`} name="alt" required maxLength={300} disabled={busy} />
      </label>
      <button type="submit" disabled={busy}>{busy ? 'Sedang memuat naik…' : 'Muat naik fail'}</button>
      {result && <p role={result.failed ? 'alert' : 'status'}>{result.message}</p>}
    </form>
  )
}
