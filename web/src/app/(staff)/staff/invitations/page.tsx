import { GoogleInvite } from './GoogleInvite'
import { isStaffGoogleEnabled } from '@/cms/google-auth-config'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { STAFF, relationshipId } from '@/cms/access'
import { requireStaff } from '@/cms/session'
import { inviteStaff, sendStaffInvitation } from '@/cms/staff-recovery'
import { StaffAccess } from '@/components/staff/StaffAccess'
import { StaffHeader } from '@/components/staff/StaffHeader'
import '@/components/staff/staff.css'

export const metadata = { title: 'Akses guru' }

export const dynamic = 'force-dynamic'

const resultMessages: Record<string, string> = {
  code: 'Akaun disediakan. Jana kod jemputan untuk penerima di bawah.',
  sent: 'Pautan jemputan telah dihantar.',
  pending: 'Akaun sedang menunggu pengaktifan. E-mel belum dihantar. Cuba hantar semula.',
  invalid: 'Semak nama, e-mel dan peranan kakitangan.',
  failed: 'Jemputan tidak dapat diproses. Semak senarai akaun dan cuba lagi.',
}

async function requireOwner() {
  const session = await requireStaff()
  if (session.staff.role !== 'owner') notFound()
  return session
}

async function createInvitation(fields: FormData) {
  'use server'
  const { payload, user } = await requireOwner()
  const name = fields.get('name')
  const email = fields.get('email')
  const role = fields.get('role')

  if (typeof name !== 'string' || !name.trim() || name.length > 120 ||
      typeof email !== 'string' || email.length > 254 ||
      (role !== 'contributor' && role !== 'publisher')) {
    redirect('/staff/invitations?result=invalid')
  }

  let result
  try {
    const invite = await inviteStaff(payload, user, { name: name.trim(), email, role })
    result = invite.delivery
  } catch {
    result = 'failed'
  }
  redirect('/staff/invitations?result=' + result)
}

async function retryInvitation(fields: FormData) {
  'use server'
  const { payload, user } = await requireOwner()
  if (isStaffGoogleEnabled()) notFound()
  const id = relationshipId(fields.get('id'))
  if (id === undefined) redirect('/staff/invitations?result=invalid')

  let result
  try {
    result = await sendStaffInvitation(payload, user, id)
  } catch {
    result = 'failed'
  }
  redirect('/staff/invitations?result=' + result)
}

export default async function StaffInvitations({
  searchParams,
}: {
  searchParams: Promise<{ result?: string | string[] }>
}) {
  const { payload, user, staff } = await requireStaff('/staff/invitations')
  if (staff.role !== 'owner') return <StaffAccess role={staff.role} ownerTool="akses kakitangan" next="/staff/invitations" />
  const google = isStaffGoogleEnabled()
  const { result } = await searchParams
  const { docs } = await payload.find({
    collection: STAFF,
    where: { and: [{ invitationPending: { equals: true } }, { active: { equals: false } }] },
    select: { email: true },
    pagination: false,
    sort: 'email',
    depth: 0,
    user,
    overrideAccess: false,
  })

  return (
    <div className="staff-workspace">
      <StaffHeader title="Jemput kakitangan" />
      <main className="staff-main">
        {typeof result === 'string' && Object.hasOwn(resultMessages, result) &&
          <p role="status">{resultMessages[result]}</p>}
        <form action={createInvitation}>
          <p><label>Nama <input name="name" autoComplete="off" maxLength={120} required /></label></p>
          <p><label>E-mel sekolah <input name="email" type="email" autoComplete="off" maxLength={254} required /></label></p>
          <p><label>Peranan <select name="role" defaultValue="contributor">
            <option value="contributor">Penyumbang</option>
            <option value="publisher">Penerbit</option>
          </select></label></p>
          <button type="submit">{google ? 'Sediakan jemputan' : 'Hantar jemputan'}</button>
        </form>
        <h2>Menunggu pengaktifan</h2>
        {docs.length ? (
          <ul className="staff-records">
            {docs.map((account) => (
              <li key={account.id}>
                <span>{typeof account.email === 'string' ? account.email : 'E-mel tidak tersedia'}</span>
                {google ? <GoogleInvite staffId={Number(account.id)} /> : <form action={retryInvitation}>
                  <input type="hidden" name="id" value={account.id} />
                  <button type="submit">Hantar semula</button>
                </form>}
              </li>
            ))}
          </ul>
        ) : <p>Tiada jemputan yang belum diaktifkan.</p>}
        <p><Link href={`/admin/collections/${STAFF}`}>Urus akaun dan tugasan</Link></p>
      </main>
    </div>
  )
}
