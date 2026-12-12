import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE FUNCTION school_google_staff_access_change() RETURNS trigger
    LANGUAGE plpgsql AS $$
    BEGIN
      IF TG_OP = 'DELETE' THEN
        IF OLD.active AND OLD.role = 'owner' THEN
          PERFORM pg_advisory_xact_lock(14819159, 1);
          IF EXISTS (SELECT 1 FROM school_google_staff_identity WHERE staff_id = OLD.id)
            AND NOT EXISTS (SELECT 1 FROM school_staff s JOIN school_google_staff_identity i
                            ON i.staff_id = s.id WHERE s.active AND s.role = 'owner' AND s.id <> OLD.id)
          THEN RAISE EXCEPTION 'An active Google school owner is required'; END IF;
        END IF;
        RETURN OLD;
      END IF;
      IF OLD.active AND OLD.role = 'owner' AND (NOT NEW.active OR NEW.role <> 'owner') THEN
        PERFORM pg_advisory_xact_lock(14819159, 1);
        IF EXISTS (SELECT 1 FROM school_google_staff_identity WHERE staff_id = OLD.id)
          AND NOT EXISTS (SELECT 1 FROM school_staff s JOIN school_google_staff_identity i
                          ON i.staff_id = s.id WHERE s.active AND s.role = 'owner' AND s.id <> OLD.id)
        THEN RAISE EXCEPTION 'An active Google school owner is required'; END IF;
      END IF;
      IF OLD.role IS DISTINCT FROM NEW.role OR OLD.active IS DISTINCT FROM NEW.active
        OR OLD.email IS DISTINCT FROM NEW.email OR OLD.may_create_drafts IS DISTINCT FROM NEW.may_create_drafts
      THEN
        DELETE FROM school_google_staff_session WHERE staff_id = NEW.id;
      END IF;
      IF (OLD.active AND NOT NEW.active) OR OLD.email IS DISTINCT FROM NEW.email THEN
        DELETE FROM school_google_staff_invite WHERE staff_id = NEW.id;
      END IF;
      RETURN NEW;
    END;
    $$;
    CREATE TRIGGER school_google_staff_access_change
      BEFORE UPDATE OR DELETE ON school_staff FOR EACH ROW EXECUTE FUNCTION school_google_staff_access_change();
    CREATE FUNCTION school_google_staff_assignment_change() RETURNS trigger
    LANGUAGE plpgsql AS $$
    BEGIN
      IF OLD.path = 'assignedRecords' THEN
        DELETE FROM school_google_staff_session WHERE staff_id = OLD.parent_id;
      END IF;
      IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
      RETURN NEW;
    END;
    $$;
    CREATE TRIGGER school_google_staff_assignment_change
      AFTER UPDATE OR DELETE ON school_staff_rels FOR EACH ROW EXECUTE FUNCTION school_google_staff_assignment_change();
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TRIGGER school_google_staff_assignment_change ON school_staff_rels;
    DROP FUNCTION school_google_staff_assignment_change();
    DROP TRIGGER school_google_staff_access_change ON school_staff;
    DROP FUNCTION school_google_staff_access_change();
  `)
}
