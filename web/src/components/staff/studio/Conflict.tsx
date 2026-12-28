import { Dialog } from './Dialog'
import { useLabels } from './labels'
import {useState} from 'react'
import type {CanvasDraft} from './model'

const labels={
  name:'Nama',title:'Tajuk',date:'Tarikh',parent:'Halaman induk',sections:'Blok dan gambar',
  design:'Susunan, terjemahan dan gambar asal',notices:'Pengumuman',archive:'Teks arkib',
}
type Key=keyof typeof labels
function changes(local:unknown,remote:unknown,path=''):string[]{
  if(JSON.stringify(local)===JSON.stringify(remote))return []
  if(local && remote && typeof local==='object' && typeof remote==='object'){
    return [...new Set([...Object.keys(local),...Object.keys(remote)])].flatMap(key=>
      changes(Reflect.get(local,key),Reflect.get(remote,key),path+' / '+key))
  }
  return [path+' · '+(JSON.stringify(local)??'—')+' → '+(JSON.stringify(remote)??'—')]
}
export function Conflict({local,remote,resolve,cancel}:{cancel:()=>void;local:CanvasDraft;remote:CanvasDraft;resolve:(chosen:CanvasDraft)=>void}){
  const t=useLabels()
  const [keep,setKeep]=useState<Key[]>([])
  const all=Object.keys(labels) as Key[]
  return <Dialog label={t('Bandingkan versi')} compare cancel={cancel}>
    <button data-safe onClick={cancel}>{t('Batal')}</button>
    <h2>{t('Versi tersimpan berubah')}</h2>
    <p>{t('Perubahan di sini → versi tersimpan')} #{remote.revision}. {t('Pilih kumpulan suntingan untuk dikekalkan. Kumpulan lain menggunakan versi tersimpan.')}</p>
    {all.map(key=>{
      const diff=changes(local[key],remote[key])
      return diff.length?<details key={key}><summary>{t(labels[key])} · {diff.length}</summary>
        {diff.map((text,i)=><p key={i}>{text}</p>)}
        <label><input type="checkbox" checked={keep.includes(key)} onChange={e=>setKeep(e.target.checked?[...keep,key]:keep.filter(k=>k!==key))}/>{t('Kekalkan suntingan saya')} · {t(labels[key])}</label>
      </details>:null
    })}
    <button className="st-primary" onClick={()=>{
      const next=structuredClone(remote)
      for(const key of keep)Object.assign(next,{[key]:structuredClone(local[key])})
      resolve(next)
    }}>{keep.length?t('Gunakan pilihan sebagai draf'):t('Gunakan versi tersimpan')}</button>
  </Dialog>
}
