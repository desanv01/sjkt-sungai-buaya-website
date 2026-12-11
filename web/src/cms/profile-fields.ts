import type { Field, NumberField } from 'payload'
import { CONTENT } from './access'
import { localized } from './fields'

const displayOrder: NumberField = {
  name: 'displayOrder',
  type: 'number',
  label: 'Susunan dalam direktori',
  min: 0,
  validate: (value) => value == null || (Number.isSafeInteger(value) && value >= 0)
    ? true : 'Masukkan nombor bulat yang tidak negatif.',
}

export const profileField: Field = {
  name: 'profile',
  type: 'group',
  label: 'Butiran profil awam',
  admin: {
    condition: (data) => data.kind === 'profile',
    description: 'Isi butiran yang ingin diterbitkan. Peranan ini ialah jawatan yang dipaparkan kepada pelawat.',
  },
  fields: [
    {
      name: 'listed', type: 'checkbox', label: 'Tunjukkan dalam direktori', defaultValue: false,
      admin: { description: 'Hanya profil yang sudah diterbitkan akan disenaraikan.' },
    },
    displayOrder,
    localized('role', 'Jawatan awam'),
    localized('biography', 'Biografi', true),
    localized('education', 'Pendidikan', true),
    localized('experience', 'Pengalaman', true),
    localized('skills', 'Kemahiran (satu setiap baris)', true),
    {
      name: 'authoredUpdates', type: 'relationship', label: 'Karya dan kemas kini',
      relationTo: CONTENT, hasMany: true,
      filterOptions: { kind: { in: ['notice', 'activity'] } },
      admin: { description: 'Pilih pengumuman atau aktiviti yang dikarang oleh individu ini. Pelawat hanya melihat pautan yang diterbitkan.' },
    },
  ],
}
