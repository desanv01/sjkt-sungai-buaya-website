import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "school_content" ADD COLUMN "home_hide_mounted_notices" boolean DEFAULT false;
    ALTER TABLE "_school_content_v" ADD COLUMN "version_home_hide_mounted_notices" boolean DEFAULT false;

    -- Keep existing removals hidden when a previous version had explicit rows.
    UPDATE "_school_content_v" AS v SET "version_home_hide_mounted_notices" = true
    WHERE v.version_kind = 'home' AND v.version_archive_source_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM "_school_content_v_version_home_notices" n WHERE n._parent_id = v.id)
      AND EXISTS (
        SELECT 1 FROM "_school_content_v" earlier
        JOIN "_school_content_v_version_home_notices" n ON n._parent_id = earlier.id
        WHERE earlier.parent_id = v.parent_id AND earlier.id < v.id
      );
    UPDATE "school_content" AS c SET "home_hide_mounted_notices" = true
    WHERE c.kind = 'home' AND c.archive_source_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM "school_content_home_notices" n WHERE n._parent_id = c.id)
      AND EXISTS (
        SELECT 1 FROM "_school_content_v" earlier
        JOIN "_school_content_v_version_home_notices" n ON n._parent_id = earlier.id
        WHERE earlier.parent_id = c.id AND earlier.version_updated_at <= c.updated_at
      );
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "_school_content_v" DROP COLUMN "version_home_hide_mounted_notices";
    ALTER TABLE "school_content" DROP COLUMN "home_hide_mounted_notices";
  `)
}
