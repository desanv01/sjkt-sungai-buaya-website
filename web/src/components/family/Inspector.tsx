import { removalPlan } from './editorActions'
import { pickFor } from './Appearance'
import { MotionTest, type MotionArea } from './MotionTest'
import type { ReactNode } from 'react'
import { MediaContext, MediaPicker, mediaText, useUploadQueue } from './MediaPicker'
import { pendingSources, sharedPictures } from '@/domain/family-archive'
import { PermissionNotice } from './PermissionNotice'
import { PhotoDetails } from './PhotoDetails'
import { Attachments } from './Attachments'
import { storyLabel, storyTypes, storyType, changeStoryType, words, type Board, type Lang, type Snapshot, type Story } from '@/domain/family'
import { languages, locales, type Translate } from './labels'
import { Icon, Thumbnail, Tool } from './StudioControls'
import { useReviewField } from './ReviewFields'
import { draftName } from './publicationReview'

export type Selection = {kind: 'slide' | 'story'; id: string}
const emptyText = () => ({ms: '', en: '', ta: ''})
const newID = () => crypto.randomUUID()
const move = <T,>(items: T[], from: number, to: number) => {
  const copy = [...items]
  copy.splice(to, 0, ...copy.splice(from, 1))
  return copy
}

type Props = {
  removeStory: (story: Story) => void
  play:(area:MotionArea)=>void
  back?:()=>void; scope?:ReactNode
  tools?: ReactNode; extras?: ReactNode; activeTool?: ReactNode; activeTitle?: string; activeKey?: string
  board: Board; snapshot: Snapshot; owner: boolean; mayCreate: boolean; lang: Lang; ui: Lang; t: Translate
  selection?: Selection; select: (value?: Selection) => void; history: boolean
  showHistory: (value: boolean) => void; restore: (revision: number) => void
  close: () => void; change: (next: Board, group?: string) => void
  reviewPhoto: (src:string)=>Promise<boolean>
  setUploading: (value: boolean) => void; notify: (message: string) => void
  setLang: (lang: Lang) => void; locked: boolean
}

function Position({index, count, onMove, t}: {index: number; count: number; onMove: (to: number) => void; t: Translate}) {
  return <div className="fs-row">
    <span className="fs-muted">{index + 1} / {count}</span>
    <Tool label={t('up')} icon="up" disabled={!index} onClick={() => onMove(index - 1)}/>
    <Tool label={t('down')} icon="down" disabled={index === count - 1} onClick={() => onMove(index + 1)}/>
  </div>
}

export function Inspector(props: Props) {
  const field=useReviewField()
  const {board, snapshot, lang, t, ui, owner, selection, select, history, showHistory, change, notify, setUploading} = props
  const {slides, stories} = board
  const slideIndex = selection?.kind === 'slide' ? slides.findIndex(item => item.id === selection.id) : -1
  const storyIndex = selection?.kind === 'story' ? stories.findIndex(item => item.id === selection.id) : -1
  const slide = slides[slideIndex], story = stories[storyIndex]
  const patchSlide = (value: Partial<typeof slide>, field?: string) => change({
    ...board, slides: slides.map(item => item.id === slide.id ? {...item, ...value} : item),
  }, field && [slide.id, lang, field].join('/'))
  const patchStory = (value: Partial<Story>, field?: string) => change({
    ...board, stories: stories.map(item => item.id === story.id ? {...item, ...value} : item),
  }, field && [story.id, lang, field].join('/'))

  const {upload, status, names, remember} = useUploadQueue(ui, setUploading, notify)
  const tr=mediaText(ui)
  const held=pendingSources(board,snapshot.pendingPhotos?.map(item=>item.src))
  const blocked=[...sharedPictures(board)].filter(src=>held.has(src))
  const fileName=(src:string)=>names.get(src) || snapshot.pendingPhotos?.find(photo=>photo.src===src)?.name || src.split('/').pop()!
  function openPhoto(post:string,photo:string) {
    select({kind:'story',id:post})
    requestAnimationFrame(()=>document.getElementById('fs-consent-'+photo)?.focus())
  }
  async function reviewPhoto(src:string) {
    const saved=await props.reviewPhoto(src)
    if(saved) notify(tr('Izin disimpan. Pilih foto semula untuk menggunakannya.','Permission saved. Select the photo again to use it.','அனுமதி சேமிக்கப்பட்டது. பயன்படுத்தப் படத்தை மீண்டும் தேர்ந்தெடுக்கவும்.'))
    return saved
  }

  const addBanner=<MediaPicker text={t('newBanner')} many={slides.length >= 12 ? 0 : 1} apply={([{src}]) => {
            const id = newID()
            change({...board, slides:[...slides, {id, src, alt:emptyText(), href:'', mobile:''}]})
            select({kind:'slide', id})
          }}/>

  function addStory() {
    const id = newID()
    const date = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Kuala_Lumpur'}).format(new Date())
    change({...board, stories: [{
      id, title: emptyText(), body: emptyText(), date, until: '', photos: [], pdf: '', category: 'news',
    }, ...stories]})
    select({kind:'story', id})
  }

  const languagePicker = <div className="fs-tabs" role="group" aria-label={t('content')}>
    {locales.map(code => <button key={code} aria-pressed={lang === code} lang={code}
      onClick={() => props.setLang(code)}>{languages[code]}</button>)}
  </div>
  const pending = locales.filter(code => code !== 'ms' && (slide
    ? !slide.alt[code].trim()
    : story && (!story.title[code].trim() || !story.body[code].trim())))

  return <aside className="fs-panel" aria-label={t('tools')}>
    <div className="fs-panel-header" inert={!!status}>
      {props.activeTitle ? <><Tool label={t('back')} icon="back" onClick={props.back??(() => select())}/><h2>{props.activeTitle}</h2></> : selection
        ? <><Tool label={t('back')} icon="back" onClick={props.back??(() => select())}/><h2>{t(slide ? 'banner' : 'story')}</h2></>
        : <div className="fs-tabs">
          <button aria-pressed={!history} onClick={() => showHistory(false)}><Icon name="outline"/>{t('outline')}</button>
          <button aria-pressed={history} onClick={() => showHistory(true)}><Icon name="history"/>{t('history')}</button>
        </div>}
      <Tool label={t('close')} icon="close" onClick={props.close}/>
    </div>
    {props.scope}
    {status}
    <MediaContext.Provider value={{board,ui,owner,upload,names,remember,pending:held,openPhoto,reviewPhoto}}>
    <fieldset className="fs-scroll" key={props.activeKey || selection?.id || String(history)} disabled={props.locked}>
      {!props.activeTool && !history && !story && blocked.map(src=>
        <PermissionNotice key={src} item={{src,name:fileName(src)}}/>)}
      {props.activeTool ?? (history ? <>
        <h2>{t('history')}</h2>
        <p className="fs-muted">{t(owner ? 'restoreHint' : 'locked')}</p>
        {snapshot.history.map(entry => <div className="fs-entry" key={entry.revision}>
          <strong>{t('revision')} {entry.revision} · {t(entry.status)}</strong>
          <small>{new Date(entry.at).toLocaleString(ui + '-MY', {timeZone:'Asia/Kuala_Lumpur'})}</small>
          {entry.banners!=null&&<small>{t('banners')} · {entry.banners} / {t('stories')} · {entry.posts}</small>}
          {entry.headline&&<small lang="ms">{entry.headline}</small>}
          {entry.revision === snapshot.live && <span className="fs-good">{t('live')}</span>}
          {owner && entry.revision !== snapshot.revision &&
            <button className="fs-action" onClick={() => props.restore(entry.revision)}>{t('restore')}</button>}
        </div>)}
      </> : slide && owner ? <>
        <div className="fs-between">
          <Position index={slideIndex} count={slides.length} t={t}
            onMove={to => change({...board, slides: move(slides, slideIndex, to)})}/>
          <Tool label={t('remove')} icon="trash" disabled={slides.length < 2} onClick={() => {
            change({...board, slides: slides.filter(item => item.id !== slide.id)})
            select()
          }}/>
        </div>
        <div className="fs-picture"><Thumbnail src={slide.src}/></div>
        <MediaPicker reviewField="src" text={t('replace')} apply={([{src}]) => patchSlide({src})}/>
        <div className="fs-row">
          {slide.mobile && <span className="fs-thumb"><Thumbnail src={slide.mobile}/></span>}
          <MediaPicker reviewField="mobile" text={t('mobile')} apply={([{src}]) => patchSlide({mobile:src})}/>
          {slide.mobile && <Tool label={t('remove')} icon="trash" onClick={() => patchSlide({mobile:''})}/>}
        </div>
        <small>JPEG, PNG, WebP · {t('limit')}</small>
        {languagePicker}
        <label>{t('description')} · {languages[lang]}
          <textarea {...field('alt')} lang={lang} rows={3} value={slide.alt[lang]} maxLength={300} required={lang === 'ms'}
            onChange={e => patchSlide({alt:{...slide.alt, [lang]:e.target.value}}, 'alt')}/>
        </label>
        {!!pending.length && <small>{t('pending')} · {pending.map(code => languages[code]).join(', ')}</small>}
        <label>{t('link')}<input {...field('href')} placeholder="/ …  /  https://…" value={slide.href} maxLength={512}
          onChange={e => patchSlide({href:e.target.value}, 'href')}/></label>
        <div className="fs-fields">
          <label>{t('motion')}<select value={board.motion}
            onChange={e => change({...board, motion:e.target.value as Board['motion']})}>
            {(['slide','fade','none'] as const).map(key => <option key={key} value={key}>{t(key)}</option>)}
          </select></label>
          <label>{t('seconds')}<select value={board.seconds}
            onChange={e => change({...board, seconds:Number(e.target.value)})}>
            {Array.from({length:13}, (_, i) => <option key={i} value={i + 3}>{i + 3}</option>)}
          </select></label>
        </div>
        <MotionTest board={board} ui={ui} area="banner" play={props.play} held={held} addBanner={addBanner}/>
        {props.extras}
      </> : story ? <>
        <Position index={storyIndex} count={stories.length} t={t}
          onMove={to => change({...board, stories:move(stories, storyIndex, to)})}/>
        {languagePicker}
        <label>{t('title')} · {languages[lang]}<input {...field('title')} required={lang==='ms'} lang={lang} value={story.title[lang]} maxLength={180}
          onChange={e => patchStory({title:{...story.title, [lang]:e.target.value}}, 'title')}/></label>
        <label>{t('body')} · {languages[lang]}<textarea {...field('body')} required={lang==='ms'} rows={5} lang={lang} value={story.body[lang]} maxLength={10000}
          onChange={e => patchStory({body:{...story.body, [lang]:e.target.value}}, 'body')}/></label>
        {!!pending.length && <small>{t('pending')} · {pending.map(code => languages[code]).join(', ')}</small>}
        <label>{t('category')}<select {...field('category')} value={storyType(story)} onChange={e => {
          const updated = changeStoryType(story,e.target.value as keyof typeof storyTypes)
          change({...board, stories: stories.map(item => item.id === story.id ? updated : item)})
        }}>
          {(Object.keys(storyTypes) as (keyof typeof storyTypes)[]).map(key => <option key={key} value={key}>{storyTypes[key][ui]}</option>)}
        </select></label>
        <div className="fs-fields">
          <label>{t('date')}<input {...field('date')} required type="date" value={story.date} onChange={e => patchStory({date:e.target.value})}/></label>
          <label>{t('until')}<input {...field('until')} type="date" min={story.date} value={story.until} onChange={e => patchStory({until:e.target.value})}/></label>
        </div>
        {props.extras}
        <h3>{t('photos')} · {story.photos.length} / 30</h3>
        <MediaPicker reviewField="photos" gallery text={t('addPhotos')} many={30 - story.photos.length} apply={sources =>
          patchStory({photos:[...story.photos, ...sources.map(({src}) => ({
            id:newID(), src, alt:emptyText(), consent:'pending' as const,
          }))]})}/>
        <small>JPEG, PNG, WebP · {t('limit')}</small>
        {story.photos.map((photo, index) => {
          const reorder = (to: number) => patchStory({photos:move(story.photos, index, to)})
          return <div key={photo.id} data-photo-placement={photo.id} className="fs-entry">
            <div className="fs-between">
              <span className="fs-thumb"><Thumbnail src={photo.src}/></span>
              <Position index={index} count={story.photos.length} t={t} onMove={reorder}/>
              <Tool label={t('remove')} icon="trash" onClick={() => patchStory({photos:story.photos.filter(item => item.id !== photo.id)})}/>
            </div>
            {photo.consent==='pending' && <span role="status" className="fm-permission">
              <strong>{tr('Izin belum disahkan','Permission pending','அனுமதி நிலுவையில் உள்ளது')}</strong>
              {fileName(photo.src)}
              <span>{tr('Sahkan izin di bawah atau ganti foto ini.','Confirm permission below or replace this photo.','கீழே அனுமதியை உறுதிப்படுத்தவும் அல்லது படத்தை மாற்றவும்.')}</span>
            </span>}
            {index === 0 ? <strong className="fs-good">{t('cover')}</strong>
              : <button className="fs-action" onClick={() => reorder(0)}>{t('makeCover')}</button>}
            <PhotoDetails {...{photo, lang, ui, board, change}} patch={(edits, field) =>
              patchStory({photos:story.photos.map(item => item.id === photo.id ? {...item, ...edits} : item)},
                field && photo.id + '/' + field)}/>
          </div>
        })}
        <Attachments {...{story, snapshot, lang, ui, owner, patchStory}}/>
        <button className="fs-danger" onClick={() => props.removeStory(story)}>
          <Icon name="trash"/>{removalPlan(snapshot,story)==='draft'
            ? pickFor(ui)('Keluarkan daripada draf','Remove from draft','வரைவிலிருந்து நீக்கு')
            : t('withdraw')}
        </button>
      </> : <>
        <div className="fs-between"><h2>{t('home')}</h2><span className="fs-status">{t(snapshot.status)}</span></div>
        <p className="fs-muted">{t(owner ? 'hint' : 'locked')}</p>
        {props.tools}
        <h3>{t('banners')} · {slides.length}</h3>
        {slides.map((item, i) => <button className="fs-list-item" key={item.id} onClick={() =>
          owner ? select({kind:'slide', id:item.id}) : notify(t('locked'))}>
          <span className="fs-thumb"><Thumbnail src={item.src}/></span>
          <span><strong>{t('banner')} {i + 1}</strong><small lang={lang}>{words(item.alt,lang)}</small></span>
          <Icon name={owner ? 'next' : 'lock'}/>
        </button>)}
        {owner && <MotionTest board={board} ui={ui} area="banner" play={props.play} held={held} addBanner={addBanner} outline/>}
        <h3>{t('stories')} · {stories.length}</h3>
        {!props.mayCreate && <p className="fs-muted">{t('assignedOnly')}</p>}
        <button className="fs-action fs-blue" disabled={!props.mayCreate || stories.length >= 50} onClick={addStory}>
          <Icon name="add"/>{t('newStory')}
        </button>
        {!stories.length && <small>{t('empty')}</small>}
        {stories.map((item,index) => <button className="fs-list-item" key={item.id} onClick={() => select({kind:'story', id:item.id})}>
          <span className="fs-thumb"><Thumbnail src={item.photos[0]?.src}/></span>
          <span><strong lang={words(item.title,lang)?lang:ui}>{draftName(item,index,lang,ui)}</strong>
            <small>{item.date} · {storyLabel(item,ui)}</small></span>
          <Icon name="next"/>
        </button>)}
      </>)}
    </fieldset>
    </MediaContext.Provider>
  </aside>
}
