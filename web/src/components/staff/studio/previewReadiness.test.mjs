import assert from 'node:assert/strict'
import test from 'node:test'
import { observePreview } from './previewReadiness.ts'

function fixture({ hydrated = false, marker = true, url = 'https://school.test/frame' } = {}) {
  const origin = 'https://school.test'
  const host = new EventTarget()
  let deadline
  host.location = { origin }
  host.setTimeout = (callback, delay) => {
    assert.equal(delay, 15000)
    deadline = callback
    return 1
  }
  host.clearTimeout = () => { deadline = undefined }
  const frame = new EventTarget()
  frame.ownerDocument = {defaultView:host}
  frame.contentWindow = {}
  const doc = frame.contentDocument = {
    URL:url, readyState:'complete', hydrated,
    querySelector: selector => selector === '[data-preview-frame]' && marker,
  }
  const states = []
  const stop = observePreview(frame, document => !!document?.hydrated, state => states.push(state))
  const message = (source = frame.contentWindow, from = origin) => {
    host.dispatchEvent(Object.assign(new Event('message'), {source, origin:from, data:'school-preview-ready'}))
  }
  return {doc, frame, states, stop, message, deadline:() => deadline?.()}
}

test('a completed error page fails immediately and a timer cannot overwrite it', () => {
  const f = fixture({ marker:false })
  f.deadline()
  assert.deepEqual(f.states, ['failed'])
})

test('blank startup document and late hydration stay recoverable after 15 seconds', () => {
  const f = fixture({ url:'about:blank' })
  assert.deepEqual(f.states, [])
  f.doc.URL = 'https://school.test/frame'
  f.frame.dispatchEvent(new Event('load'))
  f.deadline()
  assert.deepEqual(f.states, ['slow'])
  f.doc.hydrated = true
  f.message({})
  f.message(f.frame.contentWindow, 'https://elsewhere.test')
  assert.deepEqual(f.states, ['slow'])
  f.message()
  f.frame.dispatchEvent(new Event('load'))
  assert.deepEqual(f.states, ['slow', 'ready'])
})

test('early hydration and a missed ready signal both unlock the editor', () => {
  const first = fixture({ hydrated:true })
  first.deadline()
  assert.deepEqual(first.states, ['ready'])
  const missed = fixture()
  missed.doc.hydrated = true
  missed.deadline()
  assert.deepEqual(missed.states, ['ready'])
})

test('retry ignores late messages, load and timeout from the unmounted frame', () => {
  const old = fixture()
  old.stop()
  old.doc.hydrated = true
  old.message()
  old.frame.dispatchEvent(new Event('load'))
  old.deadline()
  assert.deepEqual(old.states, [])
  const current = fixture()
  current.doc.hydrated = true
  current.frame.dispatchEvent(new Event('load'))
  assert.deepEqual(current.states, ['ready'])
})
