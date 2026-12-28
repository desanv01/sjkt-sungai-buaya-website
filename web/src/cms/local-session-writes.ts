// Payload reads the full staff record before opening its login transaction.
// Protect that read and the subsequent replacement of the sessions array.
// This queue is intentionally process-local for the single-server pilot.
const writes = new Set(['login', 'logout', 'refresh-token', 'reset-password', 'first-register'])

export function localSessionWriter(capacity = 16) {
  let tail = Promise.resolve()
  let pending = 0

  return async function run(endpoint: string, handle: () => Promise<Response>) {
    if (!writes.has(endpoint)) return handle()
    // Bound active + queued requests without reading or caching credentials.
    if (pending >= capacity) {
      return new Response(null, {
        status: 503,
        headers: { 'Retry-After': '1', 'Cache-Control': 'private, no-store' },
      })
    }
    pending++
    const result = tail.then(handle)
    function release() { pending-- }
    // Let the caller receive the original response or exception. Either way,
    // the next request can proceed only once the previous handler has settled.
    tail = result.then(release, release)
    return result
  }
}
