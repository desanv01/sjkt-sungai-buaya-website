import type { Board, Snapshot } from '@/domain/family'
import { matchesSavedBoard } from './reconcile'

export type Mutation = 'review-photo' | 'submit' | 'publish' | 'restore' | 'restore-banners'
type Command = {action: Mutation | 'save'; restore?: number; photo?: string; companion?: string}
export type Attempt = {attempted: number; current?: number}

export async function readSnapshot(response: Response): Promise<Snapshot> {
  const data = await response.json()
  if (!response.ok || !Number.isSafeInteger(data?.revision) || !Array.isArray(data.board?.slides) ||
      !Array.isArray(data.board?.stories) || !Array.isArray(data.history) ||
      !['draft','published','review'].includes(data.status)) throw new Error(data?.error)
  return data
}

// Every retry is conditional on the head actually read. Never replay a
// publication, restore, submission or media decision after a conflict.
export async function writeDraft(
  fetchStaff: (path: string, init: RequestInit) => Promise<Response>,
  base: Snapshot, sending: Board, command: Command,
  record: (attempt: Attempt) => void,
) {
  const path = '/staff/family/change'
  const save = command.action === 'save'
  let attempted = base.revision
  for (;;) {
    record({attempted})
    const response = await fetchStaff(path, {
      method: 'POST', headers: {'Content-Type':'application/json'}, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({...command, revision: attempted, board: save ? sending : undefined}),
    })
    const stale = response.status === 409
    const head = await readSnapshot(stale
      ? await fetchStaff(path, {cache:'no-store', signal: AbortSignal.timeout(12000)})
      : response)
    record({attempted, current: head.revision})
    if (head.revision < attempted || (!stale && head.revision === attempted)) throw new Error('Invalid revision')
    if (!stale || (save && matchesSavedBoard(sending, head.board))) return {head, conflict:false}
    // A new draft revision with identical content can be retried once. Any
    // content, publication or review change requires an explicit comparison.
    if (save && attempted === base.revision && head.revision > attempted &&
        base.status === 'draft' && head.status === 'draft' && head.live === base.live &&
        matchesSavedBoard(base.board, head.board)) {
      attempted = head.revision
      continue
    }
    return {head, conflict:true}
  }
}

// A navigation flush shares an in-flight autosave. Do not report success
// until edits made while waiting have also been acknowledged.
export function createDraftQueue() {
  let active: Promise<boolean> | undefined
  let exclusive = false
  function save(pending: () => boolean, write: () => Promise<boolean>) {
    if (!active) {
      active = (async () => {
        while (pending()) if (!await write()) return false
        return true
      })().finally(() => { active = undefined })
    }
    return active
  }
  async function run(task: () => Promise<boolean>) {
    if (exclusive) return false
    exclusive = true
    try { return await task() }
    finally { exclusive = false }
  }
  return {save, run, locked: () => exclusive}
}
