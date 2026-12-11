import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { isCmsConfigured } from '@/cms-settings'
import { RecoveryForm } from '@/components/staff/RecoveryForm'

export const metadata: Metadata = {
  title: 'Pemulihan akaun kakitangan',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

export default function StaffRecovery() {
  if (!isCmsConfigured()) notFound()
  return (
    <main>
      <h1>Pemulihan akaun kakitangan</h1>
      <RecoveryForm />
      <a href="/admin/login">Kembali ke log masuk</a>
    </main>
  )
}
