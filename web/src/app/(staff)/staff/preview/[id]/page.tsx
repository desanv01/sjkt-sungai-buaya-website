import { CONTENT } from '@/cms/access'
import { requireSchoolDraft } from '@/cms/session'
import { PreviewFrame } from '@/components/staff/PreviewFrame'
import { StaffHeader } from '@/components/staff/StaffHeader'
import '@/components/staff/staff.css'

export const metadata = { title: 'Pratonton draf' }

export const dynamic = 'force-dynamic'

export default async function PreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { draft, pathname } = await requireSchoolDraft(id)
  const title = draft.kind === 'home' ? 'Pratonton laman utama'
    : draft.kind === 'profile' ? 'Pratonton profil'
    : draft.kind === 'event' ? 'Pratonton acara'
    : pathname === '/kalendar' ? 'Pratonton takwim'
    : 'Pratonton halaman arkib'
  return (
    <div className="staff-workspace">
      <StaffHeader title={title} />
      <main className="staff-preview">
        <div className="staff-preview-heading">
          <div>
            <h2>{draft.name}</h2>
            <p>Versi tersimpan · {draft._status === 'published' ? 'Diterbitkan' : 'Draf'}</p>
          </div>
          <a href={`/admin/collections/${CONTENT}/${draft.id}`}>Sunting kandungan</a>
        </div>
        <PreviewFrame src={`/staff/preview/${draft.id}/frame`} title={`Pratonton ${draft.name}`} />
      </main>
    </div>
  )
}
