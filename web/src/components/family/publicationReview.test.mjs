import assert from 'node:assert/strict'
import test from 'node:test'
import { validateBoard } from '../../cms/family-input.ts'
import { originalBoard, filePrefix } from '../../domain/family.ts'
import { schoolDefaults } from '../../domain/school-settings.ts'
import { changedPlacements, draftName, photoCount, publicationReview } from './publicationReview.ts'

const key=n=>'95239bad-3009-40ce-b094-'+String(n).padStart(12,'0')
const src=n=>filePrefix+key(n)+'.webp'
const blank={ms:' ',en:'',ta:''}
const text={...blank,ms:'Hari sukan'}
const post={id:key(1),category:'news',date:'2026-09-14',until:'',title:text,body:text,pdf:'',photos:[]}
const board=(...stories)=>({...originalBoard,stories})
const photo={id:key(2),src:src(3),alt:blank,consent:'pending'}
const issues=(draft,prior=[])=>publicationReview(draft,'en','ta',prior).flatMap(g=>g.issues.map(i=>i.field))
const attachment={audience:'staff',starts:'2026-01-02',expires:'2026-01-01',title:blank,poster:''}

test('Two incomplete photo posts have distinct localized names, photo previews and stable field targets',()=>{
  const first={...post,title:blank,body:blank,photos:[photo]}
  const other={...first,id:key(4),photos:[{...photo,id:key(5),src:src(6)}]}
  for (const [ui,noun] of [['en','Untitled post'],['ms','Siaran tanpa tajuk'],['ta','தலைப்பில்லாத பதிவு']]) {
    const draft=board(first,other)
    const groups=publicationReview(draft,ui,'ta')
    assert.deepEqual(groups.map(g=>g.name),[noun+' 1',noun+' 2'])
    assert.deepEqual(groups.map(g=>g.image),[src(3),src(6)])
    for(const [index,item] of [first,other].entries()) {
      const row=groups[index]
      assert.deepEqual(row.selection,{kind:'story',id:item.id})
      assert.deepEqual(row.issues.map(i=>i.field),['title','body','consent-'+item.photos[0].id,'alt-'+item.photos[0].id])
      assert.deepEqual(row.issues.map(i=>i.lang),['ms','ms',undefined,'ms'])
      assert.ok(row.issues.every(i=>!i.lang||i.message.includes('Bahasa Melayu')))
    }
    assert.throws(()=>validateBoard(draft,true))
    assert.equal(publicationReview(board(other,first),ui,'ta')[0].selection.id,other.id)
  }
  assert.equal(photoCount(1,'en'),'1 photo')
  assert.equal(photoCount(2,'en'),'2 photos')
  assert.equal(draftName({...first,title:{...blank,ta:'விழா'}},0,'ta','en'),'விழா')
})

test('Review matches the publication rules for missing fields, dates, optional translations and decorative images',()=>{
  const valid=board({...post,photos:[{...photo,decorative:true,consent:'approved'}]})
  assert.deepEqual(issues(valid),[])
  validateBoard(valid,true)
  for (const [patch,expected] of [
    [{title:blank,body:blank,date:'',category:'gallery'},['title','body','date','photos']],
    [{until:'2026-01-01',starts:'2026-02-01',expires:'2026-01-31'},['until','expires']],
    [{date:'2026-02-29'},['date']],
    [{document:attachment,pdf:filePrefix+key(7)+'.pdf'},['document-title','document-expires']],
    [{video:{...attachment,href:'',approved:false,captions:blank,transcript:blank}},
      ['video-href','video-title','video-expires','video-poster','video-captions','video-transcript']],
    [{video:{...attachment,expires:'',title:text,href:'https://youtu.be/PILOTtest01',approved:false,captions:text,transcript:text,poster:src(8)}},['video-approved']],
  ]) {
    const draft=board({...post,...patch})
    assert.deepEqual(issues(draft),expected)
    assert.throws(()=>validateBoard(draft,true))
  }
})

test('Banner artwork, description, schedule, permissions and unsafe links target different controls',()=>{
  const slide=originalBoard.slides[0]
  const draft={...originalBoard,slides:[{...slide,alt:blank,src:'',href:'http://example.org',starts:'2026-03-11',expires:'2026-03-10'}]}
  assert.deepEqual(issues(draft),['src','alt','href','expires'])
  for (const href of ['//example.org','/staff','/admin/secret','/khabar/'+key(7)]) {
    assert.deepEqual(issues({...originalBoard,slides:[{...slide,href}]}),['href'])
  }
  const replacement={...originalBoard,slides:[{...slide,src:src(1),mobile:src(2)}]}
  const pending=[1,2].map(n=>({src:src(n),name:'Photo '+n}))
  assert.deepEqual(issues(replacement,pending),['permission-'+src(1),'permission-'+src(2)])
})

test('Report all settings problems in one review, including multiple networks or rails',()=>{
  const settings=structuredClone(schoolDefaults)
  assert.deepEqual(issues({...originalBoard,settings}),[])
  Object.assign(settings,{phone:'12',email:'bad',map:'http://example.org',crest:src(1)})
  settings.social.Facebook=settings.social.Instagram='https://example.org'
  settings.rails.news.href='//example.org'
  settings.rails.gallery.heading.ms=''
  assert.deepEqual(issues({...originalBoard,settings}),['email','phone','map','Facebook','Instagram','crestAlt','heading','href'])
})

test('Changes compare stable post IDs, avoid raw array labels and preserve singular counts',()=>{
  const extra={...post,id:key(2),title:blank,photos:[photo]}
  const changes=changedPlacements(board(post),board(extra,post),'ms','en')
  assert.equal(changes.length,1)
  assert.equal(changes[0].after,'Untitled post 1 · 1 photo')
  assert.doesNotMatch(changes[0].label,/· 0/)
  assert.equal(changedPlacements(board(extra,post),board(post),'ms','en')[0].before,changes[0].after)
})
