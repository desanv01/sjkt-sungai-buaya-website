import assert from 'node:assert/strict'
import test from 'node:test'
import { changeStoryType, originalBoard, storyLabel, storyType } from './family.ts'
import { bannerEligibility, schoolDay, visibleEdition } from './school-settings.ts'

test('draft banner eligibility covers desktop and phone permission holds and inclusive dates', () => {
  const banner={...originalBoard.slides[0],src:'main',mobile:'phone',starts:'2033-05-05',expires:'2033-05-06'}
  assert.equal(bannerEligibility(banner,'2033-05-04'),'scheduled')
  assert.equal(bannerEligibility(banner,'2033-05-07'),'ended')
  for (const day of ['2033-05-05','2033-05-06']) {
    assert.equal(bannerEligibility(banner,day),'active')
    for (const file of ['main','phone']) assert.equal(bannerEligibility(banner,day,new Set([file])),'pending')
    assert.equal(bannerEligibility({...banner,src:''},day),'missing')
  }
})

test('changing a post type preserves translated text and exposes the right visitor label', () => {
  const item={category:'news',title:{en:'Test',ms:'Ujian',ta:'சோதனை'},photos:[{id:'photo'}]}
  const result=changeStoryType(item,'report')
  assert.equal(storyLabel(result,'en'),'Achievement')
  assert.equal(storyLabel(result,'ta'),'சாதனை')
  assert.equal(storyType(changeStoryType(result,'activity')),'activity')
  assert.deepEqual(changeStoryType(result,'news'),item)
  assert.equal(item.section,undefined)
})
test('visitor date preview observes both inclusive Malaysian boundaries and never exposes staff items', () => {
  const story={id:'practice',starts:'2033-05-05',expires:'2033-05-06'}
  const board={...originalBoard,stories:[story,{...story,id:'staff',audience:'staff'}]}
  const count=instant=>visibleEdition(board,schoolDay(new Date(instant)),s=>s).stories.map(s=>s.id)
  assert.deepEqual(count('2033-05-04T15:59:59Z'),[])
  assert.deepEqual(count('2033-05-04T16:00:00Z'),['practice'])
  assert.deepEqual(count('2033-05-06T15:59:59Z'),['practice'])
  assert.deepEqual(count('2033-05-06T16:00:00Z'),[])
  assert.equal(board.stories.length,2)
})
