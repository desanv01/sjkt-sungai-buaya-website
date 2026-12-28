import { useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { SessionDrafts } from '../staff/DraftGuard'
import { staffFetch } from '@/lib/staff/session'
import { canRefresh, matchesSavedBoard, proposal } from './reconcile'
import { createDraftQueue, readSnapshot, writeDraft, type Attempt, type Mutation } from './draftWrites'
import type { Board, Snapshot } from '@/domain/family'
import { retainPhotoHolds } from '@/domain/family-media'
import { pendingSources, restoreWithConsent } from '@/domain/family-archive'

type Failure = 'homeChanged' | '' | 'conflict' | 'error' | 'offline' | 'invalidLink' | 'assignedOnly' | 'missingFile' | 'required' | 'pendingConsent'

function failureLabel(error: unknown): Failure {
  if (error instanceof TypeError || error instanceof SyntaxError ||
      (error instanceof Error && error.name === 'TimeoutError')) return 'offline'
  if (error instanceof Error) {
    switch (error.message) {
      case 'Choose an available visitor page for the banner link.':
      case 'Use an HTTPS link or a school page path.': return 'invalidLink'
      case 'You can edit existing posts only.': return 'assignedOnly'
      case 'A file is unavailable. Choose another upload.': return 'missingFile'
      case 'Home sources changed. Review both drafts again.': return 'homeChanged'
      case 'Pending photo permission.': return 'pendingConsent'
      case 'Check the date.':
      case 'Check the text length.':
      case 'Too many items.': return 'required'
    }
  }
  return 'error'
}

// App Router history can unmount the editor without beforeunload. Preserve
// only the dirty board and its actual save base in this authenticated layout.
// Never put school content in history.state, localStorage or another login.
const draftKey='family:pending'
type Pending={current:Board; server:Snapshot; persisted:Board}

export function useDraft(initial: Snapshot, watch: boolean, onRefresh: (next: Snapshot) => void) {
  const cache=useContext(SessionDrafts)
  const [resumed]=useState(()=>cache?.get(draftKey) as Pending|undefined)
  // A navigation may have supplied an older cached server component. Use
  // the original revision for a conditional write, never a newly fetched
  // revision paired with the old content. A real divergence returns 409.
  const base=resumed?.server ?? initial
  const [snapshot, setSnapshot] = useState(base)
  const [board, setBoard] = useState(resumed?.current ?? base.board)
  const [savedBoard, setSavedBoard] = useState(resumed?.persisted ?? base.board)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<Failure>('')
  const [conflict, setConflict] = useState<Snapshot>()
  const [attempt, setAttempt] = useState<Attempt>()
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [savedAt, setSavedAt] = useState('')
  const [undoable, setUndoable] = useState(false)
  const [redoable, setRedoable] = useState(false)
  const [composing, setComposing] = useState(false)

  // Keep the server revision separate from edits made during a request.
  const session = useRef({
    server: base, current: board, persisted: savedBoard, stale: false,
    queue: createDraftQueue(), past: [] as Board[], future: [] as Board[],
    group: '', at: 0,
  })

  useLayoutEffect(()=>{
    if(!cache)return
    if(board!==savedBoard)cache.set(draftKey,{server:snapshot,current:board,persisted:savedBoard} satisfies Pending)
    else cache.delete(draftKey)
  },[board,savedBoard,snapshot,cache])

  function change(next: Board, group = '') {
    const s = session.current
    next=retainPhotoHolds(next,s.current)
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
    return next
  }

  function travel(redo = false) {
    const s = session.current
    const prior = (redo ? s.future : s.past).pop()
    if (!prior) return
    const held=pendingSources(s.current,s.server.pendingPhotos?.map(photo=>photo.src))
    const next=restoreWithConsent(prior,held)
    ;(redo ? s.past : s.future).push(s.current)
    s.current = next
    s.group = ''
    setBoard(next)
    setUndoable(!!s.past.length)
    setRedoable(!!s.future.length)
  }

  async function request(action: Mutation | 'save', restore?: number, photo?: string, companion?: string) {
    const s = session.current
    const sending = s.current
    const {head:data, conflict:stale} = await writeDraft(staffFetch, s.server, sending,
      {action, companion, restore, photo}, setAttempt)
    if (stale) {
      s.stale = true
      setConflict(data)
      throw new Error('conflict')
    }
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

  function flush() {
    const s = session.current
    if (s.stale) return Promise.resolve(false)
    if (s.current === s.persisted) setFailure('')
    return s.queue.save(() => s.current !== s.persisted, async () => {
      setSaving(true)
      try {
        await request('save')
        return true
      } catch (error) {
        setFailure(s.stale ? 'conflict' : failureLabel(error))
        return false
      } finally { setSaving(false) }
    })
  }

  function save() {
    return session.current.queue.locked() ? Promise.resolve(false) : flush()
  }

  function proposedBoard(owner: boolean) {
    if (conflict) return retainPhotoHolds(proposal(savedBoard, board, conflict.board, owner), conflict.board)
  }

  function resolve(next: Board) {
    const s = session.current
    if (!conflict || !s.stale || s.current !== board || s.queue.locked()) return
    s.server = conflict
    s.stale = false
    s.current = s.persisted = conflict.board
    s.past = []
    s.future = []
    s.group = ''
    setUndoable(false)
    setRedoable(false)
    setSnapshot(conflict)
    setBoard(conflict.board)
    setSavedBoard(conflict.board)
    setConflict(undefined)
    setFailure('')
    setSavedAt('')
    if (!matchesSavedBoard(next, conflict.board)) change(next)
    return s.current
  }

  const changed = board !== savedBoard
  const watching = watch && !changed && !busy && !saving && !uploading && !composing && !failure
  const acceptRefresh = useEffectEvent((next: Snapshot) => {
    const s = session.current
    if (!watching || s.queue.locked() || !canRefresh(s, next)) return
    // An undo from the previous revision could discard another editor's work.
    s.server = next
    s.current = s.persisted = next.board
    s.past = []
    s.future = []
    s.group = ''
    setSnapshot(next)
    setBoard(next.board)
    setSavedBoard(next.board)
    setUndoable(false)
    setRedoable(false)
    setSavedAt('')
    onRefresh(next)
  })

  useEffect(() => {
    if (!watching) return
    let pending: AbortController | undefined
    async function refresh() {
      if (document.hidden || pending) return
      const request = new AbortController()
      pending = request
      const timeout = window.setTimeout(() => request.abort(), 12000)
      try {
        const next = await readSnapshot(await staffFetch('/staff/family/change', {
          cache: 'no-store', signal: request.signal,
        }))
        if (!request.signal.aborted) acceptRefresh(next)
      } catch { /* Keep the last good snapshot and try again on the next check. */ }
      finally {
        window.clearTimeout(timeout)
        pending = undefined
      }
    }
    void refresh()
    const timer = window.setInterval(refresh, 5000)
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      pending?.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [watching])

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

  function run(action?: Mutation, restore?: number, photo?: string, companion?: string) {
    const s = session.current
    return s.queue.run(async () => {
      setBusy(true)
      try {
        if (!await flush() || s.current !== s.persisted) return false
        if (action === 'publish' && s.server.status !== 'review') await request('submit')
        if (action) await request(action, restore, photo, companion)
        return true
      } catch (error) {
        setFailure(s.stale ? 'conflict' : failureLabel(error))
        return false
      } finally { setBusy(false) }
    })
  }

  return {snapshot, board, proposedBoard, resolve, attempt, hasConflict: () => session.current.stale,
    change, travel, undoable, redoable, save, run, changed, saving, savedAt,
    uploading, setUploading, busy, failure, conflict, setComposing}
}
