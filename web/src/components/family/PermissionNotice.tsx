import { createContext, useContext, useState } from 'react'
import type { Board, Lang, PendingPhoto } from '@/domain/family'
import type { Batch } from './MediaPicker'
import { Thumbnail } from './StudioControls'
import { useReviewField } from './ReviewFields'
import './photo-permission.css'

export const mediaText = (ui: Lang) => (ms: string, en: string, ta: string) => ({ms, en, ta})[ui]
export const MediaContext = createContext<{
  board:Board; ui:Lang; owner:boolean; pending:Set<string>
  upload:(batch:Batch,limit:number)=>void
  names:Map<string,string>; remember:(items:PendingPhoto[])=>void
  openPhoto:(post:string,photo:string)=>void
  reviewPhoto:(src:string)=>Promise<boolean>
} | null>(null)

export function PermissionNotice({item,replace,resolved}:{
  item:PendingPhoto; replace?:()=>void; resolved?:()=>void
}) {
  const {board,ui,owner,openPhoto,reviewPhoto}=useContext(MediaContext)!
  const tr=mediaText(ui)
  const field=useReviewField()
  const [reviewing,review]=useState(false)
  const [confirmed,confirm]=useState(false)
  const post=board.stories.find(s=>s.photos.some(p=>p.src===item.src && p.consent==='pending'))
  const placement=post?.photos.find(p=>p.src===item.src && p.consent==='pending')
  return <div className="fm-permission" role="alert">
    <div>
      <span className="fs-thumb"><Thumbnail src={item.src}/></span>
      <span><strong>{tr('Izin belum disahkan','Permission pending','அனுமதி நிலுவையில் உள்ளது')}</strong><br/>{item.name}</span>
    </div>
    {replace && <>
      <span>{tr('Foto ini belum ditambah. Muat naik semula tidak mengubah izin.','This photo was not added. Uploading it again keeps its permission status.','இந்தப் படம் சேர்க்கப்படவில்லை. மீண்டும் பதிவேற்றினாலும் அனுமதி நிலை மாறாது.')}</span>
      <button type="button" className="fs-action" onClick={replace}>{tr('Pilih foto lain','Choose another photo','வேறு படத்தைத் தேர்ந்தெடு')}</button>
    </>}
    {post && placement ?
      <button type="button" className="fs-action" onClick={()=>openPhoto(post.id,placement.id)}>
        {tr('Semak izin dalam siaran','Review permission in post','பதிவில் அனுமதியைச் சரிபார்')}
      </button>
    : !owner ?
      <span>{tr('Pilih foto lain atau minta pemilik menyemak izin dalam pustaka media.','Choose another photo or ask the owner to review this file in the media library.','வேறு படத்தைத் தேர்ந்தெடுக்கவும் அல்லது ஊடக நூலகத்தில் இந்தக் கோப்பைச் சரிபார்க்குமாறு உரிமையாளரிடம் கேட்கவும்.')}</span>
    : !reviewing ?
      <button {...field('permission-'+item.src)} type="button" className="fs-action" onClick={()=>review(true)}>{tr('Semak izin foto','Review photo permission','பட அனுமதியைச் சரிபார்')}</button>
    : <>
      <label className="fm-check"><input {...field('permission-'+item.src)} type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>
        {tr('Saya telah mengesahkan izin untuk menerbitkan foto ini di laman sekolah.','I verified permission to publish this photo on the school website.','பள்ளி இணையதளத்தில் இந்தப் படத்தை வெளியிட அனுமதி இருப்பதை நான் உறுதிப்படுத்தினேன்.')}</label>
      <div className="fm-actions">
        <button type="button" className="fs-action" onClick={()=>{review(false);confirm(false)}}>{tr('Batal','Cancel','ரத்து செய்')}</button>
        <button type="button" className="fs-action fs-blue" disabled={!confirmed} onClick={async()=>{
          if(confirmed && await reviewPhoto(item.src))resolved?.()
        }}>{tr('Simpan izin','Save permission','அனுமதியைச் சேமி')}</button>
      </div>
    </>}
  </div>
}
