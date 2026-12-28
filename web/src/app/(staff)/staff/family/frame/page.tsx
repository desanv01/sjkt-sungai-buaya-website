import { notFound } from 'next/navigation'
import { createLocalReq } from 'payload'
import { homeEditor, pilotEnabled } from '@/cms/family'
import { readHomeReview } from '@/cms/home-review'
import { readWorkflowRecord } from '@/cms/workflow'
import { projectPublicContent } from '@/cms/published'
import { projectReleasedArchive } from '@/cms/archive-projection'
import { authorBlockProjection } from '@/cms/author-projection'
import { projectHomeDraft } from '@/cms/home-preview'
import { requireStaff } from '@/cms/session'
import { SchoolHome } from '@/components/public/SchoolHome'
import { originalBoard, language, type Board } from '@/domain/family'
import { homeStamp, homeVersions, homeView } from '@/domain/home-review'
import { schoolDay, visibleEdition } from '@/domain/school-settings'
import { visibleAttachments } from '@/domain/family-media'
import { readPublishedHome } from '@/lib/public/published-home'
import type { ReleasedContent } from '@/lib/public/release-routing'

export const dynamic = 'force-dynamic'
type Query = {lang?: string; view?: string; stamp?: string}
export default async function EditorFrame({ searchParams }: { searchParams: Promise<Query> }) {
  if (!pilotEnabled()) notFound()
  const { payload, user } = await requireStaff('/staff/family')
  const editor = await homeEditor(payload, user)
  if (!editor) notFound()
  const query = await searchParams
  const lang = language(query.lang)
  if (!query.view && !query.stamp) return <SchoolHome frame lang={lang} />

  // A comparison is read-only. Do not initialize an edition or call the
  // editor's autosave path when inspecting a newly imported Home.
  const view = homeView(query.view)
  const {record} = editor
  const summary = await readHomeReview(payload.db.pool,record)
  if (!view || homeStamp(summary)!==query.stamp) return <span hidden data-home-stale="" />
  const versions = homeVersions(summary,view)
  const {rows:[row]} = await payload.db.pool.query<{document:Board}>(`
    SELECT document - 'approvedPhoto' AS document FROM school_home_editions
    WHERE record_id=$1 AND revision=$2`,[record,versions.board])
  if (versions.board && !row) notFound()
  const board = visibleEdition(row?.document ?? originalBoard,schoolDay(new Date()),visibleAttachments)
  let page: ReleasedContent | undefined
  if (view === 'both' || view === 'page') {
    const req = await createLocalReq({user},payload)
    const {doc,revisionId} = await readWorkflowRecord(req,record)
    if (Number(revisionId)!==versions.page) return <span hidden data-home-stale="" />
    const entry = projectPublicContent(doc,'/')
    if (!entry || entry.kind!=='home') notFound()
    const projection = await authorBlockProjection(payload,[doc],'draft',req)
    const archive = doc.archiveSourceId ? projectReleasedArchive(doc,'/',lang,projection.pictures(doc)) : undefined
    if (doc.archiveSourceId && !archive) notFound()
    const home = await projectHomeDraft(payload,user,doc,lang,(await readPublishedHome()).home)
    page = {...entry,archive,home,authorBlocks:projection(doc)}
  }
  const content = await SchoolHome({lang,review:{board,page}})
  if (homeStamp(await readHomeReview(payload.db.pool,record))!==query.stamp) return <span hidden data-home-stale="" />
  return <>
    <span hidden data-home-outcome={query.stamp} data-view={view} data-lang={lang} />
    {content}
  </>
}
