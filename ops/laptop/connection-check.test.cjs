'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { recheckConnection } = require('./connection-check.cjs')

test('one timeout is retried without closing the app', async () => {
  let attempts = 0
  await recheckConnection(() => {
    if (++attempts === 1) throw Error('timeout expired')
  }, delay => assert.equal(delay, 750), () => false)
  assert.equal(attempts, 2)
})
test('unavailable storage after a retry fails the check', async () => {
  let attempts = 0
  await assert.rejects(recheckConnection(() => {
    attempts++
    throw Object.assign(Error('timed out'), { code: 'ETIMEDOUT' })
  }, () => {}, () => false), /timed out/)
  assert.equal(attempts, 2)
})
test('privacy, privilege and integrity failures are never retried', async () => {
  for (const reason of ['storage privacy', 'database', 'migrations', 'archive', 'AccessDenied']) {
    const error = Error(reason)
    await assert.rejects(recheckConnection(() => { throw error }, () => assert.fail(), () => false), e => e === error)
  }
})
