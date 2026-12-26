import { useRef, type ChangeEvent } from 'react'
import { words, type Board, type Lang, type Snapshot, type Story } from '@/domain/family'
import { languages, locales, type Translate } from './labels'
import { Icon, Thumbnail, Tool } from './StudioControls'

export type Selection = {kind: 'slide' | 'story'; id: string}
const emptyText = () => ({ms: '', en: '', ta: ''})
const newID = () => crypto.randomUUID()
const move = <T,>(items: T[], from: number, to: number) => {
  const copy = [...items]
  copy.splice(to, 0, ...copy.splice(from, 1))
  return copy
}

type Props = {
  board: Board; snapshot: Snapshot; owner: boolean; mayCreate: boolean; lang: Lang; ui: Lang; t: Translate
  selection?: Selection; select: (value?: Selection) => void; history: boolean
  showHistory: (value: boolean) => void; restore: (revision: number) => void
  close: () => void; change: (next: Board, group?: string) => void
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

function Upload({text, send, many = 1, pdf = false}: {
  text: string; send: (files: File[]) => void; many?: number; pdf?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  function onFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (files.length) send(files)
  }
  return <>
    <input ref={input} type="file" hidden aria-label={text} multiple={many > 1}
      accept={pdf ? 'application/pdf' : 'image/jpeg,image/png,image/webp'} onChange={onFiles}/>
    <button className="fs-action" disabled={many < 1} onClick={() => input.current?.click()}>
      <Icon name="upload"/>{text}
    </button>
  </>
}

export function Inspector(props: Props) {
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

  async function upload(files: File[], apply: (sources: string[]) => void, limit = 1) {
    if (files.length > limit) { notify(t('photos') + ' · ' + files.length + ' > ' + limit); return }
    if (files.some(file => file.size > 10 * 1024 * 1024)) { notify(t('limit')); return }
    setUploading(true)
    notify('')
    try {
      const sources = []
      for (const file of files) {
        const form = new FormData()
        form.append('file', file)
        const result = await fetch('/staff/family/upload', {method: 'POST', body: form})
        const data = await result.json()
        if (!result.ok || !data.src) { notify(data.error || t('error')); return }
        sources.push(data.src)
      }
      apply(sources)
    } catch { notify(t('error')) }
    finally { setUploading(false) }
  }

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
    <div className="fs-panel-header">
      {selection
        ? <><Tool label={t('back')} icon="back" onClick={() => select()}/><h2>{t(slide ? 'banner' : 'story')}</h2></>
        : <div className="fs-tabs">
          <button aria-pressed={!history} onClick={() => showHistory(false)}><Icon name="outline"/>{t('outline')}</button>
          <button aria-pressed={history} onClick={() => showHistory(true)}><Icon name="history"/>{t('history')}</button>
        </div>}
      <Tool label={t('close')} icon="close" onClick={props.close}/>
    </div>
    <fieldset className="fs-scroll" key={selection?.id ?? String(history)} disabled={props.locked}>
      {history ? <>
        <h2>{t('history')}</h2>
        <p className="fs-muted">{t(owner ? 'restoreHint' : 'locked')}</p>
        {snapshot.history.map(entry => <div className="fs-entry" key={entry.revision}>
          <strong>{t('revision')} {entry.revision} · {t(entry.status)}</strong>
          <small>{new Date(entry.at).toLocaleString(ui + '-MY', {timeZone:'Asia/Kuala_Lumpur'})}</small>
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
        <Upload text={t('replace')} send={files => upload(files, ([src]) => patchSlide({src}))}/>
        <div className="fs-row">
          {slide.mobile && <span className="fs-thumb"><Thumbnail src={slide.mobile}/></span>}
          <Upload text={t('mobile')} send={files => upload(files, ([mobile]) => patchSlide({mobile}))}/>
          {slide.mobile && <Tool label={t('remove')} icon="trash" onClick={() => patchSlide({mobile:''})}/>}
        </div>
        <small>JPEG, PNG, WebP · {t('limit')}</small>
        {languagePicker}
        <label>{t('description')} · {languages[lang]}
          <textarea lang={lang} rows={3} value={slide.alt[lang]} maxLength={300} required={lang === 'ms'}
            onChange={e => patchSlide({alt:{...slide.alt, [lang]:e.target.value}}, 'alt')}/>
        </label>
        {!!pending.length && <small>{t('pending')} · {pending.map(code => languages[code]).join(', ')}</small>}
        <label>{t('link')}<input placeholder="/ …  /  https://…" value={slide.href} maxLength={512}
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
      </> : story ? <>
        <Position index={storyIndex} count={stories.length} t={t}
          onMove={to => change({...board, stories:move(stories, storyIndex, to)})}/>
        {languagePicker}
        <label>{t('title')} · {languages[lang]}<input lang={lang} value={story.title[lang]} maxLength={180}
          onChange={e => patchStory({title:{...story.title, [lang]:e.target.value}}, 'title')}/></label>
        <label>{t('body')}<textarea rows={5} lang={lang} value={story.body[lang]} maxLength={10000}
          onChange={e => patchStory({body:{...story.body, [lang]:e.target.value}}, 'body')}/></label>
        {!!pending.length && <small>{t('pending')} · {pending.map(code => languages[code]).join(', ')}</small>}
        <label>{t('category')}<select value={story.category} onChange={e => patchStory({category:e.target.value as Story['category']})}>
          {(['news','gallery','notice'] as const).map(key => <option key={key} value={key}>{t(key)}</option>)}
        </select></label>
        <div className="fs-fields">
          <label>{t('date')}<input type="date" value={story.date} onChange={e => patchStory({date:e.target.value})}/></label>
          <label>{t('until')}<input type="date" min={story.date} value={story.until} onChange={e => patchStory({until:e.target.value})}/></label>
        </div>
        <h3>{t('photos')} · {story.photos.length} / 30</h3>
        <Upload text={t('addPhotos')} many={30 - story.photos.length} send={files => upload(files, sources =>
          patchStory({photos:[...story.photos, ...sources.map(src => ({id:newID(), src, alt:emptyText()}))]}),
          30 - story.photos.length)}/>
        <small>JPEG, PNG, WebP · {t('limit')}</small>
        {story.photos.map((photo, index) => {
          const reorder = (to: number) => patchStory({photos:move(story.photos, index, to)})
          return <div key={photo.id} className="fs-entry">
            <div className="fs-between">
              <span className="fs-thumb"><Thumbnail src={photo.src}/></span>
              <Position index={index} count={story.photos.length} t={t} onMove={reorder}/>
              <Tool label={t('remove')} icon="trash" onClick={() => patchStory({photos:story.photos.filter(item => item.id !== photo.id)})}/>
            </div>
            <Upload text={t('replace')} send={files => upload(files, ([src]) => patchStory({
              photos:story.photos.map(item => item.id === photo.id ? {...item, src} : item),
            }))}/>
            {index === 0 ? <strong className="fs-good">{t('cover')}</strong>
              : <button className="fs-action" onClick={() => reorder(0)}>{t('makeCover')}</button>}
            <label>{t('description')} · {languages[lang]}
              <input lang={lang} value={photo.alt[lang]} maxLength={300}
                onChange={e => patchStory({photos:story.photos.map(item => item.id === photo.id
                  ? {...photo, alt:{...photo.alt,[lang]:e.target.value}} : item)}, photo.id)}/>
            </label>
          </div>
        })}
        <Upload text={t('pdf')} pdf send={files => upload(files, ([pdf]) => patchStory({pdf}))}/>
        {story.pdf && <div className="fs-between">
          <a href={story.pdf} target="_blank" rel="noopener noreferrer">{t('file')}</a>
          <Tool label={t('remove')} icon="trash" onClick={() => patchStory({pdf:''})}/>
        </div>}
        <button className="fs-danger" onClick={() => {
          change({...board, stories:stories.filter(item => item.id !== story.id)})
          select()
          notify(t('withdrawn'))
        }}><Icon name="trash"/>{t('withdraw')}</button>
      </> : <>
        <div className="fs-between"><h2>{t('home')}</h2><span className="fs-status">{t(snapshot.status)}</span></div>
        <p className="fs-muted">{t(owner ? 'hint' : 'locked')}</p>
        <h3>{t('banners')} · {slides.length}</h3>
        {slides.map((item, i) => <button className="fs-list-item" key={item.id} onClick={() =>
          owner ? select({kind:'slide', id:item.id}) : notify(t('locked'))}>
          <span className="fs-thumb"><Thumbnail src={item.src}/></span>
          <span><strong>{t('banner')} {i + 1}</strong><small lang={lang}>{words(item.alt,lang)}</small></span>
          <Icon name={owner ? 'next' : 'lock'}/>
        </button>)}
        {owner && <Upload text={t('newBanner')} many={slides.length >= 12 ? 0 : 1} send={files =>
          upload(files, ([src]) => {
            const id = newID()
            change({...board, slides:[...slides, {id, src, alt:emptyText(), href:'', mobile:''}]})
            select({kind:'slide', id})
          })}/>}
        <h3>{t('stories')} · {stories.length}</h3>
        {!props.mayCreate && <p className="fs-muted">{t('assignedOnly')}</p>}
        <button className="fs-action fs-blue" disabled={!props.mayCreate || stories.length >= 50} onClick={addStory}>
          <Icon name="add"/>{t('newStory')}
        </button>
        {!stories.length && <small>{t('empty')}</small>}
        {stories.map(item => <button className="fs-list-item" key={item.id} onClick={() => select({kind:'story', id:item.id})}>
          <span className="fs-thumb"><Thumbnail src={item.photos[0]?.src}/></span>
          <span><strong lang={lang}>{words(item.title,lang) || t('newStory')}</strong>
            <small>{item.date} · {t(item.category)}</small></span>
          <Icon name="next"/>
        </button>)}
      </>}
    </fieldset>
  </aside>
}
