import { useEffect, useRef, useState } from 'react'
import { proposal } from './reconcile'
import type { Board, Snapshot } from '@/domain/family'

type Mutation = 'submit' | 'publish' | 'restore' | 'restore-banners'
type Failed = { error: string }

export function useDraft(initial: Snapshot) {
  const [snapshot, setSnapshot] = useState(initial)
  const [board, setBoard] = useState(initial.board)
  const [savedBoard, setSavedBoard] = useState(initial.board)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState('')
  const [conflict, setConflict] = useState<Snapshot>()
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [savedAt, setSavedAt] = useState('')
  const [undoable, setUndoable] = useState(false)
  const [redoable, setRedoable] = useState(false)
  const [composing, setComposing] = useState(false)

  // Keep the server revision separate from edits made during a request.
  const session = useRef({
    server: initial, current: initial.board, persisted: initial.board, stale: false,
    queue: Promise.resolve(true), past: [] as Board[], future: [] as Board[],
    group: '', at: 0,
  })

  function change(next: Board, group = '') {
    const s = session.current
    const now = Date.now()
    if (!group || s.group !== group || (!composing && now - s.at > 900)) {
      s.past.push(s.current)
      if (s.past.length > 60) s.past.shift()
    }
    s.group = group
    s.at = now
    s.future = []
    s.current = next
    setBoard(next)
    if (!s.stale) setFailure('')
    setUndoable(true)
    setRedoable(false)
  }

  function travel(redo = false) {
    const s = session.current
    const next = (redo ? s.future : s.past).pop()
    if (!next) return
    ;(redo ? s.past : s.future).push(s.current)
    s.current = next
    s.group = ''
    setBoard(next)
    setUndoable(!!s.past.length)
    setRedoable(!!s.future.length)
  }

  async function request(action: Mutation | 'save', restore?: number) {
    const s = session.current
    const sending = s.current
    const result = await fetch('/staff/family/change', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({action, revision: s.server.revision, restore, board: action === 'save' ? sending : undefined}),
    })
    if (result.status === 409) {
      s.stale = true
      const latest = await fetch('/staff/family/change', {cache: 'no-store'})
      if (latest.ok) setConflict(await latest.json())
      throw new Error('conflict')
    }
    const data: Snapshot | Failed = await result.json()
    if ('error' in data) throw new Error(data.error)
    if (!result.ok || !data.board) throw new Error()
    s.server = data
    setSnapshot(data)
    setSavedAt(new Date().toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'}))
    if (action === 'restore' || action === 'restore-banners') {
      change(data.board)
      s.persisted = data.board
    } else {
      s.persisted = sending
    }
    setSavedBoard(s.persisted)
    setFailure('')
  }

  function save() {
    const s = session.current
    s.queue = s.queue.then(async () => {
      if (s.stale) return false
      if (s.current === s.persisted) { setFailure(''); return true }
      setSaving(true)
      try {
        await request('save')
        return true
      } catch (error) {
        setFailure(s.stale ? 'conflict' : error instanceof Error && error.message || 'error')
        return false
      } finally { setSaving(false) }
    })
    return s.queue
  }

  function reapply(owner: boolean) {
    if (!conflict) return
    const s = session.current
    const next = proposal(s.persisted, s.current, conflict.board, owner)
    s.server = conflict
    s.stale = false
    s.current = s.persisted = conflict.board
    s.past = []
    setSnapshot(conflict)
    setSavedBoard(conflict.board)
    setConflict(undefined)
    change(next)
  }

  const changed = board !== savedBoard

  useEffect(() => {
    if (!changed || busy || composing || failure) return
    const timer = window.setTimeout(() => { void save() }, 850)
    return () => window.clearTimeout(timer)
    // save reads the current queue and draft through the session ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, changed, busy, composing, failure])

  useEffect(() => {
    if (!changed && !saving && !busy && !uploading) return
    function guard(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [changed, saving, busy, uploading])

  async function run(action?: Mutation, restore?: number) {
    setBusy(true)
    try {
      if (!await save()) return false
      if (action === 'publish' && session.current.server.status !== 'review') await request('submit')
      if (action) await request(action, restore)
      return true
    } catch (error) {
      setFailure(session.current.stale ? 'conflict' : error instanceof Error && error.message || 'error')
      return false
    } finally { setBusy(false) }
  }

  return {snapshot, board, reapply, change, travel, undoable, redoable, save, run, changed, saving, savedAt,
    uploading, setUploading, busy, failure, setFailure, conflict, setComposing}
}
