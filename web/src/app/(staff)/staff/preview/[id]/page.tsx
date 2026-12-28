import { requireSchoolDraft } from '@/cms/session'
import { PreviewFrame } from '@/components/staff/PreviewFrame'
import { language } from '@/domain/family'
import '@/components/staff/staff.css'

export const metadata = { title: 'Pratonton draf' }

export const dynamic = 'force-dynamic'

export default async function PreviewPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ lang?: string; from?:string; revision?:string }>
}) {
  const { id } = await params
  const query=await searchParams
  const lang = language(query.lang)
  const { draft, pathname } = await requireSchoolDraft(id, lang)
  const title = draft.kind === 'home' ? 'Pratonton laman utama'
    : draft.kind === 'profile' ? 'Pratonton profil'
    : draft.kind === 'event' ? 'Pratonton acara'
    : pathname === '/kalendar' ? 'Pratonton takwim'
    : draft.archiveSourceId ? 'Pratonton halaman arkib' : 'Pratonton'
  return <PreviewFrame revision={query.revision&&/^[1-9]\d*$/.test(query.revision)?Number(query.revision):undefined} src={'/staff/preview/' + draft.id + '/frame'} initialLanguage={lang}
    record={{author:query.from==='author', id: Number(draft.id), name: String(draft.name), published: draft._status === 'published', title}} />
}
