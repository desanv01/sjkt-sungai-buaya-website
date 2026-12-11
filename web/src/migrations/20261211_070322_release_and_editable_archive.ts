import { type MigrateUpArgs, type MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_school_editorial_audit_action" AS ENUM('create', 'save', 'request-review', 'publish', 'unpublish', 'restore');
  CREATE TABLE "school_content_archive_edits" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "source_key" varchar,
    "label" varchar,
    "value" varchar
  );

  CREATE TABLE "_school_content_v_version_archive_edits" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "source_key" varchar,
    "label" varchar,
    "value" varchar,
    "_uuid" varchar
  );

  CREATE TABLE "school_editorial_audit" (
    "id" serial PRIMARY KEY NOT NULL,
    "record_id" numeric NOT NULL,
    "actor_id" numeric NOT NULL,
    "action" "enum_school_editorial_audit_action" NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  CREATE TABLE "school_public_withdrawals" (
    "id" serial PRIMARY KEY NOT NULL,
    "pathname" varchar NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  CREATE TABLE "school_public_revision" (
    "id" serial PRIMARY KEY NOT NULL,
    "key" varchar NOT NULL,
    "revision" numeric NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  ALTER TABLE "school_content" ADD COLUMN "archive_source_id" varchar;
  ALTER TABLE "school_content" ADD COLUMN "archive_source" jsonb;
  ALTER TABLE "_school_content_v" ADD COLUMN "version_archive_source_id" varchar;
  ALTER TABLE "_school_content_v" ADD COLUMN "version_archive_source" jsonb;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "school_editorial_audit_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "school_public_withdrawals_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "school_public_revision_id" integer;
  ALTER TABLE "school_content_archive_edits" ADD CONSTRAINT "school_content_archive_edits_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."school_content"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_school_content_v_version_archive_edits" ADD CONSTRAINT "_school_content_v_version_archive_edits_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_school_content_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "school_content_archive_edits_order_idx" ON "school_content_archive_edits" USING btree ("_order");
  CREATE INDEX "school_content_archive_edits_parent_id_idx" ON "school_content_archive_edits" USING btree ("_parent_id");
  CREATE INDEX "_school_content_v_version_archive_edits_order_idx" ON "_school_content_v_version_archive_edits" USING btree ("_order");
  CREATE INDEX "_school_content_v_version_archive_edits_parent_id_idx" ON "_school_content_v_version_archive_edits" USING btree ("_parent_id");
  CREATE INDEX "school_editorial_audit_record_id_idx" ON "school_editorial_audit" USING btree ("record_id");
  CREATE INDEX "school_editorial_audit_actor_id_idx" ON "school_editorial_audit" USING btree ("actor_id");
  CREATE INDEX "school_editorial_audit_updated_at_idx" ON "school_editorial_audit" USING btree ("updated_at");
  CREATE INDEX "school_editorial_audit_created_at_idx" ON "school_editorial_audit" USING btree ("created_at");
  CREATE UNIQUE INDEX "school_public_withdrawals_pathname_idx" ON "school_public_withdrawals" USING btree ("pathname");
  CREATE INDEX "school_public_withdrawals_updated_at_idx" ON "school_public_withdrawals" USING btree ("updated_at");
  CREATE INDEX "school_public_withdrawals_created_at_idx" ON "school_public_withdrawals" USING btree ("created_at");
  CREATE UNIQUE INDEX "school_public_revision_key_idx" ON "school_public_revision" USING btree ("key");
  CREATE INDEX "school_public_revision_updated_at_idx" ON "school_public_revision" USING btree ("updated_at");
  CREATE INDEX "school_public_revision_created_at_idx" ON "school_public_revision" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_school_editorial_audit_fk" FOREIGN KEY ("school_editorial_audit_id") REFERENCES "public"."school_editorial_audit"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_school_public_withdrawals_fk" FOREIGN KEY ("school_public_withdrawals_id") REFERENCES "public"."school_public_withdrawals"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_school_public_revision_fk" FOREIGN KEY ("school_public_revision_id") REFERENCES "public"."school_public_revision"("id") ON DELETE cascade ON UPDATE no action;
  CREATE UNIQUE INDEX "school_content_pathname_idx" ON "school_content" USING btree ("pathname");
  CREATE UNIQUE INDEX "school_content_archive_source_id_idx" ON "school_content" USING btree ("archive_source_id");
  CREATE INDEX "_school_content_v_version_version_pathname_idx" ON "_school_content_v" USING btree ("version_pathname");
  CREATE INDEX "_school_content_v_version_version_archive_source_id_idx" ON "_school_content_v" USING btree ("version_archive_source_id");
  CREATE INDEX "payload_locked_documents_rels_school_editorial_audit_id_idx" ON "payload_locked_documents_rels" USING btree ("school_editorial_audit_id");
  CREATE INDEX "payload_locked_documents_rels_school_public_withdrawals__idx" ON "payload_locked_documents_rels" USING btree ("school_public_withdrawals_id");
  CREATE INDEX "payload_locked_documents_rels_school_public_revision_id_idx" ON "payload_locked_documents_rels" USING btree ("school_public_revision_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "school_content_archive_edits" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_school_content_v_version_archive_edits" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "school_editorial_audit" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "school_public_withdrawals" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "school_public_revision" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "school_content_archive_edits" CASCADE;
  DROP TABLE "_school_content_v_version_archive_edits" CASCADE;
  DROP TABLE "school_editorial_audit" CASCADE;
  DROP TABLE "school_public_withdrawals" CASCADE;
  DROP TABLE "school_public_revision" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_school_editorial_audit_fk";

  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_school_public_withdrawals_fk";

  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_school_public_revision_fk";

  DROP INDEX "school_content_pathname_idx";
  DROP INDEX "school_content_archive_source_id_idx";
  DROP INDEX "_school_content_v_version_version_pathname_idx";
  DROP INDEX "_school_content_v_version_version_archive_source_id_idx";
  DROP INDEX "payload_locked_documents_rels_school_editorial_audit_id_idx";
  DROP INDEX "payload_locked_documents_rels_school_public_withdrawals__idx";
  DROP INDEX "payload_locked_documents_rels_school_public_revision_id_idx";
  ALTER TABLE "school_content" DROP COLUMN "archive_source_id";
  ALTER TABLE "school_content" DROP COLUMN "archive_source";
  ALTER TABLE "_school_content_v" DROP COLUMN "version_archive_source_id";
  ALTER TABLE "_school_content_v" DROP COLUMN "version_archive_source";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "school_editorial_audit_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "school_public_withdrawals_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "school_public_revision_id";
  DROP TYPE "public"."enum_school_editorial_audit_action";`)
}
