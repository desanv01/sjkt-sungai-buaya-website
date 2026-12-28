'use client'
import Link from 'next/link'
import { useState } from 'react'
import { language } from '@/domain/family'
import { useStaffText } from '@/components/staff/StaffHeader'

export function LocalLogin({ destination }: { destination: string }) {
  const {ui:lang, setUI, ready, t}=useStaffText()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  return <div lang={lang} className="pilot-login">
    <select disabled={!ready} aria-label={t('Bahasa', 'Language', 'மொழி')} value={lang}
      onChange={event=>setUI(language(event.target.value))}>
      <option value="ms">Bahasa Melayu</option><option value="en">English</option><option value="ta">தமிழ்</option>
    </select>
    <h2>{t('Portal Guru', 'Staff sign-in', 'ஆசிரியர் உள்நுழைவு')}</h2>
    <p>{t('Rintis tempatan · Akses kakitangan sekolah', 'Private pilot · School staff only', 'தனியார் சோதனை · பள்ளிப் பணியாளர்கள் மட்டும்')}</p>
    <form method="post" action="/api/school-staff/login" onSubmit={async event => {
      event.preventDefault()
      if(!ready || busy)return
      setBusy(true)
      setError(false)
      try {
        const response = await fetch('/api/school-staff/login', {
          method:'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))),
        })
        if (response.ok) { location.replace(destination); return }
      } catch { /* Preserve form input for retry. */ }
      setBusy(false)
      setError(true)
    }}>
      <label>{t('E-mel', 'Email', 'மின்னஞ்சல்')}<input disabled={!ready} type="email" name="email" required autoComplete="username" /></label>
      <label>{t('Kata laluan', 'Password', 'கடவுச்சொல்')}<input disabled={!ready} type="password" name="password" required autoComplete="current-password" /></label>
      {error && <p role="alert">{t('Log masuk gagal. Semak maklumat akaun anda.', 'Sign-in failed. Check your details and try again.', 'உள்நுழைய முடியவில்லை. உங்கள் விவரங்களைச் சரிபார்க்கவும்.')}</p>}
      <button disabled={!ready || busy} type="submit">{busy ? t('Sila tunggu…', 'Signing in…', 'காத்திருக்கவும்…') : t('Log masuk', 'Sign in', 'உள்நுழைக')}</button>
    </form>
    <p><Link href={'/staff/recovery?ui='+lang} prefetch={false}>{t('Lupa kata laluan?', 'Forgot password?', 'கடவுச்சொல் மறந்துவிட்டதா?')}</Link></p>
    <small>{t('Perlu bantuan atau jemputan? Hubungi pentadbir sekolah.', 'Contact the school administrator for access or help.', 'உதவிக்கு பள்ளி நிர்வாகியை அணுகவும்.')} <Link href={'/direktori?lang='+lang}>{t('Hubungi sekolah','Contact school','பள்ளியைத் தொடர்புகொள்')}</Link></small>
  </div>
}
