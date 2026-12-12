import type { CollectionConfig, GlobalConfig } from 'payload'
import { MEDIA, STAFF } from './access'
import { EditorialAudit } from './audit'
import { SchoolContent } from './content'
import { PrivateMedia } from './media'
import { StaffAccounts } from './staff'
import { PublicRevision } from './release-revision'
import { PublicWithdrawals } from './withdrawals'
import { SchoolSiteLinks } from './site-links'

export const cmsSchema = {
  staffCollection: STAFF,
  uploadCollections: [MEDIA],
  globals: [SchoolSiteLinks],
  collections: [StaffAccounts, SchoolContent, PrivateMedia, EditorialAudit, PublicWithdrawals, PublicRevision],
} satisfies {
  staffCollection: string
  uploadCollections: string[]
  collections: CollectionConfig[]
  globals?: GlobalConfig[]
}
