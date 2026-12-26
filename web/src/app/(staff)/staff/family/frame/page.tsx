import { notFound } from 'next/navigation'
import { homeEditor, pilotEnabled } from '@/cms/family'
import { requireStaff } from '@/cms/session'
import { SchoolHome } from '@/components/public/SchoolHome'

export const dynamic = 'force-dynamic'
export default async function EditorFrame({ searchParams }: { searchParams: Promise<{lang?: string}> }) {
  if (!pilotEnabled()) notFound()
  const { payload, user } = await requireStaff('/staff/family')
  if (!await homeEditor(payload, user)) notFound()
  return <SchoolHome frame lang={(await searchParams).lang} />
}
