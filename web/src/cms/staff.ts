import { Forbidden, type CollectionConfig } from 'payload'
import { isStaffGoogleEnabled } from './google-auth-config'
import { googleStaffStrategy } from './google-session'
import { CONTENT, STAFF, ownerOnly, staffScope } from './access'

const googleMode = isStaffGoogleEnabled()

export const StaffAccounts: CollectionConfig = {
  slug: STAFF,
  auth: {
    ...(googleMode ? { disableLocalStrategy: { enableFields: true, optionalPassword: true }, strategies: [googleStaffStrategy] } : {}),
    depth: 0,
    useSessions: true,
    tokenExpiration: 60 * 60 * 4,
    maxLoginAttempts: 5,
    lockTime: 15 * 60 * 1000,
    cookies: { sameSite: 'Lax' },
  },
  admin: { useAsTitle: 'email', defaultColumns: ['email', 'role', 'active'] },
  access: {
    admin: ({ req }) => staffScope(req.user)?.role === 'owner',
    create: ownerOnly,
    read: ({ req }) => {
      const staff = staffScope(req.user)
      return staff?.role === 'owner' || (staff ? { id: { equals: staff.id } } : false)
    },
    update: ownerOnly,
    delete: ({ req }) => {
      const staff = staffScope(req.user)
      return staff?.role === 'owner' ? { id: { not_equals: staff.id } } : false
    },
    unlock: ownerOnly,
  },
  hooks: {
    beforeChange: [async ({ data, operation, originalDoc, req }) => {
      if (googleMode && (operation === 'create' || data.email !== undefined)) {
        if (typeof data.email === 'string') data.email = data.email.trim().toLowerCase()
        if (operation === 'create' && (typeof data.name !== 'string' || !data.name.trim())) throw new Forbidden()
      }
      if (!googleMode && operation === 'create' && !req.user) {
        const existing = await req.payload.db.findOne({ collection: STAFF, req, where: {} })
        if (!existing) return { ...data, role: 'owner', active: true }
      }
      const staff = staffScope(req.user)
      if (originalDoc?.role === 'owner' && String(originalDoc.id) === String(staff?.id) &&
          ((data.role && data.role !== 'owner') || data.active === false)) throw new Forbidden()
      return data
    }],
  },
  fields: [
    { name: 'name', type: 'text', maxLength: 120 },
    {
      name: 'role', type: 'select', required: true, defaultValue: 'contributor',
      options: [
        { label: 'Penyumbang', value: 'contributor' },
        { label: 'Penerbit', value: 'publisher' },
        { label: 'Pemilik', value: 'owner' },
      ],
    },
    { name: 'active', type: 'checkbox', required: true, defaultValue: true },
    { name: 'mayCreateDrafts', type: 'checkbox', defaultValue: true },
    { name: 'assignedRecords', type: 'relationship', relationTo: CONTENT, hasMany: true },
  ],
}
