'use client'

import Link from 'next/link'
import {StaffLanguage, useStaffText} from './StaffHeader'
import { useEffect, useState, type FormEvent } from 'react'

export function RecoveryForm() {
  const {ui,t}=useStaffText()
  const [token, setToken] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  useEffect(() => {
    let mounted = true
    function readRecoveryLink() {
      if (!mounted) return
      const tokenFromLink = new URLSearchParams(window.location.hash.slice(1)).get('token')
      if (window.location.hash) {
        history.replaceState(history.state, '', '/staff/recovery'+window.location.search)
        setStatus(tokenFromLink&&/^[a-f0-9]{40}$/u.test(tokenFromLink)?'':'invalid')
      }
      setToken(tokenFromLink && /^[a-f0-9]{40}$/u.test(tokenFromLink) ? tokenFromLink : null)
      setReady(true)
    }
    queueMicrotask(readRecoveryLink)
    window.addEventListener('hashchange', readRecoveryLink)
    return () => {
      mounted = false
      window.removeEventListener('hashchange', readRecoveryLink)
    }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const field = new FormData(form)
    const reset = token !== null
    setBusy(true)
    setStatus('')
    try {
      const response = await fetch('/api/school-staff/' + (reset ? 'reset-password' : 'forgot-password'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reset ? { password: field.get('password'), token } : { email: field.get('email') }),
      })
      if (reset && response.ok) {
        window.location.replace('/staff')
        return
      }
      setStatus(response.ok?'sent':'invalid')
      if(reset&&!response.ok)setToken(null)
    } catch {
      setStatus('offline')
    } finally {
      setBusy(false)
    }
  }

  const messages:Record<string,string>={
    sent:t('Jika akaun layak, arahan pemulihan akan dihantar.','If eligible, you will receive recovery instructions.','தகுதியிருந்தால் மீட்பு வழிமுறைகள் அனுப்பப்படும்.'),
    invalid:t('Pautan tidak sah atau tamat tempoh. Minta pautan baharu.','This link is invalid or expired. Request a new one.','இணைப்பு தவறானது அல்லது காலாவதியானது. புதிய இணைப்பைக் கோரவும்.'),
    offline:t('Sambungan terganggu. Cuba lagi.','Connection lost. Try again.','இணைப்பு துண்டிக்கப்பட்டது. மீண்டும் முயலவும்.')
  }
  return (
    <div className="pilot-login" lang={ui}>
    <StaffLanguage/>
    <h1>{t('Pemulihan akaun kakitangan','Staff account recovery','ஊழியர் கணக்கு மீட்பு')}</h1>
    <form method="post" onSubmit={submit}>
      {ready && (token
        ? <label>{t('Kata laluan baharu (12 aksara minimum)','New password (at least 12 characters)','புதிய கடவுச்சொல் (குறைந்தது 12 எழுத்துகள்)')} <input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={256} required /></label>
        : <label>{t('E-mel sekolah','School email','பள்ளி மின்னஞ்சல்')} <input name="email" type="email" autoComplete="email" maxLength={254} required /></label>)}
      <button disabled={!ready || busy}>{token ? t('Tetapkan kata laluan','Reset password','கடவுச்சொல்லை மீட்டமை') : t('Hantar pautan pemulihan','Send recovery link','மீட்பு இணைப்பை அனுப்பு')}</button>
      <p role="status">{messages[status]}</p>
    </form>
    <Link href="/staff/sign-in" prefetch={false}>{t('Kembali ke log masuk','Back to sign in','உள்நுழைவுக்குத் திரும்பு')}</Link>
    </div>
  )
}
