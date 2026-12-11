import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TYPE "public"."enum_school_content_event_timing" AS ENUM('historical', 'all-day', 'timed');
    CREATE TYPE "public"."enum_school_content_event_precision" AS ENUM('day', 'year', 'unknown');
    CREATE TYPE "public"."enum__school_content_v_version_event_timing" AS ENUM('historical', 'all-day', 'timed');
    CREATE TYPE "public"."enum__school_content_v_version_event_precision" AS ENUM('day', 'year', 'unknown');
    ALTER TYPE "public"."enum_school_content_kind" ADD VALUE 'event' BEFORE 'profile';
    ALTER TYPE "public"."enum__school_content_v_version_kind" ADD VALUE 'event' BEFORE 'profile';
    ALTER TABLE "school_content" ADD COLUMN "event_timing" "enum_school_content_event_timing";
    ALTER TABLE "school_content" ADD COLUMN "event_precision" "enum_school_content_event_precision";
    ALTER TABLE "school_content" ADD COLUMN "event_year" numeric;
    ALTER TABLE "school_content" ADD COLUMN "event_starts_on" varchar;
    ALTER TABLE "school_content" ADD COLUMN "event_ends_on" varchar;
    ALTER TABLE "school_content" ADD COLUMN "event_starts_local" varchar;
    ALTER TABLE "school_content" ADD COLUMN "event_ends_local" varchar;
    ALTER TABLE "school_content" ADD COLUMN "event_summary_ms" varchar;
    ALTER TABLE "school_content" ADD COLUMN "event_summary_ta" varchar;
    ALTER TABLE "school_content" ADD COLUMN "event_venue_ms" varchar;
    ALTER TABLE "school_content" ADD COLUMN "event_venue_ta" varchar;
    ALTER TABLE "_school_content_v" ADD COLUMN "version_event_timing" "enum__school_content_v_version_event_timing";
    ALTER TABLE "_school_content_v" ADD COLUMN "version_event_precision" "enum__school_content_v_version_event_precision";
    ALTER TABLE "_school_content_v" ADD COLUMN "version_event_year" numeric;
    ALTER TABLE "_school_content_v" ADD COLUMN "version_event_starts_on" varchar;
    ALTER TABLE "_school_content_v" ADD COLUMN "version_event_ends_on" varchar;
    ALTER TABLE "_school_content_v" ADD COLUMN "version_event_starts_local" varchar;
    ALTER TABLE "_school_content_v" ADD COLUMN "version_event_ends_local" varchar;
    ALTER TABLE "_school_content_v" ADD COLUMN "version_event_summary_ms" varchar;
    ALTER TABLE "_school_content_v" ADD COLUMN "version_event_summary_ta" varchar;
    ALTER TABLE "_school_content_v" ADD COLUMN "version_event_venue_ms" varchar;
    ALTER TABLE "_school_content_v" ADD COLUMN "version_event_venue_ta" varchar;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`LOCK TABLE "school_content", "_school_content_v" IN ACCESS EXCLUSIVE MODE`)
  const populated = await db.execute(sql`
    SELECT 1 FROM "school_content"
     WHERE "kind" = 'event'
        OR "event_timing" IS NOT NULL
        OR "event_precision" IS NOT NULL
        OR "event_year" IS NOT NULL
        OR "event_starts_on" IS NOT NULL
        OR "event_ends_on" IS NOT NULL
        OR "event_starts_local" IS NOT NULL
        OR "event_ends_local" IS NOT NULL
        OR "event_summary_ms" IS NOT NULL
        OR "event_summary_ta" IS NOT NULL
        OR "event_venue_ms" IS NOT NULL
        OR "event_venue_ta" IS NOT NULL
    UNION ALL
    SELECT 1 FROM "_school_content_v"
     WHERE "version_kind" = 'event'
        OR "version_event_timing" IS NOT NULL
        OR "version_event_precision" IS NOT NULL
        OR "version_event_year" IS NOT NULL
        OR "version_event_starts_on" IS NOT NULL
        OR "version_event_ends_on" IS NOT NULL
        OR "version_event_starts_local" IS NOT NULL
        OR "version_event_ends_local" IS NOT NULL
        OR "version_event_summary_ms" IS NOT NULL
        OR "version_event_summary_ta" IS NOT NULL
        OR "version_event_venue_ms" IS NOT NULL
        OR "version_event_venue_ta" IS NOT NULL
    LIMIT 1
  `)
  if (populated.rows.length) throw new Error('Preserve calendar records and revisions before reversing this migration.')
  await db.execute(sql`
    ALTER TABLE "school_content" ALTER COLUMN "kind" SET DATA TYPE text;
    DROP TYPE "public"."enum_school_content_kind";
    CREATE TYPE "public"."enum_school_content_kind" AS ENUM('home', 'page', 'notice', 'activity', 'profile');
    ALTER TABLE "school_content" ALTER COLUMN "kind" SET DATA TYPE "public"."enum_school_content_kind" USING "kind"::"public"."enum_school_content_kind";
    ALTER TABLE "_school_content_v" ALTER COLUMN "version_kind" SET DATA TYPE text;
    DROP TYPE "public"."enum__school_content_v_version_kind";
    CREATE TYPE "public"."enum__school_content_v_version_kind" AS ENUM('home', 'page', 'notice', 'activity', 'profile');
    ALTER TABLE "_school_content_v" ALTER COLUMN "version_kind" SET DATA TYPE "public"."enum__school_content_v_version_kind" USING "version_kind"::"public"."enum__school_content_v_version_kind";
    ALTER TABLE "school_content" DROP COLUMN "event_timing";
    ALTER TABLE "school_content" DROP COLUMN "event_precision";
    ALTER TABLE "school_content" DROP COLUMN "event_year";
    ALTER TABLE "school_content" DROP COLUMN "event_starts_on";
    ALTER TABLE "school_content" DROP COLUMN "event_ends_on";
    ALTER TABLE "school_content" DROP COLUMN "event_starts_local";
    ALTER TABLE "school_content" DROP COLUMN "event_ends_local";
    ALTER TABLE "school_content" DROP COLUMN "event_summary_ms";
    ALTER TABLE "school_content" DROP COLUMN "event_summary_ta";
    ALTER TABLE "school_content" DROP COLUMN "event_venue_ms";
    ALTER TABLE "school_content" DROP COLUMN "event_venue_ta";
    ALTER TABLE "_school_content_v" DROP COLUMN "version_event_timing";
    ALTER TABLE "_school_content_v" DROP COLUMN "version_event_precision";
    ALTER TABLE "_school_content_v" DROP COLUMN "version_event_year";
    ALTER TABLE "_school_content_v" DROP COLUMN "version_event_starts_on";
    ALTER TABLE "_school_content_v" DROP COLUMN "version_event_ends_on";
    ALTER TABLE "_school_content_v" DROP COLUMN "version_event_starts_local";
    ALTER TABLE "_school_content_v" DROP COLUMN "version_event_ends_local";
    ALTER TABLE "_school_content_v" DROP COLUMN "version_event_summary_ms";
    ALTER TABLE "_school_content_v" DROP COLUMN "version_event_summary_ta";
    ALTER TABLE "_school_content_v" DROP COLUMN "version_event_venue_ms";
    ALTER TABLE "_school_content_v" DROP COLUMN "version_event_venue_ta";
    DROP TYPE "public"."enum_school_content_event_timing";
    DROP TYPE "public"."enum_school_content_event_precision";
    DROP TYPE "public"."enum__school_content_v_version_event_timing";
    DROP TYPE "public"."enum__school_content_v_version_event_precision";
  `)
}
