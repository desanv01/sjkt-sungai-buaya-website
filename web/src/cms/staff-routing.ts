import { familyRoute, workspacePath } from '../domain/family-route'

// Accept page routes only. A return URL never authorizes the destination.
const destinations = /^\/staff(?:\/(?:author|records|family|site-links|invitations|preview\/home|(?:preview|content|media|schedule)\/[1-9]\d{0,9}))?$/u
const queryKeys: Record<string, RegExp> = {
  field:/^(?:title|pages|(?:section|archive|photo|source|gallery|notice):[a-zA-Z0-9:._/-]{1,520})$/u, pages:/^1$/u,
  id: /^[1-9]\d{0,9}$/, page: /^[1-9]\d{0,5}$/, new: /^(?:notice|activity)$/,
  kind: /^(?:page|notice|activity|event)$/, status: /^(?:all|draft|review|published)$/,
  lang: /^(?:ms|ta|en)$/, ui: /^(?:ms|ta|en)$/, q: /^.{1,100}$/u,
}

// Keep omitted and invalid UI choices absent. Supplying ui=ms by default
// would override the signed-in teacher's preference on a content-only link.
export function staffLanguages(query: {lang?:unknown;ui?:unknown}) {
  const params = new URLSearchParams()
  for (const key of ['lang','ui'] as const) {
    const code = query[key]
    if (typeof code === 'string' && queryKeys[key].test(code)) params.set(key,code)
  }
  return params.toString()
}

export function staffLoginDestination(value: unknown, family = process.env.SCHOOL_V3_FAMILY === 'true') {
  const fallback = family ? '/staff/family' : '/staff'
  if (typeof value !== 'string' || value.length > 1500 || value.includes('#')) return fallback
  const [path, query] = value.split('?', 2)
  if (!destinations.test(path) || (path === '/staff/family' && !family)) return fallback
  if (path==='/staff/family') {
    const params=new URLSearchParams(query)
    const languages=staffLanguages({ui:params.get('ui'),lang:params.get('lang')})
    // Actual access is checked again on the destination after sign-in.
    if(params.get('tool')==='navigation') return '/staff/site-links'+(languages?'?'+languages:'')
    return workspacePath(languages,familyRoute(params.get('tool'),params.get('item'),true))
  }
  const safe = new URLSearchParams()
  for (const [key, field] of new URLSearchParams(query)) {
    if (Object.hasOwn(queryKeys, key) && queryKeys[key].test(field) && !safe.has(key)) safe.set(key, field)
  }
  return path + (safe.size ? '?' + safe.toString() : '')
}

export function staffSignInPath(next?: string) {
  return '/staff/sign-in' + (next ? '?next=' + encodeURIComponent(staffLoginDestination(next)) : '')
}
