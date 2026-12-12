'use client'

import { useState } from 'react'

export function PreviewFrame({ src, title = 'Pratonton laman utama sekolah', revision }: {
  src: string; title?: string; revision?: number
}) {
  const [phone, setPhone] = useState(false)
  const [tamil, setTamil] = useState(false)
  const [reload, setReload] = useState(0)

  return (
    <>
      <div className="staff-preview-controls">
        <fieldset>
          <legend>Saiz pratonton</legend>
          <button type="button" aria-pressed={!phone} onClick={() => setPhone(false)}>Desktop</button>
          <button type="button" aria-pressed={phone} onClick={() => setPhone(true)}>Telefon</button>
        </fieldset>
        <fieldset>
          <legend>Bahasa</legend>
          <button type="button" aria-pressed={!tamil} onClick={() => setTamil(false)}>Melayu</button>
          <button type="button" aria-pressed={tamil} onClick={() => setTamil(true)}>தமிழ்</button>
        </fieldset>
        <button type="button" onClick={() => setReload((value) => value + 1)}>Muat semula</button>
      </div>
      <div className="staff-canvas">
        <iframe
          key={`${revision ?? ''}:${reload}`}
          className="staff-frame"
          data-phone={phone}
          referrerPolicy="same-origin"
          title={title}
          src={tamil ? `${src}?lang=ta` : src}
        />
      </div>
    </>
  )
}
