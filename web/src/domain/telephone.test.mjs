import assert from 'node:assert/strict'
import {test} from 'node:test'
import {checkSchool, schoolDefaults, schoolNumber} from './school-settings.ts'
test('phone is optional but punctuation, malformed and empty dial targets are refused', () => {
  for (const phone of ['------', ' () - +', '()()()', '++6019999999','12345-6', '000000000', '6012345678901234', '123-ABC123']) {
    assert.equal(checkSchool({...schoolDefaults,phone}),'phone')
    assert.equal(schoolNumber(phone),'')
  }
  assert.equal(checkSchool({...schoolDefaults,phone:''}),'')
  assert.equal(schoolNumber('03-1234 5678'),'0312345678')
  assert.equal(schoolNumber('+60 (3) 1234 5678'),'+60312345678')
})
