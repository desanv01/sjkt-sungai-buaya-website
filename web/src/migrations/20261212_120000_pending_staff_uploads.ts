import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE school_pending_staff_uploads (
      id uuid PRIMARY KEY,
      staff_id integer NOT NULL,
      record_id integer NOT NULL,
      kind varchar(8) NOT NULL CHECK (kind IN ('photo', 'document')),
      alt varchar(300) NOT NULL,
      bytes integer NOT NULL CHECK (bytes BETWEEN 1 AND 10485760),
      checksum char(64) NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz NOT NULL,
      rejected boolean NOT NULL DEFAULT false,
      media_id integer,
      cleaned_at timestamptz
    );
    CREATE INDEX school_pending_upload_staff_idx ON school_pending_staff_uploads (staff_id, created_at);
    CREATE INDEX school_pending_upload_expiry_idx ON school_pending_staff_uploads (expires_at) WHERE cleaned_at IS NULL;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    LOCK TABLE school_pending_staff_uploads IN ACCESS EXCLUSIVE MODE;
  `)
  const pending = await db.execute(sql`SELECT 1 FROM school_pending_staff_uploads WHERE cleaned_at IS NULL LIMIT 1`)
  if (pending.rows.length) throw new Error('Clean up remaining pending uploads before reversing this migration.')
  await db.execute(sql`DROP TABLE school_pending_staff_uploads`)
}
