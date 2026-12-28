import assert from 'node:assert/strict'
import test from 'node:test'
import {recordMatch} from './record-match.ts'

const record={
  name:'Staff reference',
  title:{ms:'Minggu Sains',ta:'அறிவியல் வாரம்'},
  pageDesign:{en:'Science week',caption:'unrelated photograph'}
}
for(const [query,field,text] of [
  ['reference','name',record.name],['  MINGGU  ','ms',record.title.ms],
  ['அறிவியல்','ta',record.title.ta],['sCiEnCe','en',record.pageDesign.en],
]){
  test('Returns a literal title match for '+field,()=>{
    assert.deepEqual(recordMatch(record,query),{field,text})
  })
}
test('Ignores other design metadata, missing fields and wildcards',()=>{
  for(const input of ['caption','unrelated','%','.*','   '])assert.equal(recordMatch(record,input),undefined)
  assert.equal(recordMatch({name:null,title:{ms:false},pageDesign:{en:3}},'3'),undefined)
})
