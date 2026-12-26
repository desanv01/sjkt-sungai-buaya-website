import { layoutFor, safeDestination } from '../domain/section-style'
import { isSchoolPath } from './fields'
import { privateMediaImages } from './media'
import { randomUUID } from 'node:crypto'
import { APIError, Forbidden, type PayloadRequest } from 'payload'
import { isCalendarDay } from '../domain/publication'
import { CONTENT, MEDIA, relationshipId, staffScope } from './access'
import { runEditorialWorkflow } from './workflow'

type Text = { ms: string; ta: string }
type Section = { id?: string; text: Text; photos: number[] }

function inputObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new APIError('Semak maklumat yang dimasukkan.', 400)
  }
  return value as Record<string, unknown>
}

function inputText(value: unknown, limit: number, required = false) {
  if (typeof value !== 'string' || value.length > limit || (required && !value.trim())) {
    throw new APIError('Isi tajuk atau teks Bahasa Melayu dalam had aksara yang ditetapkan.', 400)
  }
  return value.trim()
}

function bilingual(value: unknown, limit: number) {
  const text = inputObject(value)
  return { ms: inputText(text.ms, limit, true), ta: inputText(text.ta ?? '', limit) }
}

function dateInput(value: unknown, required = false) {
  if (value === '' && !required) return ''
  if (typeof value !== 'string' || !isCalendarDay(value)) throw new APIError('Pilih tarikh yang sah.', 400)
  return value
}

export async function createTeacherDraft(req: PayloadRequest, value: unknown) {
  const input = inputObject(value)
  if (input.kind !== 'notice' && input.kind !== 'activity' && input.kind !== 'page') throw new APIError('Pilih jenis kandungan.', 400)
  const staff = staffScope(req.user)
  if (!staff || (staff.role !== 'owner' && !staff.mayCreateDrafts)) throw new Forbidden()
  const title = bilingual(input.title, 180)
  const suffix = randomUUID()
  const parent = input.kind === 'page' ? relationshipId(input.parent) : undefined
  let prefix = '/halaman'
  if(parent) {
    const record = await req.payload.findByID({ collection:CONTENT, id:parent, req, depth:0, overrideAccess:false, draft:true })
    if (!['home','page'].includes(record.kind) || !isSchoolPath(record.pathname) || record.pathname.length>190) throw new Forbidden()
    prefix = record.pathname==='/' ? '/halaman' : record.pathname
  }
  const path = input.kind === 'page' ? prefix+'/'+suffix : input.kind === 'notice' ? `/pengumuman/notis-${suffix}` : `/aktiviti/aktiviti-${suffix}`
  req.context.schoolAuthorDraftPath = path
  try {
    return await req.payload.create({
      collection: CONTENT, req, overrideAccess: false, draft: true, depth: 0,
      data: {
        kind: input.kind, name: title.ms, title, date: dateInput(input.date, true), pathname: path, parent,
        sections: [{ text: bilingual(input.body, 5000) }], _status: 'draft',
      },
    })
  } finally {
    delete req.context.schoolAuthorDraftPath
  }
}

export function canEditAuthorDraft(kind: unknown) {
  return kind === 'home' || kind === 'page' || kind === 'notice' || kind === 'activity'
}

export async function saveTeacherDraft(req: PayloadRequest, id: number, value: unknown) {
  const input = inputObject(value)
  const title = bilingual(input.title, 240)
  if (!Array.isArray(input.sections) || input.sections.length > 100) {
    throw new APIError('Had bagi setiap halaman ialah 100 blok.', 400)
  }
  const date = dateInput(input.date)

  return runEditorialWorkflow(req, id, {
    action: 'save', expectedRevision: input.expectedRevision, name: input.name,
    titleMs: title.ms, titleTa: title.ta,
  }, async (doc) => {
    if (!canEditAuthorDraft(doc.kind)) throw new Forbidden()
    const existing = new Map((doc.sections ?? []).map((section) => [section.id, section]))
    const newPhotos = new Set<number>()
    const sections: Section[] = (input.sections as unknown[]).map((value) => {
      const row = inputObject(value)
      const rowId = row.id
      const previous = typeof rowId === 'string' ? existing.get(rowId) : undefined
      if (rowId !== undefined && !previous) throw new APIError('Susunan blok telah berubah. Muat semula versi tersimpan.', 400)
      if (previous) existing.delete(previous.id)
      if (!Array.isArray(row.photos) || row.photos.length > 100) {
        throw new APIError('Had bagi setiap galeri ialah 100 gambar.', 400)
      }
      const previousPhotos = (previous?.photos ?? []).map(relationshipId)
      const seen = new Set<number>()
      const photos = row.photos.map((value) => {
        const photo = relationshipId(value)
        if (photo === undefined) throw new APIError('Pilih gambar yang sah.', 400)
        const position = previousPhotos.indexOf(photo)
        if (position >= 0) previousPhotos.splice(position, 1)
        else {
          if (seen.has(photo)) throw new APIError('Gambar baharu hanya boleh muncul sekali dalam satu galeri.', 400)
          newPhotos.add(photo)
        }
        seen.add(photo)
        return photo
      })
      const saved = previous as { layout?: string; destination?: string } | undefined
      const layout = layoutFor(row.layout ?? saved?.layout)
      const destination = safeDestination(row.destination ?? saved?.destination)
      if (layout === 'button' && !destination) throw new APIError('Pautan tidak sah.',400)
      return { id: previous?.id, text: bilingual(row.text, 5000), photos, layout, destination }
    })
    const ids = [...newPhotos]
    if (ids.length) {
      const { docs } = await req.payload.find({
        collection: MEDIA, req, overrideAccess: false, depth: 0, pagination: false,
        where: { and: [{ id: { in: ids } }, { record: { equals: id } }, privateMediaImages] }, select: { id: true },
      })
      if (docs.length !== ids.length) throw new APIError('Pilih gambar yang dimuat naik untuk kandungan ini.', 400)
    }
    const patch: { date: string; sections: Section[]; archiveEdits?: unknown[]; home?: object } = { date, sections }
    if (input.notices !== undefined) {
      if (doc.kind !== 'home' || !Array.isArray(input.notices) || input.notices.length > 25) throw new Forbidden()
      const notices = input.notices.map(value => {
        const item = inputObject(value)
        const date = dateInput(item.date)
        const year = date ? Number(date.slice(0, 4)) : Number(item.year)
        if (!Number.isInteger(year) || year < 1900 || year > 2200 ||
          (item.href !== '' && !isSchoolPath(item.href))) throw new APIError('Semak tarikh dan pautan.', 400)
        return { title: bilingual(item.title, 240), year, date: date || null, href: item.href || null }
      })
      patch.home = { ...doc.home, notices, hideMountedNotices: !notices.length }
    }
    if (input.archiveEdits !== undefined) {
      if (!doc.archiveSourceId || !Array.isArray(doc.archiveEdits) || !Array.isArray(input.archiveEdits) ||
          input.archiveEdits.length !== doc.archiveEdits.length) {
        throw new APIError('Susunan arkib telah berubah. Muat semula versi tersimpan.', 400)
      }
      const values = input.archiveEdits
      patch.archiveEdits = doc.archiveEdits.map((row: { value?: string }, index: number) => {
        const value = values[index]
        if (typeof value !== 'string' || value.length > Math.max(20000, row.value?.length ?? 0)) {
          throw new APIError('Teks atau kapsyen arkib terlalu panjang.', 400)
        }
        return value === (row.value ?? '') ? row : { ...row, value }
      })
    }
    return patch
  })
}
