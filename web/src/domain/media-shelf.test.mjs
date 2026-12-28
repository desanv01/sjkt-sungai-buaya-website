import assert from 'node:assert/strict'
import test from 'node:test'
import { archiveChoices } from './family-archive.ts'
import { archiveMatches, matchesArchive } from './archive-search.ts'
import { emptyLibrary, shelfView } from './media-shelf.ts'

const rows = ['first.webp','second.webp','report.pdf'].map((name,i) => ({
  src:'/'+name, name, created:'2026-11-02', uses:i === 0 ? ['Homepage'] : [],
}))
const ids = items => items.map(item => item.src)
const selected = ['/second.webp','/first.webp']

test('reopening resolves only authorized rows, preserves order and isolates new sessions',()=>{
  const session=emptyLibrary()
  Object.assign(session,{tab:'photos',term:'webp',src:'/second.webp'})
  session.checked.push(...selected)
  session.scroll.set('results',95)
  session.archive.query='school'
  const reopen=files=>shelfView(files,session.tab,session.term,session.src,session.checked)
  assert.equal(reopen(rows).selected.src,session.src)
  assert.deepEqual(ids(reopen(rows).batch.items),selected)
  assert.deepEqual(ids(reopen(rows.slice(0,1)).batch.items),['/first.webp'])
  assert.equal(reopen([]).selected,undefined)
  assert.deepEqual(ids(reopen(rows).batch.items),selected)
  const next=emptyLibrary()
  assert.deepEqual(next.checked,[])
  assert.equal(next.scroll.size,0)
  assert.equal(next.archive.query,'')
  assert.equal(next.tab,'recent')
})

test('single PDF and photo actions stay independent of checked items, preserving check order',()=>{
  for (const [tab,term] of [['recent',''],['pdf','report.pdf'],['free','REPORT']]) {
    const view = shelfView(rows,tab,term,'/report.pdf',selected)
    assert.equal(view.single.pdf,true)
    assert.deepEqual(ids(view.single.items),['/report.pdf'])
    assert.equal(view.batch.pdf,false)
    assert.deepEqual(ids(view.batch.items),selected)
  }
  const photo = shelfView(rows,'photos','','/first.webp',selected)
  assert.deepEqual(ids(photo.single.items),['/first.webp'])
  assert.equal(photo.single.pdf,false)
  assert.equal(photo.hidden,0)
})

test('an empty result and unrelated tabs preserve the batch without a stale single action',()=>{
  for (const tab of ['recent','free','archive','banners','photos','pdf']) {
    const view = shelfView(rows,tab,'no match','/report.pdf',selected)
    assert.equal(view.single,undefined)
    assert.equal(view.hidden,2)
    assert.deepEqual(ids(view.batch.items),selected)
  }
  const free = shelfView(rows,'free','','',selected)
  assert.deepEqual(ids(free.results),['/second.webp','/report.pdf'])
  assert.equal(free.hidden,1)
  assert.deepEqual(ids(shelfView(rows,'pdf','','',[]).batch.items),[])
  assert.deepEqual(ids(shelfView(rows,'photos','','',['/report.pdf']).batch.items),[])
})

test('deduplicated images keep both workshop sources, supplied translations and verified dates',()=>{
  const name = 'a'.repeat(64)+'.webp'
  const image = {src:'/school-media/archive/'+name,variants:[],width:300,height:200}
  const gallery = id => ({kind:'gallery',id,slides:[{image}]})
  const page = (pathname,title,items) => ({pathname,title,date:'2026-08-17',sections:[{items}]})
  const pages = [
    page('/','Home',[gallery('home'),{kind:'text',text:'BENGKEL MATRIKS OLEH'}]),
    page('/workshop','Bengkel Matriks',[gallery('other'),{kind:'text',text:'17 Ogos 2026'}]),
  ]
  const routes = new Map([['/workshop',{state:'published',content:{title:{ms:'Bengkel Matriks',ta:'சிறப்புப் பயிற்சி',en:'Special training'}}}]])
  const items = archiveChoices(pages,{[name]:123},routes)
  for (const term of [' matrix  workshop ','Matriks','மேட்ரிக்ஸ்','BENGKEL MATRIKS']) {
    const results = archiveMatches(items,term)
    assert.equal(results.length,1)
    assert.deepEqual(results[0].sources.map(s=>[s.path,s.date]),[['/',undefined],['/workshop','2026-08-17']])
  }
  for (const term of ['சிறப்புப் பயிற்சி','Special training','2026-08-17']) {
    assert.deepEqual(archiveMatches(items,term)[0].sources.map(s=>s.path),['/workshop'])
  }
  assert.deepEqual(archiveMatches(items,'unrelated'),[])
  assert.ok(matchesArchive('ஊக்கப் பயிலரங்கு','Bengkel Motivasi'))
  assert.ok(matchesArchive('SAFE workshop','Bengkel SAFE'))
})
