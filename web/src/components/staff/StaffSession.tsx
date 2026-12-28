'use client'

import { usePathname } from 'next/navigation'
import { useLayoutEffect, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { endStaffSession, sessionEnded, trackStaffSession } from '@/lib/staff/session'
import { SessionDrafts } from './DraftGuard'

import './session.css'

import { RecordsReturn } from './RecordsReturn'

export function StaffSession({ sessionKey, children }: { sessionKey: string; children: ReactNode }) {
  const [path,remember]=useState('/staff/records')
  const [drafts]=useState(()=>new Map<string,unknown>())
  const pathname = usePathname()
  const publicForm = pathname === '/staff/sign-in' || pathname === '/staff/recovery'
  const [locked, setLocked] = useState(false)

  useLayoutEffect(() => {
    if (publicForm) return
    let stopped = false
    let pending: AbortController | undefined
    let deadline: number | undefined
    let retry: number | undefined
    const root = document.documentElement

    function cover() {
      // Synchronous so even a suspended or back-forward cached page is masked
      // before the browser can paint its previous snapshot on resume.
      root.setAttribute('data-staff-check', '')
      pending?.abort()
    }

    function leave(next: string) {
      if (stopped) return
      stopped = true
      cover()
      // Unmount private frames, draft state, timers and navigation prompts.
      // Normal navigation while signed in still protects unsaved edits.
      drafts.clear()
      flushSync(() => setLocked(true))
      window.location.replace(next)
    }

    async function verify() {
      if (stopped) return
      if (sessionEnded(sessionKey)) return leave('/staff/sign-in')
      if (document.hidden) return
      pending?.abort()
      const request = pending = new AbortController()
      const timer = window.setTimeout(() => request.abort(), 8000)
      window.clearTimeout(retry)
      try {
        const response = await fetch('/staff/session', { cache: 'no-store', signal: request.signal })
        if (pending !== request || stopped || document.hidden) return
        if (response.status === 401 || response.status === 403) return endStaffSession()
        if (!response.ok) throw new Error()
        const current = await response.json()
        if (pending !== request || stopped || request.signal.aborted || document.hidden) return
        if (!current?.key) throw new Error()
        if (current.key !== sessionKey) return endStaffSession()
        window.clearTimeout(deadline)
        if (current.expiresAt) {
          deadline = window.setTimeout(() => {
            cover()
            void verify()
          }, Math.max(500, current.expiresAt - Date.now()))
        }
        root.removeAttribute('data-staff-check')
      } catch {
        // A transient failure must not erase an edit. Keep a resumed or
        // expired document covered until the same session is verified.
        if (pending === request && !stopped && !document.hidden) {
          retry = window.setTimeout(verify, 5000)
        }
      } finally {
        window.clearTimeout(timer)
      }
    }

    function visibility() {
      if (document.hidden) cover()
      else void verify()
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) void verify()
    }

    // A parked copy still needs protection after its editor unmounts.
    function protectParkedDrafts(event: BeforeUnloadEvent) {
      if (!drafts.size || stopped) return
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', protectParkedDrafts)
    const untrack = trackStaffSession(sessionKey, leave)
    const poll = window.setInterval(verify, 30000)
    window.addEventListener('focus', verify)
    window.addEventListener('online', verify)
    window.addEventListener('pagehide', cover)
    window.addEventListener('pageshow', restore)
    document.addEventListener('visibilitychange', visibility)
    document.addEventListener('freeze', cover)
    document.addEventListener('resume', verify)
    if (document.hidden || sessionEnded(sessionKey)) cover()
    queueMicrotask(verify)
    return () => {
      stopped = true
      untrack()
      window.removeEventListener('beforeunload', protectParkedDrafts)
      pending?.abort()
      window.clearTimeout(deadline)
      window.clearTimeout(retry)
      window.clearInterval(poll)
      window.removeEventListener('focus', verify)
      window.removeEventListener('online', verify)
      window.removeEventListener('pagehide', cover)
      window.removeEventListener('pageshow', restore)
      document.removeEventListener('visibilitychange', visibility)
      document.removeEventListener('freeze', cover)
      document.removeEventListener('resume', verify)
      root.removeAttribute('data-staff-check')
    }
  }, [sessionKey, publicForm, drafts])

  return <>
    <p className="staff-session-check" role="status">
      {pathname==='/staff/site-links' && <><strong>Menu dan perkhidmatan · <span lang="en">Menus and services</span> · <span lang="ta">பட்டிகளும் சேவைகளும்</span></strong><br/></>}
      Menyemak sesi… <span lang="en">Checking session…</span> <span lang="ta">அமர்வு சரிபார்க்கப்படுகிறது…</span>
    </p>
    {!locked && <SessionDrafts.Provider value={drafts}>
      <RecordsReturn.Provider value={{path,remember}}>{children}</RecordsReturn.Provider>
    </SessionDrafts.Provider>}
  </>
}
