import type { StaffScope } from '../domain/publication'

export function restoreHomeFields(current: Record<string, unknown> | undefined, historical: unknown, role: StaffScope['role']) {
  if (role === 'owner') return historical
  const source = historical && typeof historical === 'object' ? historical as Record<string, unknown> : {}
  return {
    ...current,
    notices: Array.isArray(source.notices) ? source.notices : [],
    hideMountedNotices: source.hideMountedNotices === true,
  }
}
