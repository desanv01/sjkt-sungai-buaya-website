import 'server-only'
import type { Pool, PoolClient } from 'pg'
import { archiveChoices, pendingSources, sharedPictures } from '../domain/family-archive'
import { filePrefix, type Board, type PendingPhoto } from '../domain/family'
import { readPublishedArchive, readPublishedArchiveImage } from '../lib/public/published-archive'
import { readReleaseIndex } from '../lib/public/read-release-index'
import { effectiveArchive } from '../lib/public/release-routing'
import { isPublishedArchiveAsset } from '../lib/public/released-media'
import { EditionError } from './family-input'
import { photoDecisions } from './home-photo-consent'

export async function schoolArchive() {
  const [archive, routes] = await Promise.all([readPublishedArchive(),readReleaseIndex('ms')])
  return archive ? archiveChoices(effectiveArchive(routes,archive.pages),archive.media,routes) : []
}

export async function archiveCopy(form:FormData) {
  const src = form.get('archive')
  if (typeof src !== 'string' || form.get('permission') !== 'confirmed' || form.has('file')) {
    throw new EditionError('Confirm permission to use this school photo.')
  }
  // Rebuild visibility on POST. Neither an old browser result nor a raw
  // derivative checksum is authority to copy a withdrawn photo.
  const row = (await schoolArchive()).find(item => item.src === src)
  const archive = await readPublishedArchive()
  const name = src.split('/').pop()!
  const missing = () => new EditionError('This archive photo is no longer available.',404)
  if (!row || !archive || !await isPublishedArchiveAsset(archive,name)) throw missing()
  const bytes = await readPublishedArchiveImage(name,archive.media[name])
  if (!bytes) throw missing()
  return new File([new Uint8Array(bytes)],row.sources[0].page.slice(0,130) + '-' + name.slice(0,10) + '.webp',{type:'image/webp'})
}

// Removing a pending placement is not a permission grant. Retain the latest
// explicit decision per source across draft changes, including deleted posts.
export async function pendingPhotos(db:Pool|PoolClient,record:number) {
  const result = await db.query<PendingPhoto>(`
    WITH home_record AS (SELECT $1::integer AS id), ${photoDecisions}
    SELECT latest.src, COALESCE(o.original_name,replace(latest.src,$2,'')) AS name
    FROM latest
    LEFT JOIN school_home_files f ON f.record_id=$1 AND $2 || f.file_key::text || '.webp'=latest.src
    LEFT JOIN LATERAL (
      SELECT original_name FROM school_home_originals WHERE file_key=f.file_key ORDER BY created_at DESC LIMIT 1
    ) o ON true WHERE latest.pending`,[record,filePrefix])
  return result.rows
}

export async function priorPending(db:Pool|PoolClient,record:number) {
  return new Set((await pendingPhotos(db,record)).map(row=>row.src))
}

export async function checkSharedConsent(db:PoolClient,record:number,board:Board) {
  const shared = sharedPictures(board)
  if (!shared.size) return
  const pending = pendingSources(board,await priorPending(db,record))
  for (const src of shared) if (pending.has(src)) throw new EditionError('Pending photo permission.')
}
