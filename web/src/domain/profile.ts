import type { Localized } from './public'

export type ProfileUpdate = { pathname: string; title: Localized; date?: string }

export type PublicProfile = {
  listed: boolean
  displayOrder?: number
  role?: Localized
  biography?: Localized
  education?: Localized
  experience?: Localized
  skills?: Localized
  updates: ProfileUpdate[]
}

export type ProfileListing = { pathname: string; title: Localized; role?: Localized; displayOrder?: number }

const textFields = ['role', 'biography', 'education', 'experience', 'skills'] as const

function object(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>
}

function profileText(value: unknown): Localized | undefined {
  const field = object(value)
  const ms = typeof field?.ms === 'string' ? field.ms.trim() : ''
  const ta = typeof field?.ta === 'string' ? field.ta.trim() : ''
  return ms || ta ? { ms, ta: ta || undefined } : undefined
}

export function projectPublicProfile(value: unknown): PublicProfile | undefined {
  const group = object(value)
  if (!group) return
  const { displayOrder } = group
  const result: PublicProfile = { listed: group.listed === true, updates: [] }
  if (typeof displayOrder === 'number' && Number.isSafeInteger(displayOrder) && displayOrder >= 0) {
    result.displayOrder = displayOrder
  }
  for (const key of textFields) {
    const field = profileText(group[key])
    if (field) result[key] = field
  }
  return result
}

type ReleasedUpdateTarget = ProfileUpdate & { kind: string }

export function releasedProfileUpdates(
  value: unknown, released: ReadonlyMap<string, ReleasedUpdateTarget>,
): ProfileUpdate[] {
  const related = object(value)?.authoredUpdates
  if (!Array.isArray(related)) return []
  const seen = new Set<string>()
  const updates: ProfileUpdate[] = []
  for (const id of related) {
    if (typeof id !== 'number' && typeof id !== 'string') continue
    const target = released.get(String(id))
    if (!target || (target.kind !== 'notice' && target.kind !== 'activity') || seen.has(target.pathname)) continue
    seen.add(target.pathname)
    updates.push({ pathname: target.pathname, title: { ms: target.title.ms, ta: target.title.ta }, date: target.date })
  }
  return updates
}

export function profileSearchText(profile?: PublicProfile) {
  if (!profile) return []
  return textFields.flatMap((key) => [profile[key]?.ms, profile[key]?.ta])
}

export function orderListedProfiles(entries: Iterable<{
  kind: string
  pathname: string
  title: Localized
  profile?: PublicProfile
}>): ProfileListing[] {
  const listed: ProfileListing[] = []
  for (const { kind, pathname, title, profile } of entries) {
    if (kind !== 'profile' || !profile?.listed || pathname === '/direktori') continue
    listed.push({ pathname, title: { ms: title.ms, ta: title.ta }, role: profileText(profile.role), displayOrder: profile.displayOrder })
  }
  return listed.sort((a, b) =>
    (a.displayOrder ?? Infinity) - (b.displayOrder ?? Infinity)
    || a.title.ms.localeCompare(b.title.ms, 'ms-MY')
    || a.pathname.localeCompare(b.pathname))
}
