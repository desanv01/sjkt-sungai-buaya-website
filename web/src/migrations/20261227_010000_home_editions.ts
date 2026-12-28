import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

// Immutable cuts of the shared homepage. Publication always references an already reviewed cut.
export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`
    CREATE TABLE school_home_editions (
      revision integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      record_id integer NOT NULL,
      staff_id integer NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      state text NOT NULL CHECK (state IN ('draft','review','published')),
      document jsonb NOT NULL CHECK (jsonb_typeof(document)='object'),
      source_revision integer REFERENCES school_home_editions(revision)
    );
    CREATE INDEX school_home_editions_record ON school_home_editions(record_id,revision DESC);
    CREATE INDEX school_home_editions_live ON school_home_editions(record_id,revision DESC)
      WHERE state = 'published';
    CREATE TABLE school_home_files (
      file_key uuid PRIMARY KEY,
      media_id integer NOT NULL,
      record_id integer NOT NULL,
      staff_id integer NOT NULL,
      is_pdf boolean NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE(record_id, media_id)
    );
  `)
}

export async function down({ db }: MigrateDownArgs) {
  await db.execute(sql`DROP TABLE school_home_files, school_home_editions`)
}
