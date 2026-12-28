'use client'

import { useStaffText } from './StaffHeader'
import { useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { DraftGuard, useFormReady, useWorkingCopy } from './DraftGuard'
import { FilePreview } from './FilePreview'
import { uploadStaffFile } from '@/lib/staff/upload'

const retryMessage = 'Muat naik gagal. Fail masih dipilih. Cuba lagi.'

export function PrivateMediaUpload({ recordId, firstPage, documents=false }: { recordId: number | string; firstPage: boolean; documents?:boolean }) {
  const {t,ui,lang}=useStaffText()
  const router = useRouter()
  const ready=useFormReady()
  const initialKind=documents?'document':'photo'
  const copy=useWorkingCopy<{kind:'photo'|'document';alt:string;file?:File}>('private:'+recordId,{kind:initialKind,alt:''})
  const {kind,alt,file}=copy.value
  const request=useRef<AbortController|null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<"saved"|"failed"|"cancelled">()
  const isDocument = kind === 'document'

  function change(next:typeof copy.value){
    if(!next.file&&!next.alt&&next.kind===initialKind)copy.clear()
    else copy.change(next)
    setResult(undefined)
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy||!ready||!file) return
    if(!alt.trim()){setResult('failed');return}
    const controller=request.current=new AbortController()
    setBusy(true)
    setResult(undefined)
    try {
      await uploadStaffFile({ record: recordId, alt:alt.trim(), file, kind, signal:controller.signal })
      copy.clear()
      setResult('saved')
      if (firstPage) router.refresh()
      else router.replace(`/staff/media/${recordId}?ui=${ui}&lang=${lang}`+(documents?'&from=author&kind=document':''))
    } catch {
      setResult(controller.signal.aborted?'cancelled':'failed')
    } finally {
      request.current=null
      setBusy(false)
    }
  }

  return (
    <>
    <DraftGuard dirty={copy.dirty} busy={busy} clear={copy.clear}/>
    <form method="post" onSubmit={upload} aria-busy={busy} lang={ui}>
      <fieldset disabled={!ready||busy}>
      <input type="hidden" name="record" value={recordId} />
      <label>
        <span id="staff-media-kind-label">{t('Jenis fail','File type','கோப்பு வகை')}</span>
        <select name="kind" value={kind} disabled={busy||!!file} aria-labelledby="staff-media-kind-label"
          onChange={(event) => { change({...copy.value,kind:event.target.value === 'document' ? 'document' : 'photo'}) }}>
          <option value="photo">{t('Gambar','Photo','படம்')}</option>
          <option value="document">{t('Dokumen PDF','PDF document','PDF ஆவணம்')}</option>
        </select>
      </label>
      <label>
        {isDocument ? t('Pilih dokumen PDF','Select PDF','PDF ஆவணத்தைத் தேர்ந்தெடு') : t('Pilih gambar','Select photo','படத்தைத் தேர்ந்தெடு')}
        {ready&&<input key={kind} name={kind} type="file" required={!file} disabled={busy||!!file}
          onChange={event=>{
            const next=event.target.files?.[0]
            if(next)change({...copy.value,file:next})
            event.target.value=''
          }}
          aria-describedby="staff-media-size"
          accept={isDocument ? 'application/pdf,.pdf' : 'image/jpeg,image/png,image/webp'} />}
      </label>
      {file&&<div className="staff-queued-file">
        <FilePreview file={file}/><strong>{file.name}</strong>
        <span>{t('Belum dimuat naik','Pending upload','பதிவேற்றப்படவில்லை')}</span>
        <button type="button" onClick={()=>{
          if(alt)copy.change({kind,alt})
          else copy.clear()
          setResult(undefined)
        }}>{t('Buang fail','Remove file','கோப்பை நீக்கு')}</button>
      </div>}
      <p id="staff-media-size">{t('Saiz maksimum 10 MB.','Maximum file size 10 MB.','அதிகபட்ச கோப்பு அளவு 10 MB.')}</p>
      <label>
        {isDocument ? t('Tajuk dokumen','Document title','ஆவணத் தலைப்பு') : t('Teks alternatif gambar','Image alternative text','படத்தின் மாற்று உரை')}
        <input key={`text-${kind}`} name="alt" value={alt} onChange={e=>{change({...copy.value,alt:e.target.value})}} required maxLength={300} disabled={busy} />
      </label>
      <button type="submit" disabled={busy}>{busy ? t('Sedang memuat naik…','Uploading…','பதிவேற்றுகிறது…') : t('Muat naik fail','Upload file','கோப்பைப் பதிவேற்று')}</button>
      </fieldset>
      {busy&&<button type="button" onClick={()=>request.current?.abort()}>{t('Hentikan muat naik','Stop upload','பதிவேற்றத்தை நிறுத்து')}</button>}
      {result&&<p role={result==='failed'?'alert':'status'}>{result==='saved'?
        t('Fail disimpan dalam media persendirian.','File saved to private media.','கோப்பு தனிப்பட்ட ஊடகத்தில் சேமிக்கப்பட்டது.'):
        result==='cancelled'?t('Muat naik dihentikan. Semak media sebelum mencuba lagi.','Upload stopped. Check saved files before retrying.','பதிவேற்றம் நிறுத்தப்பட்டது. சேமித்த கோப்புகளைச் சரிபார்க்கவும்.'):
        t(retryMessage,'Upload failed. Check the file and description, then retry.','கோப்பையும் விளக்கத்தையும் சரிபார்த்து மீண்டும் முயலவும்.')}</p>}
    </form></>
  )
}
