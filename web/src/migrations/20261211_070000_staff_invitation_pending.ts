import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'

function staffTable({ payload }: MigrateUpArgs | MigrateDownArgs) {
  const schema = 'schemaName' in payload.db && typeof payload.db.schemaName === 'string'
    ? payload.db.schemaName
    : 'public'
  return sql`${sql.identifier(schema)}.${sql.identifier('school_staff')}`
}

export async function up(args: MigrateUpArgs) {
  const table = staffTable(args)
  await args.db.execute(sql`
    ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS "invitation_pending" boolean DEFAULT false;
    ALTER TABLE ${table} ALTER COLUMN "invitation_pending" SET DEFAULT false;
    UPDATE ${table} SET "invitation_pending" = false WHERE "invitation_pending" IS NULL;
  `)
}

export async function down(args: MigrateDownArgs) {
  const table = staffTable(args)
  await args.db.execute(sql`LOCK TABLE ${table} IN ACCESS EXCLUSIVE MODE`)
  const pending = await args.db.execute(sql`
    SELECT 1 FROM ${table} WHERE "invitation_pending" IS TRUE LIMIT 1
  `)
  if (pending.rows.length) throw new Error('Resolve pending staff invitations before reversing this migration.')
  await args.db.execute(sql`ALTER TABLE ${table} DROP COLUMN "invitation_pending"`)
}
