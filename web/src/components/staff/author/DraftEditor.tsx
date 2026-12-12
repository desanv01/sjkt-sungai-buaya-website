'use client'

import { useRef, useState, useTransition, type FormEvent } from 'react'
import Link from 'next/link'
import { createAuthorDraft, saveAuthorDraft } from '@/app/(staff)/staff/author/actions'
import type { DraftForm, DraftSection, Photo } from './AuthorTypes'
import { GalleryEditor, OrderButtons, reorder } from './GalleryEditor'

function textPair(data: FormData, name: string) {
  return { ms: String(data.get(`${name}-ms`) ?? ''), ta: String(data.get(`${name}-ta`) ?? '') }
}

export function NewDraft({ kind }: { kind: 'notice' | 'activity' }) {
  const [message, setMessage] = useState('')
  const [pending, startTransition] = useTransition()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setMessage('')
    startTransition(async () => {
      setMessage(await createAuthorDraft({ kind, title: textPair(data, 'title'), body: textPair(data, 'body'), date: data.get('date') }))
    })
  }

  return (
    <>
      <h2>{kind === 'notice' ? 'Notis baharu' : 'Aktiviti baharu'}</h2>
      <form className="author-form" onSubmit={submit}>
        <label>Tajuk Bahasa Melayu<input name="title-ms" required maxLength={180} /></label>
        <label>Tajuk Tamil<input name="title-ta" lang="ta" maxLength={180} /></label>
        <label>Tarikh<input type="date" name="date" required /></label>
        <label>Teks Bahasa Melayu<textarea name="body-ms" required maxLength={5000} /></label>
        <label>Teks Tamil<textarea name="body-ta" lang="ta" maxLength={5000} /></label>
        {message && <p role="alert">{message}</p>}
        <p>Selepas menyimpan draf, anda boleh menambah dan menyusun gambar.</p>
        <button className="author-primary" type="submit" disabled={pending}>{pending ? 'Menyimpan…' : 'Simpan draf'}</button>
      </form>
    </>
  )
}

export function DraftEditor({ draft }: { draft: DraftForm }) {
  const [sections, setSections] = useState(draft.sections)
  const [dirty, setDirty] = useState(false)
  const [message, setMessage] = useState('')
  const [announcement, setAnnouncement] = useState('')
  const [uploading, setUploading] = useState(false)
  const [pending, startTransition] = useTransition()
  const form = useRef<HTMLFormElement>(null)
  const nextKey = useRef(0)

  function updateSection(key: string, change: Partial<DraftSection>) {
    setDirty(true)
    setSections((rows) => rows.map((row) => row.key === key ? { ...row, ...change } : row))
  }

  function focusField(id: string) {
    requestAnimationFrame(() => {
      const field = form.current?.querySelector<HTMLElement>(`[id="${CSS.escape(id)}"]`)
      field?.focus()
    })
  }

  function add() {
    setDirty(true)
    const key = `new-${++nextKey.current}`
    setSections((rows) => [...rows, { key, text: { ms: '', ta: '' }, photos: [] }])
    setAnnouncement(`Blok ${sections.length + 1} ditambah.`)
    focusField(`block-${key}`)
  }

  function remove(index: number) {
    setDirty(true)
    const next = sections[index + 1] ?? sections[index - 1]
    setSections((rows) => rows.filter((_, at) => index !== at))
    setAnnouncement(`Blok ${index + 1} dibuang daripada draf.`)
    focusField(next ? `block-${next.key}` : 'add-block')
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= sections.length) return
    setDirty(true)
    setSections((rows) => reorder(rows, from, to))
    setAnnouncement(`Blok ${from + 1} dipindahkan ke kedudukan ${to + 1}.`)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const archiveEdits = draft.archive.map((_, index) => String(data.get(`archive-${index}`) ?? ''))
    const changedArchive = archiveEdits.some((value, index) => value !== draft.archive[index].value)
    setMessage('')
    startTransition(async () => {
      setMessage(await saveAuthorDraft(draft.id, {
        expectedRevision: draft.revision, name: data.get('name'), title: textPair(data, 'title'), date: data.get('date'),
        sections: sections.map(({ id, text, photos }) => ({ id, text, photos: photos.map((photo) => photo.id) })),
        archiveEdits: changedArchive ? archiveEdits : undefined,
      }))
    })
  }

  return (
    <>
      <nav className="author-links" aria-label="Pilihan draf">
        {draft.canPreview && <Link href={`/staff/preview/${draft.id}`} prefetch={false}>Pratonton penuh</Link>}
        <Link href={`/staff/content/${draft.id}`} prefetch={false}>Semakan dan sejarah versi</Link>
      </nav>
      <form className="author-form" ref={form} onSubmit={submit}>
        <p role="status" className="author-sr-only">{announcement}</p>
        {dirty && <p className="author-unsaved" role="status">Perubahan belum disimpan.</p>}
        <fieldset className="author-fields" disabled={pending || uploading} onChange={() => setDirty(true)}>
          <legend>Maklumat halaman</legend>
          <label>Nama dalam ruang kerja<input name="name" defaultValue={draft.name} required maxLength={180} /></label>
          <label>{draft.archive.length ? 'Tajuk rekod Bahasa Melayu' : 'Tajuk Bahasa Melayu'}
            <input name="title-ms" defaultValue={draft.title.ms} required maxLength={240} />
          </label>
          <label>Tajuk Tamil<input name="title-ta" lang="ta" defaultValue={draft.title.ta} maxLength={240} /></label>
          <label>Tarikh<input type="date" name="date" defaultValue={draft.date} /></label>
          {draft.archive.length > 0 && (
            <details className="author-archive">
              <summary>Teks dan kapsyen arkib</summary>
              <p>Anda boleh membetulkan teks dan kapsyen. Susunan sumber dikekalkan.</p>
              {draft.archive.map(({ label, value }, index) => (
                <label key={index}>{label}<textarea name={`archive-${index}`} defaultValue={value} /></label>
              ))}
            </details>
          )}
        </fieldset>
        <h3>Blok halaman</h3>
        <p>Galeri menggunakan susunan gambar yang ditunjukkan di sini. Simpan draf untuk menyemak pratonton.</p>
        <ol className="author-blocks">
          {sections.map((section, index) => (
            <li key={section.key}>
              <fieldset disabled={pending}>
                <legend>Blok {index + 1}</legend>
                <OrderButtons label={`blok ${index + 1}`} index={index} count={sections.length}
                  disabled={uploading} onMove={(to) => move(index, to)} onRemove={() => remove(index)} />
                <label>
                  Teks Bahasa Melayu
                  <textarea id={`block-${section.key}`} required maxLength={5000} value={section.text.ms}
                    onChange={(event) => updateSection(section.key, { text: { ...section.text, ms: event.target.value } })} />
                </label>
                <label>
                  Teks Tamil
                  <textarea lang="ta" maxLength={5000} value={section.text.ta}
                    onChange={(event) => updateSection(section.key, { text: { ...section.text, ta: event.target.value } })} />
                </label>
                <GalleryEditor record={draft.id} canUpload={draft.canUpload} busy={uploading}
                  photos={section.photos} onChange={(photos: Photo[]) => updateSection(section.key, { photos })}
                  setBusy={setUploading} />
              </fieldset>
            </li>
          ))}
        </ol>
        <button type="button" id="add-block" onClick={add} disabled={sections.length >= 100 || pending || uploading}>Tambah blok</button>
        {message && <div role="alert" className="author-error">
          <p>{message}</p>
          <a href={`/staff/author?id=${draft.id}`} target="_blank" rel="noopener">Buka versi tersimpan dalam tab baharu</a>
        </div>}
        <button className="author-primary" type="submit" disabled={pending || uploading}>{pending ? 'Menyimpan…' : 'Simpan draf'}</button>
      </form>
    </>
  )
}
