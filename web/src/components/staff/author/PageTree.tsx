import Link from 'next/link'

type Row = { id: number; name: string; parent?: number; kind: string }

export function PageTree({ rows, current }: { rows: Row[]; current?: number }) {
  const seen = new Set<number>()
  const byParent = new Map<number | undefined, Row[]>()
  const present = new Set(rows.map(({ id }) => id))
  for (const row of rows) {
    const parent = row.parent !== undefined && present.has(row.parent) ? row.parent : undefined
    const children = byParent.get(parent) ?? []
    children.push(row)
    byParent.set(parent, children)
  }

  function branch(nodes: Row[]) {
    return nodes.flatMap(({ id, name }) => {
      if (seen.has(id)) return []
      seen.add(id)
      const children = branch(byParent.get(id) ?? [])
      return (
        <li key={id}>
          <Link href={`/staff/author?id=${id}`} aria-current={current === id ? 'page' : undefined} prefetch={false}>{name}</Link>
          {children.length > 0 && <ul>{children}</ul>}
        </li>
      )
    })
  }

  const roots = (byParent.get(undefined) ?? []).sort((first, second) =>
    Number(second.kind === 'home') - Number(first.kind === 'home'),
  )
  const tree = branch(roots)
  const remaining = branch(rows.filter(({ id }) => !seen.has(id)))
  return (
    <nav className="author-tree" aria-label="Halaman dan draf">
      <h2>Halaman dan draf</h2>
      {rows.length ? <ul>{tree}{remaining}</ul> : <p>Tiada kandungan dalam ruang kerja anda.</p>}
    </nav>
  )
}
