'use client'
import { useEffect, useState } from 'react'
import { language, type Lang } from '@/domain/family'

export function LocalLogin({ destination }: { destination: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [lang, setLang] = useState<Lang>('ms')
  useEffect(() => {
    const timer = requestAnimationFrame(() => {
      try { setLang(language(localStorage.getItem('school-staff-language'))) } catch {}
    })
    return () => cancelAnimationFrame(timer)
  }, [])
  const t = (ms: string, en: string, ta: string) => ({ ms, en, ta })[lang]
  return <div lang={lang} className="pilot-login">
    <select aria-label={t('Bahasa', 'Language', 'மொழி')} value={lang} onChange={event => {
      const value = language(event.target.value)
      setLang(value)
      try { localStorage.setItem('school-staff-language', value) } catch {}
    }}>
      <option value="ms">Bahasa Melayu</option><option value="en">English</option><option value="ta">தமிழ்</option>
    </select>
    <h2>{t('Portal Guru', 'Staff sign-in', 'ஆசிரியர் உள்நுழைவு')}</h2>
    <p>{t('Rintis tempatan · Akses kakitangan sekolah', 'Private pilot · School staff only', 'தனியார் சோதனை · பள்ளிப் பணியாளர்கள் மட்டும்')}</p>
    <form onSubmit={async event => {
      event.preventDefault()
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
      <label>{t('E-mel', 'Email', 'மின்னஞ்சல்')}<input type="email" name="email" required autoComplete="username" /></label>
      <label>{t('Kata laluan', 'Password', 'கடவுச்சொல்')}<input type="password" name="password" required autoComplete="current-password" /></label>
      {error && <p role="alert">{t('Log masuk gagal. Semak maklumat akaun anda.', 'Sign-in failed. Check your details and try again.', 'உள்நுழைய முடியவில்லை. உங்கள் விவரங்களைச் சரிபார்க்கவும்.')}</p>}
      <button disabled={busy} type="submit">{busy ? t('Sila tunggu…', 'Signing in…', 'காத்திருக்கவும்…') : t('Log masuk', 'Sign in', 'உள்நுழைக')}</button>
    </form>
    <small>{t('Perlu bantuan atau jemputan? Hubungi pentadbir sekolah.', 'Contact the school administrator for access or help.', 'உதவிக்கு பள்ளி நிர்வாகியை அணுகவும்.')}</small>
  </div>
}
