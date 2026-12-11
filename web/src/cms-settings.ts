function readUrl(value: string | undefined, protocols: readonly string[]) {
  if (!value) return undefined

  try {
    const url = new URL(value)
    return protocols.includes(url.protocol) && url.hostname ? url : undefined
  } catch {
    return undefined
  }
}

function isLoopback(url: URL) {
  return url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '[::1]'
}

function readCmsSettings() {
  if (process.env.SCHOOL_CMS_ENABLED !== 'true') return undefined

  const secret = process.env.PAYLOAD_SECRET?.trim()
  const database = readUrl(process.env.DATABASE_URL, ['postgres:', 'postgresql:'])
  const origin = readUrl(process.env.SCHOOL_CMS_ORIGIN, ['https:', 'http:'])
  const endpoint = readUrl(process.env.S3_ENDPOINT, ['https:', 'http:'])
  const region = process.env.S3_REGION?.trim()
  const bucket = process.env.S3_BUCKET?.trim()
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim()
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim()

  if (!secret || secret.length < 32 || !database?.username || !database.password ||
    !origin || !endpoint || !region || !bucket || !accessKeyId || !secretAccessKey) {
    return undefined
  }

  if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash ||
    endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    return undefined
  }

  if ((origin.protocol === 'http:' && !isLoopback(origin)) ||
    (endpoint.protocol === 'http:' && !isLoopback(endpoint))) {
    return undefined
  }

  return {
    secret,
    origin: origin.origin,
    databaseUrl: database.href,
    pushLocalSchema: process.env.NODE_ENV === 'development' &&
      process.env.SCHOOL_CMS_SCHEMA_PUSH === 'true' &&
      isLoopback(database) && isLoopback(origin),
    allowLocalOwnerSetup: process.env.NODE_ENV === 'development' &&
      process.env.SCHOOL_CMS_LOCAL_OWNER_SETUP === 'true' &&
      isLoopback(database) && isLoopback(origin),
    s3: {
      endpoint: endpoint.href,
      region,
      bucket,
      credentials: { accessKeyId, secretAccessKey },
    },
  }
}

export function isCmsConfigured() {
  return readCmsSettings() !== undefined
}

export function requireCmsSettings() {
  const settings = readCmsSettings()
  if (!settings) {
    throw new Error(
      'School CMS requires SCHOOL_CMS_ENABLED=true, a strong PAYLOAD_SECRET, DATABASE_URL, ' +
      'SCHOOL_CMS_ORIGIN, and private S3 endpoint, region, bucket and credentials.',
    )
  }
  return settings
}

export function canRegisterFirstUserLocally() {
  return readCmsSettings()?.allowLocalOwnerSetup === true
}

export function useLocalTeacherPreviewBaseline(settings: {
  origin: string
  databaseUrl: string
  s3: { endpoint: string }
}) {
  return process.env.NODE_ENV === 'development' && process.env.SCHOOL_TEACHER_PREVIEW_DEV === '1' &&
    [settings.origin, settings.databaseUrl, settings.s3.endpoint].every((destination) => isLoopback(new URL(destination)))
}
