'use client'

import Link from 'next/link'
import { StaffLanguage, useStaffText } from './StaffHeader'
import { editorPath } from '@/lib/staff/editor-language'
import { staffFetch } from '@/lib/staff/session'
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
  const {ui,lang,t}=useStaffText()
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  async function logout(switchAccount: boolean) {
    setBusy(true)
    try {
      const destination = switchAccount ? '/staff/sign-in?next=' + encodeURIComponent(editorPath(next,ui,lang)) : '/staff/sign-in'
      const response = await staffFetch('/api/school-staff/logout', { method: 'POST' }, destination)
      if (response.ok) return
    } catch { /* Offer retry without losing the current page. */ }
    setBusy(false)
    setError(true)
  }

  return <div className="staff-workspace" lang={ui}>
    <header className="staff-header" lang={ui}>
      <strong>SJK(T) Sungai Buaya</strong>
      <StaffLanguage/>
    </header>
    <main className="staff-main staff-editor">
      <p>{role==='owner'?t('Pentadbir','Administrator','நிர்வாகி'):role==='publisher'?t('Penerbit','Publisher','வெளியீட்டாளர்'):t('Guru','Teacher','ஆசிரியர்')}</p>
      <h1>{ownerTool?t('Akses pentadbir diperlukan','Administrator access required','நிர்வாகி அனுமதி தேவை'):
        t('Tiada halaman untuk disunting','No pages to edit','திருத்தப் பக்கங்கள் இல்லை')}</h1>
      {ownerTool ? <>
        <p>{t('Hanya pentadbir sekolah boleh mengurus '+ownerTool+'. Anda boleh menyunting halaman yang ditugaskan kepada anda.',
          'Only school administrators can manage this setting. You can edit pages assigned to you.',
          'இந்த அமைப்பைப் பள்ளி நிர்வாகி மட்டுமே மாற்ற முடியும். உங்களுக்கு ஒதுக்கப்பட்ட பக்கங்களைத் திருத்தலாம்.')}</p>
        <p><Link prefetch={false} href={editorPath('/staff',ui,lang)}>{t('Kembali ke ruang guru','Back to workspace','பணியிடத்திற்குத் திரும்பு')}</Link></p>
      </> : <>
        <p>{t('Hubungi pentadbir sekolah untuk mendapatkan akses kepada halaman.',
          'Ask the school administrator for access.','அனுமதி பெறப் பள்ளி நிர்வாகியைத் தொடர்புகொள்ளவும்.')}</p>
        {canCreate&&<p><Link prefetch={false} href={editorPath('/staff/author?new=notice',ui,lang)}>{t('Cipta pengumuman','Add announcement','அறிவிப்பைச் சேர்')}</Link></p>}
      </>}
      <div className="staff-editor-actions">
        <button disabled={busy} onClick={()=>void logout(true)}>{t('Tukar akaun','Switch account','கணக்கை மாற்று')}</button>
        <button disabled={busy} onClick={()=>void logout(false)}>{t('Log keluar','Sign out','வெளியேறு')}</button>
      </div>
      {error&&<p role="alert">{t('Log keluar gagal. Sila cuba lagi.','Sign-out failed. Try again.','வெளியேற முடியவில்லை. மீண்டும் முயலவும்.')}</p>}
    </main>
  </div>
}
