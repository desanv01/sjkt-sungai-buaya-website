import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { payloadStore } from './import-pages.mjs'

const web = new URL('../../../web/', import.meta.url)
const requireWeb = createRequire(new URL('package.json', web))
const dependency = (name) => import(pathToFileURL(requireWeb.resolve(name)).href)

export async function openCms() {
  const [{ getPayload, createLocalReq, handleEndpoints }, { sql }, { lockEditorialRecord },
    { adoptArchiveHome }, { default: config }] = await Promise.all([
    dependency('payload'),
    dependency('@payloadcms/db-postgres'),
    import(new URL('src/cms/workflow.ts', web)),
    import(new URL('src/cms/archive-fields.ts', web)),
    import(new URL('src/payload.config.ts', web)),
  ])
  const payload = await getPayload({ config })
  return {
    payload, config, createLocalReq, handleEndpoints,
    async storeFor(ownerId) {
      const owner = await payload.findByID({
        collection: 'school-staff', id: ownerId, overrideAccess: true, depth: 0,
      })
      assert.ok(owner?.role === 'owner' && owner.active === true, 'Choose an active CMS owner')
      return payloadStore(payload, {
        createLocalReq, lockEditorialRecord, adoptArchiveHome, sql,
        user: { ...owner, collection: 'school-staff' },
      })
    },
  }
}
