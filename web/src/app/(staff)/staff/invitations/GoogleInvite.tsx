'use client'

import { useState } from 'react'

export function GoogleInvite({ staffId }: { staffId: number }) {
  const [code, showCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  async function issue() {
    setBusy(true)
    setError(false)
    try {
      const response = await fetch('/api/staff/auth/google/invite', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffId }), cache: 'no-store',
      })
      const result = response.ok ? await response.json() : null
      if (!/^[a-zA-Z0-9_-]{43}$/.test(result?.invitation ?? '')) throw new Error()
      showCode(result.invitation)
    } catch { setError(true) }
    finally { setBusy(false) }
  }
  return <div>
    {code ? <>
      <label>Kod sekali guna <input type="text" readOnly value={code} onFocus={e=>e.target.select()} /></label>
      <p>Sah selama 48 jam. Kongsi secara peribadi dengan penerima ini sahaja. Kod lama dibatalkan.</p>
      <button type="button" onClick={()=>showCode('')}>Tutup kod</button>
    </> : <button type="button" disabled={busy} onClick={()=>void issue()}>Jana kod jemputan</button>}
    {error && <p role="alert">Kod tidak dapat dijana. Log masuk semula sebagai pemilik dan semak akaun penerima.</p>}
  </div>
}
