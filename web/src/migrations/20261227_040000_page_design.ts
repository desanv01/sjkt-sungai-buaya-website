import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "school_content" ADD COLUMN "page_design" jsonb;
    ALTER TABLE "_school_content_v" ADD COLUMN "version_page_design" jsonb;
    ALTER TABLE "school_content_sections" ADD COLUMN "design" jsonb;
    ALTER TABLE "_school_content_v_version_sections" ADD COLUMN "design" jsonb;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "school_content" DROP COLUMN "page_design";
    ALTER TABLE "_school_content_v" DROP COLUMN "version_page_design";
    ALTER TABLE "school_content_sections" DROP COLUMN "design";
    ALTER TABLE "_school_content_v_version_sections" DROP COLUMN "design";
  `)
}
