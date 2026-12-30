'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import Image from 'next/image'
import { storyLabel, storyHref, words, type Board, type Lang, type Story, type Trio } from '@/domain/family'
import { videoDestination, videoReady } from '@/domain/family-media'
import { PhotoViewer } from './PhotoViewer'
import { PlacementImage } from './PlacementImage'
import { activeOn, visibleEdition } from '@/domain/school-settings'
import { visibleAttachments } from '@/domain/family-media'
import type { CSSProperties } from 'react'
import { localizedHref } from '@/lib/public/content'
import { safeDestination } from '@/domain/section-style'
import { orderedStories } from '@/lib/public/edition-listings'
import { EditionLinks } from './EditionLinks'
import { PortalIcon } from './PortalIcon'
import { useRotation, useSwipe } from './useRotation'
import { homeIntent, rememberTarget, storyField } from './editIntent'
import './home-edition.css'

export type EditionView = { board: Board; lang: Lang; frame?: boolean; today: string }
type Selection = { kind: 'slide' | 'story'; id: string }
type Message = { type: 'family:update'; selection?: Selection; preview: boolean; board: Board; lang: Lang; day?: string }
const send = (data: object) => window.parent.postMessage(data, window.location.origin)
const tr = (lang: Lang, ms: string, en: string, ta: string) => ({ ms, en, ta })[lang]

function Copy({ text, lang }: { text: Trio; lang: Lang }) {
  return <span lang={text[lang].trim() ? lang : text.ms.trim() ? 'ms' : text.en.trim() ? 'en' : 'ta'}>{words(text, lang)}</span>
}

export function StoryDetail({ story, lang }: { story: Story; lang: Lang }) {
  return <article className="edition-detail" lang={lang}>
    <div className="edition-meta">{storyLabel(story,lang)} <time dateTime={story.date}>{story.date}</time></div>
    <h1><Copy text={story.title} lang={lang} /></h1>
    {story.byline && <span className="edition-meta">{story.byline}</span>}
    <p><Copy text={story.body} lang={lang} /></p>
    {story.tags && <div className="edition-meta">{tr(lang,'Tag','Tags','குறிச்சொற்கள்')} · {story.tags}</div>}
    {story.pdf && <a className="edition-pdf" href={story.pdf} download>
      {story.document?.poster && <Image src={story.document.poster} unoptimized alt="" width={80} height={80} style={{objectFit:'contain'}}/>}
      <PortalIcon name="file"/>{tr(lang, 'Muat turun PDF', 'Download PDF', 'PDF பதிவிறக்கம்')}
      {story.document && <> · <Copy text={story.document.title} lang={lang}/></>}
    </a>}
    {story.video && videoReady(story.video) && <section>
      <h2><Copy text={story.video.title} lang={lang}/></h2>
      <a href={videoDestination(story.video.href)} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
        <Image unoptimized src={story.video.poster} alt="" width={640} height={360}
          style={{display:'block', maxWidth:'100%', height:'auto', borderRadius:10}}/>
        {tr(lang, 'Tonton video', 'Watch video', 'காணொளியைப் பார்')} · {videoDestination(story.video.href).includes('youtube.com') ? 'YouTube' : 'Vimeo'} ↗
      </a>
      <details><summary>{tr(lang,'Sari kata','Captions','வசனங்கள்')}</summary>
        <p><Copy text={story.video.captions} lang={lang}/></p></details>
      <details><summary>{tr(lang,'Transkrip','Transcript','உரைவடிவம்')}</summary>
        <p><Copy text={story.video.transcript} lang={lang}/></p></details>
    </section>}
    <PhotoViewer locale={lang}><div className="edition-photos">{story.photos.map(photo =>
      <figure key={photo.id}>
        {photo.decorative ? <PlacementImage photo={photo} alt=""/> :
          <a href={photo.src} target="_blank" rel="noopener noreferrer">
            <PlacementImage photo={photo} alt={words(photo.alt, lang) || words(story.title, lang)}/>
          </a>}
        {photo.caption && words(photo.caption, lang) && <figcaption><Copy text={photo.caption} lang={lang}/></figcaption>}
      </figure>)}</div></PhotoViewer>
  </article>
}

function FrameBridge({ onUpdate, editing }: { onUpdate: (value: Message) => void; editing: boolean }) {
  const previous = useRef('')
  useEffect(() => {
    function receive(event: MessageEvent<Message>) {
      if (event.origin !== window.location.origin || event.source !== window.parent ||
        event.data?.type !== 'family:update' || !event.data.board) return
      onUpdate(event.data)
      const id = event.data.selection?.id ?? ''
      if (previous.current !== id) {
        previous.current = id
        if (id) requestAnimationFrame(() => {
          const row = document.querySelector('[data-placement="' + CSS.escape(id) + '"]')
          row?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
        })
      }
    }
    window.addEventListener('message', receive)
    send({ type: 'family:ready' })
    return () => window.removeEventListener('message', receive)
  }, [onUpdate])
  useEffect(() => {
    function intercept(event: Event) {
      const node = event.target
      if (!(node instanceof Element) || node.closest('[data-edition]')) return
      if (editing && !node.closest('header, main, footer, nav, a, button')) return
      // Let the browser focus inputs, validate and submit, and close native dialogs.
      const form = node.closest('form')
      if (form && (form.method === 'dialog' || event.type !== 'submit')) return
      if(editing){
        const intent=homeIntent(node)
        if(!intent) {
          const link=node.closest('a')
          if(link && !link.hash && !link.closest('.portal-prefs')) {
            event.preventDefault()
            event.stopPropagation()
            if(link.origin===location.origin)send({type:'family:tool',tool:'source',path:link.pathname,field:'title'})
            else send({type:'family:locked'})
          } else if(form && event.type==='submit') {
            event.preventDefault()
            send({type:'family:tool',tool:'fixed',field:'search'})
          }
          return
        }
        event.preventDefault()
        event.stopPropagation()
        const details=node.closest<HTMLDetailsElement>('.portal-home-details')
        if(details&&node.closest('summary'))details.open=true
        rememberTarget(node)
        send({type:'family:tool',...intent})
        return
      }
      if (!node.closest('a,form')) return
      event.preventDefault()
      event.stopPropagation()
      const link=node.closest('a')
      if (!editing) {
        if(link && /^https?:$/u.test(link.protocol)) window.open(link.href,'_blank','noopener,noreferrer')
        else if(form && event.type==='submit') {
          const url=new URL(form.action,location.href)
          if (url.origin===location.origin) {
            new FormData(form).forEach((value,key)=>{if(typeof value==='string')url.searchParams.set(key,value)})
            window.open(url,'_blank','noopener,noreferrer')
          }
        } else send({type:'family:locked'})
        return
      }

    }
    function keyboard(event: KeyboardEvent) {
      if(!editing||!(event.target instanceof HTMLElement)||event.target.tabIndex!==0||
        !event.target.hasAttribute('data-edit-key')||!['Enter',' '].includes(event.key))return
      event.preventDefault()
      event.stopPropagation()
      event.target.click()
    }
    const selector='[data-part], [data-edit-tool], .portal-home-carousel h2, .portal-home-slide time, .school-notices time, .school-notices li[id] > span, .school-bulletin, [data-source-caption], .portal-logo img, .portal-home-archive [data-source-id]:not(details,section,figure), [data-copy]'
    function annotate(){
      for(const el of document.querySelectorAll<HTMLElement>(selector)){
        if(el.closest('[inert]')||el.matches('a,button,input,select,summary')||el.hasAttribute('tabindex')||
          el.querySelector('a,button,input,select,[data-edit-tool]')||el.matches('.portal-menu summary span'))continue
        el.tabIndex=0
        el.dataset.editKey=''
        el.setAttribute('role','button')
      }
    }
    const observer=new MutationObserver(annotate)
    if(editing){
      annotate()
      observer.observe(document.body,{childList:true,subtree:true})
      document.addEventListener('keydown',keyboard,true)
    }
    document.documentElement.classList.toggle('school-frame-edit',editing)
    document.addEventListener('click', intercept, true)
    document.addEventListener('submit', intercept, true)
    return () => {
      observer.disconnect()
      document.removeEventListener('keydown',keyboard,true)
      document.querySelectorAll<HTMLElement>('[data-edit-key]').forEach(el=>{el.removeAttribute('tabindex');el.removeAttribute('role');delete el.dataset.editKey})
      document.querySelector('[data-edit-hit]')?.removeAttribute('data-edit-hit')
      document.documentElement.classList.remove('school-frame-edit')
      document.removeEventListener('click', intercept, true)
      document.removeEventListener('submit', intercept, true)
    }
  }, [editing])
  return null
}

export function HomeEdition({ initial, original, children }: { initial: EditionView; original: string; children: ReactNode }) {
  const [message, update] = useState<Message>()
  const { lang } = message ?? initial
  const board = message?.preview ? visibleEdition(message.board,message.day || initial.today,visibleAttachments) : (message ?? initial).board
  const editing = initial.frame && !message?.preview
  const selection = editing ? message?.selection : undefined
  const [current, show] = useState(0)
  const [travel, setTravel] = useState({ from: -1, direction: 1 })
  const [article, open] = useState<Story>()
  const [zoomed, zoom] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const root = useRef<HTMLDivElement>(null)

  const size = board.slides.length
  const chosen = selection?.kind === 'slide' ? board.slides.findIndex(slide => slide.id === selection.id) : -1
  const index = chosen >= 0 ? chosen : current % size
  const active = board.slides[index]
  const rotates = size > 1 && board.motion !== 'none'
  const title = tr(lang, 'Sepanduk sekolah', 'School banner', 'பள்ளிப் பதாகை')
  function url(src: string) { return !src || src === 'original' ? original : src }
  const { paused, pause, automatic, onFocusCapture, quiet, progress } = useRotation(
    root, 'banner', board.seconds, rotates && !editing, index, () => choose(index + 1, true),
  )
  const swipe = useSwipe(delta => choose(index + delta), size > 1)
  function choose(next: number, auto = false, node?:Element) {
    if (!auto) pause(true)
    const offset = (next + size) % size
    if (offset !== index) setTravel({ from: index, direction: next < index ? -1 : 1 })
    show(offset)
    if (editing) {
      if(node)rememberTarget(node)
      const slide=board.slides[offset]
      const caption=node?.closest('.school-banner-line')
      const field=caption?'caption':slide.mobile&&window.matchMedia('(max-width:640px)').matches?'mobile':'image'
      send({type:'family:select',kind:'slide',id:slide.id,field,lang:caption?.querySelector('[lang]')?.getAttribute('lang')??lang})
    }
  }
  function view(story?: Story) {
    zoom(false)
    open(story)
    dialog.current?.showModal()
  }
  const stories = orderedStories(board.stories, message?.preview && message.day || initial.today)
  function select(story: Story, node:Element) {
    if(!editing)return view(story)
    rememberTarget(node)
    const target=storyField(node)
    send({type:'family:select',kind:'story',id:story.id,...target,placement:target.field==='photo'?story.photos[0]?.id:undefined})
  }
  const button = (action: () => void, label: string, child: ReactNode) =>
    <button type="button" aria-label={label} onClick={action}>{child}</button>

  return <><div className="portal-home-wrap"><div data-edition="" lang={lang} className="edition" data-mode={editing ? 'edit' : 'read'}>
    {initial.frame && <FrameBridge onUpdate={update} editing={!!editing} />}
    <div ref={root} className="edition-carousel" aria-label={title} role="region"
      onFocusCapture={onFocusCapture}>
      <div className="edition-stage" {...swipe} data-motion={quiet || editing || travel.from < 0 ? 'none' : board.motion}
        data-direction={travel.direction} data-selected={chosen >= 0}>
        {board.slides.map((slide, i) => {
          const visible = i === index
          const href = safeDestination(slide.href)
          const picture = <picture style={{
            '--desktop-fit':slide.desktopCrop?'cover':'contain','--phone-fit':slide.phoneCrop?'cover':'contain',
            '--desktop-position':(slide.x??50)+'% '+(slide.y??50)+'%','--phone-position':(slide.phoneX??50)+'% '+(slide.phoneY??50)+'%',
          } as CSSProperties}>
            {slide.mobile && <source media="(max-width: 640px)" srcSet={slide.mobile} />}
            <Image src={url(slide.src)} alt={words(slide.alt, lang) || title} width={2048} height={762} unoptimized fetchPriority={visible ? 'high' : 'low'} loading={visible || i === (index + 1) % size ? 'eager' : 'lazy'} />
          </picture>
          return <div key={slide.id} className="edition-slide" data-placement={editing?undefined:slide.id} aria-hidden={!visible} inert={!visible}
            data-place={visible ? 'current' : i === travel.from ? 'outgoing' : 'hidden'}>
            {editing ? <button type="button" data-placement={slide.id} onClick={e => choose(i,false,e.target as Element)}>{picture}</button> :
              href ? <a href={localizedHref(href, lang)} target={initial.frame || href.startsWith('https:') ? '_blank' : undefined} rel="noopener noreferrer">{picture}</a> :
              <button type="button" onClick={() => view()}>{picture}</button>}
          </div>
        })}
        {!editing && <button type="button" className="portal-home-expand" aria-label={title} onClick={() => view()}><PortalIcon name="expand" /></button>}
      </div>
      {active.caption && words(active.caption,lang) && <p className="school-banner-line" data-part="caption" onClick={editing?e=>choose(index,false,e.currentTarget):undefined}><Copy text={active.caption} lang={lang}/></p>}
      {automatic && <div className="school-rotation-progress" aria-hidden="true"><span ref={progress} /></div>}
      {size > 1 && <div className="edition-controls">
        {button(() => choose(index - 1), tr(lang, 'Sebelum', 'Previous', 'முந்தையது'), <PortalIcon name="next" />)}
        {board.slides.map((slide, i) => <button key={slide.id} type="button" aria-label={title + ' ' + (i + 1)}
          aria-current={i === index || undefined} className="edition-dot" onClick={() => choose(i)} />)}
        {button(() => choose(index + 1), tr(lang, 'Seterusnya', 'Next', 'அடுத்து'), <PortalIcon name="next" />)}
        <span aria-live={paused ? 'polite' : 'off'}>{index + 1} / {size}</span>
        {automatic && <button type="button" className="school-rotation-toggle" onClick={() => pause(!paused)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={paused ? 'M6 4l13 8-13 8z' : 'M9 5v14m6-14v14'} />
          </svg>
          {paused ? tr(lang, 'Main', 'Play', 'இயக்கு') : tr(lang, 'Jeda', 'Pause', 'இடைநிறுத்து')}
        </button>}
      </div>}
    </div>
    {!!stories.length && <div className="edition-stories">{stories.map(story => {
      const cover = story.photos[0]
      const copy = <>
        {cover && <Image data-part="photo" data-photo-id={cover.id} unoptimized src={cover.src} alt={words(cover.alt, lang)} width={320} height={220} />}
        <span>
          {editing && (story.audience==='staff' || !activeOn(story, initial.today)) &&
            <strong data-part={story.audience==='staff'?'audience':'starts'} className="edition-meta">{story.audience==='staff'
              ? tr(lang,'Editor sahaja','Editors only','தொகுப்பாளர்கள் மட்டும்')
              : tr(lang,'Di luar tempoh paparan','Outside display dates','காட்சி நாட்களுக்கு வெளியே')}</strong>}
          <span className="edition-meta" data-part="category">{storyLabel(story,lang)} <time data-part="date" dateTime={story.date}>{story.date}</time></span>
          <strong data-part="title"><Copy text={story.title} lang={lang} /></strong>
          <span data-part="body" className="edition-excerpt"><Copy text={story.body} lang={lang} /></span>
          {story.photos.length > 0 && <small data-part="photo" data-photo-id={cover?.id}><PortalIcon name="photo" size={16} /> {story.photos.length}</small>}
          {story.pdf && <small data-part="pdf"><PortalIcon name="file" size={16} /> PDF</small>}
        </span>
      </>
      return initial.frame ? <button key={story.id} type="button" data-selected={selection?.id === story.id} data-placement={story.id}
        onClick={e => select(story,e.target as Element)}>{copy}</button> :
        <a data-post-id={story.id} href={storyHref(story.id, lang)} key={story.id}>{copy}</a>
    })}</div>}
    <dialog ref={dialog} className="edition-dialog" aria-label={article ? words(article.title, lang) : title}
      onClick={event => { if (event.target === dialog.current) dialog.current.close() }}>
      <button type="button" aria-label={tr(lang, 'Tutup', 'Close', 'மூடு')} onClick={() => dialog.current?.close()}><PortalIcon name="close" /></button>
      {article ? <StoryDetail story={article} lang={lang} /> : <>
        <button type="button" className="edition-zoom" aria-pressed={zoomed} onClick={() => zoom(!zoomed)}>
          {zoomed ? tr(lang,'Kecilkan','Zoom out','சிறிதாக்கு') : tr(lang,'Besarkan','Zoom in','பெரிதாக்கு')}
        </button>
        <div className="portal-home-banner-image" tabIndex={zoomed ? 0 : -1} data-zoomed={zoomed}>
          <Image src={url(active.src)} alt={words(active.alt, lang) || title} unoptimized width={2048} height={762} />
        </div>
      </>}
    </dialog>
  </div></div>
    <EditionLinks.Provider value={{ stories, select: initial.frame ? select : undefined }}>{children}</EditionLinks.Provider>
  </>
}
