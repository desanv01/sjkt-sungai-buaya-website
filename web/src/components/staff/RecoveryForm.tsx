'use client'

import { useEffect, useState, type FormEvent } from 'react'

export function RecoveryForm() {
  const [token, setToken] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  useEffect(() => {
    let mounted = true
    function readRecoveryLink() {
      if (!mounted) return
      const tokenFromLink = new URLSearchParams(window.location.hash.slice(1)).get('token')
      if (window.location.hash) history.replaceState(history.state, '', '/staff/recovery')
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
      setStatus(response.ok
        ? 'Jika akaun layak, arahan pemulihan akan dihantar.'
        : 'Permintaan tidak dapat diselesaikan. Semak pautan atau minta pautan baharu.')
    } catch {
      setStatus('Sambungan terganggu. Cuba lagi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit}>
      {ready && (token
        ? <label>Kata laluan baharu <input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={256} required /></label>
        : <label>E-mel sekolah <input name="email" type="email" autoComplete="email" maxLength={254} required /></label>)}
      <button disabled={!ready || busy}>{token ? 'Tetapkan kata laluan' : 'Hantar pautan pemulihan'}</button>
      <p role="status">{status}</p>
    </form>
  )
}
