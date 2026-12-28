import assert from 'node:assert/strict'
import test from 'node:test'
import { albumCards } from './edition-listings.ts'

const archive = (id, paths, date) => ({
  key: id, title: 'Matrix ' + id, page: '/' + id, date,
  gallery: { id, slides: paths.map(src => ({ image: src ? {src, variants:[]} : null })) },
})
test('photo totals and shared groups respect search, dates and source order', () => {
  const albums = [archive('start',['/a','/b'],'2026-01-04'), archive('report',['/b','/a'],'2025-11-23'), archive('selection',['/a','/c'])]
  const result = albumCards(albums, [], '', 'matrix')
  assert.equal(result.photoCount,6)
  assert.equal(result.uniqueCount,3)
  assert.deepEqual([...result.related],[['start',2],['report',2]])
  assert.equal(result.list[1].cover.src,'/b')
  assert.equal(albumCards(albums,[], '2026', '').related.size,0)
  assert.equal(albumCards(albums,[], '', 'report').uniqueCount,2)
  assert.equal(albumCards(albums,[], '', 'absent').uniqueCount,0)
})
test('a partial or unavailable gallery never appears as a complete duplicate', () => {
  const story = {category:'gallery',id:'x',title:{ms:'New'},date:'2027-01-01',photos:[{src:'/a'},{src:'/b'}]}
  const result = albumCards([archive('damaged',['/a','/b',null]),archive('all',['/b','/a'])],[story], '', '')
  assert.equal(result.photoCount,7)
  assert.equal(result.uniqueCount,2)
  assert.equal(result.related.has('damaged'),false)
  assert.equal(result.related.get('edition-x'),2)
})
