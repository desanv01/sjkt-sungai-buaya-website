import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sessionEnded, staffFetch, trackStaffSession } from './session.ts'

function browser(t) {
  const values = new Map()
  const channels = []
  const globals = {
    window: new EventTarget(),
    localStorage: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) },
    BroadcastChannel: class extends EventTarget {
      constructor() { super(); channels.push(this) }
      postMessage(data) { this.last = data }
      close() { this.closed = true }
    },
    fetch: async () => new Response(),
  }
  t.after(() => cleanup())
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { value, writable: true, configurable: true })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original)
      else delete globalThis[key]
    })
  }
  const calls = []
  const cleanup = trackStaffSession('current', path => calls.push(path))
  return { calls, cleanup, values, channel: channels[0] }
}

test('logout broadcasts only the session marker and allows account switching', async t => {
  const { calls, channel, values } = browser(t)
  await staffFetch('/api/school-staff/logout', { method: 'POST' }, '/staff/sign-in?next=%2Fstaff')
  assert.deepEqual(calls, ['/staff/sign-in?next=%2Fstaff'])
  assert.equal(channel.last, 'current')
  assert.deepEqual([...values.values()], ['current'])
  assert.equal(sessionEnded('current'), true)
  assert.equal(sessionEnded('new-session'), false)
})

test('sibling logout clears the matching session only, without rebroadcasting', t => {
  const { calls, cleanup, channel } = browser(t)
  const send = data => channel.dispatchEvent(new MessageEvent('message', { data }))
  send('previous')
  assert.equal(calls.length, 0)
  send('current')
  assert.deepEqual(calls, ['/staff/sign-in'])
  assert.equal(channel.last, undefined)
  cleanup()
  assert.equal(channel.closed, true)
})

test('storage notifies a sibling even if broadcast is unavailable', t => {
  const { calls, cleanup } = browser(t)
  const notify = () => window.dispatchEvent(Object.assign(new Event('storage'), {
    key: 'school:staff-session-ended', newValue: 'current',
  }))
  notify()
  cleanup()
  notify()
  assert.deepEqual(calls, ['/staff/sign-in'])
})

test('save keeps its content type and session marker, 401 locks even when storage is blocked', async t => {
  const { calls, channel } = browser(t)
  localStorage.setItem = () => { throw new Error('blocked') }
  globalThis.fetch = async (_path, { headers }) => {
    assert.equal(headers.get('X-School-Session'), 'current')
    assert.equal(headers.get('Content-Type'), 'application/json')
    return new Response(null, {status: 401})
  }
  await staffFetch('/staff/family/change', {method: 'POST', headers: {'Content-Type': 'application/json'}})
  assert.deepEqual(calls, ['/staff/sign-in'])
  assert.equal(channel.last, 'current')
})

test('failed logout, denied edits and lost connections preserve unsaved work', async t => {
  const { calls, channel } = browser(t)
  globalThis.fetch = async () => new Response(null, {status: 503})
  await staffFetch('/api/school-staff/logout', { method: 'POST' })
  globalThis.fetch = async () => new Response(null, {status: 403})
  await staffFetch('/staff/family/change', { method: 'POST' })
  globalThis.fetch = async () => { throw new Error('offline') }
  await assert.rejects(staffFetch('/staff/family/change'), /offline/)
  assert.deepEqual(calls, [])
  assert.equal(channel.last, undefined)
  assert.equal(sessionEnded('current'), false)
})
