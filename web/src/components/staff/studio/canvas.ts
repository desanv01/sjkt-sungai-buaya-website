import { textAt, type CanvasDraft, type Lang, type Point } from './model'

export function bindCanvas(doc: Document, draft: CanvasDraft, lang: Lang,
  select: (p: Point) => void, input: (p: Point, value: string) => void, follow: (path: string) => void) {
  const style = doc.createElement('style')
  style.textContent = [
    '[data-studio]{cursor:text!important;outline-offset:4px;border-radius:2px}',
    '[data-studio]:hover{outline:1px solid #4088eb}',
    '[data-studio]:focus,[data-studio][data-selected]{outline:2px solid #226bda;background:#5095ff12}',
    '[data-studio]:empty:after{content:"Tambah teks";opacity:.6}',
    '.school-notices li:has([data-studio]) time{cursor:pointer}',
  ].join('')
  doc.head.appendChild(style)
  const bind = (el: HTMLElement | null, point: Point) => {
    if (!el || el.dataset.studio) return
    el.dataset.studio = point.type + point.index
    el.contentEditable = 'plaintext-only'
    el.setAttribute('role','textbox')
    el.setAttribute('aria-label', ({ title: 'Tajuk', notice: 'Pengumuman', section: 'Teks', archive: 'Arkib' })[point.type] + ' ' + (point.index + 1))
    el.spellcheck = false
    el.addEventListener('focus', () => select(point))
    el.addEventListener('input', event => {
      if (!(event as InputEvent).isComposing) input(point, el.innerText)
    })
    el.addEventListener('compositionend', () => input(point, el.innerText))
    el.addEventListener('keydown', e => {
      if (e.key === 'Escape') el.blur()
      if (e.key === 'Enter' && point.type !== 'section' && !e.isComposing) { e.preventDefault(); el.blur() }
    })
  }
  const targets = [...doc.querySelectorAll<HTMLElement>('.school-source-archive p, .school-source-archive h2, .school-source-archive h3, .school-source-gallery-title, .school-source-archive figcaption, .school-inner-content p, .school-inner-content h2, .school-inner-banner h1, [id="arkib-sekolah"] p')]
  draft.archive.forEach(({value}, index) => {
    if (!value.trim()) return
    const matches = targets.filter(el => el.innerText.trim() === value.trim() && !el.querySelector('a,img,button'))
    if (matches.length === 1 && draft.archive.filter(row => row.value === value).length === 1) bind(matches[0], {type:'archive', index})
  })
  const heading = doc.querySelector<HTMLElement>('.school-inner-banner h1')
  if (heading?.innerText.trim() === textAt(draft,{type:'title',index:0},lang).trim()) bind(heading, { type:'title', index:0 })
  doc.querySelectorAll<HTMLElement>('.school-authored-section').forEach((section,index) => {
    const el = section.querySelector<HTMLElement>(':scope > [data-copy]')
    if (draft.sections[index]) bind(el,{type:'section',index})
  })
  const sources = new Map([...doc.querySelectorAll<HTMLElement>('[data-notice-id]')]
    .map(el => [el.dataset.noticeId, Number(el.dataset.noticeIndex)] as const))
  doc.querySelectorAll<HTMLElement>('.school-notices li[id]').forEach(item => {
    const index = sources.get(item.id)
    if (index === undefined || !draft.notices[index]) return
    bind(item.querySelector('a,span'),{type:'notice',index})
    item.querySelector('time')?.addEventListener('click', () => select({type:'notice',index}))
  })
  doc.addEventListener('click', e => {
    const target = e.target as HTMLElement
    const link = target.closest('a')
    if (!link) return
    e.preventDefault()
    e.stopPropagation()
    if (target.closest('[data-studio]')) return
    if (link.origin === doc.location.origin && !link.hash) follow(link.pathname)
  },true)
}

export function paintCanvas(doc: Document, draft: CanvasDraft, lang: Lang, selection?: Point) {
  for (const el of doc.querySelectorAll<HTMLElement>('[data-studio]')) {
    const match = /^(title|section|notice|archive)(\d+)$/.exec(el.dataset.studio ?? '')
    if (!match) continue
    const point = { type: match[1] as Point['type'], index: Number(match[2]) }
    const text = textAt(draft,point,lang)
    if (el !== doc.activeElement && el.innerText !== text) el.textContent = text
    el.toggleAttribute('data-selected', point.type === selection?.type && point.index === selection.index)
  }
}
