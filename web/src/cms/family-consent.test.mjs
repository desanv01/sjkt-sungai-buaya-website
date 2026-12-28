import assert from 'node:assert/strict'
import test from 'node:test'
import {filePrefix, originalBoard} from '../domain/family.ts'
import {blockedSharedPhoto, blockedUpload, mayReviewPhoto, pendingSources, restoreWithConsent} from '../domain/family-archive.ts'
import {validateBoard} from './family-input.ts'
import {mediaReady, requireNewConsent, retainPhotoHolds, visibleAttachments} from '../domain/family-media.ts'

const src=filePrefix+'ed9f1101-be49-499d-859c-115c6fd067e2.webp'
const item={src,name:'விழா.png'}
const photo=consent=>({src,consent})
const board=(...photos)=>({...originalBoard,stories:[{photos}]})
const held=board(photo('pending'))
const prior=pendingSources(held)

test('a duplicate or renamed upload is blocked before shared artwork changes, even after removal',()=>{
  for(const name of [item.name,'different-name.webp']) {
    const duplicate={src,name,pending:true}
    assert.equal(blockedUpload([duplicate],new Set(),false),duplicate)
    assert.equal(blockedUpload([duplicate],prior,true),undefined)
    assert.equal(blockedUpload([{src,name}],pendingSources(originalBoard,prior),false)?.name,name)
  }
  assert.equal(blockedUpload([{src:'other'}],prior,false),undefined)
  assert.ok(prior.has(src))
})

test('permission review is restricted to a pending asset without a live draft photo placement and to the owner',()=>{
  assert.equal(mayReviewPhoto(false,originalBoard,prior,src),false)
  assert.equal(mayReviewPhoto(true,held,prior,src),false)
  assert.equal(mayReviewPhoto(true,originalBoard,prior,'other'),false)
  assert.equal(mayReviewPhoto(true,originalBoard,prior,src),true)
  assert.equal(mayReviewPhoto(true,originalBoard,new Set(),src),false)
  assert.deepEqual(validateBoard({...originalBoard,approvedPhoto:src}),originalBoard)
})

test('an old approval or a legacy placement in a restored draft cannot clear a later hold',()=>{
  for(const old of [photo('approved'),{src}]) {
    const restored=restoreWithConsent(board(old,{src:'other',consent:'approved'}),prior)
    assert.equal(restored.stories[0].photos[0].consent,'pending')
    assert.equal(restored.stories[0].photos[1].consent,'approved')
    assert.notEqual(old.consent,'pending')
    assert.ok(pendingSources(restored,prior).has(src))
  }
})

test('removing a newer pending copy cannot revive an older approval on a surviving post or banner',()=>{
  const id=n=>'22222222-be49-499d-859c-'+String(n).padStart(12,'0')
  const alt={ms:'Biru',en:'Blue',ta:'நீலம்'}
  const a={id:id(1),src,alt,consent:'approved',confirmationId:id(4)}
  const b={id:id(2),src,alt,consent:'pending'}
  const post=(n,photos)=>({id:id(n),category:'news',date:'2026-09-14',until:'',title:alt,body:alt,pdf:'',photos})
  const proposed={...originalBoard,slides:[{...originalBoard.slides[0],src}],stories:[post(6,[a])]}
  for (const stories of [[post(6,[a,b])],[post(6,[a]),post(7,[b])]]) {
    const previous={...proposed,stories}
    const after=requireNewConsent(validateBoard(proposed),previous)
    assert.deepEqual(retainPhotoHolds(proposed,previous),after)
    assert.equal(after.stories[0].photos[0].consent,'pending')
    assert.equal(after.stories[0].photos[0].confirmationId,undefined)
    assert.equal(mediaReady(after.stories[0]),false)
    assert.throws(()=>validateBoard({...after,slides:originalBoard.slides},true),/consent/)
    assert.equal(blockedSharedPhoto(after,[item]),item)
    assert.equal(visibleAttachments(after.stories[0],'2026-09-14').photos.length,0)
    const renewed={...proposed,stories:[post(6,[{...a,confirmationId:id(5)}])]}
    for(const baseline of [previous,after]) {
      const checked=requireNewConsent(validateBoard(renewed),baseline)
      assert.deepEqual(validateBoard(checked,true),renewed)
      assert.equal(blockedSharedPhoto(checked,[item]),undefined)
      assert.equal(visibleAttachments(checked.stories[0],'2026-09-14').photos[0].confirmationId,undefined)
    }
    const approvedBoth={...proposed,stories:[post(6,[a,{...b,consent:'approved'}])]}
    assert.deepEqual(requireNewConsent(approvedBoth,previous),approvedBoth)
  }
})

test('review identifies the exact original filename in all shared locations on reload',()=>{
  for(const placement of [
    {slides:[{src}]},
    {slides:[{src:'original',mobile:src}]},
    {settings:{crest:src}},
    {stories:[{photos:[],document:{poster:src}}]},
    {stories:[{photos:[],video:{poster:src}}]},
  ]) {
    const next={...originalBoard,...placement}
    assert.equal(blockedSharedPhoto(next,[item]),item)
    assert.equal(blockedSharedPhoto(next,[]),undefined)
  }
  assert.equal(blockedSharedPhoto(originalBoard,[item]),undefined)
})
