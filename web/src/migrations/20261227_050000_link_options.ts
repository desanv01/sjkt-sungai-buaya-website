import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`
    ALTER TABLE school_site_links_navigation
      ADD COLUMN IF NOT EXISTS label_en varchar,
      ADD COLUMN IF NOT EXISTS icon varchar,
      ADD COLUMN IF NOT EXISTS hidden boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS new_tab boolean DEFAULT false;
    ALTER TABLE school_site_links_navigation_children
      ADD COLUMN IF NOT EXISTS label_en varchar,
      ADD COLUMN IF NOT EXISTS icon varchar,
      ADD COLUMN IF NOT EXISTS hidden boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS new_tab boolean DEFAULT false;
    ALTER TABLE school_site_links_shortcuts
      ADD COLUMN IF NOT EXISTS label_en varchar,
      ADD COLUMN IF NOT EXISTS icon varchar,
      ADD COLUMN IF NOT EXISTS hidden boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS new_tab boolean DEFAULT false;
    ALTER TABLE _school_site_links_v_version_navigation
      ADD COLUMN IF NOT EXISTS label_en varchar,
      ADD COLUMN IF NOT EXISTS icon varchar,
      ADD COLUMN IF NOT EXISTS hidden boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS new_tab boolean DEFAULT false;
    ALTER TABLE _school_site_links_v_version_navigation_children
      ADD COLUMN IF NOT EXISTS label_en varchar,
      ADD COLUMN IF NOT EXISTS icon varchar,
      ADD COLUMN IF NOT EXISTS hidden boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS new_tab boolean DEFAULT false;
    ALTER TABLE _school_site_links_v_version_shortcuts
      ADD COLUMN IF NOT EXISTS label_en varchar,
      ADD COLUMN IF NOT EXISTS icon varchar,
      ADD COLUMN IF NOT EXISTS hidden boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS new_tab boolean DEFAULT false;
  `)
}

export async function down({ db }: MigrateDownArgs) {
  await db.execute(sql`
    ALTER TABLE school_site_links_navigation
      DROP COLUMN IF EXISTS label_en, DROP COLUMN IF EXISTS icon,
      DROP COLUMN IF EXISTS hidden, DROP COLUMN IF EXISTS new_tab;
    ALTER TABLE school_site_links_navigation_children
      DROP COLUMN IF EXISTS label_en, DROP COLUMN IF EXISTS icon,
      DROP COLUMN IF EXISTS hidden, DROP COLUMN IF EXISTS new_tab;
    ALTER TABLE school_site_links_shortcuts
      DROP COLUMN IF EXISTS label_en, DROP COLUMN IF EXISTS icon,
      DROP COLUMN IF EXISTS hidden, DROP COLUMN IF EXISTS new_tab;
    ALTER TABLE _school_site_links_v_version_navigation
      DROP COLUMN IF EXISTS label_en, DROP COLUMN IF EXISTS icon,
      DROP COLUMN IF EXISTS hidden, DROP COLUMN IF EXISTS new_tab;
    ALTER TABLE _school_site_links_v_version_navigation_children
      DROP COLUMN IF EXISTS label_en, DROP COLUMN IF EXISTS icon,
      DROP COLUMN IF EXISTS hidden, DROP COLUMN IF EXISTS new_tab;
    ALTER TABLE _school_site_links_v_version_shortcuts
      DROP COLUMN IF EXISTS label_en, DROP COLUMN IF EXISTS icon,
      DROP COLUMN IF EXISTS hidden, DROP COLUMN IF EXISTS new_tab;
  `)
}
