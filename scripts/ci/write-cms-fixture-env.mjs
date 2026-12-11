import { randomBytes } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const random = () => randomBytes(24).toString('hex')
const password = random()
const pgPort = process.env.SCHOOL_LOCAL_POSTGRES_PORT ?? '35432'
const s3Port = process.env.SCHOOL_LOCAL_S3_PORT ?? '38333'
const subnet = process.env.SCHOOL_LOCAL_SUBNET ?? '10.252.228.0/28'
const scratch = new URL('../../.school-local/', import.meta.url)
const fixture = {
  SCHOOL_CMS_ENABLED: 'true',
  SCHOOL_CMS_ORIGIN: 'http://127.0.0.1:3300',
  SCHOOL_CMS_LOCAL_OWNER_SETUP: 'true',
  SCHOOL_LOCAL_POSTGRES_PASSWORD: password,
  SCHOOL_LOCAL_POSTGRES_PORT: pgPort,
  SCHOOL_LOCAL_S3_PORT: s3Port,
  SCHOOL_LOCAL_SUBNET: subnet,
  DATABASE_URL: `postgresql://vasu_school:${password}@127.0.0.1:${pgPort}/vasu_school`,
  PAYLOAD_SECRET: random(),
  S3_ENDPOINT: `http://127.0.0.1:${s3Port}`,
  S3_BUCKET: 'vasu-school-private',
  S3_REGION: 'us-east-1',
  S3_ACCESS_KEY_ID: random(),
  S3_SECRET_ACCESS_KEY: random(),
  CMS_TEST_APPLY_MIGRATIONS: 'true',
}
await mkdir(fileURLToPath(scratch), { recursive: true })
await writeFile(new URL('ci-cms.env', scratch),
  Object.entries(fixture).map(([name, value]) => `${name}=${value}`).join('\n') + '\n',
  { flag: 'wx', mode: 0o600 },
)
