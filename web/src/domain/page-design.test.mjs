import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFile} from 'node:fs/promises'
import {archiveOutline,applyArchiveDesign,pageDesign,sectionDesign} from './page-design.ts'
import {pageTree,moveTo,reference,resolvePoint} from '../components/staff/studio/model.ts'

const source=process.env.STUDIO_FIXTURE
test('all private archive placements and stable references survive round trips', {skip:!source},async()=>{
  const {pages}=JSON.parse(await readFile(source,'utf8'))
  assert.equal(pages.length,21)
  let slideCount=0,galleryCount=0,photoCount=0
  for(const page of pages){
    const outline=archiveOutline(page)
    const draft={outline,design:{}}
    const keys=outline.photos.map(p=>p.key)
    assert.equal(new Set(keys).size,keys.length)
    for(const [index,photo] of outline.photos.entries()){
      photoCount++
      const ref=reference(draft,{type:'photo',index})
      assert.deepEqual(resolvePoint(draft,ref),{type:'photo',index})
      assert.equal(ref,'photo:'+photo.key)
    }
    for(const [key,ids] of Object.entries(outline.groups)){
      slideCount+=ids.length;galleryCount++
      const first=ids[0],last=ids.at(-1)
      const design=pageDesign({orders:{[key]:moveTo(ids,ids.length-1,0)},pictures:{
        [first]:{caption:{ta:'வணக்கம்',en:'First photo'},alt:{ms:'Pertama'}},
        [last]:{alt:{ms:'Terakhir'},media:14,crop:{x:10,y:70}},
      }},page)
      const projection=applyArchiveDesign(structuredClone(page),design,'ta',new Map([[14,{src:'/school-media/authored/14',width:480,height:640,alt:'Test'}]]))
      const slides=projection.sections.flatMap(s=>s.items).find(i=>i.id===key).slides
      assert.equal(slides[0].id,last)
      assert.equal(slides[0].alt,'Terakhir')
      assert.equal(slides[0].image.src,'/school-media/authored/14')
      assert.equal(slides[1].id,first)
      assert.equal(slides[1].caption,'வணக்கம்')
      assert.deepEqual(slides.map(s=>s.position),ids.map((_,i)=>i+1))
      assert.equal(page.sections.flatMap(s=>s.items).find(i=>i.id===key).slides[0].id,first)
      assert.throws(()=>pageDesign({orders:{[key]:[first,...ids.slice(0,-1)]}},page))
    }
  }
  assert.equal(slideCount,657)
  assert.equal(galleryCount,25)
  console.log({photoCount,slideCount,galleryCount})
})
test('reject foreign placements, executable links and unexpected media source URLs',()=>{
  assert.throws(()=>pageDesign({pictures:{fake:{media:1}}}))
  for(const href of ['javascript:alert(1)','//evil.invalid','/staff','/api/file','http://invalid.test']){
    assert.throws(()=>sectionDesign({marks:{ms:[{kind:'link',start:0,end:1,href}]}}))
  }
  assert.equal(sectionDesign({marks:{en:[{start:0,end:5,kind:'link',href:'https://example.test/'}]}}).marks.en[0].href,'https://example.test/')
})
test('tree nests by relationship, handles restricted ancestors and never loops',()=>{
  const rows=[{id:1,path:'/',name:'Home'},{id:2,parent:1,path:'/b',name:'Parent'},{id:3,parent:2,path:'/a',name:'Child'}]
  assert.deepEqual(pageTree(rows).map(r=>r.depth),[0,1,2])
  assert.deepEqual(pageTree(rows,'child').map(r=>r.depth),[2])
  assert.equal(pageTree(rows.slice(2))[0].depth,0)
  rows[0].parent=3
  assert.equal(pageTree(rows).length,3)
  const draft={sections:[{key:'a',id:'saved-a'},{key:'b',id:'saved-b'}]}
  const ref=reference(draft,{type:'section',index:1})
  draft.sections.reverse()
  assert.equal(resolvePoint(draft,ref).index,0)
})
