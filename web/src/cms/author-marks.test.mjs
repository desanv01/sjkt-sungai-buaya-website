import assert from 'node:assert/strict'
import test from 'node:test'
import { rebaseAuthorMarks } from './author-marks.ts'

const link = (start,end,href='/galeri') => ({kind:'link',start,end,href})
test('Records prefix and deletion keep the two Studio link destinations on the original words',()=>{
  const marks=[link(0,14,'/aktiviti'),link(0,6),{kind:'bold',start:0,end:6}]
  const text='Nama Serama sekolah'
  const moved=rebaseAuthorMarks(marks,'Serama sekolah',text)
  assert.deepEqual(moved,[link(11,19,'/aktiviti'),link(5,11),{kind:'bold',start:5,end:11}])
  assert.deepEqual(rebaseAuthorMarks(moved,text,'Serama'),[link(0,6),{kind:'bold',start:0,end:6}])
  assert.equal(marks[0].start,0)
})

test('Records uses textarea offsets across languages and does not extend a link when appending text',()=>{
  for(const label of ['Serama','விளையாட்டு','School']){
    const before=[link(0,label.length)]
    const prefix='📚 '
    assert.deepEqual(rebaseAuthorMarks(before,label,prefix+label+' today'),[link(prefix.length,prefix.length+label.length)])
    assert.deepEqual(rebaseAuthorMarks(before,label,label+' today'),before)
  }
})

test('Records drops deleted, ambiguous or stale links instead of attaching them to unrelated text',()=>{
  assert.deepEqual(rebaseAuthorMarks([link(0,6)],'Serama','Karnival'),[])
  assert.deepEqual(rebaseAuthorMarks([link(0,6)],'Serama','Nama Serama Serama'),[])
  assert.deepEqual(rebaseAuthorMarks([link(0,6)],'Serama',''),[])
  assert.deepEqual(rebaseAuthorMarks([link(2,8)],'Hi','Hi school'),[])
  assert.deepEqual(rebaseAuthorMarks([{kind:'italic',start:0,end:6}],'Serama','Seria'),[{kind:'italic',start:0,end:5}])
})
