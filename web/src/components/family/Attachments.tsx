import { useContext, useState } from 'react'
import type { Lang, Story, Snapshot, Trio } from '@/domain/family'
import { type Attachment, type Video, replacePdf, videoDestination } from '@/domain/family-media'
import { languages, locales, translator } from './labels'
import { MediaContext, MediaPicker, mediaText } from './MediaPicker'
import { Thumbnail, Tool } from './StudioControls'
import { VideoProof } from './VideoProof'
import { useReviewField } from './ReviewFields'

const blank = (): Trio => ({ms:'', en:'', ta:''})
const attachment = (): Attachment => ({title:blank(), poster:'', audience:'staff', starts:'', expires:''})

function publishedPdf(story:Story, snapshot:Snapshot) {
  const published = snapshot.status==='published' ? snapshot.board : snapshot.publishedBoard
  return published?.stories.find(item=>item.id===story.id)?.pdf
}

export function PdfComparison({story,snapshot,ui,names,previous,heading}:{
  story:Story; snapshot:Snapshot; ui:Lang; names?:Map<string,string>; previous?:string; heading?:string
}) {
  const tr=mediaText(ui)
  const old=publishedPdf(story,snapshot) || previous
  const replacement=!!old && old!==story.pdf
  if (!story.pdf || (heading && !replacement)) return null
  const name=(src:string)=>snapshot.pdfNames?.[src] || names?.get(src) || src.split('/').pop()
  return <div className="fm-pdf-comparison" data-pdf-replacement={replacement}>
    {heading && <strong>{heading}</strong>}
    {replacement && <span>{tr('PDF terdahulu','Previous PDF','முந்தைய PDF')} · <bdi>{name(old)}</bdi></span>}
    <span>{replacement ? tr('PDF baharu','New PDF','புதிய PDF') : 'PDF'} · <bdi>{name(story.pdf)}</bdi></span>
    {replacement && <>
      <strong>{tr('Semak tajuk dalam setiap bahasa sebelum terbit.',
        'Check the titles in each language before publishing.',
        'வெளியிடும் முன் ஒவ்வொரு மொழியிலும் தலைப்பைச் சரிபார்க்கவும்.')}</strong>
      {locales.map(code=>story.document?.title[code].trim() && <span key={code} lang={code}>
        {languages[code]} · <bdi>{story.document.title[code]}</bdi>
      </span>)}
    </>}
  </div>
}

function Details({item, lang, ui, set, prefix}: {
  prefix:'document'|'video'
  item:Attachment; lang:Lang; ui:Lang; set:(edit:Partial<Attachment>, field?:string)=>void
}) {
  const t = translator(ui)
  const tr = mediaText(ui)
  const field=useReviewField()
  return <>
    <label>{t('title')} · {languages[lang]}
      <input {...field(prefix+'-title')} lang={lang} value={item.title[lang]} maxLength={180} required={lang === 'ms'}
        onChange={e => set({title:{...item.title, [lang]:e.target.value}}, 'title')}/></label>
    <label>{tr('Akses','Access','அணுகல்')}
      <select value={item.audience} onChange={e => set({audience:e.target.value as Attachment['audience']})}>
        <option value="staff">{tr('Staf sahaja','Staff only','பணியாளர்கள் மட்டும்')}</option>
        <option value="pilot">{tr('Pelawat selepas terbit','Visitors after release','வெளியீட்டிற்குப் பின் பார்வையாளர்கள்')}</option>
      </select></label>
    <div className="fs-fields">
      <label>{tr('Dari','Show from','தொடக்கம்')}<input {...field(prefix+'-starts')} type="date" value={item.starts} onChange={e => set({starts:e.target.value})}/></label>
      <label>{tr('Hingga','Through','முடிவு')}<input {...field(prefix+'-expires')} type="date" min={item.starts} value={item.expires} onChange={e => set({expires:e.target.value})}/></label>
    </div>
    {item.poster && <div className="fs-between">
      <span className="fs-thumb"><Thumbnail src={item.poster}/></span>
      <Tool label={t('remove')} icon="trash" onClick={() => set({poster:''})}/>
    </div>}
    <MediaPicker reviewField={prefix+'-poster'} text={tr('Imej muka','Poster','முகப்புப் படம்')} apply={([{src}]) => set({poster:src})}/>
  </>
}

export function Attachments({story, snapshot, ui, lang, owner, patchStory}: {
  story:Story; snapshot:Snapshot; ui:Lang; lang:Lang; owner:boolean; patchStory:(edit:Partial<Story>, field?:string)=>void
}) {
  const t = translator(ui)
  const tr = mediaText(ui)
  const video = story.video
  const review=useReviewField()
  const {names}=useContext(MediaContext)!
  const [last,setLast]=useState<{from:string;to:string}>()
  const document = story.document ?? {...attachment(), audience:'pilot' as const}
  const setVideo = (edit:Partial<Video>, field?:string) => {
    if (video) patchStory({video:{...video, ...edit}}, field && 'video/' + field)
  }
  const saved = snapshot.board.stories.find(row => row.id === story.id)?.pdf === story.pdf
  return <>
    <div className="fs-entry fm-group">
      <h3>{tr('Dokumen PDF','PDF document','PDF ஆவணம்')}</h3>
      <MediaPicker reviewField="pdf" text={story.pdf ? tr('Ganti PDF','Replace PDF','PDF மாற்று') : t('pdf')} pdf apply={([{src, name}]) => {
        if (src===story.pdf) return
        const previous = snapshot.pdfNames?.[story.pdf] || names.get(story.pdf)
        setLast({from:story.pdf,to:src})
        patchStory({pdf:src, document:replacePdf(document, previous, name)})
      }}/>
      {story.pdf && <>
        <PdfComparison {...{story,snapshot,ui,names}} previous={last?.to===story.pdf ? last.from : undefined}/>
        <div className="fs-between">
          {saved ? <a href={story.pdf} download>{t('file')}</a> : <small role="status">{t('unsaved')}</small>}
          <Tool label={t('remove') + ' PDF'} icon="trash" onClick={() => patchStory({pdf:'', document:undefined})}/>
        </div>
        <Details prefix="document" {...{lang, ui}} item={document} set={(edit, field) =>
          patchStory({document:{...document, ...edit, ...(edit.title && lang==='ms' && {titleFromFilename:false})}}, field && 'document/' + field)}/>
      </>}
    </div>
    <div className="fs-entry fm-group">
      <h3>{tr('Video','Video','காணொளி')}</h3>
      {video ? <>
        <label>{t('link')} · YouTube / Vimeo<input type="url" maxLength={512} value={video.href}
          placeholder="https://youtu.be/…" aria-invalid={!!video.href && !videoDestination(video.href)} {...review('video-href')}
          onChange={e => setVideo({href:e.target.value, approved:false}, 'href')}/></label>
        {video.href && !videoDestination(video.href) && <small role="alert">
          {tr('Gunakan pautan video terus tanpa parameter tambahan.','Use a direct video URL without extra parameters.','கூடுதல் அளவுருக்கள் இல்லாத நேரடி இணைப்பை இடவும்.')}</small>}
        <label className="fm-check"><input {...review('video-approved')} type="checkbox" checked={video.approved} disabled={!videoDestination(video.href)}
          onChange={e => setVideo({approved:e.target.checked})}/>
          {tr('Pautan diluluskan sekolah','School approved this link','பள்ளி அங்கீகரித்த இணைப்பு')}</label>
        <Details prefix="video" {...{lang, ui}} item={video} set={setVideo}/>
        {(['captions','transcript'] as const).map(field => <label key={field}>
          {field === 'captions' ? tr('Sari kata','Captions','வசனங்கள்') : tr('Transkrip','Transcript','உரைவடிவம்')} · {languages[lang]}
          <textarea {...review('video-'+field)} lang={lang} rows={field === 'captions' ? 2 : 4} maxLength={field === 'captions' ? 2000 : 10000}
            required={lang === 'ms'} value={video[field][lang]}
            onChange={e => setVideo({[field]:{...video[field], [lang]:e.target.value}}, field)}/></label>)}
        <button className="fs-action" onClick={() => patchStory({video:undefined})}>{t('remove')} · Video</button>
      </> : <button className="fs-action" onClick={() => patchStory({video:{
        ...attachment(), href:'', approved:false, captions:blank(), transcript:blank(),
      }})}>{tr('Tambah pautan video','Add video link','காணொளி இணைப்பைச் சேர்')}</button>}
      {owner && <VideoProof ui={ui}/>}
    </div>
  </>
}
