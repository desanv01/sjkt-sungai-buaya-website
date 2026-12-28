import type { Access, CollectionBeforeOperationHook, Where } from 'payload'
import { Forbidden } from 'payload'
import { isStaffGoogleEnabled } from './google-auth-config'
import { canPerformEditorialAction, type StaffScope } from '../domain/publication'

export const STAFF = 'school-staff'
export const CONTENT = 'school-content'
export const MEDIA = 'private-media'

type Staff = StaffScope & { id: number }

export function relationshipId(value: unknown): number | undefined {
  if (value && typeof value === 'object' && 'id' in value) return relationshipId(value.id)
  const id = typeof value === 'string' && /^[1-9]\d{0,9}$/.test(value) ? Number(value) : value
  if (typeof id === 'number' && Number.isInteger(id) && id > 0 && id <= 2147483647) return id
}

export function staffScope(user: unknown): Staff | null {
  if (!user || typeof user !== 'object') return null
  const account = user as Record<string, unknown>
  const id = relationshipId(account.id)
  const role = account.role
  if (account.collection !== STAFF || id === undefined || account.active !== true ||
      (role !== 'owner' && role !== 'publisher' && role !== 'contributor')) return null

  const assignments: unknown[] = Array.isArray(account.assignedRecords) ? account.assignedRecords : []
  return {
    id,
    role,
    mayCreateDrafts: account.mayCreateDrafts === true,
    assignedRecordIds: new Set(assignments.map(relationshipId).filter((value) => value !== undefined).map(String)),
  }
}

export const ownerOnly: Access = ({ req }) => staffScope(req.user)?.role === 'owner'
export const canCreateDraft: Access = ({ req }) => canPerformEditorialAction(staffScope(req.user), 'create-draft')

export function recordScope(staff: Staff | null, recordKey: string): boolean | Where {
  if (!staff) return false
  if (staff.role === 'owner') return true
  return staff.assignedRecordIds.size === 0 ? false : { [recordKey]: { in: [...staff.assignedRecordIds] } }
}

export const readContent: Access = ({ req }) => recordScope(staffScope(req.user), 'id')
export const readVersions: Access = ({ req }) => recordScope(staffScope(req.user), 'parent')
export const readMedia: Access = ({ req }) => recordScope(staffScope(req.user), 'record')

// Payload uses the same update access rule for edits, publication, and version restore.
// Draft intent must be checked before Payload can turn a normal write into a publication.
export const protectContentOperation: CollectionBeforeOperationHook = ({ args, operation, req, overrideAccess }) => {
  if (overrideAccess) return args
  const staff = staffScope(req.user)
  // Only the local owner's CMS form may bypass the scoped editor. This marker
  // is set on the server by the workflow after checking the saved revision.
  if (staff?.role !== 'owner' || isStaffGoogleEnabled()) {
    if (operation === 'create' && typeof req.context.schoolAuthorDraftPath !== 'string') throw new Forbidden()
    if (operation === 'delete') throw new Forbidden()
    if ((operation === 'update' || operation === 'restoreVersion') &&
        typeof req.context.schoolEditorialAction !== 'string') throw new Forbidden()
  }
  if (operation === 'restoreVersion' && staff?.role !== 'owner') throw new Forbidden()
  if ((operation === 'create' || operation === 'update') && staff?.role === 'contributor') {
    const request = args as {
      draft?: boolean
      data?: { _status?: unknown }
      publishAllLocales?: boolean
      publishSpecificLocale?: string
      unpublishAllLocales?: boolean
    }
    if (request.draft !== true || request.data?._status === 'published' || request.publishAllLocales ||
        request.publishSpecificLocale || request.unpublishAllLocales) throw new Forbidden()
  }
  return args
}
