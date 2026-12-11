import assert from 'node:assert/strict'
import { editableRows, mergePage, pageFingerprint, sourceScope } from './archive-model.mjs'

const content = 'school-content'

export async function importPages(store, pages, {
  inventorySha256, initialPublish = false, maxPages = Infinity,
} = {}) {
  assert.match(inventorySha256, /^[a-f0-9]{64}$/u, 'Missing anonymous intake provenance')
  assert.ok(maxPages === Infinity || (Number.isSafeInteger(maxPages) && maxPages > 0))
  const records = new Map()
  const report = { created: 0, staged: 0, unchanged: 0, conflicts: [], processed: 0 }
  for (const page of pages.slice(0, maxPages)) {
    const parent = page.parentPathname === null ? null : records.get(page.parentPathname)
    report.processed++
    if (parent === undefined) {
      report.conflicts.push({ pathname: page.pathname, kind: 'unresolved-parent' })
      continue
    }

    const result = await store.withPage(page, async ({ document, create, stage, adopt }) => {
      const fingerprint = pageFingerprint(page)
      const archiveSource = { version: 1, scope: sourceScope, fingerprint, inventorySha256, page }
      if (!document) {
        return { action: 'created', id: await create({
          name: page.title.slice(0, 180), kind: page.pathname === '/' ? 'home' : 'page',
          pathname: page.pathname, title: { ms: page.title }, date: page.date,
          parent, archiveSourceId: page.id, archiveSource, archiveEdits: editableRows(page),
        }, initialPublish) }
      }

      const conflict = (kind, detail = {}) => ({ pathname: page.pathname, kind, ...detail })
      if (page.pathname === '/' && document.pathname === '/' && document.kind === 'home' &&
          document.archiveSourceId == null && document.archiveSource == null) {
        await adopt({ archiveSourceId: page.id, archiveSource, archiveEdits: editableRows(page) })
        return { action: 'staged', id: document.id }
      }
      if (document.archiveSourceId !== page.id || document.pathname !== page.pathname ||
          document.archiveSource?.page?.id !== page.id || document.archiveSource.scope !== sourceScope) {
        return { conflicts: [conflict('record-identity-mismatch')] }
      }
      if (document.archiveSource.fingerprint === fingerprint) return { action: 'unchanged', id: document.id }
      const { archiveEdits, conflicts } = mergePage(document, page)
      if (conflicts.length) {
        return { id: document.id, conflicts: conflicts.map(({ kind, key }) => conflict(kind, { key })) }
      }
      await stage({ parent, archiveSource, archiveEdits })
      return { action: 'staged', id: document.id }
    })
    if (result.id !== undefined) records.set(page.pathname, result.id)
    if (result.action) report[result.action]++
    if (result.conflicts) report.conflicts.push(...result.conflicts)
  }

  if (report.processed === pages.length) {
    const sourceIds = new Set(pages.map(({ id }) => id))
    for (const saved of await store.listImported()) {
      if (!sourceIds.has(saved.archiveSourceId)) {
        report.conflicts.push({ pathname: saved.pathname, kind: 'source-page-removed' })
      }
    }
  }
  return report
}

// Use the same lock as teacher edits. The import lock also protects first creation.
export function payloadStore(payload, { createLocalReq, lockEditorialRecord, adoptArchiveHome, sql, user }) {
  const db = payload.db
  const selected = { pathname: true, archiveSourceId: true }
  return {
    async withPage(page, action) {
      const transactionID = await db.beginTransaction()
      assert.ok(transactionID != null, 'Archive import requires a PostgreSQL transaction')
      try {
        const req = await createLocalReq({ context: { schoolArchiveImport: true }, req: { transactionID }, user }, payload)
        const common = { collection: content, req, overrideAccess: true, depth: 0 }
        await db.sessions[transactionID].db.execute(sql.raw('SELECT pg_advisory_xact_lock(14819157, 1)'))
        const { docs } = await payload.find({
          ...common, draft: false, limit: 2, select: selected,
          where: { or: [{ pathname: { equals: page.pathname } }, { archiveSourceId: { equals: page.id } }] },
        })
        if (docs.length > 1) {
          await db.commitTransaction(transactionID)
          return { conflicts: [{ pathname: page.pathname, kind: 'multiple-record-identities' }] }
        }
        const record = docs[0]
        let document, revisionId
        if (record) {
          await lockEditorialRecord(req, record.id)
          const { docs: [latest] } = await payload.findVersions({
            ...common, where: { parent: { equals: record.id } }, limit: 1, sort: '-id',
          })
          assert.ok(latest, 'Archive target has no editorial revision')
          revisionId = Number(latest.id)
          document = { ...latest.version, id: record.id }
        }
        const result = await action({
          document,
          create: async (data, publish) => (await payload.create({
            ...common, data: { ...data, _status: publish ? 'published' : 'draft' }, draft: !publish,
          })).id,
          adopt: (data) => adoptArchiveHome(req, record.id, revisionId, data),
          stage: (data) => payload.update({
            ...common, id: record.id, data: { ...data, _status: 'draft', review: 'working' },
            draft: true, overrideLock: false,
          }),
        })
        await db.commitTransaction(transactionID)
        return result
      } catch (error) {
        await db.rollbackTransaction(transactionID)
        throw error
      }
    },
    async listImported() {
      const { docs } = await payload.find({
        collection: content, overrideAccess: true, depth: 0, pagination: false,
        draft: true, select: selected, where: { archiveSourceId: { exists: true } },
      })
      return docs.filter(({ archiveSourceId }) => typeof archiveSourceId === 'string')
    },
  }
}
