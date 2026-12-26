import { notFound, redirect } from 'next/navigation'
import { editionSession, homeEditor, pilotEnabled } from '@/cms/family'
import { requireStaff } from '@/cms/session'
import { FamilyStudio } from '@/components/family/FamilyStudio'

export const metadata = { title: 'Homepage editor' }
export const dynamic = 'force-dynamic'

export default async function FamilyEditor() {
  if (!pilotEnabled()) notFound()
  const { payload, user, staff } = await requireStaff('/staff/family')
  const editor = await homeEditor(payload, user)
  if (!editor) redirect('/staff?pages=1')
  const initial = await editionSession(editor)
  const role = staff.role === 'contributor' ? 'teacher' : staff.role
  const name = String(('name' in user && user.name) || user.email?.split('@')[0] || role)
  return <FamilyStudio mayCreate={staff.role === 'owner' || !!staff.mayCreateDrafts} initial={initial} role={role} name={name} />
}
