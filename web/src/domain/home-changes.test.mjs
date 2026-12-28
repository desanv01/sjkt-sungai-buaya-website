import { test } from 'node:test'
import assert from 'node:assert/strict'
import { homeChanges } from './home-changes.ts'
import { originalBoard as live } from './family.ts'
import { schoolDefaults } from './school-settings.ts'
import { railOrder, groupHomeStories, rotationItems } from './home-rotation.ts'

const oldNotice={title:{ms:'School'},year:2026,id:'1'}
const notice={title:{ms:'Pengumuman baharu'},date:'2026-12-26',year:2026,id:'1'}
const page={notices:[oldNotice]}
test('staff comparison attributes an extra notice to the page and names its language without misidentifying renumbered rows',()=>{
  const changes=homeChanges('en',live,live,{notices:[notice,{...oldNotice,id:'2'}]},page)
  assert.deepEqual(changes,[{source:'page',status:'added',area:'notice',title:'Pengumuman baharu',lang:'ms'}])
  assert.deepEqual(homeChanges('ta',live,live,page,page),[])
})
test('independent banner and page changes keep their sources without revealing bodies or attachment URLs',()=>{
  const draft={...live,seconds:9,slides:[...live.slides,{id:'sample',alt:{ms:'Sample'},src:'/private-test'}]}
  const changes=homeChanges('ms',draft,live,{notices:[]},page)
  assert.deepEqual(changes.map(x=>[x.source,x.area,x.status]),[['board','banner','added'],['board','rotation','changed'],['page','notice','removed']])
  assert.ok(!JSON.stringify(changes).includes('/private-test'))
})
test('rotation counts apply visibility, dates, membership, duplicates and limits',()=>{
  const paths={news:['/a','/b'],gallery:[]}
  const stories=[{category:'news',id:'live'},{category:'news',id:'preview',audience:'staff'},{category:'news',id:'event',starts:'2026-12-30'},{category:'news',section:'activity',id:'report'}]
  const board={...live,stories}
  assert.deepEqual(rotationItems(board,'news','2026-12-28',paths),['/khabar/live','/a','/b'])
  assert.deepEqual(rotationItems(board,'gallery','2026-12-28',paths),['/khabar/report'])
  const rail=schoolDefaults.rails.news
  assert.deepEqual(railOrder({...rail,members:['/missing','/a','/a','/b'],limit:1},[],paths.news),['/a'])
  assert.deepEqual(railOrder({...rail,curated:true},[],paths.news),[])
  assert.deepEqual(groupHomeStories([{href:'/panitia'},{href:'/a'}]),{news:[{href:'/panitia'}],gallery:[{href:'/a'}]})
})
