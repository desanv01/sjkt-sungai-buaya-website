import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE school_visit_totals (
      mode text PRIMARY KEY CHECK (mode IN ('production', 'test')),
      total bigint NOT NULL DEFAULT 0 CHECK (total >= 0),
      started_at timestamptz NOT NULL,
      current_minute timestamptz,
      minute_visits integer NOT NULL DEFAULT 0
    );

    CREATE TABLE school_visit_sessions (
      mode text NOT NULL REFERENCES school_visit_totals(mode) ON DELETE CASCADE,
      digest text NOT NULL CHECK (digest ~ '^[a-f0-9]{64}$'),
      last_activity_at timestamptz NOT NULL,
      PRIMARY KEY (mode, digest)
    );

    CREATE INDEX school_visit_sessions_expiry_idx ON school_visit_sessions (mode, last_activity_at);

    CREATE FUNCTION school_record_visit(p_mode text, p_digest text, p_started_at timestamptz)
    RETURNS TABLE (total bigint, started_at timestamptz)
    LANGUAGE plpgsql
    AS $function$
    DECLARE
      v_now timestamptz;
      v_minute timestamptz;
      v_previous_activity timestamptz;
      v_counter school_visit_totals%ROWTYPE;
    BEGIN
      IF p_started_at > clock_timestamp() THEN
        RETURN;
      END IF;

      INSERT INTO school_visit_totals (mode, started_at)
        VALUES (p_mode, p_started_at) ON CONFLICT (mode) DO NOTHING;

      -- Serialize activity and totals together, including the first requests for a shared key.
      SELECT * INTO v_counter FROM school_visit_totals AS totals
        WHERE totals.mode = p_mode FOR UPDATE;
      v_now := clock_timestamp();
      v_minute := date_trunc('minute', v_now);

      DELETE FROM school_visit_sessions AS sessions
        WHERE (sessions.mode, sessions.digest) IN (
          SELECT expired.mode, expired.digest FROM school_visit_sessions AS expired
          WHERE expired.mode = p_mode AND expired.last_activity_at < v_now - interval '30 minutes'
          ORDER BY expired.last_activity_at LIMIT 64
        );

      SELECT sessions.last_activity_at INTO v_previous_activity FROM school_visit_sessions AS sessions
        WHERE sessions.mode = p_mode AND sessions.digest = p_digest;

      IF v_previous_activity IS NULL OR v_previous_activity <= v_now - interval '30 minutes' THEN
        -- A global ceiling limits anonymous inflation without retaining device or network data.
        IF v_counter.current_minute = v_minute AND v_counter.minute_visits >= 600 THEN
          RETURN QUERY SELECT v_counter.total, v_counter.started_at;
          RETURN;
        END IF;

        UPDATE school_visit_totals AS totals SET
          total = totals.total + 1,
          current_minute = v_minute,
          minute_visits = CASE WHEN totals.current_minute = v_minute THEN totals.minute_visits + 1 ELSE 1 END
        WHERE totals.mode = p_mode RETURNING totals.* INTO v_counter;
      END IF;

      INSERT INTO school_visit_sessions (mode, digest, last_activity_at)
        VALUES (p_mode, p_digest, v_now)
      ON CONFLICT (mode, digest) DO UPDATE SET last_activity_at = EXCLUDED.last_activity_at;

      RETURN QUERY SELECT v_counter.total, v_counter.started_at;
    END;
    $function$;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP FUNCTION school_record_visit(text, text, timestamptz);
    DROP TABLE school_visit_sessions;
    DROP TABLE school_visit_totals;
  `)
}