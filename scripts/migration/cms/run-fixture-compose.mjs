import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { setTimeout as pause } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const root = new URL('../../../', import.meta.url)
const requireWeb = createRequire(new URL('web/package.json', root))
const { HeadBucketCommand, S3Client } = requireWeb('@aws-sdk/client-s3')
const { Client } = requireWeb('pg')
const secret = () => randomBytes(32).toString('hex')
const run = randomBytes(6).toString('hex')
const database = 'school_import_fixture_' + run
const bucket = database.replaceAll('_', '-')
const project = 'school-editable-import-' + run

const fixture = {
  ...process.env,
  SCHOOL_LOCAL_POSTGRES_PASSWORD: secret(),
  SCHOOL_LOCAL_POSTGRES_PORT: '0',
  SCHOOL_LOCAL_S3_PORT: '0',
  SCHOOL_LOCAL_SUBNET: process.env.EDITABLE_IMPORT_FIXTURE_SUBNET ?? '10.252.246.0/28',
  S3_ACCESS_KEY_ID: secret(),
  S3_SECRET_ACCESS_KEY: secret(),
  S3_BUCKET: bucket,
  S3_REGION: 'us-east-1',
}

function compose(args, { capture = false } = {}) {
  const result = spawnSync('docker', [
    'compose', '--project-name', project, '--file', fileURLToPath(new URL('ops/local/compose.yaml', root)),
    ...args,
  ], { env: fixture, stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit', encoding: 'utf8' })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error('Disposable Compose command failed: ' + args[0])
  return result.stdout?.trim()
}

function port(service, internal) {
  const address = compose(['port', service, internal], { capture: true })
  const portNumber = /^127\.0\.0\.1:(\d+)$/.exec(address)?.[1]
  assert.ok(portNumber && Number(portNumber) > 0, 'Expected an ephemeral loopback port for ' + service)
  return portNumber
}

async function waitForPostgres(postgresPort) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const client = new Client({
      host: '127.0.0.1', port: Number(postgresPort), database: 'postgres', user: 'vasu_school',
      password: fixture.SCHOOL_LOCAL_POSTGRES_PASSWORD, connectionTimeoutMillis: 3000,
    })
    try {
      await client.connect()
      return
    } catch {
      await pause(750)
    } finally {
      await client.end().catch(() => {})
    }
  }
  throw new Error('Disposable PostgreSQL server did not become ready on its host port')
}
async function waitForBucket(endpoint) {
  const client = new S3Client({
    endpoint, region: fixture.S3_REGION, forcePathStyle: true, maxAttempts: 1,
    credentials: { accessKeyId: fixture.S3_ACCESS_KEY_ID, secretAccessKey: fixture.S3_SECRET_ACCESS_KEY },
  })
  try {
    for (let attempt = 0; attempt < 30; attempt++) {
      try {
        await client.send(new HeadBucketCommand({ Bucket: bucket }), { abortSignal: AbortSignal.timeout(2000) })
        return
      } catch {
        await pause(500)
      }
    }
    throw new Error('Disposable object bucket did not become ready')
  } finally {
    client.destroy()
  }
}

try {
  compose(['up', '--detach'])
  const postgresPort = port('postgres', '5432')
  const objectPort = port('objects', '8333')
  const endpoint = 'http://127.0.0.1:' + objectPort
  await Promise.all([waitForPostgres(postgresPort), waitForBucket(endpoint)])
  compose(['exec', '-T', 'postgres', 'createdb', '-U', 'vasu_school', database])

  const result = spawnSync(process.execPath, [
    '--import', new URL('web/node_modules/tsx/dist/loader.mjs', root).href,
    fileURLToPath(new URL('editable-import.integration.mjs', import.meta.url)),
  ], {
    stdio: 'inherit',
    env: {
      ...fixture,
      DATABASE_URL: 'postgresql://vasu_school:' + fixture.SCHOOL_LOCAL_POSTGRES_PASSWORD +
        '@127.0.0.1:' + postgresPort + '/' + database,
      PAYLOAD_SECRET: secret(),
      SCHOOL_CMS_ENABLED: 'true',
      SCHOOL_CMS_ORIGIN: 'http://127.0.0.1:3375',
      SCHOOL_CMS_SCHEMA_PUSH: 'false',
      SCHOOL_CMS_LOCAL_OWNER_SETUP: 'false',
      S3_ENDPOINT: endpoint,
    },
  })
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
} finally {
  compose(['down', '--volumes'])
}
