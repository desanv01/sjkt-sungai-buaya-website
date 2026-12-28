import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "school_content_sections" ADD COLUMN "layout" varchar, ADD COLUMN "destination" varchar;
    ALTER TABLE "_school_content_v_version_sections" ADD COLUMN "layout" varchar, ADD COLUMN "destination" varchar;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "school_content_sections" DROP COLUMN "layout", DROP COLUMN "destination";
    ALTER TABLE "_school_content_v_version_sections" DROP COLUMN "layout", DROP COLUMN "destination";
  `)
}
