import Link from 'next/link'

export function StaffHeader({ title }: { title: string }) {
  return (
    <header className="staff-header">
      <div>
        <Link href="/staff" prefetch={false}>Ruang kerja guru</Link>
        <h1>{title}</h1>
      </div>
      <nav aria-label="Ruang kerja">
        <Link href="/staff/records" prefetch={false}>Senarai kandungan</Link>
        <Link href="/" prefetch={false}>Laman sekolah</Link>
      </nav>
    </header>
  )
}
