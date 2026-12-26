import { StaffAccess } from '@/components/staff/StaffAccess'
import Link from 'next/link'
import type { Where } from 'payload'
import { CONTENT } from '@/cms/access'
import { schoolDraftPreviewPath } from '@/cms/fields'
import { requireStaff } from '@/cms/session'
import { PortalIcon } from '@/components/public/PortalIcon'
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
  { key: 'page', label: 'Halaman', icon: 'home', values: ['home', 'page', 'profile'] },
  { key: 'event', label: 'Acara kalendar', icon: 'calendar', values: ['event'] },
] as const

const recordTypes = {
  home: 'Laman utama',
  page: 'Halaman',
  notice: 'Pengumuman',
  activity: 'Aktiviti',
  event: 'Acara kalendar',
  profile: 'Profil',
}

const roleLabels = {
  contributor: 'Guru',
  publisher: 'Penerbit',
  owner: 'Pentadbir',
}

const quickActions = [
  { href: '/staff/author?new=notice', label: 'Tambah pengumuman', icon: 'bell', create: true },
  { href: '/staff/author?new=activity', label: 'Tulis berita atau aktiviti', icon: 'book', create: true },
  { href: '/staff/author', label: 'Sunting halaman dan gambar', icon: 'photo' },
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
  if (keyword) {
    filters.push({ or: [
      { name: { contains: keyword } },
      { 'title.ms': { contains: keyword } },
      { 'title.ta': { contains: keyword } },
    ] })
  }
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
      select: { name: true, kind: true, pathname: true, archiveSourceId: true, review: true, _status: true },
      limit: pageSize,
      page,
      sort: ['-updatedAt', '-id'],
    }),
    payload.find({
      ...options, where: { kind: { equals: 'home' } },
      select: { id: true }, limit: 1, sort: '-updatedAt',
    }),
  ])

  const activeQuery = { q: keyword, kind: kind?.key, status: status.key }
  const filtered = Boolean(keyword || kind || status.key !== 'all')

  return (
    <div className="staff-workspace staff-dashboard">
      <a className="dashboard-skip" href="#kandungan">Langkau ke kandungan</a>
      <header className="dashboard-masthead">
        <Link className="dashboard-brand" href="/staff/records" prefetch={false}>
          <PortalIcon name="school" size={48} />
          <span>
            Portal Rasmi
            <strong>SJK(T) Sungai Buaya</strong>
            <b lang="ta">சுங்கை புவாயா தமிழ்ப்பள்ளி</b>
          </span>
        </Link>
        <nav aria-label="Pautan portal dan akaun">
          <Link href="/" prefetch={false}><PortalIcon name="world" /> Lihat portal</Link>
          <Link href={staff.role === 'owner' ? '/admin/account' : '/staff'} prefetch={false} aria-label={`Akaun saya · ${roleLabels[staff.role]}`}>
            <PortalIcon name="contact" /> {roleLabels[staff.role]}
          </Link>
        </nav>
      </header>
      <div className="dashboard-layout">
        <aside className="dashboard-sidebar">
          <nav aria-label="Ruang kerja">
            <Link href="/staff/records" prefetch={false} aria-current={!kind ? 'page' : undefined}>
              <PortalIcon name="grid" /> Papan Pemuka
            </Link>
            {kinds.map(({ key, label, icon }) => (
              <Link key={key} href={staffHref({ kind: key })} prefetch={false}
                aria-current={kind?.key === key ? 'page' : undefined}>
                <PortalIcon name={icon} /> {label}
              </Link>
            ))}
            <Link href="/staff/author" prefetch={false}><PortalIcon name="tree" /> Halaman dan draf</Link>
            {staff.role === 'owner' && (
              <Link href="/staff/site-links" prefetch={false}><PortalIcon name="tree" /> Navigasi dan pautan laman</Link>
            )}
            {staff.role === 'owner' && <Link href="/staff/invitations" prefetch={false}>
              <PortalIcon name="people" /> Jemput kakitangan
            </Link>}
            {staff.role === 'owner' && <Link href="/admin" prefetch={false}><PortalIcon name="contact" /> Pentadbiran</Link>}
          </nav>
        </aside>

        <main className="dashboard-main" id="kandungan" tabIndex={-1}>
          <div className="dashboard-heading">
            <h1>Papan Pemuka</h1>
            {home && (
              <Link className="dashboard-primary" href={`/staff/preview/${home.id}`} prefetch={false}>
                Pratonton portal <PortalIcon name="arrow" size={16} />
              </Link>
            )}
          </div>

          <section aria-labelledby="staff-quick-heading">
            <h2 className="dashboard-quick-heading" id="staff-quick-heading">Tindakan Pantas</h2>
            <ul className="dashboard-quick">
              {quickActions.filter((action) => (!action.create || mayCreate) && (staff.role === 'owner' || !action.href.startsWith('/admin'))).map(({ href, label, icon }) => (
                <li key={href}>
                  <Link href={href} prefetch={false}>
                    <PortalIcon name={icon} size={27} />
                    <span>{label}</span>
                    <PortalIcon name="next" size={15} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className="dashboard-content" aria-labelledby="staff-records-heading">
            <div className="dashboard-heading">
              <h2 id="staff-records-heading">{kind?.label ?? 'Kandungan Sekolah'}</h2>
              <form className="dashboard-search" action="/staff/records" method="get" role="search" aria-label="Kandungan sekolah">
                {kind && <input type="hidden" name="kind" value={kind.key} />}
                {status.key !== 'all' && <input type="hidden" name="status" value={status.key} />}
                <label className="dashboard-sr-only" htmlFor="staff-search">Carian kandungan</label>
                <input id="staff-search" name="q" type="search" maxLength={100} placeholder="Carian kandungan" defaultValue={keyword} />
                <button type="submit" aria-label="Cari"><PortalIcon name="search" size={18} /></button>
              </form>
            </div>
            <nav className="dashboard-filters" aria-label="Status versi tersimpan">
              {statuses.map(({ key, label }) => (
                <Link key={key} href={staffHref({ ...activeQuery, status: key }, '#kandungan')}
                  aria-current={status.key === key ? 'page' : undefined} prefetch={false}>
                  {label}
                </Link>
              ))}
            </nav>

            {records.docs.length ? (
              <ul className="staff-records dashboard-records">
                {records.docs.map((doc) => {
                  const { key, label } = statusFor(doc)
                  const name = typeof doc.name === 'string' ? doc.name : 'Kandungan tanpa tajuk'
                  const type = typeof doc.kind === 'string' && Object.hasOwn(recordTypes, doc.kind)
                    ? recordTypes[doc.kind as keyof typeof recordTypes] : 'Kandungan'
                  return (
                    <li key={doc.id}>
                      <strong>{name}</strong>
                      <span className="dashboard-kind">{type}</span>
                      <span className="dashboard-status" data-status={key}>{label}</span>
                      <div className="dashboard-row-actions">
                        <Link href={`/staff/content/${doc.id}`} aria-label={`Sunting ${name}`} prefetch={false}>
                          Sunting <PortalIcon name="next" size={12} />
                        </Link>
                        <Link href={`/staff/media/${doc.id}`} aria-label={`Media ${name}`} prefetch={false}>Media</Link>
                        {schoolDraftPreviewPath(doc) && (
                          <Link href={`/staff/preview/${doc.id}`} aria-label={`Pratonton ${name}`} prefetch={false}>Pratonton</Link>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            ) : <p className="dashboard-empty">{filtered ? 'Tiada kandungan yang sepadan dengan tapisan ini.' : 'Belum ada kandungan untuk anda pada halaman ini.'}</p>}
            {(filtered || records.totalPages > 1 || page > 1) && (
              <nav className="dashboard-pagination" aria-label="Halaman kandungan">
                {filtered && <Link href="/staff/records#kandungan" prefetch={false}>Kosongkan tapisan</Link>}
                {page > 1 && (
                  <Link href={staffHref({ ...activeQuery, page: String(Math.min(page - 1, Math.max(records.totalPages, 1))) }, '#kandungan')}
                    rel="prev" prefetch={false}>Sebelumnya</Link>
                )}
                {records.hasNextPage && (
                  <Link href={staffHref({ ...activeQuery, page: String(page + 1) }, '#kandungan')}
                    rel="next" prefetch={false}>Seterusnya</Link>
                )}
              </nav>
            )}
          </section>
        </main>
      </div>
    </div>
  )
}
