import assert from 'node:assert/strict'
import test from 'node:test'
import { archiveChoices, pendingSources, sharedPictures } from '../domain/family-archive.ts'
import { effectiveArchive } from '../lib/public/release-routing.ts'
import { originalBoard } from '../domain/family.ts'

const file = c => c.repeat(64) + '.webp'
const path = c => '/school-media/archive/' + file(c)
const variant = c => ({src:path(c), width:160, height:100})
const media = {[file('a')]:4200, [file('b')]:1120, [file('d')]:11000000}
const image = {src:path('a'), width:1200, height:900, variants:[variant('c'),variant('b')]}
const page = (pathname,title,items)=>({pathname,title,sections:[{items}]})

test('school library uses effective visitor pages, collapses duplicate photos and retains public captions',()=>{
  const gallery = {kind:'gallery',slides:[{image, caption:'பள்ளி நாள்'},{image, caption:'பள்ளி நாள்'}]}
  const pages = [
    page('/old','Withdrawn',[{kind:'inline',image,caption:'Private caption'}]),
    page('/news','News',[gallery]),
    page('/home','Home',[{kind:'background',image,alt:'School yard'}]),
    page('/replaced','Earlier page',[{kind:'inline',image}]),
  ]
  const routes=new Map([
    ['/old',{state:'withdrawn'}],
    ['/replaced',{state:'published',content:{archive:page('/replaced','Revised',[])}}],
  ])
  const results=archiveChoices(effectiveArchive(routes,pages),media)
  assert.equal(results.length,1)
  assert.equal(results[0].thumb,path('b'))
  assert.deepEqual(results[0].sources,[
    {path:'/news',page:'News',caption:'பள்ளி நாள்'},
    {path:'/home',page:'Home',caption:'School yard'},
  ])
})
test('school archive excludes private, oversized, malformed and missing derivatives',()=>{
  const slides=[null,...['/school-media/authored/1',path('d'),path('c'),path('a')+'?x=1','https://example.org/a.webp'].map(src=>({...image,src}))]
  assert.deepEqual(archiveChoices([page('/','Home',[{kind:'gallery',slides:slides.map(image=>({image}))}])],media),[])
})
test('unresolved consent blocks reuse on a banner, mobile banner, crest or poster after removal',()=>{
  const pending = {...originalBoard,stories:[{photos:[{src:'test',consent:'pending'}]}]}
  const prior=pendingSources(pending)
  const post = {photos:[]}
  for (const proposed of [
    {slides:[{src:'test'}]},
    {slides:[{src:'original',mobile:'test'}]},
    {settings:{crest:'test'}},
    {stories:[{...post,video:{poster:'test'}}]},
    {stories:[{...post,document:{poster:'test'}}]},
  ]) {
    const next = {...originalBoard,...proposed}
    const blocked=pendingSources(next,prior)
    assert.ok([...sharedPictures(next)].some(src=>blocked.has(src)))
  }
  const approved={...originalBoard,stories:[{photos:[{src:'test',consent:'approved'}]}]}
  assert.equal(pendingSources(approved,prior).size,0)
  assert.ok(pendingSources({...approved,stories:[...pending.stories,...approved.stories]}).has('test'))
})
