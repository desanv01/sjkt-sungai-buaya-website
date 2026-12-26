import type { Metadata } from 'next'
import Link from 'next/link'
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
    <main>
      <h1>Pemulihan akaun kakitangan</h1>
      <RecoveryForm />
      <Link href="/staff/sign-in" prefetch={false}>Kembali ke log masuk</Link>
    </main>
  )
}
