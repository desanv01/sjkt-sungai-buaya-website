import { type Board, type Trio, type Slide, type Story, filePrefix } from '../domain/family'
import { safeDestination } from '../domain/section-style'
import { isCalendarDay } from '../domain/publication'

export class EditionError extends Error {
  constructor(message: string, readonly status = 400) { super(message) }
}
export const validKey = (value: string) => /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u.test(value)
export function object(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new EditionError('Expected an object.')
  return input as Record<string, unknown>
}
function text(input: unknown, limit: number) {
  if (typeof input !== 'string' || input.length > limit || input.includes('\0')) throw new EditionError('Check the text length.')
  return input
}
function trio(input: unknown, limit: number): Trio {
  const t = object(input)
  return { ms: text(t.ms, limit), en: text(t.en, limit), ta: text(t.ta, limit) }
}
function list(input: unknown, limit: number): unknown[] {
  if (!Array.isArray(input) || input.length > limit) throw new EditionError('Too many items.')
  return input
}
function file(value: unknown, pdf = false) {
  const src = text(value, 120)
  if (!src) return ''
  const ext = pdf ? '.pdf' : '.webp'
  if (!src.startsWith(filePrefix) || !src.endsWith(ext) || !validKey(src.slice(filePrefix.length, -ext.length))) {
    throw new EditionError('Choose a file uploaded for this homepage.')
  }
  return src
}
function day(value: unknown) {
  const date = text(value, 10)
  if (date && !isCalendarDay(date)) throw new EditionError('Check the date.')
  return date
}

export function validateBoard(input: unknown, complete = false): Board {
  const board = object(input)
  const seen = new Set<string>()
  function key(input: unknown, welcome = false) {
    const id = text(input, 36)
    if (!(validKey(id) || (welcome && id === 'welcome')) || seen.has(id)) throw new EditionError('A placement has changed. Reload this page.')
    seen.add(id)
    return id
  }
  const slides = list(board.slides, 12).map((value): Slide => {
    const row = object(value)
    const src = row.src === 'original' ? 'original' : file(row.src)
    const href = text(row.href, 512).trim()
    const alt = trio(row.alt, 300)
    if (complete && (!src || !alt.ms.trim())) throw new EditionError('Every banner needs artwork and a Malay description.')
    if (complete && href && (!safeDestination(href) || /[\u0000-\u001f]/u.test(href))) throw new EditionError('Use an HTTPS link or a school page path.')
    return { id: key(row.id, true), src, mobile: file(row.mobile), href, alt }
  })
  const seconds = board.seconds
  const motion = board.motion
  if (!slides.length || (motion !== 'fade' && motion !== 'slide' && motion !== 'none') ||
    typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 3 || seconds > 15) {
    throw new EditionError('Choose at least one banner and an interval between 3 and 15 seconds.')
  }
  const stories = list(board.stories, 50).map((value): Story => {
    const row = object(value)
    const category = row.category
    if (category !== 'news' && category !== 'gallery' && category !== 'notice') throw new EditionError('Choose the type of post.')
    const title = trio(row.title, 180)
    const body = trio(row.body, 10000)
    const photos = list(row.photos, 30).map(value => {
      const photo = object(value)
      const src = file(photo.src)
      if (!src) throw new EditionError('Choose a photograph.')
      return { id: key(photo.id), src, alt: trio(photo.alt, 300) }
    })
    const date = day(row.date)
    const until = day(row.until)
    if (complete) {
      if (!title.ms.trim() || !body.ms.trim() || !date) throw new EditionError('Add a Malay title, story and date before review.')
      if (until && until < date) throw new EditionError('The highlight cannot end before the post date.')
      if (category === 'gallery' && !photos.length) throw new EditionError('A gallery needs at least one photograph.')
    }
    return { id: key(row.id), category, date, until, photos, title, body, pdf: file(row.pdf, true) }
  })
  return { slides, seconds, motion, stories }
}
