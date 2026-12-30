import type { Board, Slide, Story, Lang } from '@/domain/family'
import { blank } from '@/domain/school-settings'
import type { Selection } from './Inspector'
import { languages } from './labels'
import { useReviewField } from './ReviewFields'

export const pickFor=(ui:Lang)=>(ms:string,en:string,ta:string)=>({ms,en,ta})[ui]
export function Appearance({board,change,lang,ui,selection}:{board:Board;change:(next:Board,group?:string)=>void;lang:Lang;ui:Lang;selection?:Selection}) {
  const l=pickFor(ui)
  const review=useReviewField()
  const slide=board.slides.find(row=>row.id===selection?.id)
  const post=board.stories.find(row=>row.id===selection?.id)
  const item=slide||post
  if(!item)return null
  function update(patch:Partial<Slide & Story>,group?:string) {
    const patchRow=<T extends Slide|Story,>(row:T)=>{
      if(row.id!==selection?.id)return row
      const next={...row,...patch}
      if('section' in patch && !patch.section) Reflect.deleteProperty(next,'section')
      return next
    }
    change({...board, slides:slide?board.slides.map(patchRow):board.slides,stories:post?board.stories.map(patchRow):board.stories},group && selection?.id+'/'+lang+'/'+group)
  }
  return <details className="fs-fold">
    <summary>{slide?l('Paparan dan jadual','Framing and schedule','தோற்றமும் காலவரையும்'):l('Pembaca dan jadual','Audience and schedule','வாசகர்களும் காலவரையும்')}</summary>
    {slide && <>
      <label>{l('Kapsyen','Caption','படக்குறிப்பு')} · {languages[lang]}<input {...review('caption')} lang={lang} maxLength={500} value={slide.caption?.[lang]??''} onChange={e=>update({caption:{...blank(),...slide.caption,[lang]:e.target.value}},'caption')}/></label>
      {(['desktopCrop','phoneCrop'] as const).map(field=>{
        const phone=field==='phoneCrop'
        const x=phone?'phoneX':'x', y=phone?'phoneY':'y'
        return <div key={field} className="fs-entry">
          <label className="fs-choice"><input type="checkbox" checked={!!slide[field]} onChange={e=>update({[field]:e.target.checked})}/>
            {phone?l('Pangkas untuk telefon','Crop on phones','கைபேசிக்குச் செதுக்கு'):l('Pangkas untuk desktop','Crop on desktop','கணினிக்குச் செதுக்கு')}</label>
          {slide[field] && [x,y].map(axis=>{
            const key=axis as 'phoneX'|'phoneY'|'x'|'y'
            const value=slide[key]??50
            return <label key={key}>{key===x?l('Mendatar','Horizontal','கிடைமட்டம்'):l('Menegak','Vertical','செங்குத்து')} · {value}%<input type="range" value={value} onChange={e=>update({[key]:+e.target.value},key)}/></label>
          })}
        </div>
      })}
    </>}
    {post && <>
      <label>{l('Pembaca','Audience','வாசகர்கள்')}<select {...review('audience')} value={post.audience||'visitors'} onChange={e=>update({audience:e.target.value as Story['audience']})}>
        <option value="visitors">{l('Pelawat','Visitors','பார்வையாளர்கள்')}</option><option value="staff">{l('Editor sahaja','Editors only','தொகுப்பாளர்கள் மட்டும்')}</option>
      </select></label>
      <label>{l('Nama penulis','Byline','எழுதியவர்')}<input maxLength={120} value={post.byline??''} onChange={e=>update({byline:e.target.value},'author')}/></label>
      <label>{l('Kata kunci','Tags','குறிச்சொற்கள்')}<input maxLength={240} value={post.tags??''} onChange={e=>update({tags:e.target.value},'tags')}/></label>
    </>}
    <small>{l('Tarikh paparan selepas diterbitkan, waktu Malaysia. Biarkan kosong untuk tiada had.','Display dates after publishing, in Malaysia time. Leave blank for no limit.','வெளியிட்ட பின் மலேசிய நேரப்படி காட்டப்படும் நாட்கள். வரம்பில்லையெனில் காலியாக விடவும்.')}</small>
    <label>{l('Mula paparan','Show from','தொடக்கம்')}<input {...review('starts')} type="date" value={item.starts??''} onChange={e=>update({starts:e.target.value})}/></label>
    <label>{l('Akhir paparan','Show through','முடிவு')}<input {...review('expires')} type="date" min={item.starts} value={item.expires??''} onChange={e=>update({expires:e.target.value})}/></label>
    {item.starts && item.expires && item.starts>item.expires && <strong role="alert">{l('Semak tarikh','Check the dates','தேதிகளைச் சரிபார்க்கவும்')}</strong>}
  </details>
}
