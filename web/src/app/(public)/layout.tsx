import type { ReactNode } from 'react'
import { SchoolDocument } from '../document'

export default function Layout({ children }: { children: ReactNode }) {
  return <SchoolDocument>{children}</SchoolDocument>
}
