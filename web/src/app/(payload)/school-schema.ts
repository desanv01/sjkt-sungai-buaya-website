import type { CollectionConfig, GlobalConfig } from 'payload'
import { isCmsConfigured } from '../../cms-settings'
import { cmsSchema } from '../../cms/schema'

export type SchoolCmsSchema = {
  collections: CollectionConfig[]
  globals?: GlobalConfig[]
  staffCollection: string
  uploadCollections: readonly string[]
}

export function getSchoolCmsSchema(): SchoolCmsSchema | undefined {
  return cmsSchema
}

export function canServeSchoolCms() {
  return isCmsConfigured() && getSchoolCmsSchema() !== undefined
}
