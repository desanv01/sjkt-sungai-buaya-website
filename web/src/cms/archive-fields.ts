import { APIError, type CollectionBeforeChangeHook, type Field, type PayloadRequest } from 'payload'
import { CONTENT } from './access'
import { projectReleasedArchive } from './archive-projection'
import { lockEditorialRecord } from './workflow'

type ArchiveRow = { id?: string; sourceKey?: string; label?: string }
type ArchiveImport = { archiveSourceId: string; archiveSource: unknown; archiveEdits: unknown[] }

const importerOnly = ({ req }: { req: { context: Record<string, unknown> } }) =>
  req.context.schoolArchiveImport === true
const mayRestoreArchive = ({ req }: { req: { context: Record<string, unknown> } }) =>
  importerOnly({ req }) || req.context.isRestoringVersion === true

export const archiveFields: Field[] = [
  {
    name: 'archiveSourceId', type: 'text', unique: true, admin: { hidden: true },
    access: { create: importerOnly, update: mayRestoreArchive },
  },
  {
    name: 'archiveSource', type: 'json', admin: { hidden: true },
    access: { create: importerOnly, update: mayRestoreArchive },
  },
  {
    name: 'archiveEdits', type: 'array', label: 'Teks dan kapsyen arkib',
    admin: { condition: (data) => Boolean(data.archiveSourceId) },
    fields: [
      { name: 'sourceKey', type: 'text', required: true, admin: { hidden: true } },
      { name: 'label', type: 'text', required: true, admin: { readOnly: true } },
      { name: 'value', type: 'textarea', label: 'Teks atau kapsyen' },
    ],
  },
]

export const protectArchiveLayout: CollectionBeforeChangeHook = ({ data, originalDoc, req, operation }) => {
  if (importerOnly({ req })) {
    if (operation === 'update' && data.archiveSourceId && data.archiveSourceId !== originalDoc?.archiveSourceId &&
        (originalDoc?.archiveSourceId || req.context.schoolArchiveAdoption !== true)) {
      throw new APIError('Use guarded adoption to bind an existing page to its archive source.', 409)
    }
    return data
  }
  if (!originalDoc?.archiveSourceId) {
    if (data.archiveEdits?.length) throw new APIError('Archive text belongs to an imported page.', 400)
    return data
  }
  if (req.context.isRestoringVersion === true) {
    if (data.archiveSourceId !== originalDoc.archiveSourceId) {
      data.archiveSourceId = originalDoc.archiveSourceId
      data.archiveSource = originalDoc.archiveSource
      data.archiveEdits = originalDoc.archiveEdits
    }
    return data
  }
  if (data.archiveEdits !== undefined) {
    const existing: ArchiveRow[] = originalDoc.archiveEdits ?? []
    const incoming: ArchiveRow[] = data.archiveEdits ?? []
    if (incoming.length !== existing.length || incoming.some((row, index) =>
      row.id !== existing[index].id || row.sourceKey !== existing[index].sourceKey ||
      row.label !== existing[index].label)) {
      throw new APIError('An imported page must keep its source rows in order.', 400)
    }
  }
  return data
}

export async function adoptArchiveHome(req: PayloadRequest, id: number, expectedRevision: number, source: ArchiveImport) {
  const page = projectReleasedArchive(source, '/')
  if (!importerOnly({ req }) || !page || page.parentPathname !== null ||
      (source.archiveSource as { page?: { pathname?: unknown } })?.page?.pathname !== '/') {
    throw new APIError('Only the approved root layout can adopt the canonical homepage.', 400)
  }
  await lockEditorialRecord(req, id)
  const { docs: [latest] } = await req.payload.findVersions({
    collection: CONTENT, where: { parent: { equals: id } }, req,
    overrideAccess: true, depth: 0, limit: 1, sort: '-id',
  })
  if (!latest || Number(latest.id) !== expectedRevision || latest.version.pathname !== '/' ||
      latest.version.kind !== 'home' || latest.version.archiveSourceId) {
    throw new APIError('The canonical home is unavailable or its saved revision changed.', 409)
  }

  const previous = req.context.schoolArchiveAdoption
  req.context.schoolArchiveAdoption = true
  try {
    return await req.payload.update({
      collection: CONTENT, id, req, overrideAccess: true, draft: true, depth: 0, overrideLock: false,
      data: {
        archiveSourceId: source.archiveSourceId, archiveSource: source.archiveSource,
        archiveEdits: source.archiveEdits, _status: 'draft',
      },
    })
  } finally {
    req.context.schoolArchiveAdoption = previous
  }
}
