'use strict'
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')

function profile({ env }) {
  assert.equal(new URL(env.DATABASE_URL).host, '127.0.0.1:35466')
  assert.equal(new URL(env.DATABASE_URL).pathname, '/school_v3')
  assert.equal(env.S3_ENDPOINT, 'http://127.0.0.1:38366')
  assert.equal(env.SCHOOL_CMS_ORIGIN, 'http://127.0.0.1:3433')
  assert.equal(env.SCHOOL_DIRECT_UPLOADS, 'false')
  assert.equal(env.SCHOOL_CMS_SCHEMA_PUSH, 'false')
  assert.equal(env.SCHOOL_CMS_LOCAL_OWNER_SETUP, 'false')
  assert.equal(env.SCHOOL_PUBLICATION_SCHEDULING, 'false')
}

function archive({ env }) {
  for (const file of [env.SCHOOL_PUBLISHED_ARTWORK_FILE, ...['published-home.json', 'published-site.json']
    .map(name => path.join(env.SCHOOL_PUBLISHED_ARCHIVE_DIR, name))]) {
    if (!JSON.parse(fs.readFileSync(file, 'utf8'))) throw Error('archive')
  }
  if (!fs.readdirSync(path.join(env.SCHOOL_PUBLISHED_ARCHIVE_DIR, 'derivatives')).length) throw Error('archive')
}

async function database({ env, web }) {
  const { Client } = require(path.join(web, 'node_modules/pg'))
  const db = new Client({ connectionString: env.DATABASE_URL, connectionTimeoutMillis: 3000, query_timeout: 5000 })
  try {
    await db.connect()
    const applied = new Set((await db.query('SELECT name FROM payload_migrations')).rows.map(row => row.name))
    // Check the schema required by the running build, even while the next version is being prepared.
    const manifest = path.join(web, '.next', 'school-migrations.ts')
    const expected = [...fs.readFileSync(fs.existsSync(manifest) ? manifest : path.join(web, 'src/migrations/index.ts'), 'utf8')
      .matchAll(/\bname:\s*['"]([\w-]+)['"]/g)].map(match => match[1])
    if (!expected.length || expected.some(name => !applied.has(name))) throw Error('migrations')
    const { rows } = await db.query("SELECT COUNT(*)::int AS pages, current_user AS account, has_schema_privilege('public','CREATE') AS ddl FROM school_content")
    if (rows[0].pages < 21 || rows[0].account !== 'school_web' || rows[0].ddl) throw Error('database')
    await db.query('SELECT revision FROM school_home_editions LIMIT 0')
  } finally {
    await db.end()
  }
}

async function buckets({ env, web }) {
  const { S3Client, HeadBucketCommand } = require(path.join(web, 'node_modules/@aws-sdk/client-s3'))
  const s3 = new S3Client({
    endpoint: env.S3_ENDPOINT, region: env.S3_REGION, forcePathStyle: true, maxAttempts: 1,
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
  })
  try {
    for (const Bucket of [env.S3_BUCKET, 'school-v3-pending']) {
      await s3.send(new HeadBucketCommand({ Bucket }), { abortSignal: AbortSignal.timeout(3500) })
      const result = await fetch(env.S3_ENDPOINT + '/' + Bucket + '/?list-type=2', {
        redirect: 'manual', signal: AbortSignal.timeout(3500),
      })
      await result.body?.cancel()
      if (result.status !== 403) throw Error('storage privacy')
    }
  } finally {
    s3.destroy()
  }
}

async function readiness(settings) {
  profile(settings)
  archive(settings)
  await database(settings)
  await buckets(settings)
}

module.exports = Object.assign(readiness, { profile, archive, database, buckets })
