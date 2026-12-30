import { useEffect, useState } from 'react'
import { blank, schoolDefaults, type PortalText, type PortalPicture, type PortalDetails } from '@/domain/school-settings'
import type { DeskProps } from './Desk'
import { pickFor } from './Appearance'
import { languages } from './labels'
import { MediaPicker } from './MediaPicker'
import { Thumbnail } from './StudioControls'
import { useReviewField } from './ReviewFields'

export function HomeDetails({board,lang,ui,change}:DeskProps) {
  const l=pickFor(ui)
  const review=useReviewField()
  const school=board.settings??schoolDefaults
  const portal=school.portal??{}
  const [defaults,showDefaults]=useState<Record<string,string>>({})
  useEffect(()=>{
    const frame=document.querySelector<HTMLIFrameElement>('main.family-studio iframe')
    if(!frame)return
    function sync() {
      const values:Record<string,string>={}
      frame?.contentDocument?.querySelectorAll<HTMLElement>('[data-portal-default]').forEach(el=>{
        if(el.dataset.editField && (el.lang===lang || !el.lang))values[el.dataset.editField]=el.dataset.portalDefault??''
      })
      showDefaults(values)
    }
    sync()
    frame.addEventListener('load',sync)
    return ()=>frame.removeEventListener('load',sync)
  },[lang])
  function save(patch:PortalDetails,group?:string){
    change({...board,settings:{...school,portal:{...portal,...patch}}},group&&'portal/'+lang+'/'+group)
  }
  function copy(key:PortalText,title:string,long=false){
    const row=portal[key]??blank()
    const props={'data-direct-field':key,lang,maxLength:long?6000:250,placeholder:defaults[key],value:row[lang],
      onChange:(e:{target:{value:string}})=>save({[key]:{...row,[lang]:e.target.value}},key)}
    return <label>{title} · {languages[lang]}{long?<textarea rows={4} {...props}/>:<input {...props}/>}</label>
  }
  function picture(key:PortalPicture,title:string) {
    const value=portal[key]
    return <div className="fs-portal-picture">
      <strong>{title}</strong>
      {value&&<span className="fs-thumb"><Thumbnail src={value.src}/></span>}
      <MediaPicker reviewField={key} text={l('Ganti','Replace','மாற்று')+' · '+title}
        apply={([{src}])=>save({[key]:{src,alt:blank()}})}/>
      {value&&<>
        {key!=='artwork'&&(['ms','en','ta'] as const).map(code=><label key={code}>
          {l('Huraian','Description','விளக்கம்')} · {languages[code]}{code==='ms'?' *':''}
          <input lang={code} {...review(key+'-'+code)} maxLength={300} value={value.alt[code]} onChange={e=>save({[key]:{...value,alt:{...value.alt,[code]:e.target.value}}},key+'-'+code)}/>
        </label>)}
        <button className="fs-action" onClick={()=>save({[key]:undefined})}>{l('Pulihkan gambar asal','Restore original image','அசல் படத்தை மீட்டமை')}</button>
      </>}
    </div>
  }
  return <>
    <small>{l('Kosongkan medan untuk menggunakan teks asal.','Clear a field to use its original text.','அசல் உரையைப் பயன்படுத்தப் புலத்தைக் காலியாக்கவும்.')}</small>
    {copy('label',l('Label portal','Portal label','தளப் பெயர்'))}
    {copy('notices',l('Tajuk pengumuman','Announcements heading','அறிவிப்புத் தலைப்பு'))}
    {copy('allNotices',l('Pautan pengumuman','All announcements link','அனைத்து அறிவிப்புகள் இணைப்பு'))}
    {copy('information',l('Tajuk maklumat','Information heading','தகவல் தலைப்பு'))}
    {copy('profile',l('Tajuk profil','Profile heading','பள்ளி விவரத் தலைப்பு'))}
    {copy('greeting',l('Pengenalan sekolah','School introduction','பள்ளி அறிமுகம்'),true)}
    {copy('featuredTitle',l('Tajuk aktiviti','Featured activity title','சிறப்பு நிகழ்வின் தலைப்பு'))}
    <label>{l('Tarikh aktiviti','Featured activity date','நிகழ்வுத் தேதி')}
      <input data-direct-field="featuredDate" type="date" value={portal.featuredDate??''} onChange={e=>save({featuredDate:e.target.value})}/>
    </label>
    {copy('featuredBody',l('Keterangan aktiviti','Featured activity description','நிகழ்வு விவரம்'),true)}
    {(['featured1','featured2','featured3'] as const).map((key,i)=><div key={key}>{picture(key,l('Foto aktiviti','Featured photo','சிறப்புப் படம்')+' '+(i+1))}</div>)}
    {copy('seasonal',l('Tajuk ucapan','Greeting heading','வாழ்த்துத் தலைப்பு'))}
    {copy('seasonalBody',l('Ucapan perayaan','Festival greeting','விழா வாழ்த்து'),true)}
    {copy('archive',l('Tajuk arkib','Archive heading','காப்பகத் தலைப்பு'))}
    {copy('motto',l('Moto di pengaki','Footer motto','அடிக்குறிப்பின் குறிக்கோள்'))}
    {picture('artwork',l('Gambar pengaki','Footer artwork','அடிக்குறிப்புப் படம்'))}
  </>
}