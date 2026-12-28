import 'server-only'
import type { Pool, PoolClient } from 'pg'
import type { HomeReview } from '@/domain/home-review'

// Only after homeEditor() or an access-scoped readWorkflowRecord(). A single
// statement pins all four heads. Never expose staff email or draft content.
export async function readHomeReview(db: Pool | PoolClient, record: number): Promise<HomeReview> {
  const {rows:[home]} = await db.query<HomeReview>(`
    SELECT p.parent_id AS record, p.id AS page,
      COALESCE((SELECT max(id) FROM _school_content_v WHERE parent_id=$1 AND version__status='published'),0) AS "livePage",
      COALESCE(b.revision,0) AS board,
      COALESCE((SELECT max(revision) FROM school_home_editions WHERE record_id=$1 AND state='published'),0) AS "liveBoard",
      COALESCE(NULLIF(p_author.name,''),'#'||p.version_author_id) AS "pageOwner",
      COALESCE(NULLIF(b_author.name,''),'#'||b.staff_id) AS "boardOwner"
    FROM _school_content_v p
    LEFT JOIN LATERAL (SELECT revision, staff_id FROM school_home_editions
      WHERE record_id=$1 ORDER BY revision DESC LIMIT 1) b ON true
    LEFT JOIN school_staff p_author ON p_author.id=p.version_author_id
    LEFT JOIN school_staff b_author ON b_author.id=b.staff_id
    WHERE p.parent_id=$1 AND p.version_kind='home' AND p.version_pathname='/'
    ORDER BY p.id DESC LIMIT 1`, [record])
  if (!home) throw new Error('Home revision unavailable.')
  return home
}
