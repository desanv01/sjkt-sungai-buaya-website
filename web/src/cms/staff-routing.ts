// Accept page routes only. A return URL never authorizes the destination.
const destinations = /^\/staff(?:\/(?:author|records|family|site-links|invitations|preview\/home|(?:preview|content|media|schedule)\/[1-9]\d{0,9}))?$/u
const queryKeys: Record<string, RegExp> = {
  id: /^[1-9]\d{0,9}$/, page: /^[1-9]\d{0,5}$/, new: /^(?:notice|activity)$/,
  kind: /^(?:page|notice|activity|event)$/, status: /^(?:all|draft|review|published)$/,
  lang: /^(?:ms|ta|en)$/, q: /^.{1,100}$/u,
}

export function staffLoginDestination(value: unknown, family = process.env.SCHOOL_V3_FAMILY === 'true') {
  const fallback = family ? '/staff/family' : '/staff'
  if (typeof value !== 'string' || value.length > 1500 || value.includes('#')) return fallback
  const [path, query] = value.split('?', 2)
  if (!destinations.test(path) || (path === '/staff/family' && !family)) return fallback
  const safe = new URLSearchParams()
  for (const [key, field] of new URLSearchParams(query)) {
    if (Object.hasOwn(queryKeys, key) && queryKeys[key].test(field) && !safe.has(key)) safe.set(key, field)
  }
  return path + (safe.size ? '?' + safe.toString() : '')
}

export function staffSignInPath(next?: string) {
  return '/staff/sign-in' + (next ? '?next=' + encodeURIComponent(staffLoginDestination(next)) : '')
}
