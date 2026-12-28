import assert from 'node:assert/strict'
import test from 'node:test'
import { familyRoute, workspacePath } from './family-route.ts'
import { staffLoginDestination } from '../cms/staff-routing.ts'

const id='12345678-abcd-4000-b000-123456789abc'
const open=(path,owner=true)=>{
  const params = new URL(path,'https://school.invalid').searchParams
  return familyRoute(params.get('tool'),params.get('item'),owner)
}

test('workspace links round-trip through sign-in, reload and history in all three languages',()=>{
  for(const ui of ['ms','en','ta']){
    const rooms=[{},...['theme','pages','library','history','settings','identity','contact','albums','notices','desk','bulletin','gallery','news'].map(tool=>({tool})),
      {selection:{kind:'slide',id:'welcome'}},{selection:{kind:'story',id}},{selection:{kind:'slide',id}}]
    const paths=rooms.map(room=>workspacePath('lang=ta&ui='+ui,room))
    for(const i of [...paths.keys(),...[...paths.keys()].reverse(),...paths.keys()]){
      assert.equal(staffLoginDestination(paths[i],true),paths[i])
      assert.deepEqual(open(paths[i]),rooms[i])
    }
  }
})

test('owner settings and slides cannot be opened from a teacher URL',()=>{
  for(const tool of ['settings','identity','contact','gallery','news','bulletin','navigation','slide']) {
    assert.deepEqual(open('/staff/family?tool='+tool+'&item='+id,false),{})
  }
  for(const tool of ['theme','pages','library','albums','history','desk','notices']){
    assert.deepEqual(open('/staff/family?tool='+tool,false),{tool})
  }
  assert.deepEqual(open('/staff/family?tool=story&item='+id,false),{selection:{kind:'story',id}})
})

test('sign-in destinations retain only safe panel identifiers and supported languages',()=>{
  const safe=query=>staffLoginDestination('/staff/family?'+query,true)
  assert.equal(safe('tool=navigation&ui=en&lang=ta'),'/staff/site-links?lang=ta&ui=en')
  assert.equal(safe('tool=theme&item='+id+'&q=private&url=external'),'/staff/family?tool=theme')
  for(const query of ['tool=story&item=welcome','tool=story&item=private','tool=slide&item=../data','tool=__proto__','tool=toString']){
    assert.equal(safe(query),'/staff/family')
  }
})
