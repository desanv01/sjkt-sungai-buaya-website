import assert from 'node:assert/strict'
import test from 'node:test'
import { PgDialect } from '@payloadcms/db-postgres/drizzle/pg-core'
import { SchoolContent } from './content.ts'
import { heldHomeMedia, PendingHomePhoto } from './home-photo-consent.ts'
import { filePrefix } from '../domain/family.ts'

test('Home publication checks the same held files as the picker, after locking the board', async t => {
  const previous = process.env.SCHOOL_V3_FAMILY
  t.after(() => {
    if (previous === undefined) delete process.env.SCHOOL_V3_FAMILY
    else process.env.SCHOOL_V3_FAMILY = previous
  })
  process.env.SCHOOL_V3_FAMILY = 'true'
  const dialect = new PgDialect()
  const calls = []
  let held = [{media_id:32}]
  const read = async (query, params) => {
    assert.deepEqual(params, [12,filePrefix])
    assert.match(query, /JOIN school_home_files/)
    assert.match(query, /WHERE latest.pending/)
    return {rows:held}
  }
  assert.deepEqual(await heldHomeMedia({query:read},12),new Set([32]))
  const db = {execute:async statement => {
    const {sql,params} = dialect.sqlToQuery(statement)
    calls.push(sql)
    if (calls.length % 2 === 1) {
      assert.match(sql,/pg_advisory_xact_lock\(14819159/)
      assert.deepEqual(params,[12])
      return
    }
    return read(sql,params)
  }}
  const req = {context:{}, transactionID:'synthetic', payload:{db:{sessions:{synthetic:{db}}}}}
  const beforeChange = SchoolContent.hooks.beforeChange.at(-1)
  const change = (fields, status='published') => beforeChange({
    req, operation:'update', originalDoc:{id:12,kind:'home',pathname:'/',...fields},
    data:{_status:status},
  })
  const restored = {sections:[{photos:[{id:'32'}]}]}
  await change(restored,'draft')
  await change({...restored,kind:'page',pathname:'/news'})
  await change({pageDesign:{pictures:{a:{media:32,hidden:true}}}})
  assert.equal(calls.length,0)
  for (const doc of [restored,{home:{banner:32}},{home:{activity:{photos:['32']}}},
    {pageDesign:{pictures:{a:{media:32}}}}]) {
    await assert.rejects(change(doc),PendingHomePhoto)
  }
  await change({sections:[{photos:[33]}]})
  held = []
  await change(restored)
  assert.equal(calls.length,12)
})
