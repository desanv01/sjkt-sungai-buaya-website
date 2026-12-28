export type PreviewStatus = 'loading' | 'slow' | 'failed' | 'ready'

// The server marker can arrive well before React signals readiness. Neither a
// load event nor elapsed time alone tells us that hydration has failed.
export function observePreview(
  frame: HTMLIFrameElement,
  bind: (doc: Document | null) => boolean,
  notify: (state: PreviewStatus) => void,
) {
  const host = frame.ownerDocument.defaultView!
  let active = true
  let state: PreviewStatus = 'loading'
  const timer = host.setTimeout(() => check(true), 15000)
  function check(deadline = false) {
    if (!active) return
    const doc = frame.contentDocument
    const bound = bind(doc)
    if (bound) {
      host.clearTimeout(timer)
      if (state !== 'ready') notify(state = 'ready')
    } else if (!doc || (doc.URL !== 'about:blank' && doc.readyState === 'complete' &&
        !doc.querySelector('[data-preview-frame]'))) {
      host.clearTimeout(timer)
      if (state !== 'failed') notify(state = 'failed')
    } else if (deadline && state === 'loading') {
      notify(state = 'slow')
    }
  }
  function load() { check() }
  function message(event: MessageEvent) {
    if (event.origin === host.location.origin && event.source === frame.contentWindow &&
        event.data === 'school-preview-ready') check()
  }
  host.addEventListener('message', message)
  frame.addEventListener('load', load)
  // Recover a signal that arrived before the parent hydrated.
  check()
  return () => {
    active = false
    host.clearTimeout(timer)
    host.removeEventListener('message', message)
    frame.removeEventListener('load', load)
  }
}
