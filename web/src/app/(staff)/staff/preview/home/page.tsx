import { notFound, redirect } from 'next/navigation'
import { CONTENT } from '@/cms/access'
import { requireStaff } from '@/cms/session'

export const metadata = { title: 'Pratonton halaman utama' }

export const dynamic = 'force-dynamic'

export default async function LatestHomePreview() {
  const { payload, user, staff } = await requireStaff('/staff/preview/home')
  if (staff.role !== 'owner' && !staff.assignedRecordIds.size) notFound()
  const { docs } = await payload.find({
    collection: CONTENT,
    where: { kind: { equals: 'home' } },
    draft: true, depth: 0, limit: 1, sort: '-updatedAt',
    user, overrideAccess: false,
  })
  if (!docs[0]) notFound()
  redirect(`/staff/preview/${docs[0].id}`)
}
