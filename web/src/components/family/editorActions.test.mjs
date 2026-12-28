import assert from 'node:assert/strict'
import {test} from 'node:test'
import { schoolDefaults } from '../../domain/school-settings.ts'
import { correction, removalPlan, withoutStory } from './editorActions.ts'

const post={id:'p01'}
const board=()=>({stories:[post,{id:'p02'}],settings:structuredClone(schoolDefaults)})
test('Distinguish a new post, an internal one and a public withdrawal by stable ID',()=>{
  const draft={status:'draft',board:board(),publishedBoard:board()}
  assert.equal(removalPlan({status:'published',board:board()},post),'public')
  assert.equal(removalPlan({status:'draft',board:board()},post),'draft')
  assert.equal(removalPlan(draft,{id:'p03'}),'draft')
  assert.equal(removalPlan(draft,{...post,audience:'staff'}),'public')
  assert.equal(removalPlan({...draft,publishedBoard:{stories:[{...post,audience:'staff'}]}},post),'internal')
})
test('Removing a draft does not mutate its undo snapshot or allow teachers to edit shared rails',()=>{
  const before=board()
  for(const rail of Object.values(before.settings.rails))rail.members=['/khabar/p01','/khabar/p02']
  const next=withoutStory(before,'p01',true)
  assert.deepEqual(next.stories,[{id:'p02'}])
  assert.deepEqual(next.settings.rails.news.members,['/khabar/p02'])
  assert.deepEqual(next.settings.rails.gallery.members,['/khabar/p02'])
  assert.equal(before.settings.rails.gallery.members.length,2)
  assert.equal(before.stories.length,2)
  assert.equal(withoutStory(before,'p01',false).settings,before.settings)
})
test('Validation points back to the precise field and panel',()=>{
  const base=structuredClone(schoolDefaults)
  assert.equal(correction(base),undefined)
  for(const field of ['phone','email','map'])assert.deepEqual(correction({...base,[field]:'invalid'}),{tool:'contact',field})
  for(const field of Object.keys(base.social))assert.deepEqual(correction({...base,social:{...base.social,[field]:'https://example.org'}}),{tool:'contact',field})
  assert.deepEqual(correction({...base,from:'2027-02-01',through:'2027-01-01'}),{tool:'bulletin',field:'through'})
  assert.deepEqual(correction({...base,crest:'/sample'}),{tool:'identity',field:'crestAlt',malay:true})
  for(const tool of ['news','gallery']){
    const s=structuredClone(base)
    s.rails[tool].href='//unsafe'
    assert.deepEqual(correction(s),{tool,field:'href'})
    s.rails[tool].heading.ms=''
    assert.deepEqual(correction(s),{tool,field:'heading',malay:true})
  }
})
