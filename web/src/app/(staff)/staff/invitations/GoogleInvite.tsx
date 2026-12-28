'use client'

import { useStaffText } from '@/components/staff/StaffHeader'
import { DraftGuard, useWorkingCopy, useFormReady } from '@/components/staff/DraftGuard'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

export function GoogleInvite({ staffId }: { staffId: number }) {
  const {t}=useStaffText()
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
      <label>{t('Kod sekali guna','Single-use code','ஒருமுறை குறியீடு')} <input type="text" readOnly value={code} onFocus={e=>e.target.select()} /></label>
      <p>{t('Sah selama 48 jam. Kongsi secara peribadi dengan penerima ini sahaja. Kod lama dibatalkan.','Valid for 48 hours. Share privately with this recipient only. Older codes are cancelled.','48 மணி நேரம் செல்லுபடியாகும். பெறுநரிடம் மட்டும் தனிப்பட்ட முறையில் பகிரவும். பழைய குறியீடுகள் ரத்து செய்யப்பட்டன.')}</p>
      <button type="button" onClick={()=>showCode('')}>{t('Tutup kod','Hide code','குறியீட்டை மறை')}</button>
    </> : <button type="button" disabled={busy} onClick={()=>void issue()}>{t('Jana kod jemputan','Generate invitation code','அழைப்புக் குறியீட்டை உருவாக்கு')}</button>}
    {error && <p role="alert">{t('Kod tidak dapat dijana. Semak akaun penerima.','Could not generate a code. Check the recipient account.','குறியீட்டை உருவாக்க முடியவில்லை. பெறுநரின் கணக்கைச் சரிபார்க்கவும்.')}</p>}
  </div>
}

const blank={name:'',email:'',role:'contributor',assignments:[] as string[]}

export function InvitationForm({invite,google,records}:{
  invite:(fields:FormData)=>Promise<string>;google:boolean;records:{id:string;name:string}[]
}){
  const {t,ui,lang}=useStaffText()
  const router=useRouter()
  const ready=useFormReady()
  const copy=useWorkingCopy('invitation',blank)
  const {role,name,email,assignments}=copy.value
  const [pending,setPending]=useState(false)
  const [error,setError]=useState('')
  function change(patch:Partial<typeof blank>){
    setError('')
    const next={...copy.value,...patch}
    if(!next.name&&!next.email&&next.role===blank.role&&!next.assignments.length)copy.clear()
    else copy.change(next)
  }
  async function send(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!ready||pending)return
    if(!name.trim()){setError('invalid');return}
    setPending(true)
    setError('')
    try{
      const result=await invite(new FormData(event.currentTarget))
      if(!['code','sent','pending'].includes(result)){setError(result);return}
      copy.clear()
      router.replace('/staff/invitations?result='+result+'&ui='+ui+'&lang='+lang)
      router.refresh()
    } catch {setError('failed')}
    finally {setPending(false)}
  }
  return <>
    <DraftGuard dirty={copy.dirty} busy={pending} clear={copy.clear} keep={false}
      hint={t('Jemputan belum dihantar. Buang butiran dan tugasan?',
        'Invitation not sent. Discard the details and assignments?',
        'அழைப்பு அனுப்பப்படவில்லை. விவரங்களையும் ஒதுக்கீடுகளையும் நீக்கவா?')}/>
    <form lang={ui} method="post" onSubmit={send}>
    <fieldset disabled={!ready||pending}>
    <label>{t('Nama','Name','பெயர்')}<input name="name" autoComplete="off" maxLength={120} required value={name} onChange={e=>change({name:e.target.value})}/></label>
    <label>{t('E-mel sekolah','School email','பள்ளி மின்னஞ்சல்')}<input name="email" type="email" autoComplete="off" maxLength={254} required value={email} onChange={e=>change({email:e.target.value})}/></label>
    <label>{t('Peranan','Role','பங்கு')}
      <select name="role" value={role} onChange={event=>change({role:event.target.value})} aria-describedby="role-description">
        <option value="contributor">{t('Penyumbang','Contributor','பங்களிப்பாளர்')}</option>
        <option value="publisher">{t('Penerbit','Publisher','வெளியீட்டாளர்')}</option>
      </select>
    </label>
    <p id="role-description">{role==='publisher'
      ?t('Boleh menyunting, menerbit dan menarik balik rekod yang ditugaskan.','Can edit, publish and withdraw assigned records.','ஒதுக்கப்பட்ட பதிவுகளைத் திருத்தலாம், வெளியிடலாம், திரும்பப் பெறலாம்.')
      :t('Boleh menyunting dan meminta semakan rekod yang ditugaskan.','Can edit assigned records and request review.','ஒதுக்கப்பட்ட பதிவுகளைத் திருத்தி மீளாய்வு கோரலாம்.')}</p>
    <details>
      <summary>{t('Tugaskan rekod','Assign records','பதிவுகளை ஒதுக்கு')} · {assignments.length}</summary>
      <p>{t('Pilih hanya rekod yang diperlukan.','Select only the records this staff member needs.','தேவையான பதிவுகளை மட்டும் தேர்ந்தெடுக்கவும்.')}</p>
      {records.map(doc=><label key={doc.id} className="staff-check">
        <input type="checkbox" name="assignedRecords" value={doc.id} checked={assignments.includes(doc.id)}
          onChange={e=>change({assignments:e.target.checked?[...assignments,doc.id]:assignments.filter(id=>id!==doc.id)})}/>
        {doc.name}</label>)}
    </details>
    <button className="staff-primary" type="submit">
      {pending?t('Sila tunggu…','Please wait…','காத்திருக்கவும்…'):google?t('Sediakan jemputan','Prepare invitation','அழைப்பைத் தயார் செய்'):t('Hantar jemputan','Send invitation','அழைப்பை அனுப்பு')}
    </button>
    {error&&<p role="alert">{error==='invalid'?t('Semak nama, e-mel, peranan dan tugasan.','Check the name, email, role and assignments.','பெயர், மின்னஞ்சல், பங்கு மற்றும் ஒதுக்கீடுகளைச் சரிபார்க்கவும்.'):
      t('Jemputan gagal. Semak akaun dan cuba lagi.','Invitation failed. Check the account and retry.','அழைப்பு அனுப்ப முடியவில்லை. கணக்கைச் சரிபார்க்கவும்.')}</p>}
    </fieldset>
    </form>
  </>
}
