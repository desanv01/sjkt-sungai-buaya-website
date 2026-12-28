import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createTeacherDraft} from './author-draft.ts'
import {duplicatePage,pageStructure} from './page-tree.ts'

const owner={id:1,role:'owner',collection:'school-staff',active:true}
const doc={id:2,kind:'page',pathname:'/utama-kelas',name:'Kelas',title:{ms:'Kelas'},sections:[{id:'id',text:{ms:'Satu'},photos:[13]}]}
const items=[doc,{id:4,kind:'page',pathname:'/sejarah',parent:2},{id:6,kind:'page',pathname:'/lain'}]
function request(){
  const req={user:owner,context:{},transactionID:'test',
    payload:{
      db:{sessions:{test:{db:{execute:async()=>{}}}}},
      find:async()=>({docs:items}),findByID:async()=>doc,findVersions:async()=>({docs:[{id:7,version:doc}]}),
      create:async args=>{assert.equal(args.overrideAccess,false);assert.equal(args.draft,true);return args.data},
    }}
  return req
}
test('moves reject descendants, self links, missing parents and teachers',async()=>{
  for(const destination of [2,4,999])await assert.rejects(pageStructure(request(),doc,{},destination))
  const design={}
  assert.deepEqual(await pageStructure(request(),doc,design,6),{parent:6})
  assert.equal(design.parentPath,'/lain')
  const req=request()
  req.user={...owner,role:'contributor',assignedRecords:[2,6]}
  await assert.rejects(pageStructure(req,doc,{},6),{status:403})
  await assert.rejects(pageStructure(req,doc,{hideFromNavigation:true},undefined),{status:403})
  await assert.rejects(pageStructure(request(),{...doc,kind:'home'},{archived:true},undefined),{status:403})
})
test('child creation and copies stay private and never inherit another record’s private media',async()=>{
  const req=request()
  const child=await createTeacherDraft(req,{kind:'page',parent:2,title:{ms:'Kelas anak'},date:'2026-01-31',body:{ms:'Latihan'}})
  assert.equal(child.parent,2)
  assert.equal(child.pageDesign.parentPath,doc.pathname)
  assert.match(child.pathname,/^\/utama-kelas\//)
  assert.equal(child._status,'draft')
  const copy=await duplicatePage(req,2,7)
  assert.equal(copy._status,'draft')
  assert.equal(copy.pageDesign.hideFromNavigation,true)
  assert.equal(copy.sections[0].text.ms,'Satu')
  assert.deepEqual(copy.sections[0].photos,[])
  assert.deepEqual(req.context,{})
  await assert.rejects(duplicatePage(req,2,6),{status:409})
})
