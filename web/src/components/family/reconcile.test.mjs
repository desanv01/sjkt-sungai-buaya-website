import assert from 'node:assert/strict'
import test from 'node:test'
import { originalBoard } from '../../domain/family.ts'
import { canRefresh, matchesSavedBoard, proposal } from './reconcile.ts'
import { locales, translator } from './labels.ts'

const text = {ms: 'Berita', en: 'News', ta: 'செய்தி'}
const photos = ['one', 'two'].map(id => ({id, src: id + '.webp', alt: text}))
const story = {id: 'post', title: text, body: text, photos, category: 'news', date: '2026-09-14', until: '', pdf: ''}
const board = {...originalBoard, stories: [story]}
const server = {board, status: 'published', revision: 3, live: 3, history: []}
const session = {server, persisted: board, current: board, stale: false}
const submitted = {...server, status: 'review', revision: 5}

test('an owner can receive a newer submission but never an old or intermediate draft', () => {
  assert.ok(canRefresh(session, submitted))
  assert.equal(canRefresh(session, {...submitted, revision: 2}), false)
  assert.equal(canRefresh(session, {...submitted, revision: 3}), false)
  assert.equal(canRefresh(session, {...submitted, status: 'draft'}), false)
  assert.ok(canRefresh({...session, server: submitted}, {...submitted, status: 'draft', revision: 6}))
})

test('a late refresh cannot overwrite edits or a pending conflict', () => {
  assert.equal(canRefresh({...session, current: {...board, seconds: 9}}, submitted), false)
  assert.equal(canRefresh({...session, stale: true}, submitted), false)
})

test('lost acknowledgement matches reordered JSON keys and server-trimmed banner links', () => {
  const sent = {...board, slides: [{...board.slides[0], href: '  /galeri  '}]}
  const stored = JSON.parse(JSON.stringify(board, (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).reverse()) : value))
  stored.slides[0].href = '/galeri'
  assert.ok(matchesSavedBoard(sent, stored))
})

test('genuine text, placement, media and order conflicts still require a decision', () => {
  for (const changes of [
    {body: {...text, ta: text.ta + ' '}},
    {id: 'another'},
    {photos: [...photos].reverse()},
    {photos: [{...photos[0], src: 'another.webp'}, photos[1]]},
  ]) {
    assert.equal(matchesSavedBoard(board, {...board, stories: [{...story, ...changes}]}), false)
  }
  const mine = {...board, stories: [{...story, body: {...text, ms: 'Baru'}}]}
  const latest = {...board, seconds: 12, stories: [{...story, title: {...text, en: 'Edited'}}]}
  const merged = proposal(board, mine, latest, false)
  assert.equal(merged.stories.length, 1)
  assert.equal(merged.stories[0].body.ms, 'Baru')
  assert.equal(merged.stories[0].title.en, 'Edited')
  assert.equal(merged.seconds, 12)
})

test('save recovery and review announcements have distinct translations in all editor languages', () => {
  for (const key of ['newReview', 'offline', 'retry', 'conflict']) {
    const values = locales.map(lang => translator(lang)(key))
    assert.equal(new Set(values).size, 3)
    assert.ok(values.every(label => label.trim() && !label.includes('Failed to fetch')))
  }
})
