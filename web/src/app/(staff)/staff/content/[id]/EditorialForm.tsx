'use client'

import { useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { DraftGuard, useWorkingCopy, useFormReady } from '@/components/staff/DraftGuard'
import { useStaffText } from '@/components/staff/StaffHeader'
import { submitEditorialAction } from './actions'

type Titles = {name:string; titleMs:string; titleTa:string; titleEn:string}
type Version = {id:number; date:string; title:string; published:boolean}

export function EditorialForm({id,revision,initial,reviewing,published,live,canRelease,saved,versions,initialError,homeReview}:{
  id:number; revision:number; initial:Titles; reviewing:boolean; published:boolean
  initialError:string; live:boolean; homeReview?:boolean; canRelease:boolean; saved:boolean; versions:Version[]
}) {
  const {ui,t,lang}=useStaffText()
  const router=useRouter()
  const form=useRef<HTMLFormElement>(null)
  const save=useRef<HTMLButtonElement>(null)
  const copy=useWorkingCopy('titles:'+id,{...initial,revision})
  const [pending,setPending]=useState(false)
  const [error,setError]=useState(initialError)
  const ready=useFormReady()
  const mounted=useRef(false)
  const stale=copy.value.revision!==revision
  const dirty=copy.dirty
  const date=new Intl.DateTimeFormat(ui+'-MY',{dateStyle:'medium',timeStyle:'medium',timeZone:'Asia/Kuala_Lumpur'})
  const status=(active:boolean)=>active?t('Diterbitkan','Published','வெளியிடப்பட்டது'):t('Draf','Draft','வரைவு')
  // Keep inputs uncontrolled so the browser owns typing before hydration.
  // Merge only fields actually touched before React took over. A parked copy
  // can contain other edits and must retain its original revision for conflicts.
  useLayoutEffect(()=>{
    const node=form.current
    if(!ready||mounted.current||!node)return
    mounted.current=true
    const restored={...copy.value}
    let edited=false
    for(const key of Object.keys(initial) as (keyof Titles)[]) {
      const input=node.elements.namedItem(key) as HTMLInputElement
      if(input.value!==initial[key]) { restored[key]=input.value;edited=true }
      else if(input.value!==restored[key]) input.value=restored[key]
    }
    if(edited)copy.change(restored)
  },[ready,copy,initial])
  function undo(){
    form.current?.reset()
    copy.clear()
    setError('')
  }
  function field(key:keyof Titles, title:string, lang?:string) {
    return <label>{title}<input name={key} lang={lang} defaultValue={initial[key]}
      required={key==='name'||key==='titleMs'} maxLength={key==='name'?180:240}
      onChange={event=>{setError('');copy.change({...copy.value,[key]:event.target.value})}}/></label>
  }
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data=new FormData(event.currentTarget,(event.nativeEvent as SubmitEvent).submitter)
    if(!ready||pending||stale||(!event.nativeEvent || !data.has('action')))return
    if(event.currentTarget===form.current) {
      for(const key of ['name','titleMs']){
        if(!String(data.get(key)??'').trim()){
          setError('invalid')
          ;(event.currentTarget.elements.namedItem(key) as HTMLInputElement).focus()
          return
        }
      }
    } else if(dirty)return
    setPending(true)
    setError('')
    try {
      const result=await submitEditorialAction(id,data)
      if(result.error) {setError(result.error);setPending(false)}
      else {
        copy.clear()
        router.replace('/staff/content/'+id+'?result=saved&revision='+result.revision+'&ui='+ui+'&lang='+lang)
      }
    } catch {setError('failed');setPending(false)}
  }
  const messages: Record<string,string>={
    conflict:t('Versi berubah. Bandingkan salinan anda dengan versi terkini.','The record changed. Compare your edits with the latest version.','பதிப்பு மாறியது. உங்கள் திருத்தங்களை ஒப்பிடவும்.'),
    locked:t('Guru lain sedang menyunting. Cuba lagi nanti.','Another teacher is editing this record. Try again shortly.','மற்றொரு ஆசிரியர் திருத்துகிறார். பிறகு முயலவும்.'),
    invalid:t('Semak tajuk dan tindakan.','Check the titles and selected action.','தலைப்புகளையும் செயலையும் சரிபார்க்கவும்.'),
    failed:t('Gagal menyimpan. Cuba lagi.','Save failed. Try again.','சேமிக்க முடியவில்லை. மீண்டும் முயலவும்.'),
  }
  return <div lang={ui}>
    <DraftGuard busy={pending} dirty={dirty} clear={undo} save={()=>form.current?.requestSubmit(save.current)}/>
    <p>{reviewing?t('Untuk semakan','In review','மீளாய்வில்'):status(published)}
      {canRelease && <> · {live?t('Awam','Public','பொது'):t('Peribadi','Private','தனிப்பட்டது')}</>}</p>
    <form method="post" onSubmit={submit} ref={form} aria-busy={pending}>
      <input type="hidden" name="expectedRevision" value={copy.value.revision} />
      <fieldset disabled={pending}>
        <legend>{t('Tajuk rekod','Record titles','பதிவுத் தலைப்புகள்')}</legend>
        {field('name',t('Nama dalam ruang kerja','Workspace name','பணியிடப் பெயர்'))}
        {field('titleMs',t('Tajuk Bahasa Melayu','Malay title','மலாய் தலைப்பு'),'ms')}
        {field('titleTa',t('Tajuk Tamil','Tamil title','தமிழ்த் தலைப்பு'),'ta')}
        {field('titleEn',t('Tajuk Bahasa Inggeris','English title','ஆங்கிலத் தலைப்பு'),'en')}
        <div className="staff-editor-actions">
          <button name="action" value="save" ref={save} type="submit" disabled={!ready||stale}>{t('Simpan draf','Save draft','வரைவைச் சேமி')}</button>
          <button className="staff-primary" name="action" value="request-review" type="submit" disabled={!ready||stale}>
            {t('Minta semakan','Request review','மீளாய்வு கோரு')}</button>
          {dirty && <button type="button" onClick={undo}>{t('Batalkan suntingan','Undo edits','திருத்தங்களை மீட்டமை')}</button>}
        </div>
      </fieldset>
      <p role="status">{!ready?t('Memuatkan…','Loading…','ஏற்றுகிறது…'):pending?t('Menyimpan…','Saving…','சேமிக்கிறது…'):dirty?t('Perubahan belum disimpan','Unsaved changes','சேமிக்காத மாற்றங்கள்'):
        saved&&!error?t('Perubahan disimpan.','Changes saved.','மாற்றங்கள் சேமிக்கப்பட்டன.'):''}</p>
      {(stale||error) && <p role="alert">{messages[stale?'conflict':error]}</p>}
    </form>
    {canRelease && homeReview && <p><a href={'/staff?id='+id+'&ui='+ui+'&lang='+lang}>{t('Semak kedua-dua draf sebelum terbit','Review both drafts before publishing','வெளியிடும் முன் இரு வரைவுகளையும் சரிபார்க்கவும்')}</a></p>}
    {canRelease && !homeReview && <form method="post" onSubmit={submit} className="staff-editor-actions">
      <input type="hidden" name="expectedRevision" value={revision} />
      <button name="action" value="publish" type="submit" disabled={!ready||dirty||pending}>{t('Terbitkan versi tersimpan','Publish saved version','சேமித்த பதிப்பை வெளியிடு')} #{revision}</button>
      {live && <button name="action" value="unpublish" type="submit" disabled={!ready||dirty||pending}>{t('Tarik balik penerbitan','Withdraw publication','வெளியீட்டைத் திரும்பப் பெறு')}</button>}
    </form>}
    {!!versions.length && <form method="post" onSubmit={submit}>
      <input type="hidden" name="expectedRevision" value={revision}/>
      <label>{t('Sejarah versi','Version history','பதிப்பு வரலாறு')}
        <select name="restoreVersion" required defaultValue="" disabled={!ready||dirty||pending}>
          <option value="" disabled>{t('Pilih versi','Choose version','பதிப்பைத் தேர்ந்தெடு')}</option>
          {versions.map(row=><option value={row.id} key={row.id}>
            #{row.id} · {date.format(new Date(row.date))} · {status(row.published)} · {row.title}
          </option>)}
        </select>
      </label>
      <button name="action" value="restore" type="submit" disabled={!ready||dirty||pending}>{t('Pulihkan versi','Restore version','பதிப்பை மீட்டமை')}</button>
    </form>}
  </div>
}
