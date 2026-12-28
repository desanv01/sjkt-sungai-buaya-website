import test from 'node:test'
import assert from 'node:assert/strict'
import {revisionSnapshots} from './revision-snapshot.ts'

test('published reads coalesce without mixing revisions, languages, deployments or callers', async () => {
  const cached = revisionSnapshots(), store = {}
  let reads=0
  const get=(rev=1,lang='ms',base='v1',db=store)=>cached(db,lang,rev,base,async()=>{
    reads++
    return {revision:rev,routes:new Map([['/',{title:lang}]])}
  })
  const [a,b]=await Promise.all([get(),get()])
  a.routes.get('/').title='Changed'
  assert.equal(b.routes.get('/').title,'ms')
  assert.equal(reads,1)
  await get(1,'ta')
  await get(2)
  await get(2,'ms','v2')
  await get(2,'ms','v2',{})
  assert.equal(reads,5)
})
test('a rejected read or a publication race does not poison future reads', async () => {
  const get=revisionSnapshots(),db={}
  const read=fn=>get(db,'ms',3,'v',fn)
  await assert.rejects(read(async()=>{throw Error('failed')}))
  assert.equal((await read(async()=>({revision:4}))).revision,4)
  assert.equal((await read(async()=>({revision:3}))).revision,3)
})
