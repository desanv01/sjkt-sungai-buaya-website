import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('../../../web/', import.meta.url))
const directory = resolve(app, 'src/migrations')
const files = readdirSync(directory)
const migrations = files
  .filter((name) => /^\d{8}_\d{6}_.+\.json$/.test(name))
  .sort()
  .map((name) => name.slice(0, -5))
assert.ok(migrations.length, 'No versioned Payload migrations are present.')
const executableMigrations = files.filter((name) => /\.(ts|js)$/.test(name) && !/^index\./.test(name))
  .sort().map((name) => name.slice(0, -3))
assert.deepEqual(executableMigrations, migrations, 'Each executable migration needs a matching schema snapshot.')
const connectionString = process.env.DATABASE_URL
assert.ok(connectionString, 'Provide the approved target DATABASE_URL explicitly.')
let connectionURL
try {
  connectionURL = new URL(connectionString)
} catch {
  throw new Error('DATABASE_URL must be a valid PostgreSQL URL.')
}
assert.ok(['postgres:', 'postgresql:'].includes(connectionURL.protocol), 'DATABASE_URL must use PostgreSQL.')

const require = createRequire(resolve(app, 'package.json'))
const { Client } = require('pg')
const db = new Client({
  connectionString,
  options: '-c default_transaction_read_only=on -c statement_timeout=10000 -c lock_timeout=2000',
  connectionTimeoutMillis: 5000,
})

function normalizeType(type) {
  return type.replace(/^"?public"?\./u, '').replaceAll('"', '')
    .replace(/^varchar(?=\(|$)/u, 'character varying')
    .replace(/^smallserial$/u, 'smallint')
    .replace(/^serial$/u, 'integer')
    .replace(/^bigserial$/u, 'bigint')
}

await db.connect()
try {
  await db.query('BEGIN READ ONLY')
  const { rows } = await db.query(`
    SELECT c.relname AS table_name, a.attname AS column_name,
           format_type(a.atttypid, a.atttypmod) AS data_type, a.attnotnull AS not_null, pg_get_expr(d.adbin, d.adrelid) AS default_expression
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
      LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
     WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
       AND a.attnum > 0 AND NOT a.attisdropped
     ORDER BY c.relname, a.attnum
  `)
  const actualTables = new Map()
  for (const row of rows) {
    if (!actualTables.has(row.table_name)) actualTables.set(row.table_name, new Map())
    actualTables.get(row.table_name).set(row.column_name, row)
  }
  const { rows: enumRows } = await db.query(`
    SELECT t.typname AS type_name, e.enumlabel AS label
      FROM pg_catalog.pg_enum e
      JOIN pg_catalog.pg_type t ON t.oid = e.enumtypid
      JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
     WHERE n.nspname = 'public'
     ORDER BY t.typname, e.enumsortorder
  `)
  const actualEnums = new Map()
  for (const { type_name: typeName, label } of enumRows) {
    if (!actualEnums.has(typeName)) actualEnums.set(typeName, [])
    actualEnums.get(typeName).push(label)
  }

  if (!actualTables.size && !actualEnums.size) {
    console.log(JSON.stringify({ state: 'empty', pending: migrations }))
  } else {
    const ledgerColumns = actualTables.get('payload_migrations')
    const canReadLedger = ['id', 'name', 'batch'].every((name) => ledgerColumns?.has(name))
    const applied = canReadLedger
      ? (await db.query('SELECT name, batch FROM public.payload_migrations ORDER BY id')).rows
      : []
    const names = applied.map(({ name }) => name)
    const orderedPrefix = names.every((name, index) => name === migrations[index])
    // A rehearsed archive-only rollout existed before the independent recovery migration.
    const [core, recovery, archive, ...later] = migrations
    const archiveFirst = [core, archive, recovery, ...later]
    const knownArchiveFirst = recovery === '20261211_070000_staff_invitation_pending' &&
      archive === '20261211_070322_release_and_editable_archive' &&
      names.length >= 2 && names.length <= archiveFirst.length &&
      names.every((name, index) => name === archiveFirst[index])
    const stamped = names.length > 0 && (orderedPrefix || knownArchiveFirst) && applied.every(
      ({ batch }) => batch != null && Number.isSafeInteger(Number(batch)) && Number(batch) > 0,
    )
    // Keep the original archive snapshot byte-for-byte. Recovery is a disjoint staff-table change.
    const reference = stamped ? migrations.findLast((name) => names.includes(name)) : migrations.at(-1)
    const snapshot = JSON.parse(readFileSync(resolve(directory, reference + '.json'), 'utf8'))
    if (stamped && reference === archive && names.includes(recovery)) {
      const recoverySnapshot = JSON.parse(readFileSync(resolve(directory, recovery + '.json'), 'utf8'))
      snapshot.tables['public.school_staff'].columns.invitation_pending =
        recoverySnapshot.tables['public.school_staff'].columns.invitation_pending
    }
    const expectedTables = new Map(Object.values(snapshot.tables).map((table) => [table.name, table]))
    const expectedEnums = new Map(Object.values(snapshot.enums).map(({ name, values }) => [name, values]))
    const differences = []
    const { rows: indexRows } = await db.query(`
      SELECT t.relname AS table_name, i.relname AS index_name, x.indisunique AS is_unique,
             x.indisvalid AS is_valid, x.indisready AS is_ready
        FROM pg_catalog.pg_index x
        JOIN pg_catalog.pg_class i ON i.oid = x.indexrelid
        JOIN pg_catalog.pg_class t ON t.oid = x.indrelid
        JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
       WHERE n.nspname = 'public'
    `)
    const { rows: constraintRows } = await db.query(`
      SELECT t.relname AS table_name, c.conname AS constraint_name, c.contype AS kind, c.convalidated AS valid
        FROM pg_catalog.pg_constraint c
        JOIN pg_catalog.pg_class t ON t.oid = c.conrelid
        JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
       WHERE n.nspname = 'public'
    `)
    const indexes = new Map(indexRows.map((row) => [row.table_name + '.' + row.index_name, row]))
    const constraints = new Map(constraintRows.map((row) => [row.table_name + '.' + row.constraint_name, row]))


    for (const [table, definition] of expectedTables) {
      const found = actualTables.get(table)
      if (!found) {
        differences.push('Missing table ' + table)
        continue
      }
      const expectedColumns = new Map(Object.values(definition.columns).map((column) => [column.name, column]))
      for (const [name, column] of expectedColumns) {
        const current = found.get(name)
        if (!current) differences.push('Missing column ' + table + '.' + name)
        else if (normalizeType(column.type) !== normalizeType(current.data_type) ||
            Boolean(column.notNull || column.primaryKey) !== current.not_null) {
          differences.push('Column type or nullability differs for ' + table + '.' + name)
        } else if (table === 'school_staff' && name === 'invitation_pending' && current.default_expression !== 'false') {
          differences.push('Column default differs for school_staff.invitation_pending')
        }
      }
      for (const index of Object.values(definition.indexes ?? {})) {
        const key = table + '.' + index.name
        const actual = indexes.get(key)
        if (!actual || !actual.is_valid || !actual.is_ready || actual.is_unique !== index.isUnique) {
          differences.push('Missing or invalid index ' + key)
        }
      }
      const keys = [
        ...Object.values(definition.foreignKeys ?? {}).map(({ name }) => [name, 'f']),
        ...Object.values(definition.compositePrimaryKeys ?? {}).map(({ name }) => [name, 'p']),
        ...Object.values(definition.uniqueConstraints ?? {}).map(({ name }) => [name, 'u']),
      ]
      if ([...expectedColumns.values()].some(({ primaryKey }) => primaryKey)) keys.push([table + '_pkey', 'p'])
      for (const [name, kind] of keys) {
        const key = table + '.' + name
        const actual = constraints.get(key)
        if (!actual || !actual.valid || actual.kind !== kind) differences.push('Missing or invalid constraint ' + key)
      }
      for (const name of found.keys()) {
        if (!expectedColumns.has(name)) differences.push('Unrecognized column ' + table + '.' + name)
      }
    }
    for (const table of actualTables.keys()) {
      if (!expectedTables.has(table)) differences.push('Unrecognized table ' + table)
    }
    for (const [name, values] of expectedEnums) {
      if (JSON.stringify(actualEnums.get(name)) !== JSON.stringify(values)) differences.push('Enum differs for ' + name)
    }
    for (const name of actualEnums.keys()) {
      if (!expectedEnums.has(name)) differences.push('Unrecognized enum ' + name)
    }
    const accepted = stamped && !differences.length
    console.log(JSON.stringify({
      state: accepted ? 'versioned' : 'blocked',
      ledger: stamped ? 'recognized' : 'missing, unknown or development-pushed',
      reference,
      differences,
      pending: accepted ? migrations.filter((name) => !names.includes(name)) : [],
    }, null, 2))
    if (!accepted) process.exitCode = 2
  }
  await db.query('ROLLBACK')
} finally {
  await db.end()
}
