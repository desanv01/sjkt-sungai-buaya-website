import { GoogleInvite, InvitationForm } from './GoogleInvite'
import { isStaffGoogleEnabled } from '@/cms/google-auth-config'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { CONTENT, STAFF, relationshipId } from '@/cms/access'
import { requireStaff } from '@/cms/session'
import { inviteStaff, sendStaffInvitation } from '@/cms/staff-recovery'
import { StaffAccess } from '@/components/staff/StaffAccess'
import { StaffHeader, StaffText } from '@/components/staff/StaffHeader'
import '@/components/staff/staff.css'

export const metadata = { title: 'Akses guru' }

export const dynamic = 'force-dynamic'

const resultMessages: Record<string, [string,string,string]> = {
  code: ['Akaun disediakan. Jana kod jemputan di bawah.','Account created. Generate an invitation code below.','கணக்கு உருவாக்கப்பட்டது. கீழே அழைப்புக் குறியீட்டை உருவாக்கவும்.'],
  sent: ['Pautan jemputan telah dihantar.','Invitation sent.','அழைப்பு அனுப்பப்பட்டது.'],
  pending: ['Akaun menunggu pengaktifan. Cuba hantar semula.','Activation pending. Resend the invitation.','செயல்படுத்த அழைப்பை மீண்டும் அனுப்பவும்.'],
  invalid: ['Semak nama, e-mel, peranan dan tugasan.','Check the name, email, role and assignments.','பெயர், மின்னஞ்சல், பங்கு மற்றும் ஒதுக்கீடுகளைச் சரிபார்க்கவும்.'],
  failed: ['Jemputan gagal. Semak akaun dan cuba lagi.','Invitation failed. Check the account and retry.','அழைப்பு அனுப்ப முடியவில்லை. கணக்கைச் சரிபார்க்கவும்.'],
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
    return 'invalid'
  }

  const assigned=fields.getAll('assignedRecords').map(value=>relationshipId(value))
  const assignedRecords=assigned.filter(id=>id!==undefined)
  if(assigned.length!==assignedRecords.length)return 'invalid'
  if(assignedRecords.length){
    const records=await payload.find({collection:CONTENT,user,overrideAccess:false,depth:0,draft:true,
      pagination:false,select:{id:true},where:{id:{in:assignedRecords}}})
    if(records.docs.length!==assignedRecords.length)return 'invalid'
  }
  let result
  try {
    const invite = await inviteStaff(payload, user, { name: name.trim(), email, role, assignedRecords })
    result = invite.delivery
  } catch {
    result = 'failed'
  }
  return result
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
  const records=await payload.find({collection:CONTENT,user,overrideAccess:false,depth:0,draft:true,
    pagination:false,sort:'name',select:{name:true}})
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
      <StaffHeader title={['Jemput kakitangan','Invite staff','ஊழியர்களை அழை']} />
      <main className="staff-main staff-editor">
        {typeof result === 'string' && Object.hasOwn(resultMessages, result) &&
          <p role="status"><StaffText>{resultMessages[result]}</StaffText></p>}
        <InvitationForm google={google} invite={createInvitation}
          records={records.docs.map(doc=>({id:String(doc.id),name:String(doc.name)}))}/>
        <h2><StaffText>{['Menunggu pengaktifan','Awaiting activation','செயல்படுத்தக் காத்திருக்கிறது']}</StaffText></h2>
        {docs.length ? (
          <ul className="staff-records">
            {docs.map((account) => (
              <li key={account.id}>
                <span>{typeof account.email === 'string' ? account.email : 'E-mel tidak tersedia'}</span>
                {google ? <GoogleInvite staffId={Number(account.id)} /> : <form action={retryInvitation}>
                  <input type="hidden" name="id" value={account.id} />
                  <button type="submit"><StaffText>{['Hantar semula','Resend','மீண்டும் அனுப்பு']}</StaffText></button>
                </form>}
              </li>
            ))}
          </ul>
        ) : <p><StaffText>{['Tiada jemputan yang belum diaktifkan.','No pending invitations.','நிலுவையில் அழைப்புகள் இல்லை.']}</StaffText></p>}
        <p><Link href={`/admin/collections/${STAFF}`}><StaffText>{['Urus akaun dan tugasan','Manage accounts and assignments','கணக்குகளையும் ஒதுக்கீடுகளையும் நிர்வகி']}</StaffText></Link></p>
      </main>
    </div>
  )
}
