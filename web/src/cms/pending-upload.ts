import { createHash, randomUUID } from 'node:crypto'
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client, S3ServiceException } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import type { Payload } from 'payload'
import { requireCmsSettings } from '../cms-settings'
import type { UploadKind } from './staff-upload'

const urlSeconds = 180
const ttlMinutes = 10
const putHeaders = { 'Content-Type': 'application/octet-stream' }
const prefix = 'school-pending/v1/'

type PreparedUpload = { record: number; kind: UploadKind; alt: string; bytes: number; checksum: string }
type PendingUpload = {
  id: string; record_id: number; kind: UploadKind; alt: string; bytes: number; checksum: string; media_id: number | null
}

export function pendingStorageEnabled() {
  return process.env.SCHOOL_DIRECT_UPLOADS === 'true'
}

let remote: ReturnType<typeof buildConnection> | undefined

function buildConnection() {
  const { s3 } = requireCmsSettings()
  const bucket = process.env.SCHOOL_PENDING_UPLOAD_BUCKET?.trim()
  const accessKeyId = process.env.SCHOOL_PENDING_UPLOAD_ACCESS_KEY_ID?.trim()
  const secretAccessKey = process.env.SCHOOL_PENDING_UPLOAD_SECRET_ACCESS_KEY?.trim()
  if (!bucket || bucket === s3.bucket || bucket === process.env.SCHOOL_ARCHIVE_BUCKET || !accessKeyId || !secretAccessKey) {
    throw new Error('Pending uploads require a separate private bucket and write credentials.')
  }
  return {
    bucket,
    client: new S3Client({
      endpoint: s3.endpoint, region: s3.region, forcePathStyle: true, maxAttempts: 2,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      credentials: { accessKeyId, secretAccessKey },
    }),
  }
}

function connection() {
  return remote ??= buildConnection()
}

function target(id: string) {
  return { Bucket: connection().bucket, Key: prefix + id }
}

function missing(error: unknown) {
  return error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404
}

export async function readUploadJson(request: Request) {
  const reader = request.body?.getReader()
  if (!reader || request.headers.get('content-type')?.split(';')[0] !== 'application/json') return
  const decoder = new TextDecoder()
  let size = 0
  let json = ''
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.byteLength
      if (size > 4096) {
        await reader.cancel()
        return
      }
      json += decoder.decode(chunk.value, { stream: true })
    }
    const input: unknown = JSON.parse(json + decoder.decode())
    return input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : undefined
  } catch {
    return undefined
  } finally {
    reader.releaseLock()
  }
}

export async function preparePendingUpload(payload: Payload, staffId: number, input: PreparedUpload) {
  const id = randomUUID()
  const url = await getSignedUrl(connection().client, new PutObjectCommand({
    ...target(id), ContentLength: input.bytes, ContentType: putHeaders['Content-Type'],
  }), { expiresIn: urlSeconds, signableHeaders: new Set(['content-length', 'content-type']) })
  const db = await payload.db.pool.connect()
  try {
    await db.query('BEGIN')
    await db.query('SELECT pg_advisory_xact_lock(14819159, $1::integer)', [staffId])
    const { rowCount } = await db.query(`
      INSERT INTO school_pending_staff_uploads (id, staff_id, record_id, kind, alt, bytes, checksum, expires_at)
      SELECT $1, $2, $3, $4, $5, $6, $7, now() + make_interval(mins => $8)
      WHERE (SELECT count(*) FROM school_pending_staff_uploads
        WHERE staff_id = $2 AND created_at > now() - interval '10 minutes') < 12
      AND (SELECT count(*) FROM school_pending_staff_uploads
        WHERE staff_id = $2 AND expires_at > now() AND media_id IS NULL AND NOT rejected) < 4
    `, [id, staffId, input.record, input.kind, input.alt, input.bytes, input.checksum, ttlMinutes])
    await db.query('COMMIT')
    if (rowCount !== 1) return
    return { mode: 'direct', id, url, headers: putHeaders }
  } catch (error) {
    await db.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    db.release()
  }
}

export async function inspectPendingUpload(payload: Payload, staffId: number, id: string) {
  const { rows: [row] } = await payload.db.pool.query<PendingUpload>(`
    SELECT id, record_id, kind, alt, bytes, checksum, media_id FROM school_pending_staff_uploads
    WHERE id = $1 AND staff_id = $2 AND expires_at > now() AND NOT rejected
  `, [id, staffId])
  return row
}

export async function readPendingBytes(pending: PendingUpload) {
  const options = { abortSignal: AbortSignal.timeout(15_000) }
  const { client } = connection()
  try {
    const head = await client.send(new HeadObjectCommand(target(pending.id)), options)
    if (head.ContentLength !== pending.bytes) return 'invalid'
    const result = await client.send(new GetObjectCommand({ ...target(pending.id), IfMatch: head.ETag }), options)
    if (!result.Body) return 'missing'
    const reader = result.Body.transformToWebStream().getReader()
    try {
      if (result.ContentLength !== pending.bytes) return 'invalid'
      const bytes = Buffer.alloc(pending.bytes)
      let size = 0
      while (true) {
        const chunk = await reader.read()
        if (chunk.done) break
        if (size + chunk.value.length > bytes.length) return 'invalid'
        bytes.set(chunk.value, size)
        size += chunk.value.length
      }
      if (size !== bytes.length || createHash('sha256').update(bytes).digest('hex') !== pending.checksum) return 'invalid'
      return bytes
    } finally {
      await reader.cancel().catch(() => undefined)
      reader.releaseLock()
    }
  } catch (error) {
    if (missing(error) || (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 412)) return 'missing'
    throw error
  }
}

async function deletePendingObject(id: string) {
  await connection().client.send(new DeleteObjectCommand(target(id)), { abortSignal: AbortSignal.timeout(10_000) })
}

async function bestEffortDelete(id: string) {
  // The sweep deletes it again after the PUT signature expires.
  await deletePendingObject(id).catch(() => undefined)
}

export async function rejectPendingUpload(payload: Payload, id: string) {
  await payload.db.pool.query('UPDATE school_pending_staff_uploads SET rejected = true WHERE id = $1 AND media_id IS NULL', [id])
  await bestEffortDelete(id)
}

export async function completePendingUpload(payload: Payload, id: string, mediaId: number) {
  await payload.db.pool.query('UPDATE school_pending_staff_uploads SET media_id = $2 WHERE id = $1', [id, mediaId])
  await bestEffortDelete(id)
}

export async function sweepPendingUploads(payload: Payload) {
  if (!pendingStorageEnabled()) return { removed: 0, failed: 0 }
  const { rows } = await payload.db.pool.query<{ id: string }>(`
    SELECT id FROM school_pending_staff_uploads WHERE expires_at <= now() AND cleaned_at IS NULL
    ORDER BY expires_at LIMIT 24
  `)
  const results = await Promise.allSettled(rows.map(async ({ id }) => {
    await deletePendingObject(id)
    await payload.db.pool.query('UPDATE school_pending_staff_uploads SET cleaned_at = now() WHERE id = $1', [id])
  }))
  await payload.db.pool.query(`
    DELETE FROM school_pending_staff_uploads WHERE id IN (
      SELECT id FROM school_pending_staff_uploads WHERE cleaned_at < now() - interval '1 day' LIMIT 250
    )
  `)
  const removed = results.filter(({ status }) => status === 'fulfilled').length
  return { removed, failed: rows.length - removed }
}
