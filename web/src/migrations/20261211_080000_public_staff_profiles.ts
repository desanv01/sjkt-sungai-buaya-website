import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "school_content"
      ADD COLUMN "profile_listed" boolean DEFAULT false,
      ADD COLUMN "profile_display_order" numeric,
      ADD COLUMN "profile_role_ms" varchar,
      ADD COLUMN "profile_role_ta" varchar,
      ADD COLUMN "profile_biography_ms" varchar,
      ADD COLUMN "profile_biography_ta" varchar,
      ADD COLUMN "profile_education_ms" varchar,
      ADD COLUMN "profile_education_ta" varchar,
      ADD COLUMN "profile_experience_ms" varchar,
      ADD COLUMN "profile_experience_ta" varchar,
      ADD COLUMN "profile_skills_ms" varchar,
      ADD COLUMN "profile_skills_ta" varchar;
    ALTER TABLE "_school_content_v"
      ADD COLUMN "version_profile_listed" boolean DEFAULT false,
      ADD COLUMN "version_profile_display_order" numeric,
      ADD COLUMN "version_profile_role_ms" varchar,
      ADD COLUMN "version_profile_role_ta" varchar,
      ADD COLUMN "version_profile_biography_ms" varchar,
      ADD COLUMN "version_profile_biography_ta" varchar,
      ADD COLUMN "version_profile_education_ms" varchar,
      ADD COLUMN "version_profile_education_ta" varchar,
      ADD COLUMN "version_profile_experience_ms" varchar,
      ADD COLUMN "version_profile_experience_ta" varchar,
      ADD COLUMN "version_profile_skills_ms" varchar,
      ADD COLUMN "version_profile_skills_ta" varchar;
    ALTER TABLE "school_content_rels" ADD COLUMN "school_content_id" integer;
    ALTER TABLE "_school_content_v_rels" ADD COLUMN "school_content_id" integer;
    ALTER TABLE "school_content_rels" ADD CONSTRAINT "school_content_rels_school_content_fk"
      FOREIGN KEY ("school_content_id") REFERENCES "school_content"("id") ON DELETE cascade;
    ALTER TABLE "_school_content_v_rels" ADD CONSTRAINT "_school_content_v_rels_school_content_fk"
      FOREIGN KEY ("school_content_id") REFERENCES "school_content"("id") ON DELETE cascade;
    CREATE INDEX "school_content_rels_school_content_id_idx" ON "school_content_rels" ("school_content_id");
    CREATE INDEX "_school_content_v_rels_school_content_id_idx" ON "_school_content_v_rels" ("school_content_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DELETE FROM "school_content_rels" WHERE "school_content_id" IS NOT NULL;
    DELETE FROM "_school_content_v_rels" WHERE "school_content_id" IS NOT NULL;
    ALTER TABLE "school_content_rels" DROP COLUMN "school_content_id";
    ALTER TABLE "_school_content_v_rels" DROP COLUMN "school_content_id";
    ALTER TABLE "school_content"
      DROP COLUMN "profile_listed",
      DROP COLUMN "profile_display_order",
      DROP COLUMN "profile_role_ms",
      DROP COLUMN "profile_role_ta",
      DROP COLUMN "profile_biography_ms",
      DROP COLUMN "profile_biography_ta",
      DROP COLUMN "profile_education_ms",
      DROP COLUMN "profile_education_ta",
      DROP COLUMN "profile_experience_ms",
      DROP COLUMN "profile_experience_ta",
      DROP COLUMN "profile_skills_ms",
      DROP COLUMN "profile_skills_ta";
    ALTER TABLE "_school_content_v"
      DROP COLUMN "version_profile_listed",
      DROP COLUMN "version_profile_display_order",
      DROP COLUMN "version_profile_role_ms",
      DROP COLUMN "version_profile_role_ta",
      DROP COLUMN "version_profile_biography_ms",
      DROP COLUMN "version_profile_biography_ta",
      DROP COLUMN "version_profile_education_ms",
      DROP COLUMN "version_profile_education_ta",
      DROP COLUMN "version_profile_experience_ms",
      DROP COLUMN "version_profile_experience_ta",
      DROP COLUMN "version_profile_skills_ms",
      DROP COLUMN "version_profile_skills_ta";
  `)
}
