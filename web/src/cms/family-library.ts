import 'server-only'
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { createHash } from 'node:crypto'
import { requireCmsSettings } from '../cms-settings'
import { filePrefix } from '../domain/family'
import { priorPending } from './family-archive'
import type { homeEditor } from './family'

type Editor = NonNullable<Awaited<ReturnType<typeof homeEditor>>>

export async function listLibrary({ payload, record }: Editor) {
  const { rows } = await payload.db.pool.query<{
    file_key: string; is_pdf: boolean; created_at: Date; original_name: string | null
    bytes: number; width: number; height: number
  }>(`
    SELECT f.file_key,f.is_pdf,f.created_at,o.original_name,
      COALESCE(o.bytes,m.filesize,0) AS bytes,m.width,m.height
    FROM school_home_files f
    JOIN private_media m ON m.id = f.media_id AND m.record_id = f.record_id
    LEFT JOIN LATERAL (
      SELECT original_name,bytes FROM school_home_originals
      WHERE file_key=f.file_key ORDER BY created_at DESC LIMIT 1
    ) o ON true
    WHERE f.record_id=$1 ORDER BY f.created_at DESC`, [record])
  const pending = await priorPending(payload.db.pool, record)
  return { items: rows.map(row => ({
    pending: pending.has(filePrefix + row.file_key + '.webp'),
    src: filePrefix + row.file_key + (row.is_pdf ? '.pdf' : '.webp'),
    name: row.original_name || row.file_key.slice(0, 8) + (row.is_pdf ? '.pdf' : '.webp'),
    bytes: Number(row.bytes), width: Number(row.width), height: Number(row.height), created: row.created_at,
  })) }
}

// Originals have no public route or Payload file record. Distinct originals can
// produce the same stripped WebP, so keep each checksum outside that derivative.
export async function retainOriginal({ payload, record, staff }: Editor, key: string, file: File, bytes: Buffer) {
  const checksum = createHash('sha256').update(bytes).digest('hex')
  const { s3 } = requireCmsSettings()
  const storage = new S3Client({
    region: s3.region, credentials: s3.credentials, endpoint: s3.endpoint, forcePathStyle: true,
    maxAttempts: 2, requestChecksumCalculation: 'WHEN_REQUIRED',
  })
  try {
    await storage.send(new PutObjectCommand({
      Bucket: s3.bucket, Key: 'home-originals/v1/' + record + '/' + checksum, Body: bytes,
      ContentType: 'application/octet-stream', CacheControl: 'private, no-store',
    }), { abortSignal: AbortSignal.timeout(20000) })
  } finally { storage.destroy() }
  const name = file.name.split(/[\\/]/u).pop()?.replace(/[\p{Cc}\p{Cf}]/gu, '').slice(0, 180) || 'Upload'
  await payload.db.pool.query(`
    INSERT INTO school_home_originals(file_key,checksum,bytes,staff_id,original_name)
    VALUES ($1,$2,$3,$4,$5) ON CONFLICT (file_key, checksum) DO NOTHING`,
  [key, checksum, bytes.length, staff.id, name])
  return name
}
