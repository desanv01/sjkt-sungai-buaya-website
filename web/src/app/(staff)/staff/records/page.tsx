import { recordMatch } from '@/lib/staff/record-match'
import { StaffAccess } from '@/components/staff/StaffAccess'
import { RecordsView } from './RecordsView'
import type { Where } from 'payload'
import { CONTENT } from '@/cms/access'
import { schoolDraftPreviewPath } from '@/cms/fields'
import { requireStaff } from '@/cms/session'
import { canPerformEditorialAction } from '@/domain/publication'
import '@/components/staff/staff.css'
import '@/components/staff/dashboard.css'

export const metadata = { title: 'Senarai kandungan' }

export const dynamic = 'force-dynamic'

const statuses = [
  { key: 'all', label: 'Semua' },
  { key: 'draft', label: 'Draf' },
  { key: 'review', label: 'Dalam semakan' },
  { key: 'published', label: 'Diterbitkan' },
] as const

const kinds = [
  { key: 'notice', label: 'Pengumuman', icon: 'bell', values: ['notice'] },
  { key: 'activity', label: 'Berita dan Aktiviti', icon: 'book', values: ['activity'] },
  { key: 'page', label: 'Halaman', icon: 'home', values: ['home', 'page'] },
  { key: 'profile', label: 'Profil', icon: 'people', values: ['profile'] },
  { key: 'event', label: 'Acara kalendar', icon: 'calendar', values: ['event'] },
] as const

const quickActions = [
  { href: '/staff/author?new=notice', label: 'Tambah pengumuman', icon: 'bell', create: true },
  { href: '/staff/author?new=activity', label: 'Tulis berita atau aktiviti', icon: 'book', create: true },
  { href: '/staff?pages=1', label: 'Sunting halaman dan gambar', icon: 'photo' },
  { href: `/admin/collections/${CONTENT}/create`, label: 'Cipta kandungan lain', icon: 'file', create: true },
]

const pageSize = 15

type Query = { q?: string; kind?: string; status?: string; page?: string }

function queryText(value: string | undefined) {
  return typeof value === 'string' ? value.trim().slice(0, 100) : ''
}

function staffHref(query: Query, hash = '') {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value && (key !== 'status' || value !== 'all')) params.set(key, value)
  }
  const search = params.toString()
  return '/staff/records' + (search ? '?' + search : '') + hash
}

function statusFor(doc: Record<string, unknown>) {
  if (doc.review === 'requested') return statuses[2]
  return doc._status === 'published' ? statuses[3] : statuses[1]
}

export default async function StaffPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams
  const next = staffHref({ q: queryText(query.q), kind: query.kind, status: query.status, page: query.page })
  const { payload, user, staff } = await requireStaff(next)
  if (staff.role !== 'owner' && !staff.assignedRecordIds.size) {
    return <StaffAccess role={staff.role} canCreate={staff.mayCreateDrafts} next={next} />
  }
  const keyword = queryText(query.q)
  const kind = kinds.find(({ key }) => key === query.kind)
  const status = statuses.find(({ key }) => key === query.status) ?? statuses[0]
  const page = typeof query.page === 'string' && /^[1-9]\d{0,4}$/.test(query.page) ? Number(query.page) : 1
  const mayCreate = canPerformEditorialAction(staff, 'create-draft')

  const filters: Where[] = []
  if (kind) filters.push({ kind: { in: [...kind.values] } })
  if (status.key === 'review') filters.push({ review: { equals: 'requested' } })
  if (status.key === 'draft' || status.key === 'published') {
    filters.push(
      status.key === 'draft'
        ? { or: [{ _status: { equals: 'draft' } }, { _status: { exists: false } }] }
        : { _status: { equals: 'published' } },
      { or: [{ review: { equals: 'working' } }, { review: { exists: false } }] },
    )
  }

  const options = { collection: CONTENT, draft: true, depth: 0, user, overrideAccess: false } as const
  const [records, { docs: [home] }] = await Promise.all([
    payload.find({
      ...options,
      where: filters.length ? { and: filters } : undefined,
      select: { name: true, title:true, ...(keyword?{pageDesign:true}:{}), kind: true, pathname: true, archiveSourceId: true, review: true, _status: true },
      // Keep the database access and status filters for every query. For
      // this school's small catalogue, match JSON titles before pagination.
      ...(keyword?{pagination:false}:{limit:pageSize,page}),
      sort: ['-updatedAt', '-id'],
    }),
    payload.find({
      ...options, where: { kind: { equals: 'home' } },
      select: { id: true }, limit: 1, sort: '-updatedAt',
    }),
  ])

  const matches=records.docs.map(doc=>({doc,match:recordMatch(doc,keyword)}))
    .filter(row=>!keyword||row.match)
  const rows=keyword?matches.slice((page-1)*pageSize,page*pageSize):matches
  return <RecordsView
    role={staff.role} home={home?Number(home.id):undefined}
    actions={quickActions.filter(action=>(!action.create||mayCreate)&&(staff.role==='owner'||!action.href.startsWith('/admin')))}
    keyword={keyword} kind={kind?.key} status={status.key} page={page} totalPages={keyword?Math.ceil(matches.length/pageSize):records.totalPages}
    statuses={statuses.map(row=>row.key)} categories={kinds.map(row=>({key:row.key,icon:row.icon}))}
    records={rows.map(({doc,match})=>({
      match,
      id:Number(doc.id), name:String(doc.name), kind:String(doc.kind), status:statusFor(doc).key,
      title:(doc.title as {ms?:string})?.ms??'', preview:Boolean(schoolDraftPreviewPath(doc)),
    }))}/>
}
