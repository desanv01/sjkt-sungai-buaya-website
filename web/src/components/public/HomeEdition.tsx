'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import Image from 'next/image'
import { categories, storyHref, words, type Board, type Lang, type Story, type Trio } from '@/domain/family'
import { safeDestination } from '@/domain/section-style'
import { PortalIcon } from './PortalIcon'
import './home-edition.css'

export type EditionView = { board: Board; lang: Lang; frame?: boolean; today: string }
type Selection = { kind: 'slide' | 'story'; id: string }
type Message = { type: 'family:update'; selection?: Selection; preview: boolean; board: Board; lang: Lang }
const send = (data: object) => window.parent.postMessage(data, window.location.origin)
const tr = (lang: Lang, ms: string, en: string, ta: string) => ({ ms, en, ta })[lang]

function Copy({ text, lang }: { text: Trio; lang: Lang }) {
  return <span lang={text[lang].trim() ? lang : text.ms.trim() ? 'ms' : text.en.trim() ? 'en' : 'ta'}>{words(text, lang)}</span>
}

export function StoryDetail({ story, lang }: { story: Story; lang: Lang }) {
  return <article className="edition-detail" lang={lang}>
    <div className="edition-meta">{categories[story.category][lang]} <time dateTime={story.date}>{story.date}</time></div>
    <h1><Copy text={story.title} lang={lang} /></h1>
    <p><Copy text={story.body} lang={lang} /></p>
    {story.pdf && <a className="edition-pdf" href={story.pdf} download><PortalIcon name="file" />{tr(lang, 'Muat turun PDF', 'Download PDF', 'PDF பதிவிறக்கம்')}</a>}
    <div className="edition-photos">{story.photos.map(photo =>
      <figure key={photo.id}>
        <a href={photo.src} target="_blank" rel="noopener noreferrer">
          <Image unoptimized width={1200} height={800} src={photo.src} alt={words(photo.alt, lang) || words(story.title, lang)} />
        </a>
        {words(photo.alt, lang) && <figcaption><Copy text={photo.alt} lang={lang} /></figcaption>}
      </figure>)}</div>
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
      if (!editing && !node.closest('a,form')) return
      event.preventDefault()
      event.stopPropagation()
      send({ type: 'family:locked' })
    }
    document.addEventListener('click', intercept, true)
    document.addEventListener('submit', intercept, true)
    return () => {
      document.removeEventListener('click', intercept, true)
      document.removeEventListener('submit', intercept, true)
    }
  }, [editing])
  return null
}

export function HomeEdition({ initial, original }: { initial: EditionView; original: string }) {
  const [message, update] = useState<Message>()
  const { board, lang } = message ?? initial
  const editing = initial.frame && !message?.preview
  const selection = editing ? message?.selection : undefined
  const [current, show] = useState(0)
  const [paused, pause] = useState(false)
  const [holding, hold] = useState(false)
  const [article, open] = useState<Story>()
  const dialog = useRef<HTMLDialogElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const touch = useRef<number | null>(null)
  const size = board.slides.length
  const chosen = selection?.kind === 'slide' ? board.slides.findIndex(slide => slide.id === selection.id) : -1
  const index = chosen >= 0 ? chosen : current % size
  const active = board.slides[index]
  const rotates = size > 1 && board.motion !== 'none'
  const title = tr(lang, 'Sepanduk sekolah', 'School banner', 'பள்ளிப் பதாகை')
  function url(src: string) { return !src || src === 'original' ? original : src }
  function choose(next: number) {
    const offset = (next + size) % size
    show(offset)
    if (editing) send({ type: 'family:select', kind: 'slide', id: board.slides[offset].id })
  }
  function view(story?: Story) {
    open(story)
    dialog.current?.showModal()
  }
  useEffect(() => {
    if (!rotates || editing || holding || paused) return
    const clock = window.setInterval(() => {
      const node = root.current
      if (!node || document.hidden || document.querySelector('dialog[open]') ||
        node.contains(document.activeElement) || node.closest('[data-access~="quiet"]') ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const rect = node.getBoundingClientRect()
      if (rect.bottom > 0 && rect.top < window.innerHeight) show(i => (i + 1) % size)
    }, board.seconds * 1000)
    return () => window.clearInterval(clock)
  }, [size, board.seconds, editing, paused, holding, rotates])
  const highlight = (s: Story) => s.until && s.date <= initial.today && initial.today <= s.until ? 1 : 0
  const stories = [...board.stories].sort((a, b) => highlight(b) - highlight(a))
  const button = (action: () => void, label: string, child: ReactNode) =>
    <button type="button" aria-label={label} onClick={action}>{child}</button>

  return <div data-edition="" lang={lang} className="edition" data-mode={editing ? 'edit' : 'read'}>
    {initial.frame && <FrameBridge onUpdate={update} editing={!!editing} />}
    <div ref={root} className="edition-carousel" aria-label={title} role="region"
      onMouseEnter={() => hold(true)} onMouseLeave={() => hold(false)}
      onTouchStart={event => { touch.current = event.touches[0].clientX }}
      onTouchEnd={event => {
        if (touch.current !== null && size > 1) {
          const distance = event.changedTouches[0].clientX - touch.current
          if (Math.abs(distance) > 55) choose(index + (distance < 0 ? 1 : -1))
        }
        touch.current = null
      }}>
      <div className="edition-stage" data-motion={board.motion} data-selected={chosen >= 0}>
        {board.slides.map((slide, i) => {
          const visible = i === index
          const href = safeDestination(slide.href)
          const picture = <picture>
            {slide.mobile && <source media="(max-width: 640px)" srcSet={slide.mobile} />}
            <Image src={url(slide.src)} alt={words(slide.alt, lang) || title} width={2048} height={762} unoptimized loading={visible ? 'eager' : 'lazy'} />
          </picture>
          return <div key={slide.id} className="edition-slide" aria-hidden={!visible} inert={!visible}
            style={{ transform: board.motion === 'slide' ? 'translateX(' + ((i - index) * 100) + '%)' : undefined, opacity: visible || board.motion === 'slide' ? 1 : 0 }}>
            {editing ? <button type="button" data-placement={slide.id} onClick={() => choose(i)}>{picture}</button> :
              href ? <a href={href} target={initial.frame || href.startsWith('https:') ? '_blank' : undefined} rel="noopener noreferrer">{picture}</a> :
              <button type="button" onClick={() => view()}>{picture}</button>}
          </div>
        })}
        {!editing && <button type="button" className="portal-home-expand" aria-label={title} onClick={() => view()}><PortalIcon name="expand" /></button>}
      </div>
      {size > 1 && <div className="edition-controls">
        {button(() => choose(index - 1), tr(lang, 'Sebelum', 'Previous', 'முந்தையது'), <PortalIcon name="next" />)}
        {board.slides.map((slide, i) => <button key={slide.id} type="button" aria-label={title + ' ' + (i + 1)}
          aria-current={i === index || undefined} className="edition-dot" onClick={() => choose(i)} />)}
        {button(() => choose(index + 1), tr(lang, 'Seterusnya', 'Next', 'அடுத்து'), <PortalIcon name="next" />)}
        {rotates && !editing && button(() => pause(!paused), paused ? tr(lang, 'Main', 'Play', 'இயக்கு') : tr(lang, 'Jeda', 'Pause', 'இடைநிறுத்து'), paused ? '▶' : 'Ⅱ')}
      </div>}
    </div>
    {!!stories.length && <div className="edition-stories">{stories.map(story => {
      const cover = story.photos[0]
      const copy = <>
        {cover && <Image unoptimized src={cover.src} alt={words(cover.alt, lang)} width={320} height={220} />}
        <span>
          <span className="edition-meta">{categories[story.category][lang]} <time dateTime={story.date}>{story.date}</time></span>
          <strong><Copy text={story.title} lang={lang} /></strong>
          <span className="edition-excerpt"><Copy text={story.body} lang={lang} /></span>
          {story.photos.length > 0 && <small><PortalIcon name="photo" size={16} /> {story.photos.length}</small>}
          {story.pdf && <small><PortalIcon name="file" size={16} /> PDF</small>}
        </span>
      </>
      return initial.frame ? <button key={story.id} type="button" data-selected={selection?.id === story.id} data-placement={story.id}
        onClick={() => editing ? send({ type: 'family:select', kind: 'story', id: story.id }) : view(story)}>{copy}</button> :
        <a href={storyHref(story.id, lang)} key={story.id}>{copy}</a>
    })}</div>}
    <dialog ref={dialog} className="edition-dialog" aria-label={article ? words(article.title, lang) : title}
      onClick={event => { if (event.target === dialog.current) dialog.current.close() }}>
      <button type="button" aria-label={tr(lang, 'Tutup', 'Close', 'மூடு')} onClick={() => dialog.current?.close()}><PortalIcon name="close" /></button>
      {article ? <StoryDetail story={article} lang={lang} /> : <Image src={url(active.src)} alt={words(active.alt, lang)} unoptimized width={2048} height={762} />}
    </dialog>
  </div>
}
