'use client'

import { useEffect, useState } from 'react'
import { PreviewFrame } from '@/components/staff/PreviewFrame'

type Row = { id?: string; label: { ms:string; ta?:string }; href?:string; children?: Row[] }
type Menu = { customNavigation:boolean; customShortcuts:boolean; navigation:Row[]; shortcuts:Row[] }
type Change = (rows:Row[])=>void

function Links({ rows, change, nested=false }: {rows:Row[];change:Change;nested?:boolean}) {
  return <>
    {rows.map((row,index)=>{
      function update(next: Row) { change(rows.map((v,i)=>i===index?next:v)) }
      function move(offset:number) {
        const copy=rows.slice()
        copy.splice(index,1)
        copy.splice(index+offset,0,row)
        change(copy)
      }
      return <fieldset key={row.id??index}>
        <legend>{index+1}. {row.label?.ms || 'Pautan baharu'}</legend>
        <label>Bahasa Melayu<input required maxLength={150} value={row.label?.ms??''} onChange={e=>update({...row,label:{...row.label,ms:e.target.value}})}/></label>
        <label>தமிழ்<input lang="ta" maxLength={150} value={row.label?.ta??''} onChange={e=>update({...row,label:{...row.label,ta:e.target.value}})}/></label>
        <label>Laluan halaman<input placeholder="/kalendar" required={!row.children?.length} maxLength={240} value={row.href??''} onChange={e=>update({...row,href:e.target.value})}/></label>
        <button type="button" disabled={!index} onClick={()=>move(-1)}>Naik</button>
        <button type="button" disabled={index===rows.length-1} onClick={()=>move(1)}>Turun</button>
        <button type="button" onClick={()=>change(rows.filter((_,i)=>i!==index))}>Buang</button>
        {nested&&<details><summary>Submenu ({row.children?.length??0})</summary>
          <Links rows={row.children??[]} change={children=>update({...row,children})}/></details>}
      </fieldset>
    })}
    <button type="button" onClick={()=>change([...rows,{label:{ms:''},href:''}])}>Tambah pautan</button>
  </>
}

export function LinkEditor({src,api}:{src:string;api:string}){
  const [data,setData]=useState<Menu>()
  const [revision,setRevision]=useState(0)
  const [dirty,setDirty]=useState(false)
  const [busy,setBusy]=useState(false)
  const [status,setStatus]=useState('')
  const [review,setReview]=useState(false)
  useEffect(()=>{
    const abort=new AbortController()
    fetch(api,{cache:'no-store',signal:abort.signal}).then(async r=>{
      if(!r.ok)throw Error()
      const {revision,draft}=await r.json()
      setData({customNavigation:!!draft?.customNavigation,customShortcuts:!!draft?.customShortcuts,navigation:draft?.navigation??[],shortcuts:draft?.shortcuts??[]})
      setRevision(revision)
    }).catch(()=>{if(!abort.signal.aborted)setStatus('Pautan tidak dapat dibuka. Log masuk semula.')})
    return ()=>abort.abort()
  },[api])
  useEffect(()=>{
    if(!dirty)return
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[dirty])
  function update(patch:Partial<Menu>){
    if(data){setData({...data,...patch});setDirty(true);setReview(false);setStatus('Belum disimpan')}
  }
  async function send(action:'publish'|'save'){
    if(busy||!data||(action==='publish'&&(dirty||!review)))return
    setBusy(true)
    try{
      const res=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json','If-Match':'"'+revision+'"'},body:JSON.stringify({action,data:action==='save'?data:undefined})})
      if(res.status===400 && action==='publish'){setStatus('Semak semua pautan. Pilih halaman yang telah diterbitkan.');return}
      if(res.status===412){setStatus('Versi telah berubah. Salin perubahan sebelum memuat semula.');return}
      if(!res.ok)throw Error()
      setRevision((await res.json()).revision);setDirty(false);setReview(false)
      setStatus(action==='save'?'Draf disimpan. Semak pratonton sebelum menerbitkan.':'Pautan diterbitkan.')
    }catch{setStatus('Perubahan gagal. Semak label dan laluan halaman.')}
    finally{setBusy(false)}
  }
  return <div className="link-editor">
    <div>
      <p role="status">{status}</p>
      {data&&<form onSubmit={e=>{e.preventDefault();void send('save')}}>
        <fieldset disabled={busy}>
          <legend>Semua halaman sekolah</legend>
          <label><input type="checkbox" checked={data.customNavigation} onChange={e=>update({customNavigation:e.target.checked})}/> Menu tersuai</label>
          {data.customNavigation&&<Links rows={data.navigation} nested change={navigation=>update({navigation})}/>}
          <label><input type="checkbox" checked={data.customShortcuts} onChange={e=>update({customShortcuts:e.target.checked})}/> Pautan utama tersuai</label>
          {data.customShortcuts&&<Links rows={data.shortcuts} change={shortcuts=>update({shortcuts})}/>}
          <p><button type="submit">Simpan draf</button></p>
          {!review?<button type="button" disabled={dirty||!revision} onClick={()=>setReview(true)}>Semak penerbitan</button>:<>
            <p>Terbitkan versi {revision} pada semua halaman?</p>
            <button type="button" onClick={()=>setReview(false)}>Batal</button>
            <button type="button" onClick={()=>void send('publish')}>Sahkan penerbitan</button></>}
        </fieldset>
      </form>}
    </div>
    <div><PreviewFrame src={src} revision={revision}/></div>
  </div>
}
