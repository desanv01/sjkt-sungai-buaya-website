import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { Client } from 'pg'
import { buildConfig, createLocalReq, getPayload } from 'payload'
import { CONTENT, STAFF } from '../access.ts'
import { AUDIT } from '../audit.ts'
import { readSchoolPublicSnapshot } from '../published.ts'
import { cmsSchema } from '../schema.ts'
import { readWorkflowRecord } from '../workflow.ts'
import { availableNavigation } from '../../lib/public/release-routing.ts'
import { searchPublicPages } from '../../lib/public/routes.ts'
import { PublicationSchedules, SCHEDULES } from './collection.ts'
import { changeSchedule, readLatestSchedule, runDuePublicationSchedules } from './service.ts'
import { parseSchoolLocalMinute, schoolLocalMinute } from './time.ts'

const base = new URL(process.env.DATABASE_URL)
assert.equal(base.hostname, '127.0.0.1', 'Use the isolated loopback school DB')
const fixture = 'schedule_test_' + randomUUID().replaceAll('-', '')
const admin = new Client({ connectionString: base.href, connectionTimeoutMillis: 5000 })
await admin.connect()
let created = false
const instances = []
try {
  await admin.query('CREATE DATABASE "' + fixture + '"')
  created = true
  base.pathname = '/' + fixture
  process.env.NODE_ENV = 'development'

  let blockQueuedRelease = false
  let failWithdrawal = false

  async function start(extra, push = false) {
    const collections = cmsSchema.collections.filter(({ slug }) => slug !== SCHEDULES).map((collection) => {
      if (collection.slug !== CONTENT) return collection
      return {
        ...collection,
        custom: {
          ...collection.custom,
          schoolPublicationIssue(doc) {
            if (doc.name === 'invalid-at-queue' || (blockQueuedRelease && doc.name === 'invalid-at-release')) {
              return 'The saved content cannot be published.'
            }
            return collection.custom?.schoolPublicationIssue?.(doc)
          },
        },
        hooks: {
          ...collection.hooks,
          beforeChange: [
            ...(collection.hooks?.beforeChange ?? []),
            ({ data, originalDoc }) => {
              if (failWithdrawal && originalDoc?.name === 'retry-withdrawal' && data._status === 'draft') {
                throw new Error('Synthetic withdrawal failure')
              }
              return data
            },
          ],
        },
      }
    })
    const config = buildConfig({
      secret: randomUUID(),
      admin: { user: STAFF },
      collections: [...collections, PublicationSchedules],
      globals: cmsSchema.globals,
      typescript: { autoGenerate: false },
      db: postgresAdapter({ pool: { connectionString: base.href }, push }),
      editor: lexicalEditor(),
      graphQL: { disable: true },
      telemetry: false,
    })
    const instance = await getPayload({ config, key: fixture + extra })
    instances.push(instance)
    return instance
  }

  let payload = await start('first', true)
  const owner = await payload.create({
    collection: STAFF, data: { email: 'owner@example.invalid', password: randomUUID(), active: true, role: 'owner' },
  })
  const actor = { ...owner, collection: STAFF }
  const publisher = await payload.create({
    collection: STAFF, user: actor, data: { email: 'publisher@example.invalid', password: randomUUID(), active: true, role: 'publisher' },
  })
  const contributor = await payload.create({
    collection: STAFF, user: actor, data: { email: 'contributor@example.invalid', password: randomUUID(), active: true, role: 'contributor' },
  })
  const tick = Date.parse('2033-12-02T16:00:00.000Z')
  const startTime = '2033-12-03T00:00'
  const endTime = '2033-12-03T00:01'
  const end = tick + 60_000
  assert.equal(parseSchoolLocalMinute(startTime), new Date(tick).toISOString())
  assert.equal(schoolLocalMinute(new Date(tick)), startTime)
  assert.equal(parseSchoolLocalMinute('2033-02-29T12:00'), undefined)

  async function notice(name) {
    return payload.create({
      collection: CONTENT, user: actor, draft: true,
      data: { kind: 'notice', name, pathname: '/pengumuman/' + name, title: { ms: name }, date: '2033-12-03' },
    })
  }
  async function command(record, user = actor, input = {}) {
    const current = await readWorkflowRecord(await createLocalReq({ user: actor }, payload), record.id)
    const latest = await readLatestSchedule(payload, record.id)
    return changeSchedule(payload, user, record.id, {
      action: 'publish', expectedRevision: current.revisionId, expectedSchedule: latest?.id, dueAt: startTime, ...input,
    }, tick - 100)
  }
  async function index() {
    const { routes, revision } = await readSchoolPublicSnapshot(payload, 'ms')
    return { revision, routes: new Map([...routes].map(([path, route]) => [
      path, route.state === 'published' ? { state: 'published', content: route.entry } : route,
    ])) }
  }

  const invalidEvent = await payload.create({
    collection: CONTENT, user: actor, draft: true,
    data: {
      kind: 'event', name: 'Invalid event timing', title: { ms: 'Masa acara tidak sah' },
      pathname: '/kalendar/invalid-schedule-fixture',
      event: { timing: 'timed', startsLocal: '2033-12-03 12:00', endsLocal: '2033-12-03 11:00' },
    },
  })
  await assert.rejects(command(invalidEvent), {
    status: 400, message: 'Tetapkan laluan acara dan semak tarikh atau masa sebelum menerbitkan.',
  })
  assert.equal(await readLatestSchedule(payload, invalidEvent.id), undefined)

  const invalidAtQueue = await notice('invalid-at-queue')
  const invalidAtRelease = await notice('invalid-at-release')
  await assert.rejects(command(invalidAtQueue), { status: 400, message: 'The saved content cannot be published.' })
  assert.equal(await readLatestSchedule(payload, invalidAtQueue.id), undefined)
  await command(invalidAtRelease)
  blockQueuedRelease = true

  const first = await notice('lunar-day')
  const cancelled = await notice('cancelled-draft')
  const stale = await notice('stale-draft')
  const revoked = await notice('revoked-draft')
  const missed = await notice('missed-draft')
  const announced = await notice('withdrawal-test')
  const later = await notice('later-draft')
  await payload.update({ collection: CONTENT, id: announced.id, user: actor, draft: false, data: { _status: 'published' } })
  await payload.update({
    collection: STAFF, id: publisher.id, user: actor, data: { assignedRecords: [revoked.id] },
  })
  const contributorActor = { ...contributor, collection: STAFF }
  const publisherActor = { ...publisher, collection: STAFF }
  const firstRevision = await readWorkflowRecord(await createLocalReq({ user: actor }, payload), first.id)
  await assert.rejects(changeSchedule(payload, contributorActor, first.id, {
    action: 'publish', expectedRevision: firstRevision.revisionId, dueAt: startTime,
  }, tick - 100), { status: 403 })
  await command(first, actor, { expiresAt: endTime })
  await command(cancelled)
  await command(cancelled, actor, { action: 'cancel' })
  await command(stale)
  await payload.update({ collection: CONTENT, id: stale.id, user: actor, draft: true, data: { title: { ms: 'newer-private-draft' }, _status: 'draft' } })
  await command(revoked, publisherActor)
  await payload.update({ collection: STAFF, id: publisher.id, user: actor, data: { assignedRecords: [] } })
  await command(missed, actor, { dueAt: '2033-12-03T00:03', expiresAt: '2033-12-03T00:04' })
  await command(announced, actor, { action: 'unpublish' })
  await command(later, actor, { dueAt: '2033-12-03T00:02' })

  await runDuePublicationSchedules(payload, tick - 101)
  let snapshot = await index()
  assert.equal(snapshot.routes.has(first.pathname), false)
  assert.equal(snapshot.routes.get(announced.pathname)?.state, 'published')
  const before = snapshot.revision

  // Each instance has its own Payload runtime and database pool.
  const second = await start('second')
  await Promise.all([runDuePublicationSchedules(payload, tick), runDuePublicationSchedules(second, tick)])
  snapshot = await index()
  assert.equal(snapshot.routes.get(first.pathname)?.state, 'published')
  assert.equal(snapshot.routes.get(announced.pathname)?.state, 'withdrawn')
  assert.equal(snapshot.revision, before + 2)
  for (const record of [cancelled, stale, revoked, missed]) assert.equal(snapshot.routes.has(record.pathname), false)
  assert.equal((await readLatestSchedule(payload, cancelled.id)).state, 'cancelled')
  assert.equal((await readLatestSchedule(payload, stale.id)).state, 'superseded')
  assert.equal((await readLatestSchedule(payload, invalidAtRelease.id)).state, 'ineligible')
  assert.equal(snapshot.routes.has(invalidAtRelease.pathname), false)
  assert.equal((await readLatestSchedule(payload, revoked.id)).state, 'ineligible')
  assert.equal((await readLatestSchedule(payload, missed.id)).state, 'pending')
  assert.equal(searchPublicPages('lunar-day', [], snapshot.routes).length, 1)
  assert.equal(searchPublicPages('newer-private-draft', [], snapshot.routes).length, 0)
  const navigation = [{ id: 'notice', label: { ms: 'Lunar day' }, href: first.pathname, children: [] }]
  assert.equal(availableNavigation(snapshot.routes, navigation).length, 1)

  await payload.update({ collection: CONTENT, id: first.id, user: actor, draft: true,
    data: { title: { ms: 'private-after-publish' }, _status: 'draft' } })
  await runDuePublicationSchedules(second, end - 1)
  assert.equal((await index()).routes.get(first.pathname)?.state, 'published')

  await Promise.all([runDuePublicationSchedules(payload, end), runDuePublicationSchedules(second, end)])
  snapshot = await index()
  assert.equal(snapshot.revision, before + 3)
  assert.equal(snapshot.routes.get(first.pathname)?.state, 'withdrawn')
  assert.equal(searchPublicPages('lunar-day', [], snapshot.routes).length, 0)
  assert.equal(availableNavigation(snapshot.routes, navigation).length, 0)
  const latest = await readWorkflowRecord(await createLocalReq({ user: actor }, payload), first.id)
  assert.equal(latest.doc.title.ms, 'private-after-publish')
  const audit = await payload.find({
    collection: AUDIT,
    where: { and: [{ recordId: { equals: first.id } }, { action: { in: ['publish', 'unpublish'] } }] },
  })
  assert.equal(audit.totalDocs, 2)

  payload = second
  await runDuePublicationSchedules(payload, tick + 240_000)
  assert.equal((await readLatestSchedule(payload, missed.id)).state, 'missed')
  assert.equal((await index()).routes.get(later.pathname)?.state, 'published')
  const repeatRevision = (await index()).revision
  await runDuePublicationSchedules(payload, tick + 240_001)
  assert.equal((await index()).revision, repeatRevision)
  const retryWithdrawal = await notice('retry-withdrawal')
  const expireAfterFailure = await notice('expiry-after-failure')
  await payload.update({ collection: CONTENT, id: retryWithdrawal.id, user: actor, draft: false,
    data: { _status: 'published' } })
  const retryStart = '2033-12-03T00:10'
  const retryEnd = '2033-12-03T00:11'
  await command(retryWithdrawal, actor, { action: 'unpublish', dueAt: retryEnd })
  await command(expireAfterFailure, actor, { dueAt: retryStart, expiresAt: retryEnd })
  await runDuePublicationSchedules(payload, Date.parse(parseSchoolLocalMinute(retryStart)))
  failWithdrawal = true
  await assert.rejects(
    runDuePublicationSchedules(payload, Date.parse(parseSchoolLocalMinute(retryEnd))),
    (error) => error instanceof AggregateError && error.errors.some((failure) =>
      failure.cause?.message === 'Synthetic withdrawal failure'),
  )
  assert.equal((await readLatestSchedule(payload, retryWithdrawal.id)).state, 'pending')
  assert.equal((await readLatestSchedule(payload, expireAfterFailure.id)).state, 'expired')
  assert.equal((await index()).routes.get(expireAfterFailure.pathname)?.state, 'withdrawn')
  failWithdrawal = false
  await runDuePublicationSchedules(payload, Date.parse(parseSchoolLocalMinute(retryEnd)))
  assert.equal((await readLatestSchedule(payload, retryWithdrawal.id)).state, 'applied')
  assert.equal((await index()).routes.get(retryWithdrawal.pathname)?.state, 'withdrawn')

  console.log('Scheduling integration passed: boundaries, cancellation, superseded draft, revocation, expiry, independent runtime, repeat, concurrency, audit, search, and navigation')
} catch (error) {
  process.exitCode = 1
  console.error(error.stack ?? String(error))
} finally {
  for (const instance of instances) {
    await instance.destroy()
    const pool = instance.db.pool
    if (pool && !pool.ending) await pool.end()
  }
  if (created) await admin.query('DROP DATABASE "' + fixture + '"')
  await admin.end()
}
