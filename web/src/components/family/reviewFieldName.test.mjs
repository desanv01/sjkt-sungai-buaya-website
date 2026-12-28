import assert from 'node:assert/strict'
import test from 'node:test'
import { reviewFieldName } from './reviewFieldName.ts'

test('conflicts identify the greeting and its language in the editor language',()=>{
  const path='settings / message / ms'
  assert.equal(reviewFieldName(path,'en'),'Seasonal greeting · Malay')
  assert.equal(reviewFieldName(path,'ms'),'Ucapan bermusim · Bahasa Melayu')
  assert.equal(reviewFieldName(path,'ta'),'பண்டிகை வாழ்த்து · மலாய்')
})

test('the same label distinguishes card groups, banner motion and nested placements',()=>{
  assert.equal(reviewFieldName('settings / rails / gallery / motion','en'),'Achievements · Transition')
  assert.equal(reviewFieldName('motion','en'),'Banner · Transition')
  assert.equal(reviewFieldName('stories / 0 / photos / 3 / alt / ta','en'),'Post 1 · Photos 4 · Image description · Tamil')
  assert.equal(reviewFieldName('settings / social / Facebook','en'),'Facebook')
})
