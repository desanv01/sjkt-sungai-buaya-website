import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { realpathSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const laboratory = realpathSync(resolve(root, '.school-local/migration-lab'))
assert.ok(process.argv[2], 'Give an archive staging file under .school-local/migration-lab.')
const target = resolve(root, process.argv[2])
const parent = realpathSync(dirname(target))
const relativeParent = relative(laboratory, parent)
assert.ok(!isAbsolute(relativeParent) && !relativeParent.startsWith('..'), 'The staging file must stay in the ignored migration lab.')

let dsn
try {
  dsn = new URL(process.env.DATABASE_URL ?? '')
} catch {
  throw new Error('Provide the PostgreSQL URL for an isolated migration lab database.')
}
assert.ok(['postgres:', 'postgresql:'].includes(dsn.protocol), 'The migration lab must use PostgreSQL.')
assert.equal(dsn.hostname, '127.0.0.1')
assert.match(dsn.pathname, /^\/vasu_school_mig_[a-z0-9_]+$/, 'Restore the legacy backup into a disposable migration lab database first.')
const require = createRequire(resolve(root, 'web/package.json'))
const { Client } = require('pg')
const db = new Client({
  connectionString: dsn.href,
  options: '-c default_transaction_read_only=on -c statement_timeout=10000 -c lock_timeout=2000',
  connectionTimeoutMillis: 5000,
})

await db.connect()
try {
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
  const read = async (sql) => (await db.query(sql)).rows
  const activitySources = await read(`
    SELECT id AS "documentId", pathname,
           home_activity_archive_source_id AS "sourceId", home_activity_archive_source AS source
      FROM public.school_content
     WHERE home_activity_archive_source_id IS NOT NULL OR home_activity_archive_source IS NOT NULL
     ORDER BY id
  `)
  const activityVersionSources = await read(`
    SELECT id AS "versionId", parent_id AS "documentId", version_pathname AS pathname,
           version_home_activity_archive_source_id AS "sourceId", version_home_activity_archive_source AS source
      FROM public._school_content_v
     WHERE version_home_activity_archive_source_id IS NOT NULL OR version_home_activity_archive_source IS NOT NULL
     ORDER BY parent_id, id
  `)
  const activityEdits = await read(`
    SELECT _parent_id AS "documentId", id AS "editId", _order AS position,
           source_key AS "sourceKey", label, value
      FROM public.school_content_home_activity_archive_edits
     ORDER BY _parent_id, _order, id
  `)
  const activityVersionEdits = await read(`
    SELECT e._parent_id AS "versionId", v.parent_id AS "documentId", e.id AS "editId",
           e._uuid AS "editorRowId", e._order AS position, e.source_key AS "sourceKey", e.label, e.value
      FROM public._school_content_v_version_home_activity_archive_edits e
      LEFT JOIN public._school_content_v v ON v.id = e._parent_id
     ORDER BY e._parent_id, e._order, e.id
  `)
  const noticeEdits = await read(`
    SELECT n._parent_id AS "documentId", e._parent_id AS "noticeId", n._order AS "noticePosition",
           e.id AS "editId", e._order AS position, e.source_key AS "sourceKey", e.label, e.value
      FROM public.school_content_home_notices_archive_edits e
      LEFT JOIN public.school_content_home_notices n ON n.id = e._parent_id
     ORDER BY e._parent_id, e._order, e.id
  `)
  const noticeVersionEdits = await read(`
    SELECT v.parent_id AS "documentId", n._parent_id AS "versionId", e._parent_id AS "noticeId",
           n._uuid AS "noticeEditorRowId", n._order AS "noticePosition", e.id AS "editId",
           e._uuid AS "editorRowId", e._order AS position, e.source_key AS "sourceKey", e.label, e.value
      FROM public._school_content_v_version_home_notices_archive_edits e
      LEFT JOIN public._school_content_v_version_home_notices n ON n.id = e._parent_id
      LEFT JOIN public._school_content_v v ON v.id = n._parent_id
     ORDER BY e._parent_id, e._order, e.id
  `)

  const data = { activitySources, activityVersionSources, activityEdits, activityVersionEdits, noticeEdits, noticeVersionEdits }
  const content = JSON.stringify({ version: 1, ...data }, null, 2) + '\n'
  writeFileSync(target, content, { flag: 'wx', mode: 0o600 })
  const groups = Object.fromEntries(Object.entries(data).map(([name, rows]) => [name, rows.length]))
  const sha256 = createHash('sha256').update(content).digest('hex')
  const unresolvedParentRows = [...activityVersionSources, ...activityVersionEdits, ...noticeEdits, ...noticeVersionEdits]
    .filter((row) => row.documentId === null).length
  console.log(JSON.stringify({ groups, sha256, unresolvedParentRows }))
  if (unresolvedParentRows) process.exitCode = 2
  await db.query('ROLLBACK')
} finally {
  await db.end()
}
