import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { staffView } from '@/cms/session'
import { StaffSession } from '@/components/staff/StaffSession'
import { StaffTools } from '@/components/staff/StaffNavigation'
import { SchoolDocument } from '../document'

export const metadata: Metadata = {
  title: { default: 'Portal guru · SJK(T) Sungai Buaya', template: '%s · SJK(T) Sungai Buaya' },
  robots: { index: false, follow: false },
  referrer: 'same-origin',
}

export default async function StaffLayout({ children }: { children: ReactNode }) {
  const sessionKey = await staffView()
  return <SchoolDocument>
    {sessionKey ? <StaffSession key={sessionKey} sessionKey={sessionKey}>
      <StaffTools family={process.env.SCHOOL_V3_FAMILY === 'true'}>{children}</StaffTools>
    </StaffSession> : children}
  </SchoolDocument>
}
