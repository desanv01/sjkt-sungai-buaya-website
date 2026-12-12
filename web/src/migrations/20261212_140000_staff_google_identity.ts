import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE school_google_staff_identity (
      staff_id integer PRIMARY KEY REFERENCES school_staff(id) ON DELETE CASCADE,
      subject text UNIQUE NOT NULL
    );
    CREATE TABLE school_google_staff_invite (
      staff_id integer PRIMARY KEY REFERENCES school_staff(id) ON DELETE CASCADE,
      token_hash text UNIQUE NOT NULL,
      invited_email text NOT NULL,
      expires_at timestamptz NOT NULL
    );
    CREATE TABLE school_google_auth_flow (
      state_hash text PRIMARY KEY,
      browser_hash text UNIQUE NOT NULL,
      nonce text NOT NULL,
      verifier text NOT NULL,
      invite_hash text,
      return_to text NOT NULL,
      expires_at timestamptz NOT NULL
    );
    CREATE TABLE school_google_pending_invite (
      browser_hash text PRIMARY KEY,
      token_hash text NOT NULL,
      subject text NOT NULL,
      email text NOT NULL,
      expires_at timestamptz NOT NULL
    );
    CREATE TABLE school_google_staff_session (
      token_hash text PRIMARY KEY,
      staff_id integer NOT NULL REFERENCES school_staff(id) ON DELETE CASCADE,
      created_at timestamptz NOT NULL DEFAULT now(),
      touched_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX school_google_staff_session_staff_idx ON school_google_staff_session(staff_id);
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE school_google_staff_session, school_google_pending_invite,
      school_google_auth_flow, school_google_staff_invite, school_google_staff_identity;
  `)
}
