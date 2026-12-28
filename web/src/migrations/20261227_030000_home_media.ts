import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS school_home_originals (
      file_key uuid NOT NULL REFERENCES school_home_files(file_key),
      checksum text NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
      original_name text NOT NULL,
      bytes integer NOT NULL CHECK (bytes BETWEEN 1 AND 10485760),
      staff_id integer NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (file_key, checksum)
    );
    CREATE TABLE IF NOT EXISTS school_video_proof (
      staff_id integer PRIMARY KEY,
      record_id integer NOT NULL,
      clip bytea NOT NULL CHECK (octet_length(clip) BETWEEN 1 AND 65536),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
  `)
}

export async function down({ db }: MigrateDownArgs) {
  await db.execute(sql`DROP TABLE IF EXISTS school_video_proof, school_home_originals`)
}
