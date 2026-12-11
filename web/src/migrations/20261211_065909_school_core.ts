import { type MigrateUpArgs, type MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_school_staff_role" AS ENUM('contributor', 'publisher', 'owner');
  CREATE TYPE "public"."enum_school_content_kind" AS ENUM('home', 'page', 'notice', 'activity', 'profile');
  CREATE TYPE "public"."enum_school_content_review" AS ENUM('working', 'requested');
  CREATE TYPE "public"."enum_school_content_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__school_content_v_version_kind" AS ENUM('home', 'page', 'notice', 'activity', 'profile');
  CREATE TYPE "public"."enum__school_content_v_version_review" AS ENUM('working', 'requested');
  CREATE TYPE "public"."enum__school_content_v_version_status" AS ENUM('draft', 'published');
  CREATE TABLE "school_staff_sessions" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "created_at" timestamp(3) with time zone,
    "expires_at" timestamp(3) with time zone NOT NULL
  );

  CREATE TABLE "school_staff" (
    "id" serial PRIMARY KEY NOT NULL,
    "name" varchar,
    "role" "enum_school_staff_role" DEFAULT 'contributor' NOT NULL,
    "active" boolean DEFAULT true NOT NULL,
    "may_create_drafts" boolean DEFAULT true,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "email" varchar NOT NULL,
    "reset_password_token" varchar,
    "reset_password_expiration" timestamp(3) with time zone,
    "salt" varchar,
    "hash" varchar,
    "reset_password_requested_at" timestamp(3) with time zone,
    "login_attempts" numeric DEFAULT 0,
    "lock_until" timestamp(3) with time zone
  );

  CREATE TABLE "school_staff_rels" (
    "id" serial PRIMARY KEY NOT NULL,
    "order" integer,
    "parent_id" integer NOT NULL,
    "path" varchar NOT NULL,
    "school_content_id" integer
  );

  CREATE TABLE "school_content_sections" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "text_ms" varchar,
    "text_ta" varchar
  );

  CREATE TABLE "school_content_home_notices" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "title_ms" varchar,
    "title_ta" varchar,
    "year" numeric,
    "date" varchar,
    "href" varchar
  );

  CREATE TABLE "school_content_home_shortcuts" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "label_ms" varchar,
    "label_ta" varchar,
    "href" varchar
  );

  CREATE TABLE "school_content" (
    "id" serial PRIMARY KEY NOT NULL,
    "name" varchar,
    "kind" "enum_school_content_kind",
    "author_id" integer,
    "review" "enum_school_content_review" DEFAULT 'working',
    "parent_id" integer,
    "pathname" varchar,
    "date" varchar,
    "title_ms" varchar,
    "title_ta" varchar,
    "home_school_name_ms" varchar,
    "home_school_name_ta" varchar,
    "home_greeting_ms" varchar,
    "home_greeting_ta" varchar,
    "home_seasonal_greeting_ms" varchar,
    "home_seasonal_greeting_ta" varchar,
    "home_banner_id" integer,
    "home_activity_title_ms" varchar,
    "home_activity_title_ta" varchar,
    "home_activity_description_ms" varchar,
    "home_activity_description_ta" varchar,
    "home_activity_date" varchar,
    "home_activity_href" varchar,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "_status" "enum_school_content_status" DEFAULT 'draft'
  );

  CREATE TABLE "school_content_rels" (
    "id" serial PRIMARY KEY NOT NULL,
    "order" integer,
    "parent_id" integer NOT NULL,
    "path" varchar NOT NULL,
    "private_media_id" integer
  );

  CREATE TABLE "_school_content_v_version_sections" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "text_ms" varchar,
    "text_ta" varchar,
    "_uuid" varchar
  );

  CREATE TABLE "_school_content_v_version_home_notices" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "title_ms" varchar,
    "title_ta" varchar,
    "year" numeric,
    "date" varchar,
    "href" varchar,
    "_uuid" varchar
  );

  CREATE TABLE "_school_content_v_version_home_shortcuts" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "label_ms" varchar,
    "label_ta" varchar,
    "href" varchar,
    "_uuid" varchar
  );

  CREATE TABLE "_school_content_v" (
    "id" serial PRIMARY KEY NOT NULL,
    "parent_id" integer,
    "version_name" varchar,
    "version_kind" "enum__school_content_v_version_kind",
    "version_author_id" integer,
    "version_review" "enum__school_content_v_version_review" DEFAULT 'working',
    "version_parent_id" integer,
    "version_pathname" varchar,
    "version_date" varchar,
    "version_title_ms" varchar,
    "version_title_ta" varchar,
    "version_home_school_name_ms" varchar,
    "version_home_school_name_ta" varchar,
    "version_home_greeting_ms" varchar,
    "version_home_greeting_ta" varchar,
    "version_home_seasonal_greeting_ms" varchar,
    "version_home_seasonal_greeting_ta" varchar,
    "version_home_banner_id" integer,
    "version_home_activity_title_ms" varchar,
    "version_home_activity_title_ta" varchar,
    "version_home_activity_description_ms" varchar,
    "version_home_activity_description_ta" varchar,
    "version_home_activity_date" varchar,
    "version_home_activity_href" varchar,
    "version_updated_at" timestamp(3) with time zone,
    "version_created_at" timestamp(3) with time zone,
    "version__status" "enum__school_content_v_version_status" DEFAULT 'draft',
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "latest" boolean
  );

  CREATE TABLE "_school_content_v_rels" (
    "id" serial PRIMARY KEY NOT NULL,
    "order" integer,
    "parent_id" integer NOT NULL,
    "path" varchar NOT NULL,
    "private_media_id" integer
  );

  CREATE TABLE "private_media" (
    "id" serial PRIMARY KEY NOT NULL,
    "record_id" integer NOT NULL,
    "alt" varchar NOT NULL,
    "prefix" varchar DEFAULT '',
    "_objectkey" varchar,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "url" varchar,
    "thumbnail_u_r_l" varchar,
    "filename" varchar,
    "mime_type" varchar,
    "filesize" numeric,
    "width" numeric,
    "height" numeric,
    "focal_x" numeric,
    "focal_y" numeric
  );

  CREATE TABLE "payload_kv" (
    "id" serial PRIMARY KEY NOT NULL,
    "key" varchar NOT NULL,
    "data" jsonb NOT NULL
  );

  CREATE TABLE "payload_locked_documents" (
    "id" serial PRIMARY KEY NOT NULL,
    "global_slug" varchar,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  CREATE TABLE "payload_locked_documents_rels" (
    "id" serial PRIMARY KEY NOT NULL,
    "order" integer,
    "parent_id" integer NOT NULL,
    "path" varchar NOT NULL,
    "school_staff_id" integer,
    "school_content_id" integer,
    "private_media_id" integer
  );

  CREATE TABLE "payload_preferences" (
    "id" serial PRIMARY KEY NOT NULL,
    "key" varchar,
    "value" jsonb,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  CREATE TABLE "payload_preferences_rels" (
    "id" serial PRIMARY KEY NOT NULL,
    "order" integer,
    "parent_id" integer NOT NULL,
    "path" varchar NOT NULL,
    "school_staff_id" integer
  );

  CREATE TABLE "payload_migrations" (
    "id" serial PRIMARY KEY NOT NULL,
    "name" varchar,
    "batch" numeric,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  ALTER TABLE "school_staff_sessions" ADD CONSTRAINT "school_staff_sessions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."school_staff"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "school_staff_rels" ADD CONSTRAINT "school_staff_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."school_staff"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "school_staff_rels" ADD CONSTRAINT "school_staff_rels_school_content_fk" FOREIGN KEY ("school_content_id") REFERENCES "public"."school_content"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "school_content_sections" ADD CONSTRAINT "school_content_sections_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."school_content"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "school_content_home_notices" ADD CONSTRAINT "school_content_home_notices_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."school_content"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "school_content_home_shortcuts" ADD CONSTRAINT "school_content_home_shortcuts_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."school_content"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "school_content" ADD CONSTRAINT "school_content_author_id_school_staff_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."school_staff"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "school_content" ADD CONSTRAINT "school_content_parent_id_school_content_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."school_content"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "school_content" ADD CONSTRAINT "school_content_home_banner_id_private_media_id_fk" FOREIGN KEY ("home_banner_id") REFERENCES "public"."private_media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "school_content_rels" ADD CONSTRAINT "school_content_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."school_content"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "school_content_rels" ADD CONSTRAINT "school_content_rels_private_media_fk" FOREIGN KEY ("private_media_id") REFERENCES "public"."private_media"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_school_content_v_version_sections" ADD CONSTRAINT "_school_content_v_version_sections_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_school_content_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_school_content_v_version_home_notices" ADD CONSTRAINT "_school_content_v_version_home_notices_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_school_content_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_school_content_v_version_home_shortcuts" ADD CONSTRAINT "_school_content_v_version_home_shortcuts_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_school_content_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_school_content_v" ADD CONSTRAINT "_school_content_v_parent_id_school_content_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."school_content"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_school_content_v" ADD CONSTRAINT "_school_content_v_version_author_id_school_staff_id_fk" FOREIGN KEY ("version_author_id") REFERENCES "public"."school_staff"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_school_content_v" ADD CONSTRAINT "_school_content_v_version_parent_id_school_content_id_fk" FOREIGN KEY ("version_parent_id") REFERENCES "public"."school_content"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_school_content_v" ADD CONSTRAINT "_school_content_v_version_home_banner_id_private_media_id_fk" FOREIGN KEY ("version_home_banner_id") REFERENCES "public"."private_media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_school_content_v_rels" ADD CONSTRAINT "_school_content_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_school_content_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_school_content_v_rels" ADD CONSTRAINT "_school_content_v_rels_private_media_fk" FOREIGN KEY ("private_media_id") REFERENCES "public"."private_media"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "private_media" ADD CONSTRAINT "private_media_record_id_school_content_id_fk" FOREIGN KEY ("record_id") REFERENCES "public"."school_content"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."payload_locked_documents"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_school_staff_fk" FOREIGN KEY ("school_staff_id") REFERENCES "public"."school_staff"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_school_content_fk" FOREIGN KEY ("school_content_id") REFERENCES "public"."school_content"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_private_media_fk" FOREIGN KEY ("private_media_id") REFERENCES "public"."private_media"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_preferences_rels" ADD CONSTRAINT "payload_preferences_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."payload_preferences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_preferences_rels" ADD CONSTRAINT "payload_preferences_rels_school_staff_fk" FOREIGN KEY ("school_staff_id") REFERENCES "public"."school_staff"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "school_staff_sessions_order_idx" ON "school_staff_sessions" USING btree ("_order");
  CREATE INDEX "school_staff_sessions_parent_id_idx" ON "school_staff_sessions" USING btree ("_parent_id");
  CREATE INDEX "school_staff_updated_at_idx" ON "school_staff" USING btree ("updated_at");
  CREATE INDEX "school_staff_created_at_idx" ON "school_staff" USING btree ("created_at");
  CREATE UNIQUE INDEX "school_staff_email_idx" ON "school_staff" USING btree ("email");
  CREATE INDEX "school_staff_rels_order_idx" ON "school_staff_rels" USING btree ("order");
  CREATE INDEX "school_staff_rels_parent_idx" ON "school_staff_rels" USING btree ("parent_id");
  CREATE INDEX "school_staff_rels_path_idx" ON "school_staff_rels" USING btree ("path");
  CREATE INDEX "school_staff_rels_school_content_id_idx" ON "school_staff_rels" USING btree ("school_content_id");
  CREATE INDEX "school_content_sections_order_idx" ON "school_content_sections" USING btree ("_order");
  CREATE INDEX "school_content_sections_parent_id_idx" ON "school_content_sections" USING btree ("_parent_id");
  CREATE INDEX "school_content_home_notices_order_idx" ON "school_content_home_notices" USING btree ("_order");
  CREATE INDEX "school_content_home_notices_parent_id_idx" ON "school_content_home_notices" USING btree ("_parent_id");
  CREATE INDEX "school_content_home_shortcuts_order_idx" ON "school_content_home_shortcuts" USING btree ("_order");
  CREATE INDEX "school_content_home_shortcuts_parent_id_idx" ON "school_content_home_shortcuts" USING btree ("_parent_id");
  CREATE INDEX "school_content_author_idx" ON "school_content" USING btree ("author_id");
  CREATE INDEX "school_content_parent_idx" ON "school_content" USING btree ("parent_id");
  CREATE INDEX "school_content_home_home_banner_idx" ON "school_content" USING btree ("home_banner_id");
  CREATE INDEX "school_content_updated_at_idx" ON "school_content" USING btree ("updated_at");
  CREATE INDEX "school_content_created_at_idx" ON "school_content" USING btree ("created_at");
  CREATE INDEX "school_content__status_idx" ON "school_content" USING btree ("_status");
  CREATE INDEX "school_content_rels_order_idx" ON "school_content_rels" USING btree ("order");
  CREATE INDEX "school_content_rels_parent_idx" ON "school_content_rels" USING btree ("parent_id");
  CREATE INDEX "school_content_rels_path_idx" ON "school_content_rels" USING btree ("path");
  CREATE INDEX "school_content_rels_private_media_id_idx" ON "school_content_rels" USING btree ("private_media_id");
  CREATE INDEX "_school_content_v_version_sections_order_idx" ON "_school_content_v_version_sections" USING btree ("_order");
  CREATE INDEX "_school_content_v_version_sections_parent_id_idx" ON "_school_content_v_version_sections" USING btree ("_parent_id");
  CREATE INDEX "_school_content_v_version_home_notices_order_idx" ON "_school_content_v_version_home_notices" USING btree ("_order");
  CREATE INDEX "_school_content_v_version_home_notices_parent_id_idx" ON "_school_content_v_version_home_notices" USING btree ("_parent_id");
  CREATE INDEX "_school_content_v_version_home_shortcuts_order_idx" ON "_school_content_v_version_home_shortcuts" USING btree ("_order");
  CREATE INDEX "_school_content_v_version_home_shortcuts_parent_id_idx" ON "_school_content_v_version_home_shortcuts" USING btree ("_parent_id");
  CREATE INDEX "_school_content_v_parent_idx" ON "_school_content_v" USING btree ("parent_id");
  CREATE INDEX "_school_content_v_version_version_author_idx" ON "_school_content_v" USING btree ("version_author_id");
  CREATE INDEX "_school_content_v_version_version_parent_idx" ON "_school_content_v" USING btree ("version_parent_id");
  CREATE INDEX "_school_content_v_version_home_version_home_banner_idx" ON "_school_content_v" USING btree ("version_home_banner_id");
  CREATE INDEX "_school_content_v_version_version_updated_at_idx" ON "_school_content_v" USING btree ("version_updated_at");
  CREATE INDEX "_school_content_v_version_version_created_at_idx" ON "_school_content_v" USING btree ("version_created_at");
  CREATE INDEX "_school_content_v_version_version__status_idx" ON "_school_content_v" USING btree ("version__status");
  CREATE INDEX "_school_content_v_created_at_idx" ON "_school_content_v" USING btree ("created_at");
  CREATE INDEX "_school_content_v_updated_at_idx" ON "_school_content_v" USING btree ("updated_at");
  CREATE INDEX "_school_content_v_latest_idx" ON "_school_content_v" USING btree ("latest");
  CREATE INDEX "_school_content_v_rels_order_idx" ON "_school_content_v_rels" USING btree ("order");
  CREATE INDEX "_school_content_v_rels_parent_idx" ON "_school_content_v_rels" USING btree ("parent_id");
  CREATE INDEX "_school_content_v_rels_path_idx" ON "_school_content_v_rels" USING btree ("path");
  CREATE INDEX "_school_content_v_rels_private_media_id_idx" ON "_school_content_v_rels" USING btree ("private_media_id");
  CREATE INDEX "private_media_record_idx" ON "private_media" USING btree ("record_id");
  CREATE INDEX "private_media_updated_at_idx" ON "private_media" USING btree ("updated_at");
  CREATE INDEX "private_media_created_at_idx" ON "private_media" USING btree ("created_at");
  CREATE UNIQUE INDEX "private_media_filename_idx" ON "private_media" USING btree ("filename");
  CREATE UNIQUE INDEX "payload_kv_key_idx" ON "payload_kv" USING btree ("key");
  CREATE INDEX "payload_locked_documents_global_slug_idx" ON "payload_locked_documents" USING btree ("global_slug");
  CREATE INDEX "payload_locked_documents_updated_at_idx" ON "payload_locked_documents" USING btree ("updated_at");
  CREATE INDEX "payload_locked_documents_created_at_idx" ON "payload_locked_documents" USING btree ("created_at");
  CREATE INDEX "payload_locked_documents_rels_order_idx" ON "payload_locked_documents_rels" USING btree ("order");
  CREATE INDEX "payload_locked_documents_rels_parent_idx" ON "payload_locked_documents_rels" USING btree ("parent_id");
  CREATE INDEX "payload_locked_documents_rels_path_idx" ON "payload_locked_documents_rels" USING btree ("path");
  CREATE INDEX "payload_locked_documents_rels_school_staff_id_idx" ON "payload_locked_documents_rels" USING btree ("school_staff_id");
  CREATE INDEX "payload_locked_documents_rels_school_content_id_idx" ON "payload_locked_documents_rels" USING btree ("school_content_id");
  CREATE INDEX "payload_locked_documents_rels_private_media_id_idx" ON "payload_locked_documents_rels" USING btree ("private_media_id");
  CREATE INDEX "payload_preferences_key_idx" ON "payload_preferences" USING btree ("key");
  CREATE INDEX "payload_preferences_updated_at_idx" ON "payload_preferences" USING btree ("updated_at");
  CREATE INDEX "payload_preferences_created_at_idx" ON "payload_preferences" USING btree ("created_at");
  CREATE INDEX "payload_preferences_rels_order_idx" ON "payload_preferences_rels" USING btree ("order");
  CREATE INDEX "payload_preferences_rels_parent_idx" ON "payload_preferences_rels" USING btree ("parent_id");
  CREATE INDEX "payload_preferences_rels_path_idx" ON "payload_preferences_rels" USING btree ("path");
  CREATE INDEX "payload_preferences_rels_school_staff_id_idx" ON "payload_preferences_rels" USING btree ("school_staff_id");
  CREATE INDEX "payload_migrations_updated_at_idx" ON "payload_migrations" USING btree ("updated_at");
  CREATE INDEX "payload_migrations_created_at_idx" ON "payload_migrations" USING btree ("created_at");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "school_staff_sessions" CASCADE;
  DROP TABLE "school_staff" CASCADE;
  DROP TABLE "school_staff_rels" CASCADE;
  DROP TABLE "school_content_sections" CASCADE;
  DROP TABLE "school_content_home_notices" CASCADE;
  DROP TABLE "school_content_home_shortcuts" CASCADE;
  DROP TABLE "school_content" CASCADE;
  DROP TABLE "school_content_rels" CASCADE;
  DROP TABLE "_school_content_v_version_sections" CASCADE;
  DROP TABLE "_school_content_v_version_home_notices" CASCADE;
  DROP TABLE "_school_content_v_version_home_shortcuts" CASCADE;
  DROP TABLE "_school_content_v" CASCADE;
  DROP TABLE "_school_content_v_rels" CASCADE;
  DROP TABLE "private_media" CASCADE;
  DROP TABLE "payload_kv" CASCADE;
  DROP TABLE "payload_locked_documents" CASCADE;
  DROP TABLE "payload_locked_documents_rels" CASCADE;
  DROP TABLE "payload_preferences" CASCADE;
  DROP TABLE "payload_preferences_rels" CASCADE;
  DROP TABLE "payload_migrations" CASCADE;
  DROP TYPE "public"."enum_school_staff_role";
  DROP TYPE "public"."enum_school_content_kind";
  DROP TYPE "public"."enum_school_content_review";
  DROP TYPE "public"."enum_school_content_status";
  DROP TYPE "public"."enum__school_content_v_version_kind";
  DROP TYPE "public"."enum__school_content_v_version_review";
  DROP TYPE "public"."enum__school_content_v_version_status";`)
}
