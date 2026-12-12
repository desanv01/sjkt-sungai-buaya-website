'use client'
import { useState } from 'react'

export function LocalLogin(){
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState(false)
  return <form onSubmit={async e=>{
    e.preventDefault()
    setBusy(true);setError(false)
    try {
      const response=await fetch('/api/school-staff/login',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)))})
      if(response.ok){location.replace('/staff');return}
    }catch { /* Display the same error without disclosing account details. */ }
    setBusy(false);setError(true)
  }}>
    <label>E-mel<input type="email" name="email" required autoComplete="username"/></label>
    <label>Kata laluan<input type="password" name="password" required autoComplete="current-password"/></label>
    {error&&<p role="alert">Log masuk gagal. Semak maklumat akaun anda.</p>}
    <button disabled={busy} type="submit">{busy?'Sila tunggu…':'Log masuk'}</button>
  </form>
}
