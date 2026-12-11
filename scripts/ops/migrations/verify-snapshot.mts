import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// Reproduce the production schema with disposable settings and no database connection.
const fixtureSecret = randomBytes(32).toString('hex')
Object.assign(process.env, {
  NODE_ENV: 'production',
  SCHOOL_CMS_ENABLED: 'true',
  SCHOOL_CMS_SCHEMA_PUSH: 'false',
  SCHOOL_CMS_ORIGIN: 'http://127.0.0.1:1',
  PAYLOAD_SECRET: fixtureSecret,
  DATABASE_URL: 'postgresql://snapshot:snapshot@127.0.0.1:1/schema_snapshot',
  S3_ENDPOINT: 'http://127.0.0.1:1',
  S3_REGION: 'us-east-1',
  S3_BUCKET: 'school-schema-snapshot',
  S3_ACCESS_KEY_ID: 'snapshot',
  S3_SECRET_ACCESS_KEY: fixtureSecret,
})

const migrationDir = resolve('src/migrations')
const files = readdirSync(migrationDir)
const snapshots = files.filter((name) => name.endsWith('.json')).sort()
const executable = files.filter((name) => /\.(js|ts)$/.test(name) && !/^index\./.test(name)).sort()
assert.deepEqual(snapshots.map((name) => name.slice(0, -5)), executable.map((name) => name.slice(0, -3)))
const latest = snapshots.at(-1)
assert.ok(latest, 'Expected a generated Payload schema snapshot.')
const migrated = JSON.parse(readFileSync(resolve(migrationDir, latest), 'utf8'))
const [{ default: config }, { getPayload }] = await Promise.all([
  import(pathToFileURL(resolve('src/payload.config.ts')).href),
  import(pathToFileURL(resolve('node_modules/payload/dist/index.js')).href),
])
const payload = await getPayload({ config, disableDBConnect: true, disableOnInit: true })
try {
  const { generateDrizzleJson, generateMigration } = payload.db.requireDrizzleKit()
  const current = await generateDrizzleJson(payload.db.schema)
  const pending = await generateMigration(migrated, current)
  assert.deepEqual(pending, [], 'The latest migration snapshot differs from the application schema.')
  const snapshotSHA256 = createHash('sha256').update(JSON.stringify(migrated)).digest('hex')
  console.log(JSON.stringify({ noPendingSchemaChanges: true, latest, snapshotSHA256 }))
} finally {
  await payload.destroy()
}
