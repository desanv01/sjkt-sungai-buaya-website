'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { menu } = require('./menu.cjs')
test('School menu does not run unlisted commands or unconfirmed actions', async () => {
  const answers = ['0 | invalid','3','','4','no','8','no','0']
  const lines = []
  await menu({}, {question:async () => {assert.ok(answers.length);return answers.shift()}}, v => lines.push(v))
  assert.equal(lines.filter(v=>v==='Cancelled.').length,3)
  assert.ok(lines.includes('Please choose one of the listed numbers.'))
  assert.equal(answers.length,0)
})
