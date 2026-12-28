import assert from 'node:assert/strict'
import test from 'node:test'
import { originalBoard } from '../../domain/family.ts'
import { schoolDefaults } from '../../domain/school-settings.ts'
import { createDraftQueue, writeDraft } from './draftWrites.ts'
import { compareDrafts, proposal } from './reconcile.ts'
import { locales, translator } from './labels.ts'

const board = {...originalBoard, settings: schoolDefaults}
const base = {board, status:'draft', live:40, revision:41, history:[]}
const crest = {...board, settings:{...schoolDefaults, crest:'/crest.webp'}}
const contact = {...board, settings:{...schoolDefaults, phone:'03 1234567'}}
const latest = {...base, board:crest, revision:42}
const stale = () => Response.json({error:'conflict'}, {status:409})
const noop = () => {}

test('a slow crest write, a later edit and navigation use one ordered flush', async () => {
  const queue = createDraftQueue()
  const gate = Promise.withResolvers()
  const sent = []
  let persisted = board, current = crest, head = base
  const save = () => queue.save(() => current !== persisted, async () => {
    const sending = current
    const result = await writeDraft(async (_,init) => {
      const input = JSON.parse(init.body)
      sent.push(input)
      if (input.revision === 41) await gate.promise
      return Response.json({...head, board:input.board, revision:input.revision + 1})
    }, head, sending, {action:'save'}, noop)
    head = result.head
    persisted = sending
    return !result.conflict
  })
  const autosave = save()
  current = {...crest, settings:{...crest.settings, phone:contact.settings.phone}}
  let opened = false
  const navigation = queue.run(async () => {
    if (!await save()) return false
    opened = true
    return true
  })
  assert.equal(await queue.run(async () => assert.fail('duplicate navigation')), false)
  assert.equal(opened,false)
  assert.equal(sent.length,1)
  gate.resolve()
  assert.deepEqual(await Promise.all([autosave,navigation]), [true,true])
  assert.deepEqual(sent.map(input=>input.revision),[41,42])
  assert.deepEqual(head.board,current)
  assert.equal(opened,true)
  assert.equal(queue.locked(),false)
})

test('lost acknowledgement reads back the exact board sent without a second POST', async () => {
  const attempts = [], requests = []
  const result = await writeDraft(async (path,init) => {
    requests.push([path,init.method ?? 'GET', init.cache])
    return init.method ? stale() : Response.json(latest)
  }, base, crest, {action:'save'}, value=>attempts.push(value))
  assert.equal(result.conflict,false)
  assert.deepEqual(requests,[['/staff/family/change','POST',undefined],['/staff/family/change','GET','no-store']])
  assert.deepEqual(attempts,[{attempted:41},{attempted:41,current:42}])
})

test('an identical draft can retry only once, with the revision just read', async () => {
  const sent = []
  const result = await writeDraft(async (_,init) => {
    if (!init.method) return Response.json({...base,revision:41+sent.length})
    sent.push(JSON.parse(init.body).revision)
    return stale()
  }, base, crest, {action:'save'}, noop)
  assert.deepEqual(sent,[41,42])
  assert.equal(result.conflict,true)
  assert.equal(result.head.revision,43)
})

test('a concurrent edit, change of workflow state or different publication stops automatic retry', async () => {
  for (const head of [latest, {...base, revision:42, status:'review'}, {...base,revision:44,live:43}]) {
    let writes = 0
    const result = await writeDraft(async (_,init) => {
      if (!init.method) return Response.json(head)
      writes++
      return stale()
    }, base, contact, {action:'save'}, noop)
    assert.equal(writes,1)
    assert.equal(result.conflict,true)
  }
  for (const action of ['publish','restore','restore-banners','submit','review-photo']) {
    const result = await writeDraft(async (_,init) => init.method ? stale() : Response.json(latest),
      base, crest, {action}, noop)
    assert.equal(result.conflict,true)
  }
})

test('reloading during first crest write keeps that crest when the contact edit is reapplied', async () => {
  const original = {...base, board:originalBoard}
  const result = await writeDraft(async (_,init) => init.method ? stale() : Response.json(latest),
    original, contact, {action:'save'}, noop)
  assert.equal(result.conflict,true)
  const proposed = proposal(original.board, contact, result.head.board, true)
  assert.equal(proposed.settings.crest,crest.settings.crest)
  assert.equal(proposed.settings.phone,contact.settings.phone)
  const rows = compareDrafts(contact, crest, proposed)
  assert.deepEqual(rows.map(row=>row.path).sort(),['settings / crest','settings / phone'])
  const next = await writeDraft(async (_,init) => {
    const input = JSON.parse(init.body)
    assert.equal(input.revision,42)
    assert.deepEqual(input.board,proposed)
    return Response.json({...latest,board:input.board,revision:43})
  }, result.head, proposed, {action:'save'}, noop)
  assert.equal(next.conflict,false)
})

test('same-field changes are shown before reapplication and a further race stops the retry', async () => {
  const mine = {...board, settings:{...schoolDefaults, crest:'/other.webp'}}
  const proposed = proposal(board,mine,crest,true)
  assert.deepEqual(compareDrafts(mine,crest,proposed),[
    {path:'settings / crest',local:'"/other.webp"',latest:'"/crest.webp"',proposed:'"/other.webp"'},
  ])
  const result = await writeDraft(async (_,init)=>init.method ? stale() :
    Response.json({...latest,board:contact,revision:43}),latest,proposed,{action:'save'},noop)
  assert.equal(result.conflict,true)
  assert.equal(result.head.revision,43)
  assert.equal(proposed.settings.crest,'/other.webp')
})

test('failed or invalid read-back blocks departure and permits a later retry', async () => {
  for (const read of [() => Response.json({}), () => Response.json({...latest, revision:39}),
    () => { throw new TypeError('offline') }]) {
    const queue = createDraftQueue()
    await assert.rejects(queue.run(() => queue.save(()=>true, async () => {
      await writeDraft(async (_,init)=>init.method ? stale() : read(),base,contact,{action:'save'},noop)
      return false
    })))
    assert.equal(queue.locked(),false)
    assert.equal(await queue.run(() => queue.save(()=>false,async ()=>false)),true)
  }
})

test('recovery controls are translated in all staff languages', () => {
  for (const key of ['paused','continueAfterSave','attempted','latest','proposed','discard','confirmDiscard','keepLatest']) {
    const labels = locales.map(lang=>translator(lang)(key))
    assert.equal(new Set(labels).size,3)
    assert.ok(labels.every(label=>label.trim()))
  }
})
