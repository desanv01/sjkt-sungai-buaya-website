import type { ReactNode } from 'react'

export function SchoolDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="ms">
      <body>{children}</body>
    </html>
  )
}
