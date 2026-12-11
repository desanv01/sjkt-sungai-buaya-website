import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const app = fileURLToPath(new URL('../../web/', import.meta.url))
const { Client } = createRequire(resolve(app, 'package.json'))('pg')
const { getPayload, readMigrationFiles } = await import(pathToFileURL(resolve(app, 'node_modules/payload/dist/index.js')).href)
const base = new URL(process.env.DATABASE_URL!)
assert.equal(base.hostname, '127.0.0.1')
assert.equal(base.port, process.env.SCHOOL_LOCAL_POSTGRES_PORT ?? '35432')
assert.equal(base.pathname, '/vasu_school')
assert.equal(base.username, 'vasu_school')
assert.equal(process.env.NODE_ENV, 'production')
assert.equal(process.env.SCHOOL_CMS_SCHEMA_PUSH, 'false')
const tag = randomBytes(6).toString('hex')
const labels = ['fresh', 'historical'] as const
const dbs = Object.fromEntries(labels.map((label) => [label, 'vasu_school_mig_' + tag + '_' + label]))
const maintenance = new Client({ connectionString: base.href })
await maintenance.connect()
try {
  for (const database of Object.values(dbs)) {
    assert.match(database, /^vasu_school_mig_[a-f0-9]{12}_(fresh|historical)$/)
    await maintenance.query('CREATE DATABASE ' + database)
  }
} finally { await maintenance.end() }

const evidence: Record<string, unknown> = {}
for (const label of labels) {
  const url = new URL(base.href)
  url.pathname = '/' + dbs[label]
  process.env.DATABASE_URL = url.href
  const { default: configPromise } = await import(pathToFileURL(resolve(app, 'src/payload.config.ts')).href)
  const config = await configPromise
  const { postgresAdapter, sql } = await import(pathToFileURL(resolve(app, 'node_modules/@payloadcms/db-postgres/dist/index.js')).href)
  config.db = postgresAdapter({ pool: { connectionString: url.href }, migrationDir: resolve(app, 'src/migrations'), push: false })
  const payload = await getPayload({ config: Promise.resolve(config), key: label })
  const pg = new Client({ connectionString: url.href })
  await pg.connect()
  try {
    const migrations = await readMigrationFiles({ payload })
    assert.ok(migrations.length >= 5)
    function preflight(status = 0) {
      const result = spawnSync(process.execPath, [fileURLToPath(new URL('../ops/migrations/preflight.mjs', import.meta.url))], {
        env: process.env, encoding: 'utf8', windowsHide: true, timeout: 15000,
      })
      assert.equal(result.status, status, (result.stderr ?? '').replaceAll(base.password, '[redacted]'))
      return JSON.parse(result.stdout)
    }
    assert.equal(preflight().state, 'empty')
    if (label === 'historical') {
      const archive = migrations.filter(({ name }) => /_school_core$|_release_and_editable_archive$/.test(name))
      assert.equal(archive.length, 2)
      await payload.db.migrate({ migrations: archive })
      assert.ok(preflight().pending[0].includes('invitation_pending'))
      await pg.query("INSERT INTO school_staff (name, email, role, active) VALUES ('Fixture', 'migration@example.invalid', 'contributor', true)")
      await pg.query("INSERT INTO school_content (name, kind, pathname, title_ms, _status) VALUES ('Original', 'page', '/migration-proof', 'Tajuk ujian', 'published')")
      await pg.query("INSERT INTO _school_content_v (parent_id, version_name, version_kind, version_pathname, version__status) VALUES (1, 'Prior draft', 'page', '/migration-proof', 'draft')")
      await pg.query("INSERT INTO school_staff_rels (parent_id, path, school_content_id) VALUES (1, 'assignedRecords', 1)")
      await pg.query("INSERT INTO private_media (record_id, alt, filename, mime_type) VALUES (1, 'Fixture', 'migration.webp', 'image/webp')")
    }
    await payload.db.migrate({ migrations })
    assert.deepEqual(preflight().pending, [])
    const compatible = await payload.find({ collection: 'school-content', limit: 5, depth: 0, overrideAccess: true })
    assert.equal(compatible.docs.length, label === 'historical' ? 1 : 0)
    const read = (sql: string) => pg.query(sql).then(({ rows }) => rows)
    const schedules = migrations.find(({ name }) => name.endsWith('_publication_schedules'))
    const profiles = migrations.find(({ name }) => name.endsWith('_public_staff_profiles'))
    assert.ok(schedules && profiles)
    const reverse = (migration: typeof schedules) =>
      payload.db.drizzle.transaction((db) => migration.down({ db, payload }))
    if (label === 'fresh') {
      await payload.db.drizzle.transaction(async (db) => {
        await profiles.down({ db, payload })
        const { rows: removed } = await db.execute(sql`
          SELECT count(*)::int AS fields FROM information_schema.columns
           WHERE table_schema = 'public'
             AND ((table_name = 'school_content' AND column_name = 'profile_listed')
               OR (table_name = '_school_content_v' AND column_name = 'version_profile_listed'))
        `)
        assert.equal(removed[0].fields, 0)
        await profiles.up({ db, payload })
        await schedules.down({ db, payload })
        const { rows: [removedSchedule] } = await db.execute(sql`SELECT to_regclass('public.school_publication_schedules') AS relation`)
        assert.equal(removedSchedule.relation, null)
        await schedules.up({ db, payload })
      })
      assert.deepEqual(preflight().pending, [])
    }
    if (label === 'historical') {
      assert.deepEqual(await read("SELECT role, active, invitation_pending FROM school_staff"), [{ role: 'contributor', active: true, invitation_pending: false }])
      assert.equal((await read('SELECT school_content_id FROM school_staff_rels'))[0].school_content_id, 1)
      assert.equal((await read('SELECT name FROM school_content'))[0].name, 'Original')
      assert.equal((await read('SELECT version_name FROM _school_content_v'))[0].version_name, 'Prior draft')
      assert.equal((await read('SELECT filename FROM private_media'))[0].filename, 'migration.webp')
      await pg.query("UPDATE school_staff SET invitation_pending = true")
      const insert = "INSERT INTO school_publication_schedules (record_id, actor_id, revision_id, action, state, due_at) VALUES (1, 1, 1, 'publish', 'pending', now())"
      await pg.query(insert)
      await payload.db.migrate({ migrations })
      assert.equal((await read('SELECT invitation_pending FROM school_staff'))[0].invitation_pending, true)
      assert.equal((await read('SELECT state FROM school_publication_schedules'))[0].state, 'pending')
      for (const state of ['pending', 'applied']) {
        await pg.query('UPDATE school_publication_schedules SET state = $1', [state])
        await assert.rejects(reverse(schedules), /Preserve schedule history/)
        assert.equal((await read('SELECT state FROM school_publication_schedules'))[0].state, state)
      }
      const profileFixtures = [
        {
          write: "UPDATE school_content SET profile_role_ms = 'Guru' WHERE id = 1",
          verify: 'SELECT profile_role_ms AS value FROM school_content WHERE id = 1',
          clear: 'UPDATE school_content SET profile_role_ms = NULL WHERE id = 1',
          value: 'Guru',
        },
        {
          write: 'UPDATE _school_content_v SET version_profile_listed = true WHERE id = 1',
          verify: 'SELECT version_profile_listed AS value FROM _school_content_v WHERE id = 1',
          clear: 'UPDATE _school_content_v SET version_profile_listed = false WHERE id = 1',
          value: true,
        },
        ...['school_content_rels', '_school_content_v_rels'].map((table) => ({
          write: `INSERT INTO ${table} (parent_id, path, school_content_id) VALUES (1, 'profile.authoredUpdates', 1)`,
          verify: `SELECT school_content_id AS value FROM ${table} WHERE parent_id = 1 AND path = 'profile.authoredUpdates'`,
          clear: `DELETE FROM ${table} WHERE parent_id = 1 AND path = 'profile.authoredUpdates' AND school_content_id = 1`,
          value: 1,
        })),
      ]
      for (const fixture of profileFixtures) {
        await pg.query(fixture.write)
        await assert.rejects(reverse(profiles), /Preserve current and versioned profile data/)
        assert.equal((await read(fixture.verify))[0].value, fixture.value)
        await pg.query(fixture.clear)
      }
      const calendar = migrations.find(({ name }) => name.endsWith('_school_calendar'))
      assert.ok(calendar, 'Expected the calendar migration in the aggregate')
      await pg.query("INSERT INTO school_content (name, kind, pathname, title_ms, event_timing, event_starts_local, _status) VALUES ('Calendar fixture', 'event', '/calendar-proof', 'Acara', 'timed', '2026-12-11 10:30', 'published')")
      await pg.query("INSERT INTO _school_content_v (parent_id, version_name, version_kind, version_pathname, version_event_timing, version_event_starts_local, version__status) VALUES (2, 'Calendar version fixture', 'event', '/calendar-proof', 'timed', '2026-12-11 10:45', 'draft')")
      assert.equal((await read("SELECT event_starts_local FROM school_content WHERE kind = 'event'"))[0].event_starts_local, '2026-12-11 10:30')
      assert.equal((await read("SELECT version_event_starts_local FROM _school_content_v WHERE version_kind = 'event'"))[0].version_event_starts_local, '2026-12-11 10:45')
      await assert.rejects(
        payload.db.drizzle.transaction((db) => calendar.down({ db, payload })),
        /Preserve calendar records and revisions/,
      )
    }
    const statements = [
      "SELECT table_name,column_name,udt_name,is_nullable,column_default FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name,column_name",
      "SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY tablename,indexname",
      "SELECT c.relname,p.conname,pg_get_constraintdef(p.oid) AS def FROM pg_constraint p JOIN pg_class c ON c.oid=p.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' ORDER BY c.relname,p.conname",
      "SELECT t.typname,e.enumlabel,e.enumsortorder FROM pg_enum e JOIN pg_type t ON t.oid=e.enumtypid JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' ORDER BY t.typname,e.enumsortorder",
    ]
    const catalog = []
    for (const sql of statements) catalog.push(await read(sql))
    evidence[label] = createHash('sha256').update(JSON.stringify(catalog)).digest('hex')
    if (label === 'historical') {
      await pg.query('ALTER TABLE school_content ADD COLUMN home_activity_archive_source_id varchar')
      assert.ok(preflight(2).differences.includes('Unrecognized column school_content.home_activity_archive_source_id'))
      await pg.query('ALTER TABLE school_content DROP COLUMN home_activity_archive_source_id')
      await pg.query('DROP INDEX school_publication_schedules_record_id_idx')
      assert.ok(preflight(2).differences.includes('Missing or invalid index school_publication_schedules.school_publication_schedules_record_id_idx'))
      await pg.query('CREATE INDEX school_publication_schedules_record_id_idx ON school_publication_schedules (record_id)')
      await pg.query('ALTER TABLE school_staff ALTER COLUMN invitation_pending SET DEFAULT true')
      assert.ok(preflight(2).differences.includes('Column default differs for school_staff.invitation_pending'))
    }
  } finally { await pg.end(); await payload.destroy() }
}
assert.equal(evidence.fresh, evidence.historical)
console.log(JSON.stringify({ verified: true, evidence, archiveFirst: true, preservedHistoricalFixture: true, rejectedSchemaDrift: true, guardedRollback: true }))
process.exit(0)
