import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseSchoolLocalMinute, schoolLocalMinute } from './time.ts'

test('school schedule times round-trip through Kuala Lumpur without host timezone', () => {
  const midnight = '2033-12-03T00:00'
  const utc = '2033-12-02T16:00:00.000Z'
  assert.equal(parseSchoolLocalMinute(midnight), utc)
  assert.equal(schoolLocalMinute(new Date(utc)), midnight)
  assert.equal(parseSchoolLocalMinute('2033-02-29T17:00'), undefined)
  assert.equal(parseSchoolLocalMinute('2033-12-03T24:00'), undefined)
  assert.equal(parseSchoolLocalMinute('2033-12-03T00:00Z'), undefined)
})
