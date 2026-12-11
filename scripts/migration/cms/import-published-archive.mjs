import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { readIntake } from './intake.mjs'
import { importPages } from './import-pages.mjs'

const { values } = parseArgs({
  options: {
    help: { type: 'boolean' },
    projection: { type: 'string' },
    receipt: { type: 'string' },
    apply: { type: 'boolean' },
    'target-database': { type: 'string' },
    'owner-id': { type: 'string' },
    'initial-publish': { type: 'boolean' },
    'max-pages': { type: 'string' },
  },
})

if (values.help) {
  console.log('Validate: --projection FILE --receipt FILE')
  console.log('Import:   --projection FILE --receipt FILE --apply --target-database NAME --owner-id ID')
  console.log('Import options: --max-pages N, --initial-publish')
} else {
  assert.ok(values.projection && values.receipt, 'Provide the projection and its reconciliation receipt')
  const { pages, inventorySha256 } = await readIntake(values.projection, values.receipt)
  if (!values.apply) {
    assert.ok(!values['target-database'] && !values['owner-id'] && !values['initial-publish'] && !values['max-pages'],
      'Database and batching options require --apply')
    console.log(JSON.stringify({ verifiedPages: pages.length }))
  } else {
    const target = values['target-database']
    assert.match(target ?? '', /^[a-zA-Z0-9_-]+$/u, 'Confirm the destination with --target-database')
    const database = URL.parse(process.env.DATABASE_URL ?? '')
    assert.ok(database && database.pathname === '/' + target,
      'The configured database does not match --target-database')
    const ownerId = Number(values['owner-id'])
    assert.ok(Number.isInteger(ownerId) && ownerId > 0 && ownerId <= 2147483647, 'Provide an active CMS owner ID')
    const pageLimit = values['max-pages']
    const maxPages = pageLimit === undefined ? Infinity : Number(pageLimit)
    assert.ok(pageLimit === undefined || (Number.isSafeInteger(maxPages) && maxPages > 0),
      'Provide a positive integer for --max-pages')
    process.env.SCHOOL_CMS_SCHEMA_PUSH = 'false'
    const { openCms } = await import('./cms-runtime.mjs')
    const { payload, storeFor } = await openCms()
    try {
      const store = await storeFor(ownerId)
      const report = await importPages(store, pages, { inventorySha256, maxPages, initialPublish: values['initial-publish'] })
      console.log(JSON.stringify(report, null, 2))
      if (report.conflicts.length) process.exitCode = 2
    } finally {
      await payload.destroy()
    }
  }
}
