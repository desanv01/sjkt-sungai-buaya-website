import test from 'node:test'
import assert from 'node:assert/strict'
import { companionStamp, homeStamp, homeVersions, homeView, reviewedHome } from './home-review.ts'

const heads = Object.freeze({record:21,page:37,livePage:33,board:44,liveBoard:43})
test('Home comparison picks the visitor outcome without silently including the other draft',()=>{
  assert.deepEqual(homeVersions(heads,'board'),{page:33,board:44})
  assert.deepEqual(homeVersions(heads,'page'),{page:37,board:43})
  assert.deepEqual(homeVersions(heads,'both'),{page:37,board:44})
  assert.deepEqual(homeVersions(heads,'live'),{page:33,board:43})
  for(const name of ['page','board','both','live']) assert.equal(homeView(name),name)
  for(const value of [false,undefined,'draft',['both'],'__proto__']) assert.equal(homeView(value),undefined)
})

test('Every saved or published head and the record identity invalidate a stale comparison',()=>{
  for(const key of Object.keys(heads)){
    assert.notEqual(homeStamp(heads),homeStamp({...heads,[key]:heads[key]+1}),key)
  }
  for(const source of ['board','page']){
    const token=companionStamp(heads,source)
    assert.ok(reviewedHome(heads,source,heads[source],token))
    assert.equal(reviewedHome(heads,source,heads[source],undefined),false)
    assert.equal(reviewedHome(heads,source,heads[source]-1,token),false)
    for(const key of source==='board'?['record','page','livePage']:['record','board','liveBoard']){
      assert.equal(reviewedHome({...heads,[key]:heads[key]+1},source,heads[source],token),false)
    }
  }
})
test('Submitting a saved board changes its own revision while preserving the page review',()=>{
  const token=companionStamp(heads,'board')
  const submitted={...heads,board:45}
  assert.equal(reviewedHome(submitted,'board',44,token),false)
  assert.equal(reviewedHome(submitted,'board',45,token),true)
  assert.equal(reviewedHome({...submitted,page:38},'board',45,token),false)
  const original={...heads,board:0,liveBoard:0,livePage:0}
  assert.deepEqual(homeVersions(original,'live'),{page:0,board:0})
  assert.equal(companionStamp(original,'page'),'21.0.0')
})
