'use client'

import Link from 'next/link'
import { useState } from 'react'
import type { StaffScope } from '@/domain/publication'
import './staff.css'

type Props = {
  role: StaffScope['role']
  ownerTool?: string
  canCreate?: boolean
  next: string
}

export function StaffAccess({ role, ownerTool, canCreate, next }: Props) {
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  async function logout(switchAccount: boolean) {
    setBusy(true)
    try {
      const response = await fetch('/api/school-staff/logout', { method: 'POST' })
      if (response.ok) {
        location.replace(switchAccount ? '/staff/sign-in?next=' + encodeURIComponent(next) : '/staff/sign-in')
        return
      }
    } catch { /* Offer retry without losing the current page. */ }
    setBusy(false)
    setError(true)
  }

  return <div className="staff-workspace">
    <main className="staff-main staff-editor">
      <p>SJK(T) Sungai Buaya · {role === 'owner' ? 'Pentadbir' : role === 'publisher' ? 'Penerbit' : 'Guru'}</p>
      <h1>{ownerTool ? 'Akses pentadbir diperlukan' : 'Tiada halaman untuk disunting'}</h1>
      {ownerTool ? <>
        <p>Hanya pentadbir sekolah boleh mengurus {ownerTool}. Anda boleh menyunting halaman yang ditugaskan kepada anda.</p>
        <p lang="en">Only school administrators can manage this setting. You can edit pages assigned to you.</p>
        <p lang="ta">இந்த அமைப்பைப் பள்ளி நிர்வாகி மட்டுமே மாற்ற முடியும். உங்களுக்கு ஒதுக்கப்பட்ட பக்கங்களைத் திருத்தலாம்.</p>
        <p><Link prefetch={false} href="/staff">Kembali ke ruang guru</Link></p>
      </> : <>
        <p>Hubungi pentadbir sekolah untuk mendapatkan akses kepada halaman.</p>
        <p lang="en">No pages are available to edit. Ask the school administrator for access.</p>
        <p lang="ta">திருத்துவதற்குப் பக்கங்கள் இல்லை. அனுமதி பெறப் பள்ளி நிர்வாகியைத் தொடர்புகொள்ளவும்.</p>
        {canCreate && <p><Link prefetch={false} href="/staff/author?new=notice">Cipta pengumuman</Link></p>}
      </>}
      <div className="staff-editor-actions">
        <button disabled={busy} onClick={() => void logout(true)}>Tukar akaun</button>
        <button disabled={busy} onClick={() => void logout(false)}>Log keluar</button>
      </div>
      {error && <p role="alert">Log keluar gagal. Sila cuba lagi.</p>}
    </main>
  </div>
}
