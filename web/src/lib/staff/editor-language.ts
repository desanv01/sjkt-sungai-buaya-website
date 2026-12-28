import { useSyncExternalStore } from 'react'
import type { Lang } from '../../domain/family'

const preference = 'school-staff-language'
// Shared by all mounted controls in this document when Web Storage is blocked.
let temporary: Lang | undefined

function subscribe(refresh: () => void) {
  window.addEventListener(preference, refresh)
  window.addEventListener('storage', refresh)
  window.addEventListener('pageshow', refresh)
  window.addEventListener('popstate', refresh)
  return () => {
    window.removeEventListener(preference, refresh)
    window.removeEventListener('storage', refresh)
    window.removeEventListener('pageshow', refresh)
    window.removeEventListener('popstate', refresh)
  }
}

export function savedStaffLanguage(): Lang | undefined {
  if (temporary) return temporary
  try {
    const value = localStorage.getItem(preference)
    if (value === 'ms' || value === 'ta' || value === 'en') return value
  } catch { /* Browser storage is optional. */ }
}

// Read the URL and preference together, so hydration never replaces an explicit
// staff language with a saved one. Only a manual choice writes to storage.
export function activeStaffLanguage(search: string): Lang {
  const requested = new URLSearchParams(search).get('ui')
  if (requested === 'ms' || requested === 'ta' || requested === 'en') return requested
  return savedStaffLanguage() ?? 'ms'
}

const currentLanguage = () => activeStaffLanguage(window.location.search)

export function useStaffLanguage(initial: Lang = 'ms') {
  const current = useSyncExternalStore(subscribe, currentLanguage, () => undefined)
  function setUI(next: Lang) {
    const url = new URL(window.location.href)
    url.searchParams.set('ui', next)
    window.history.replaceState(null, '', url)
    try {
      localStorage.setItem(preference, next)
      temporary=undefined
    } catch { temporary=next }
    window.dispatchEvent(new Event(preference))
  }
  return [current ?? initial, setUI, current !== undefined] as const
}

export function editorPath(href: string, ui: Lang, lang: Lang) {
  const [path, search] = href.split('?')
  if (!/^\/staff(?:\/(?:family|records|site-links|invitations|author|(?:content|media)\/\d+))?$/u.test(path)) return href
  const params = new URLSearchParams(search)
  params.set('lang', lang)
  params.set('ui', ui)
  return path + '?' + params
}
