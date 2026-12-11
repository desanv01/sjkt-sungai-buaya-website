import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TYPE "enum_school_publication_schedules_action" AS ENUM ('publish', 'unpublish');
    CREATE TYPE "enum_school_publication_schedules_state" AS ENUM (
      'pending', 'awaiting-expiry', 'applied', 'expired', 'cancelled', 'superseded', 'ineligible', 'missed'
    );
    CREATE TABLE "school_publication_schedules" (
      "id" serial PRIMARY KEY NOT NULL,
      "record_id" numeric NOT NULL,
      "actor_id" numeric NOT NULL,
      "revision_id" numeric NOT NULL,
      "action" "enum_school_publication_schedules_action" NOT NULL,
      "state" "enum_school_publication_schedules_state" NOT NULL,
      "due_at" timestamp(3) with time zone NOT NULL,
      "expires_at" timestamp(3) with time zone,
      "release_stamp" timestamp(3) with time zone,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );
    CREATE INDEX "school_publication_schedules_record_id_idx" ON "school_publication_schedules" ("record_id");
    CREATE INDEX "school_publication_schedules_due_at_idx" ON "school_publication_schedules" ("due_at");
    CREATE INDEX "school_publication_schedules_updated_at_idx" ON "school_publication_schedules" ("updated_at");
    CREATE INDEX "school_publication_schedules_created_at_idx" ON "school_publication_schedules" ("created_at");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`LOCK TABLE "school_publication_schedules" IN ACCESS EXCLUSIVE MODE`)
  const history = await db.execute(sql`SELECT 1 FROM "school_publication_schedules" LIMIT 1`)
  if (history.rows.length) throw new Error('Preserve schedule history before reversing this migration.')
  await db.execute(sql`
    DROP TABLE "school_publication_schedules";
    DROP TYPE "enum_school_publication_schedules_action";
    DROP TYPE "enum_school_publication_schedules_state";`)
}
