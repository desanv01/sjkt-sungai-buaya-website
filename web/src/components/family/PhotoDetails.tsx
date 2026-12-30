import { useState } from 'react'
import { type Board, type Lang, type Photo, words } from '@/domain/family'
import { PlacementImage } from '../public/PlacementImage'
import { MediaPicker, mediaText } from './MediaPicker'
import { languages, translator } from './labels'
import { useReviewField } from './ReviewFields'

export function PhotoDetails({photo, lang, ui, board, patch, change}: {
  photo:Photo; lang:Lang; ui:Lang; board:Board; change:(board:Board)=>void
  patch:(edits:Partial<Photo>, field?:string)=>void
}) {
  const [all, replaceAll] = useState(false)
  const field=useReviewField()
  const tr = mediaText(ui)
  const t = translator(ui)
  const count = board.stories.flatMap(item => item.photos).filter(item => item.src === photo.src).length
  const caption = photo.caption ?? {ms:'', en:'', ta:''}
  return <div className="fm-group">
    <label className="fm-check"><input {...field('consent-'+photo.id)} id={'fs-consent-'+photo.id} type="checkbox" checked={photo.consent === 'approved'}
      onChange={event => patch(event.target.checked
        ? {consent:'approved',confirmationId:crypto.randomUUID()}
        : {consent:'pending',confirmationId:undefined})}/>
      {tr('Izin penggunaan disahkan','Permission to use confirmed','பயன்படுத்த அனுமதி உறுதி செய்யப்பட்டது')}</label>
    {!photo.decorative && <label>{t('description')} · {languages[lang]}
      <input {...field('alt-'+photo.id)} lang={lang} value={photo.alt[lang]} maxLength={300} required={lang === 'ms'}
        onChange={event => patch({alt:{...photo.alt, [lang]:event.target.value}}, 'alt')}/></label>}
    <label className="fm-check"><input type="checkbox" checked={!!photo.decorative}
      onChange={event => patch({decorative:event.target.checked})}/>
      {tr('Hiasan sahaja','Decorative only','அலங்காரம் மட்டும்')}</label>
    <label>{tr('Kapsyen','Caption','படவிளக்கம்')} · {languages[lang]}
      <input lang={lang} value={caption[lang]} maxLength={500}
        onChange={event => patch({caption:{...caption, [lang]:event.target.value}}, 'caption')}/></label>
    <details><summary>{tr('Pratonton, pangkas dan putar','Preview, crop and rotate','முன்னோட்டம், வெட்டு, சுழற்று')}</summary>
      <div className="fm-group">
        <div className="fm-preview"><PlacementImage photo={photo} alt={words(photo.alt, lang)}/></div>
        <button className="fs-action" onClick={() => patch({rotate:((photo.rotate ?? 0) + 90) % 360})}>
          {tr('Putar','Rotate','சுழற்று')} 90°</button>
        <label className="fm-check"><input type="checkbox" checked={!!photo.crop}
          onChange={event => patch({crop:event.target.checked})}/>
          {tr('Pangkas segi empat sama','Square crop','சதுரமாக வெட்டு')}</label>
        {photo.crop && (['focusX','focusY'] as const).map(key => <label key={key}>
          {key === 'focusX' ? tr('Mendatar','Horizontal','கிடைமட்டம்') : tr('Menegak','Vertical','செங்குத்து')} · {photo[key] ?? 50}%
          <input type="range" min={0} max={100} value={photo[key] ?? 50}
            onChange={event => patch({[key]:Number(event.target.value)}, key)}/></label>)}
      </div>
    </details>
    {count > 1 && <label className="fm-check"><input type="checkbox" checked={all}
      onChange={event => replaceAll(event.target.checked)}/>
      {tr('Ganti semua foto siaran','Replace all matching post photos','பொருந்தும் அனைத்துப் பதிவுப் படங்களையும் மாற்று')} ({count})</label>}
    <MediaPicker gallery reviewField={'photo-'+photo.id} text={t('replace')} apply={([{src}]) => {
      if (src === photo.src) return
      const updated = {src, consent:'pending' as const,confirmationId:undefined}
      if (!all) return patch(updated)
      if(!window.confirm(tr('Ganti semua foto sepadan? Kebenaran perlu disemak semula.','Replace every matching photo? Permission must be reviewed again.','அனைத்து பொருந்தும் படங்களையும் மாற்றவா? அனுமதியை மீண்டும் சரிபார்க்க வேண்டும்.')+' ('+count+')'))return
      change({...board, stories:board.stories.map(story => ({
        ...story, photos:story.photos.map(item => item.src === photo.src ? {...item, ...updated} : item),
      }))})
      replaceAll(false)
    }}/>
  </div>
}
