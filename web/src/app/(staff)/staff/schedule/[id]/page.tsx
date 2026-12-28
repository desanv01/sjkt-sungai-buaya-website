import { notFound } from 'next/navigation'
import { APIError, createLocalReq } from 'payload'
import { relationshipId } from '@/cms/access'
import { managedSchoolPath } from '@/cms/fields'
import { SCHEDULES } from '@/cms/scheduling/collection'
import { readLatestSchedule } from '@/cms/scheduling/service'
import { schoolTimeZone } from '@/cms/scheduling/time'
import { requireStaff } from '@/cms/session'
import { currentPublicPath } from '@/cms/withdrawals'
import { readWorkflowRecord } from '@/cms/workflow'
import { StaffHeader } from '@/components/staff/StaffHeader'
import '@/components/staff/staff.css'
import { submitSchedule } from './actions'

export const metadata = { title: 'Jadual penerbitan' }

export const dynamic = 'force-dynamic'

const stateLabels = {
  pending: 'Menunggu waktu yang dijadualkan',
  'awaiting-expiry': 'Menunggu penarikan balik automatik',
  applied: 'Tindakan selesai',
  expired: 'Penerbitan ditarik balik secara automatik',
  cancelled: 'Jadual dibatalkan',
  superseded: 'Jadual digantikan atau versi berubah',
  ineligible: 'Akses penerbit atau kandungan tidak layak',
  missed: 'Tempoh tamat sebelum tindakan sempat dijalankan',
}

const resultLabels: Record<string, string> = {
  saved: 'Perubahan jadual disimpan.',
  conflict: 'Versi atau jadual telah berubah. Semak maklumat di bawah sebelum mencuba lagi.',
  invalid: 'Semak tindakan dan waktu. Pilih waktu akan datang. Waktu penarikan balik mesti selepas waktu terbit.',
}

const format = new Intl.DateTimeFormat('ms-MY', {
  dateStyle: 'long', timeStyle: 'short', timeZone: schoolTimeZone,
})

export default async function StaffSchedulePage({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ result?: string }>
}) {
  const [{ id: rawId }, { result }] = await Promise.all([params, searchParams])
  const id = relationshipId(rawId)
  if (id === undefined) notFound()
  const { payload, user, staff } = await requireStaff('/staff/schedule/' + id)
  if (staff.role === 'contributor' || !payload.collections[SCHEDULES]) notFound()
  const req = await createLocalReq({ user }, payload)
  const current = await readWorkflowRecord(req, id).catch((error: unknown) => {
    if (error instanceof APIError && (error.status === 403 || error.status === 404)) notFound()
    throw error
  })
  const mayPublish = 'pathname' in current.doc && Boolean(managedSchoolPath(current.doc.pathname))
  const [schedule, publicPath] = await Promise.all([
    readLatestSchedule(payload, id), currentPublicPath(req, id),
  ])
  if (!mayPublish && !publicPath && !schedule) notFound()
  const action = submitSchedule.bind(null, id)
  const active = schedule?.state === 'pending' || schedule?.state === 'awaiting-expiry'

  return (
    <div className="staff-workspace">
      <StaffHeader title="Jadual penerbitan" />
      <main className="staff-main staff-editor">
        <div className="staff-preview-heading">
          <div>
            <h2>{current.doc.name}</h2>
            <p>Waktu Malaysia (MYT, UTC+8)</p>
          </div>
          <a href={'/staff/content/' + id}>Kembali ke kandungan</a>
        </div>
        {result && Object.hasOwn(resultLabels, result) && <p role="status">{resultLabels[result]}</p>}
        {schedule && (
          <section aria-label="Jadual terakhir">
            <h3>{stateLabels[schedule.state]}</h3>
            {active && (
              <p>
                {schedule.state === 'awaiting-expiry' || schedule.action === 'unpublish'
                  ? 'Tarik balik pada ' : 'Terbit pada '}
                <time dateTime={schedule.dueAt}>{format.format(new Date(schedule.dueAt))}</time>
                {schedule.state === 'pending' && schedule.expiresAt && (
                  <> · Tarik balik <time dateTime={schedule.expiresAt}>{format.format(new Date(schedule.expiresAt))}</time></>
                )}
              </p>
            )}
            {active && (
              <form action={action}>
                <input type="hidden" name="expectedSchedule" value={schedule.id} />
                <button name="action" value="cancel" type="submit">Batalkan jadual</button>
              </form>
            )}
          </section>
        )}
        {(mayPublish || publicPath) && <form action={action}>
          <input type="hidden" name="expectedRevision" value={current.revisionId} />
          <input type="hidden" name="expectedSchedule" value={schedule?.id ?? ''} />
          <label>Tindakan
            <select name="action" defaultValue={mayPublish ? 'publish' : 'unpublish'}>
              {mayPublish && <option value="publish">Terbitkan versi tersimpan</option>}
              {publicPath && <option value="unpublish">Tarik balik versi awam</option>}
            </select>
          </label>
          <label>Tarikh dan waktu tindakan
            <input type="datetime-local" name="dueAt" required />
          </label>
          <label>Tarik balik penerbitan pada (pilihan)
            <input type="datetime-local" name="expiresAt" aria-describedby="school-expiry-help" />
          </label>
          <p id="school-expiry-help">Apabila versi ini ditarik balik, halaman juga hilang daripada arkib dan carian.</p>
          <button type="submit">{active ? 'Gantikan jadual' : 'Simpan jadual'}</button>
        </form>}
      </main>
    </div>
  )
}
