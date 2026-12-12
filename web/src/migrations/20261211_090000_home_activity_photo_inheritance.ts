import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "school_content" ADD COLUMN "home_activity_hide_mounted_photos" boolean DEFAULT false;
    ALTER TABLE "_school_content_v" ADD COLUMN "version_home_activity_hide_mounted_photos" boolean DEFAULT false;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "_school_content_v" DROP COLUMN "version_home_activity_hide_mounted_photos";
    ALTER TABLE "school_content" DROP COLUMN "home_activity_hide_mounted_photos";
  `)
}
