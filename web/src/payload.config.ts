import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { s3Storage } from '@payloadcms/storage-s3'
import { buildConfig } from 'payload'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { requireCmsSettings } from './cms-settings'
import { schoolStaffMail } from './cms/staff-mail'
import { withStaffRecovery } from './cms/staff-recovery'
import { getSchoolCmsSchema } from './app/(payload)/school-schema'

const configDirectory = dirname(fileURLToPath(import.meta.url))
const settings = requireCmsSettings()
const schema = getSchoolCmsSchema()
if (!schema) throw new Error('Register the school CMS schema before initializing Payload.')

export default buildConfig({
  admin: {
    user: schema.staffCollection,
    importMap: {
      baseDir: configDirectory,
      importMapFile: resolve(configDirectory, 'app/(payload)/admin/importMap.js'),
    },
  },
  collections: schema.collections.map((collection) => collection.slug === schema.staffCollection
    ? withStaffRecovery(collection, { origin: settings.origin })
    : collection),
  email: schoolStaffMail(),
  globals: schema.globals,
  cookiePrefix: process.env.SCHOOL_V3_FAMILY === 'true' ? 'vasu-v3' : 'vasu-school',
  serverURL: settings.origin,
  csrf: [settings.origin],
  graphQL: { disable: true },
  db: postgresAdapter({
    pool: { connectionString: settings.databaseUrl },
    push: settings.pushLocalSchema,
  }),
  editor: lexicalEditor(),
  plugins: [
    s3Storage({
      bucket: settings.s3.bucket,
      useCompositePrefixes: true,
      config: {
        endpoint: settings.s3.endpoint,
        region: settings.s3.region,
        credentials: settings.s3.credentials,
        forcePathStyle: true,
      },
      collections: Object.fromEntries(
        schema.uploadCollections.map((slug) => [slug, { prefix: `school-media/${slug}` }]),
      ),
    }),
  ],
  secret: settings.secret,
  sharp,
  typescript: {
    autoGenerate: false,
    outputFile: resolve(configDirectory, 'payload-types.ts'),
  },
})
