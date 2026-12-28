import type { Metadata } from 'next'
import '../sign-in/login.css'
import { notFound } from 'next/navigation'
import { isCmsConfigured } from '@/cms-settings'
import { RecoveryForm } from '@/components/staff/RecoveryForm'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Pemulihan akaun kakitangan',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

export default function StaffRecovery() {
  if (!isCmsConfigured()) notFound()
  return (
    <main className="studio-login"><section><RecoveryForm/></section></main>
  )
}
