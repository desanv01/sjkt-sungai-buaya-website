// These events contain no draft data, credentials or account details.
const ended = 'school:staff-session-ended'
let activeKey = ''

export function trackStaffSession(key: string, onEnd: (next: string) => void) {
  activeKey = key
  let channel: BroadcastChannel | undefined
  try { channel = new BroadcastChannel(ended) } catch { /* Use the storage event fallback. */ }
  const receive = (event: MessageEvent) => {
    if (event.data === key) onEnd('/staff/sign-in')
  }
  const storage = (event: StorageEvent) => {
    if (event.key === ended && event.newValue === key) onEnd('/staff/sign-in')
  }
  const finish = (event: Event) => {
    channel?.postMessage(key)
    try { localStorage.setItem(ended, key) } catch { /* Storage can be disabled. */ }
    const next = (event as CustomEvent<string>).detail
    onEnd(next?.startsWith('/staff/sign-in?') ? next : '/staff/sign-in')
  }
  channel?.addEventListener('message', receive)
  window.addEventListener('storage', storage)
  window.addEventListener(ended, finish)
  return () => {
    channel?.close()
    window.removeEventListener('storage', storage)
    window.removeEventListener(ended, finish)
    activeKey = ''
  }
}

export function sessionEnded(key: string) {
  try { return localStorage.getItem(ended) === key } catch { return false }
}

export function endStaffSession(next = '/staff/sign-in') {
  window.dispatchEvent(new CustomEvent(ended, { detail: next }))
}

// Only for staff requests to this origin. A denied operation (403), a failed
// logout or a network interruption must not discard an authenticated draft.
export async function staffFetch(path: string, options?: RequestInit, next?: string) {
  const headers = new Headers(options?.headers)
  if (activeKey && path.startsWith('/staff/family/')) headers.set('X-School-Session', activeKey)
  const response = await fetch(path, { ...options, headers })
  if (response.status === 401 || (response.redirected && new URL(response.url).pathname === '/staff/sign-in') ||
      (path === '/api/school-staff/logout' && options?.method === 'POST' && response.ok)) {
    endStaffSession(next)
  }
  return response
}
// Keep byte-progress uploads bound to the same staff session as staffFetch.
export function openFamilyUpload() {
  const xhr = new XMLHttpRequest()
  xhr.open('POST', '/staff/family/upload')
  if (activeKey) xhr.setRequestHeader('X-School-Session', activeKey)
  xhr.addEventListener('load', () => {
    if (xhr.status === 401) endStaffSession()
  })
  return xhr
}
