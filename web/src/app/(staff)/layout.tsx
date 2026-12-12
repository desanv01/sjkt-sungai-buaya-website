import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { SchoolDocument } from '../document'

export const metadata: Metadata = {
  title: { default: 'Portal guru · SJK(T) Sungai Buaya', template: '%s · SJK(T) Sungai Buaya' },
  robots: { index: false, follow: false },
  referrer: 'same-origin',
}

export default function StaffLayout({ children }: { children: ReactNode }) {
  return <SchoolDocument>{children}</SchoolDocument>
}
