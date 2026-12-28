'use client'
import {useState} from 'react'
import {useStaffText} from '../StaffHeader'
import Link from 'next/link'

type Row = { id: number; name: string; parent?: number; kind: string }

export function PageTree({ rows:all, current, editing }: { rows: Row[]; current?: number; editing:boolean }) {
  const {ui,t,lang}=useStaffText()
  const [query,setQuery]=useState('')
  const rows=all.filter(row=>row.name.toLowerCase().includes(query.trim().toLowerCase()))
  const title=t('Halaman dan draf','Pages and drafts','பக்கங்களும் வரைவுகளும்')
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
          <Link href={`/staff/author?id=${id}&ui=${ui}&lang=${lang}`} aria-current={current === id ? 'page' : undefined} prefetch={false}>{name}</Link>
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
    <details className="author-tree" lang={ui} open={!editing}>
      <summary>{title} ({all.length})</summary>
      <input type="search" aria-label={title} placeholder={t('Cari','Search','தேடு')} value={query} onChange={event=>setQuery(event.target.value)}/>
      {rows.length ? <ul>{tree}{remaining}</ul> : <p>{t('Tiada hasil.','No matches.','முடிவுகள் இல்லை.')}</p>}
    </details>
  )
}
