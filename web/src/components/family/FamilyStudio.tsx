'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { language, words, type FamilyProps, type Lang, type Board } from '@/domain/family'
import { Inspector, type Selection } from './Inspector'
import { Icon, Modal, Thumbnail, Tool } from './StudioControls'
import { languages, locales, translator } from './labels'
import { useDraft } from './useDraft'
import './family-studio.css'

const sizes = ['desktop', 'half', 'tablet', 'phone'] as const
type Size = typeof sizes[number] | 'width'
type Popup = 'account' | 'review' | 'restore' | 'compare' | 'width'

function differences(mine: Board, latest: Board) {
  const rows: {path: string; local: string; server: string}[] = []
  function compare(a: unknown, b: unknown, path: string) {
    if (a === b) return
    if (typeof a === 'object' && a && typeof b === 'object' && b) {
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
        compare(Reflect.get(a, key), Reflect.get(b, key), path ? path + ' / ' + key : key)
      }
    } else rows.push({path, local: JSON.stringify(a) ?? '—', server: JSON.stringify(b) ?? '—'})
  }
  compare(mine, latest, '')
  return rows
}

export function FamilyStudio({initial, role, name, mayCreate}: FamilyProps) {
  const router = useRouter()
  const owner = role === 'owner'
  const draft = useDraft(initial)
  const {board, snapshot, changed, failure, conflict, busy, uploading} = draft
  const locked = busy || uploading
  const [ui, setUI] = useState<Lang>('ms')
  const [lang, setLang] = useState<Lang>('ms')
  const [popup, show] = useState<Popup>()
  const [restore, setRestore] = useState(0)
  const [message, notify] = useState('')
  const [panel, setPanel] = useState<boolean>()
  const [selection, setSelection] = useState<Selection>()
  const [history, showHistory] = useState(false)
  const [preview, setPreview] = useState(false)
  const [size, setSize] = useState<Size>('desktop')
  const [custom, setCustom] = useState(1024)
  const [space, setSpace] = useState({width:0, height:0, viewport:0})
  const [frameKey, resetFrame] = useState(0)
  const frame = useRef<HTMLIFrameElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const t = translator(ui)
  const selected = selection && (selection.kind === 'slide' ? board.slides : board.stories)
    .some(item => item.id === selection.id) ? selection : undefined
  const open = !preview && (panel ?? space.viewport >= 960)
  const width = {desktop: Math.max(1280, space.viewport), half:Math.max(320, Math.round(space.viewport/2)),
    tablet:768, phone:390, width:custom}[size]
  const scale = space.width ? Math.min(1, space.width / width) : 1
  const label = uploading ? 'uploading' : failure ? 'failed' : draft.saving ? 'saving' : changed ? 'unsaved' : 'saved'
  const action = owner ? 'approve' : 'submit'

  function select(value?: Selection) {
    if (value?.kind === 'slide' && !owner) { notify(t('locked')); return }
    setSelection(value)
    showHistory(false)
    setPanel(true)
    notify('')
  }

  function sync() {
    const target = frame.current?.contentWindow
    if (!target) return
    try {
      if (target.location.pathname !== '/staff/family/frame') return
      target.postMessage({type:'family:update', board, lang, preview, selection:selected}, location.origin)
    } catch { /* A followed external link must never receive draft data. */ }
  }

  function togglePreview() {
    if (preview) {
      try {
        if (frame.current?.contentWindow?.location.pathname !== '/staff/family/frame') resetFrame(n => n + 1)
      } catch { resetFrame(n => n + 1) }
    }
    setPreview(!preview)
    notify('')
  }

  useEffect(() => {
    const node = stage.current!
    function measure() {
      setSpace({width:node.clientWidth, height:node.clientHeight, viewport:window.innerWidth})
    }
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    window.addEventListener('resize', measure)
    const initialRead = requestAnimationFrame(() => {
      try { setUI(language(localStorage.getItem('school-staff-language'))) } catch { /* storage unavailable */ }
      if (window.innerWidth < 600) setSize('phone')
    })
    return () => {
      window.removeEventListener('resize', measure)
      observer.disconnect()
      cancelAnimationFrame(initialRead)
    }
  }, [])

  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow) return
      const data = event.data
      if (data?.type === 'family:ready') sync()
      if (preview && data?.type === 'family:locked') notify(t('previewScope'))
      if (preview || locked || popup) return
      if (data?.type === 'family:locked') notify(t(owner ? 'unavailable' : 'locked'))
      if (data?.type === 'family:select' && (data.kind === 'slide' || data.kind === 'story')) {
        select({kind:data.kind, id:data.id})
      }
    }
    window.addEventListener('message', receive)
    sync()
    return () => window.removeEventListener('message', receive)
  })

  async function signOut() {
    show(undefined)
    if (!await draft.run() && !window.confirm(t('discardSignOut'))) return
    try {
      if ((await fetch('/api/school-staff/logout', {method:'POST'})).ok) {
        location.replace('/staff')
        return
      }
    } catch { /* Show an actionable message and preserve the session. */ }
    notify(t('error'))
  }

  const invalid = board.slides.some(slide => !slide.alt.ms.trim() || !slide.src) ||
    board.stories.some(item => !item.title.ms.trim() || !item.body.ms.trim() || !item.date ||
      (item.until && item.until < item.date) || (item.category === 'gallery' && !item.photos.length))
  const issue = failure === 'conflict' ? t('conflict') : failure === 'error' ? t('error') : failure
  const close = () => show(undefined)

  return <main className="family-studio" lang={ui}
    onCompositionStart={() => draft.setComposing(true)} onCompositionEnd={() => draft.setComposing(false)}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing || popup || locked) return
      if (event.key === 'Escape') {
        if (preview) togglePreview()
        else if (selected || history) select()
        else setPanel(false)
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void draft.save()
      }
    }}>
    <header className="fs-header">
      <div className="fs-school">
        <Thumbnail src="/school-crest.png"/>
        <div><h1>SJK(T) Sungai Buaya</h1><small><Icon name="lock"/>{t('pilot')}</small></div>
      </div>
      <div className="fs-save">
        <button title={t('save')} aria-label={t('save')} onClick={() => void draft.save()} disabled={locked || !!conflict}>
          <Icon name="save"/><span role="status">{t(label)} {label === 'saved' ? draft.savedAt : ''}</span>
        </button>
        <Tool icon="undo" label={t('undo')} disabled={locked || !draft.undoable} onClick={() => draft.travel()}/>
        <Tool icon="redo" label={t('redo')} disabled={locked || !draft.redoable} onClick={() => draft.travel(true)}/>
      </div>
      <div className="fs-header-actions">
        <button className="fs-preview" title={t(preview ? 'edit' : 'preview')} aria-label={t(preview ? 'edit' : 'preview')} onClick={togglePreview}>
          <Icon name={preview ? 'edit' : 'preview'}/><span>{t(preview ? 'edit' : 'preview')}</span>
        </button>
        <button className="fs-primary" disabled={locked || !!conflict || (!changed &&
          (snapshot.status === 'published' || (!owner && snapshot.status === 'review')))}
          onClick={async () => { if (await draft.run()) show('review') }}>{t(action)}</button>
        <button className="fs-account" title={t('account') + ' · ' + name} aria-label={t('account')} onClick={() => show('account')}>
          <span>{name.slice(0,1).toLocaleUpperCase()}</span><b>{t(role)}</b>
        </button>
      </div>
    </header>
    <div className="fs-toolbar">
      <label className="fs-language" title={t('interface')}>
        <Icon name="globe"/>
        <select aria-label={t('interface')} value={ui} onChange={event => {
          const code = language(event.target.value)
          setUI(code)
          try { localStorage.setItem('school-staff-language', code) } catch { /* session only */ }
        }}>{locales.map(code => <option key={code} value={code} lang={code}>{languages[code]}</option>)}</select>
      </label>
      <div className="fs-devices">
        {sizes.map(device => <Tool key={device} icon={device} label={t(device)} aria-pressed={size === device} onClick={() => setSize(device)}/>)}
        <button title={t('width')} aria-label={t('width')} onClick={() => show('width')}>
          {width} px · {Math.round(scale * 100)}%
        </button>
      </div>
      <div className="fs-row">
        <label className="fs-language">
          <span>{t('content')}</span>
          <select aria-label={t('content')} value={lang} onChange={event => setLang(language(event.target.value))}>
            {locales.map(code => <option key={code} value={code} lang={code}>{code.toUpperCase()}</option>)}
          </select>
        </label>
        {!preview && <button className="fs-toggle" aria-pressed={open} onClick={() => setPanel(!open)}>
          <Icon name="tools"/>{t('tools')}
        </button>}
      </div>
    </div>
    {(issue || message) && <div role={issue ? 'alert' : 'status'} className="fs-alert">
      <span>{issue || message}</span>
      {failure === 'conflict'
        ? <button onClick={() => show('compare')}>{t('reviewTitle')}</button>
        : failure ? <button onClick={() => void draft.save()}>{t('retry')}</button>
        : <Tool label={t('close')} icon="close" onClick={() => notify('')}/>}
    </div>}
    <div className="fs-workspace">
      <div className="fs-canvas">
        <div className="fs-stage" ref={stage}>
          <div className="fs-paper" style={{width:width * scale}}>
            <iframe ref={frame} key={frameKey} title={t('preview') + ' · ' + t('home')} onLoad={sync}
              src={'/staff/family/frame?lang=' + lang} referrerPolicy="same-origin"
              style={{width, height:Math.ceil(space.height / scale), transform:'scale(' + scale + ')'}}/>
          </div>
        </div>
      </div>
      {open && <Inspector {...{board, snapshot, owner, mayCreate, lang, ui, t, select, history, showHistory, notify, setLang, locked}}
        selection={selected} close={() => setPanel(false)} change={draft.change} setUploading={draft.setUploading}
        restore={revision => {setRestore(revision); show('restore')}}/>}
    </div>
    {popup && <Modal title={t(({account:'account',review:'reviewTitle',restore:'restore',width:'width',compare:'reviewTitle'} as const)[popup])} close={close}>
      {popup === 'account' && <>
        <strong>{name} · {t(role)}</strong>
        <p>{t(owner ? 'pilot' : 'locked')}</p>
        <button className="fs-action" disabled={locked} onClick={async () => {
          close()
          if (await draft.run()) router.push('/staff?pages=1')
        }}>{t('pages')}</button>
        <button className="fs-action" disabled={locked} onClick={signOut}>{t('signOut')}</button>
      </>}
      {popup === 'width' && <form onSubmit={event => {
        event.preventDefault()
        setCustom(Number(new FormData(event.currentTarget).get('width')))
        setSize('width')
        close()
      }}>
        <label>320 – 2560 px<input type="number" name="width" min="320" max="2560" required defaultValue={width}/></label>
        <button className="fs-primary">{t('preview')}</button>
      </form>}
      {popup === 'restore' && <>
        <strong>{t('revision')} {restore}</strong><p>{t('restoreHint')}</p>
        <button className="fs-primary" onClick={async () => {
          close()
          if (await draft.run('restore', restore)) select()
        }}>{t('restore')}</button>
        <p>{t('keepPosts')}</p>
        <button className="fs-action" onClick={async () => {
          close()
          if (await draft.run('restore-banners', restore)) select()
        }}>{t('bannerRestore')}</button>
      </>}
      {popup === 'review' && <>
        <strong>{t('revision')} {snapshot.revision} · {t(snapshot.status)}</strong>
        <p>{t(owner ? 'visitors' : 'private')}</p>
        <div className="fs-review-list">
          {board.slides.map((slide, index) => <div key={slide.id} className="fs-row">
            <span className="fs-thumb"><Thumbnail src={slide.src}/></span>
            <span>{t('banner')} {index + 1} · {words(slide.alt,lang)}</span>
          </div>)}
          <strong>{t('stories')} · {board.stories.length}</strong>
          {board.stories.map(story => <div key={story.id} className="fs-row">
            <span className="fs-thumb"><Thumbnail src={story.photos[0]?.src}/></span>
            <span>{words(story.title, lang)}<small>{story.date} · {t(story.category)} · {story.photos.length} {t('photos')} {story.pdf && '· PDF'}</small></span>
          </div>)}
        </div>
        {invalid && <p role="alert">{t('required')}</p>}
        <button className="fs-action" onClick={() => { close(); setPreview(true); setSize('phone') }}>
          <Icon name="phone"/>{t('preview')} · {t('phone')}
        </button>
        <button className="fs-primary" disabled={invalid || locked || changed} onClick={async () => {
          close()
          if (await draft.run(owner ? 'publish' : 'submit')) notify(t(owner ? 'published' : 'review'))
        }}>{t(owner ? 'publish' : 'submit')}</button>
      </>}
      {popup === 'compare' && <>
        <p>{t('conflict')}</p>
        {conflict && <p>{t('compareHint')}</p>}
        {conflict && differences(board, conflict.board).map(row => <div className="fs-entry" key={row.path}>
          <strong>{row.path}</strong>
          <small>{t('draft')} · {row.local}</small>
          <small>{t('revision')} {conflict.revision} · {row.server}</small>
        </div>)}
        {conflict && <button className="fs-primary" onClick={() => { draft.reapply(owner); close() }}>{t('reapply')}</button>}
        <button className="fs-danger" onClick={() => location.reload()}>{t('reload')}</button>
      </>}
      <button onClick={close}>{t('close')}</button>
    </Modal>}
  </main>
}
