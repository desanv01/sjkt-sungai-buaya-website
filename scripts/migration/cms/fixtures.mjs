import { hash } from './archive-model.mjs'

const digest = hash('synthetic archive photo')
const filename = digest + '.webp'
const variant = { src: '/school-media/archive/' + filename, width: 480, height: 320 }
const text = (id, order, value, tag = 'p', lang = 'ms') => ({ kind: 'text', id, order, tag, lang, text: value })
const slide = (id, position, caption) => ({
  kind: 'slide', id, position, caption, image: { ...variant, variants: [variant] },
})

export const activityPath = '/synthetic-activity'
export const siblingPath = '/synthetic-notice'
export const titleKey = 'text:fixture:activity:headline'
export const bodyKey = 'text:fixture:activity:body'
export const photoKey = 'caption:fixture:photo:first'
export const bodyEdit = 'Catatan guru latihan'
export const captionEdit = 'Kapsyen baharu · பயிற்சி'

export function fixtureIntake() {
  const projection = {
    version: 1,
    media: { [filename]: 128 },
    pages: [
      {
        id: 'fixture:root', pathname: '/', parentPathname: null, title: 'Laman latihan',
        sections: [{ id: 'fixture:root:section', position: 1, anchors: [],
          items: [text('fixture:root:text', 1, 'Selamat datang')] }],
      },
      {
        id: 'fixture:activity', pathname: activityPath, parentPathname: '/', title: 'Aktiviti latihan',
        headlineId: 'fixture:activity:headline', date: '2024-10-10',
        sections: [{ id: 'fixture:activity:section', position: 1, anchors: [], items: [
          text('fixture:activity:headline', 1, 'Aktiviti latihan', 'h1'),
          text('fixture:activity:body', 2, 'Teks sumber latihan'),
          { kind: 'gallery', id: 'fixture:gallery', order: 3,
            slides: [slide('fixture:photo:first', 1, 'Gambar pertama'), slide('fixture:photo:second', 2)] },
          text('fixture:activity:translation', 4, 'பயிற்சி', 'small', 'ta'),
        ] }],
      },
      {
        id: 'fixture:notice', pathname: siblingPath, parentPathname: '/', title: 'Notis latihan',
        sections: [{ id: 'fixture:notice:section', position: 1, anchors: [],
          items: [text('fixture:notice:body', 1, 'Notis asal')] }],
      },
    ],
  }
  const raw = Buffer.from(JSON.stringify(projection))
  const receipt = {
    projectionSha256: hash(raw), inventorySha256: hash('synthetic inventory'),
    sourceImageReferences: 1, verifiedImageReferences: 1, missingImageReferences: [],
    missingImagePlacements: [], counts: { pages: projection.pages.length },
  }
  return { projection, raw, receipt }
}
