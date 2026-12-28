import test from 'node:test'
import assert from 'node:assert/strict'
import { localSessionWriter } from './local-session-writes.ts'

test('overlapping session updates read the last completed write in arrival order', async () => {
  const run = localSessionWriter()
  const gate = Promise.withResolvers()
  const events = []
  let stored = []
  const endpoints = ['login', 'login', 'refresh-token', 'logout', 'reset-password', 'first-register']
  const requests = endpoints.map((endpoint, i) => run(endpoint, async () => {
    const snapshot = [...stored]
    events.push(i)
    if (!i) await gate.promise
    stored = [...snapshot, i]
    return new Response(String(i))
  }))
  await Promise.resolve()
  assert.deepEqual(events, [0])
  gate.resolve()
  const results = await Promise.all(requests)
  assert.deepEqual(stored, [0, 1, 2, 3, 4, 5])
  assert.deepEqual(await Promise.all(results.map(r => r.text())), stored.map(String))
})

test('failed writes do not reject or stall the next operation', async () => {
  const run = localSessionWriter(2)
  const failure = run('login', async () => { throw Error('failed') })
  const next = run('login', async () => new Response(null, {status:401}))
  await assert.rejects(failure, /failed/)
  assert.equal((await next).status, 401)
  assert.equal((await run('logout', async () => new Response())).status, 200)
})

test('capacity bounds work without blocking unrelated staff requests', async () => {
  const run = localSessionWriter(2)
  const gate = Promise.withResolvers()
  const first = run('login', () => gate.promise)
  const second = run('refresh-token', async () => new Response())
  const full = await run('logout', async () => assert.fail('should not call handler'))
  assert.equal(full.status, 503)
  assert.equal(full.headers.get('retry-after'), '1')
  assert.equal(full.headers.get('cache-control'), 'private, no-store')
  const ordinary = await run('search', async () => new Response())
  assert.equal(ordinary.status, 200)
  gate.resolve(new Response())
  await Promise.all([first, second])
  assert.equal((await run('login', async () => new Response())).status, 200)
})
