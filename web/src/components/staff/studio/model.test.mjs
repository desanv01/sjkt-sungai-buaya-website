import assert from 'node:assert/strict'
import test from 'node:test'
import { applyArchiveDesign, archiveOutline, pageDesign, normalizeLinks, replaceLink, sectionDesign } from '../../../domain/page-design.ts'
import { historyDetail } from './history.ts'
import { fieldSelector, reference, studioDestination, resolvePoint, archiveField, textAt, writeArchive, invalidField, photoPosition, previewMetrics, restorePicture, validDestination, validPreviewWidth } from './model.ts'

const original = {sections:[
  {id:'cover',items:[{id:'background',kind:'background'}]},
  {id:'second',items:[{id:'album',kind:'gallery',slides:[{id:'a',caption:'Kelas kami'},{id:'b'}]}]},
]}
const alt={ms:'Murid-murid',ta:'மாணவர்கள்',en:'Pupils'}
const caption={ms:'Kelas kami',ta:'எங்கள் வகுப்பு',en:'Our class'}

for (const split of [true,false]) test('restore preserves six photo fields on save and reload, split caption '+split,()=>{
  const translations=split?{en:caption.en,ta:caption.ta}:caption
  const design=pageDesign({pictures:{a:{alt,caption:translations,media:17,hidden:true,crop:{x:12,y:87}},b:{hidden:true}}},original)
  const before=structuredClone(design)
  restorePicture(design,'a')
  restorePicture(design,'a')
  const reload=pageDesign(JSON.parse(JSON.stringify(design)),original)
  assert.deepEqual(reload.pictures.a,{alt,caption:translations})
  assert.deepEqual(reload.pictures.b,before.pictures.b)
  for(const lang of ['ms','ta','en']){
    const projection=applyArchiveDesign(structuredClone(original),reload,lang)
    const slide=projection.sections[1].items[0].slides[0]
    assert.equal(slide.alt,alt[lang])
    assert.equal(slide.caption,caption[lang])
  }
})

test('active position follows placement through slide and section reorder',()=>{
  const draft={design:{},outline:archiveOutline(original)}
  assert.deepEqual(photoPosition(draft,'a'),{section:2,gallery:1,index:1,count:2})
  draft.design={orders:{album:['b','a']},sectionOrder:['second','cover']}
  assert.deepEqual(photoPosition(draft,'a'),{section:1,gallery:1,index:2,count:2})
})

test('preview keeps layout width and fits the viewport unless inspecting at 100%',()=>{
  for(const [preset,width] of [['tablet',768],['phone',390],['half',320],['desktop',1280],['custom',2560]]){
    assert.deepEqual(previewMetrics(preset,390,2560,true),{width,scale:Math.min(1,390/width)})
    assert.equal(previewMetrics(preset,390,2560,false).scale,1)
  }
  for(const value of ['319','2561','320.1','','NaN'])assert.equal(validPreviewWidth(value),false)
  for(const value of ['320','2560'])assert.equal(validPreviewWidth(value),true)
})

test('button validation targets the exact invalid input and preserves text',()=>{
  const text={ms:'Maklumat'}
  for (const destination of ['bad url','/staff/records','//test.invalid','javascript:alert(1)','/a/../api']){
    assert.equal(validDestination(destination),false)
    const sections=[{text},{text,layout:'button',destination}]
    assert.equal(invalidField({sections}).index,1)
    assert.equal(invalidField({sections}).field,'destination')
    assert.equal(sections[1].text.ms,'Maklumat')
  }
  for(const destination of ['/aktiviti','https://example.org/'])assert.ok(validDestination(destination))
  assert.equal(invalidField({sections:[{text:{ms:''}}]}).field,'ms')
})

test('inline caption editing and picture inspector use the same translated values',()=>{
  const draft={archive:[{key:'caption:a',value:'Earlier'}],design:{pictures:{a:{caption:{ms:'Earlier override'},alt}}}}
  for(const lang of ['ms','ta','en'])writeArchive(draft,0,lang,caption[lang])
  restorePicture(draft.design,'a')
  const saved={...draft,design:pageDesign(JSON.parse(JSON.stringify(draft.design)),original)}
  for(const lang of ['ms','ta','en']){
    assert.equal(archiveField(saved,0,lang),caption[lang])
    assert.equal(textAt(saved,{type:'archive',index:0},lang),caption[lang])
    assert.equal(saved.design.pictures.a.alt[lang],alt[lang])
  }
  writeArchive(saved,0,'ta','')
  assert.equal(textAt(saved,{type:'archive',index:0},'ta'),'')
})

const link=(start,end,href)=>({kind:'link',start,end,href})
test('newer links replace only the chosen text in legacy and new saved sections',()=>{
  const first=link(0,14,'/aktiviti')
  const replacement=link(0,6,'/galeri')
  const bold={kind:'bold',start:2,end:9}
  const old=[first,bold]
  const expected=[link(6,14,'/aktiviti'),bold,replacement]
  assert.deepEqual(normalizeLinks([...old,replacement]),expected)
  const updated=replaceLink(old,0,6,'/galeri')
  assert.deepEqual(updated,expected)
  assert.deepEqual(old,[first,bold])
  const stored=sectionDesign(JSON.parse(JSON.stringify({marks:{ms:updated}})))
  assert.deepEqual(stored.marks.ms,expected)
  assert.deepEqual(normalizeLinks(stored.marks.ms),expected)
  const text='Serama sekolah'
  for(const mark of expected.filter(m=>m.kind==='link'))
    assert.equal(text.slice(mark.start,mark.end),mark.href==='/galeri'?'Serama':' sekolah')
})

test('a replacement spanning links splits both ends, and unlink preserves other marks',()=>{
  const italic={kind:'italic',start:0,end:20}
  const old=[link(0,6,'/a'),link(6,12,'/b'),link(12,20,'/c'),italic]
  const changed=replaceLink(old,2,17,'/d')
  const kept=[link(0,2,'/a'),link(17,20,'/c'),italic]
  assert.deepEqual(changed,[...kept,link(2,17,'/d')])
  assert.deepEqual(replaceLink(changed,2,17),kept)
  assert.deepEqual(replaceLink([link(0,20,'/a')],2,17),[link(0,2,'/a'),link(17,20,'/a')])
  assert.deepEqual(replaceLink(changed,0,20,'/new'),[italic,link(0,20,'/new')])
})

test('gallery handoff respects reorder and hidden slides, then supports authored sections',()=>{
  const draft={design:{orders:{album:['b','a']}},outline:archiveOutline(original),sections:[]}
  assert.deepEqual(resolvePoint(draft,'gallery'),{type:'photo',index:2})
  assert.deepEqual(resolvePoint(draft,'gallery:album'),{type:'photo',index:2})
  draft.design.pictures={b:{hidden:true}}
  assert.deepEqual(resolvePoint(draft,'gallery:album'),{type:'photo',index:1})
  assert.equal(resolvePoint(draft,'gallery:unknown'),undefined)
  const manual={design:{},outline:archiveOutline(),sections:[{key:'s',photos:[{id:4}]}]}
  assert.deepEqual(resolvePoint(manual,'gallery'),resolvePoint(manual,'section:s'))
})

test('history locates edits beyond the first section and excerpt',()=>{
  const text='A'.repeat(420)
  const before={sections:[{text:{ms:'First'}},{text:{ms:'Second',ta:text}}]}
  const after=structuredClone(before)
  after.sections[1].text.ta+='பள்ளி'
  const change=historyDetail(after,before)
  assert.equal(change.section,2)
  assert.equal(change.lang,'ta')
  assert.match(change.excerpt,/பள்ளி$/)
  assert.equal(historyDetail({sections:before.sections.slice(0,1)},before).change,'Bahagian dibuang.')
})

test('history labels a partial relink by destination and leaves the retained suffix alone',()=>{
  const version=ms=>({sections:[{text:{ms:'Serama sekolah'},design:{marks:{ms}}}]})
  const previous=[link(0,14,'/aktiviti')]
  const replacement=replaceLink(previous,0,6,'/galeri')
  assert.deepEqual(historyDetail(version(replacement),version(previous)),{
    section:1,lang:'ms',change:'Pautan',excerpt:'Serama → /galeri'
  })
  assert.deepEqual(historyDetail(version([]),version(previous)),{
    section:1,lang:'ms',change:'Buang pautan',excerpt:'Serama sekolah → /aktiviti'
  })
})

test('notice title and year target stable identity through reorder, duplication and removal',()=>{
  const first={key:'first',title:{ms:'Same'},year:2026,date:''}
  const second={...first,key:'second',date:'2026-09-14'}
  const draft={notices:[second,first]}
  for(const key of ['notice:first','notice-date:first']){
    const point=resolvePoint(draft,key)
    assert.equal(point.index,1)
    assert.equal(reference(draft,point),key)
    assert.equal(fieldSelector(draft,point,'en'),key==='notice:first'?'[data-field="ms"]':'[data-field="year"]')
    draft.notices.reverse()
    assert.equal(resolvePoint(draft,key).index,0)
    draft.notices.reverse()
  }
  assert.equal(fieldSelector(draft,resolvePoint(draft,'notice-date:second'),'ta'),'[data-field="date"]')
  draft.notices.pop()
  assert.equal(resolvePoint(draft,'notice:first'),undefined)
  assert.equal(resolvePoint(draft,'notice:0'),undefined)
  draft.notices.push({...second})
  assert.equal(resolvePoint(draft,'notice-date:second'),undefined)
})

test('a card opens a distinct headline, date or precise placement on the permitted source',()=>{
  const draft={outline:archiveOutline(original),design:{}}
  const source={tool:'source',path:'/news',placement:'b',lang:'ms'}
  const rows=[{id:5,path:'/news'}]
  for(const [field,expected,selector] of [
    ['title','title','[data-field="ms"]'],['date','date','[data-field="date"]'],['photo','photo:b','[data-picture-target]']
  ]){
    const url=new URL(studioDestination({...source,field},rows,'en','ta',true),'https://school.invalid')
    const ref=url.searchParams.get('field')
    assert.equal(ref,expected)
    assert.equal(url.searchParams.get('id'),'5')
    const point=resolvePoint(draft,ref)
    assert.equal(reference(draft,point),expected)
    assert.equal(fieldSelector(draft,point,'ms'),selector)
  }
  assert.equal(studioDestination({...source,field:'photo',placement:undefined},rows,'en','ms',true),undefined)
  assert.equal(studioDestination({...source,field:'date'},[],'en','ms',true),undefined)
  assert.equal(studioDestination({...source,field:'title'},[{...rows[0],archived:true}],'en','ms',true),undefined)
})

test('shared items route to the correct tool, locale, row and banner without carrying the old photo',()=>{
  const route=intent=>new URL(studioDestination(intent,[],'en','ms',true),'https://school.invalid')
  const name=route({tool:'identity',field:'name',lang:'ta'})
  assert.equal(name.pathname,'/staff/family')
  assert.deepEqual(Object.fromEntries(name.searchParams),{ui:'en',lang:'ta',tool:'identity',field:'name'})
  const story=route({tool:'story',key:'post-1',field:'photo',placement:'photo-3'})
  assert.equal(story.searchParams.get('item'),'post-1')
  assert.equal(story.searchParams.get('placement'),'photo-3')
  const banner=route({tool:'banner',field:'image',placement:'welcome'})
  assert.equal(banner.searchParams.get('tool'),'slide')
  assert.equal(banner.searchParams.get('item'),'welcome')
  const shortcut=route({tool:'navigation',field:'shortcut',path:'/a?b=1&c=2'})
  assert.equal(studioDestination({tool:'navigation',field:'menu',path:'calendar'},[],'en','ms',false),undefined)
  assert.equal(shortcut.pathname,'/staff/site-links')
  assert.equal(shortcut.searchParams.get('surface'),'shortcuts')
  assert.equal(shortcut.searchParams.get('link'),'/a?b=1&c=2')
  assert.equal(route({tool:'homeDetails',field:'seasonalBody',lang:'ta'}).searchParams.get('field'),'seasonalBody')
})
