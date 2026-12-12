import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TYPE "public"."enum_school_site_links_status" AS ENUM('draft', 'published');
    CREATE TYPE "public"."enum__school_site_links_v_version_status" AS ENUM('draft', 'published');
    CREATE TABLE "school_site_links_navigation_children" (
      "_order" integer NOT NULL,
      "_parent_id" varchar NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "label_ms" varchar,
      "label_ta" varchar,
      "href" varchar
    );
    CREATE TABLE "school_site_links_navigation" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "label_ms" varchar,
      "label_ta" varchar,
      "href" varchar
    );
    CREATE TABLE "school_site_links_shortcuts" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "label_ms" varchar,
      "label_ta" varchar,
      "href" varchar
    );
    CREATE TABLE "school_site_links" (
      "id" serial PRIMARY KEY NOT NULL,
      "custom_navigation" boolean DEFAULT false,
      "custom_shortcuts" boolean DEFAULT false,
      "_status" "enum_school_site_links_status" DEFAULT 'draft',
      "updated_at" timestamp(3) with time zone,
      "created_at" timestamp(3) with time zone
    );
    CREATE TABLE "_school_site_links_v_version_navigation_children" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" serial PRIMARY KEY NOT NULL,
      "label_ms" varchar,
      "label_ta" varchar,
      "href" varchar,
      "_uuid" varchar
    );
    CREATE TABLE "_school_site_links_v_version_navigation" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" serial PRIMARY KEY NOT NULL,
      "label_ms" varchar,
      "label_ta" varchar,
      "href" varchar,
      "_uuid" varchar
    );
    CREATE TABLE "_school_site_links_v_version_shortcuts" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" serial PRIMARY KEY NOT NULL,
      "label_ms" varchar,
      "label_ta" varchar,
      "href" varchar,
      "_uuid" varchar
    );
    CREATE TABLE "_school_site_links_v" (
      "id" serial PRIMARY KEY NOT NULL,
      "version_custom_navigation" boolean DEFAULT false,
      "version_custom_shortcuts" boolean DEFAULT false,
      "version__status" "enum__school_site_links_v_version_status" DEFAULT 'draft',
      "version_updated_at" timestamp(3) with time zone,
      "version_created_at" timestamp(3) with time zone,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "latest" boolean
    );
    ALTER TABLE "school_site_links_navigation_children" ADD CONSTRAINT "school_site_links_navigation_children_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."school_site_links_navigation"("id") ON DELETE cascade ON UPDATE no action;
    ALTER TABLE "school_site_links_navigation" ADD CONSTRAINT "school_site_links_navigation_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."school_site_links"("id") ON DELETE cascade ON UPDATE no action;
    ALTER TABLE "school_site_links_shortcuts" ADD CONSTRAINT "school_site_links_shortcuts_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."school_site_links"("id") ON DELETE cascade ON UPDATE no action;
    ALTER TABLE "_school_site_links_v_version_navigation_children" ADD CONSTRAINT "_school_site_links_v_version_navigation_children_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_school_site_links_v_version_navigation"("id") ON DELETE cascade ON UPDATE no action;
    ALTER TABLE "_school_site_links_v_version_navigation" ADD CONSTRAINT "_school_site_links_v_version_navigation_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_school_site_links_v"("id") ON DELETE cascade ON UPDATE no action;
    ALTER TABLE "_school_site_links_v_version_shortcuts" ADD CONSTRAINT "_school_site_links_v_version_shortcuts_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_school_site_links_v"("id") ON DELETE cascade ON UPDATE no action;
    CREATE INDEX "school_site_links_navigation_children_order_idx" ON "school_site_links_navigation_children" USING btree ("_order");
    CREATE INDEX "school_site_links_navigation_children_parent_id_idx" ON "school_site_links_navigation_children" USING btree ("_parent_id");
    CREATE INDEX "school_site_links_navigation_order_idx" ON "school_site_links_navigation" USING btree ("_order");
    CREATE INDEX "school_site_links_navigation_parent_id_idx" ON "school_site_links_navigation" USING btree ("_parent_id");
    CREATE INDEX "school_site_links_shortcuts_order_idx" ON "school_site_links_shortcuts" USING btree ("_order");
    CREATE INDEX "school_site_links_shortcuts_parent_id_idx" ON "school_site_links_shortcuts" USING btree ("_parent_id");
    CREATE INDEX "school_site_links__status_idx" ON "school_site_links" USING btree ("_status");
    CREATE INDEX "_school_site_links_v_version_navigation_children_order_idx" ON "_school_site_links_v_version_navigation_children" USING btree ("_order");
    CREATE INDEX "_school_site_links_v_version_navigation_children_parent_id_idx" ON "_school_site_links_v_version_navigation_children" USING btree ("_parent_id");
    CREATE INDEX "_school_site_links_v_version_navigation_order_idx" ON "_school_site_links_v_version_navigation" USING btree ("_order");
    CREATE INDEX "_school_site_links_v_version_navigation_parent_id_idx" ON "_school_site_links_v_version_navigation" USING btree ("_parent_id");
    CREATE INDEX "_school_site_links_v_version_shortcuts_order_idx" ON "_school_site_links_v_version_shortcuts" USING btree ("_order");
    CREATE INDEX "_school_site_links_v_version_shortcuts_parent_id_idx" ON "_school_site_links_v_version_shortcuts" USING btree ("_parent_id");
    CREATE INDEX "_school_site_links_v_version_version__status_idx" ON "_school_site_links_v" USING btree ("version__status");
    CREATE INDEX "_school_site_links_v_created_at_idx" ON "_school_site_links_v" USING btree ("created_at");
    CREATE INDEX "_school_site_links_v_updated_at_idx" ON "_school_site_links_v" USING btree ("updated_at");
    CREATE INDEX "_school_site_links_v_latest_idx" ON "_school_site_links_v" USING btree ("latest");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    LOCK TABLE school_site_links, _school_site_links_v IN ACCESS EXCLUSIVE MODE;
  `)
  const saved = await db.execute(sql`
    SELECT 1 FROM school_site_links
    UNION ALL
    SELECT 1 FROM _school_site_links_v
    LIMIT 1
  `)
  if (saved.rows.length) throw new Error('Preserve navigation and shortcut history before reversing this migration.')
  await db.execute(sql`
    DROP TABLE "school_site_links_navigation_children" CASCADE;
    DROP TABLE "school_site_links_navigation" CASCADE;
    DROP TABLE "school_site_links_shortcuts" CASCADE;
    DROP TABLE "school_site_links" CASCADE;
    DROP TABLE "_school_site_links_v_version_navigation_children" CASCADE;
    DROP TABLE "_school_site_links_v_version_navigation" CASCADE;
    DROP TABLE "_school_site_links_v_version_shortcuts" CASCADE;
    DROP TABLE "_school_site_links_v" CASCADE;
    DROP TYPE "public"."enum_school_site_links_status";
    DROP TYPE "public"."enum__school_site_links_v_version_status";
  `)
}
