export type Lang = 'ms' | 'en' | 'ta'
export type Trio = Record<Lang, string>
export type Photo = {
  id: string; src: string; alt: Trio; caption?: Trio; decorative?: boolean
  focusX?: number; focusY?: number; rotate?: number; crop?: boolean; consent?: 'pending' | 'approved'; confirmationId?:string
}
export type Slide = Photo & {
  mobile: string; href: string; starts?:string; expires?:string; caption?:Trio
  desktopCrop?:boolean; phoneCrop?:boolean; x?:number; y?:number; phoneX?:number; phoneY?:number
}
export type Story = {
  starts?:string; expires?:string; byline?:string; tags?:string
  section?:'activity'|'report'; audience?:'staff'|'visitors'
  id: string; title: Trio; body: Trio; date: string; until: string
  document?: import('./family-media').Attachment & {titleFromFilename?:boolean}; video?: import('./family-media').Video
  photos: Photo[]; pdf: string; category: 'news' | 'gallery' | 'notice'
}
export type Board = {
  settings?:import('./school-settings').SchoolSettings
  slides: Slide[]; motion: 'slide' | 'fade' | 'none'; seconds: number; stories: Story[]
}
export type State = 'published' | 'draft' | 'review'
export type PendingPhoto = { src:string; name:string }
export type Snapshot = {
  // Staff-only metadata, separate from the board sent to visitor components.
  pdfNames?: Record<string,string>
  pendingPhotos?: PendingPhoto[]
  revision: number; live: number; board: Board; status: State
  publishedBoard?: Board
  history: { revision: number; at: string; status: State; banners?:number; posts?:number; headline?:string }[]
}
export type DeskAlbum = {field:string; title:string; cover?:string; date?:string; count:number; keywords?:string}
export type DeskPage = {review?:boolean; updatedAt?:string; id:number; name:string; path:string; kind:string; status:string; keywords?:string; albums?:DeskAlbum[]}
export type FamilyProps = { railPaths?:import('./home-rotation').ArchivePaths; noticeKeys:Record<string,string>; pages: DeskPage[]; initial: Snapshot; name: string; mayCreate: boolean; role: 'owner' | 'teacher' | 'publisher' }
export const originalSrc = '/school-media/archive/038151dc3bfdb0f3ad18a903363c74032f95c64cf33fe86926ba07f7bf12d143.webp'
export const originalBoard: Board = {
  seconds: 7, motion: 'slide', stories: [],
  slides: [{
    id: 'welcome', src: 'original', href: '', mobile: '',
    alt: {
      ms: 'Panji rasmi SJK(T) Sungai Buaya dengan lencana sekolah dan ucapan selamat datang',
      en: 'Welcome to SJK(T) Sungai Buaya',
      ta: 'சுங்கை புவாயா தமிழ்ப்பள்ளி உங்களை வரவேற்கிறது',
    },
  }],
}
export const language = (value: unknown): Lang => value === 'en' || value === 'ta' ? value : 'ms'
export const words = (text: Trio, lang: Lang) => text[lang].trim() || text.ms.trim() || text.en.trim() || text.ta.trim()
export const storyHref = (id: string, lang: Lang) => '/khabar/' + id + (lang === 'ms' ? '' : '?lang=' + lang)
export const categories = {
  news: { ms: 'Berita Sekolah', en: 'School news', ta: 'பள்ளிச் செய்திகள்' },
  gallery: { ms: 'Galeri', en: 'Gallery', ta: 'படத்தொகுப்பு' },
  notice: { ms: 'Pengumuman', en: 'Announcements', ta: 'அறிவிப்புகள்' },
} as const
export const storyTypes = {
  ...categories,
  report: { ms: 'Kejayaan', en: 'Achievement', ta: 'சாதனை' },
  activity: { ms: 'Aktiviti', en: 'Activity', ta: 'நடவடிக்கை' },
} as const

export function storyType(story: Pick<Story, 'category' | 'section'>) {
  return story.category === 'news' && story.section ? story.section : story.category
}

export function storyLabel(story: Pick<Story, 'category' | 'section'>, lang: Lang) {
  return storyTypes[storyType(story)][lang]
}

export function changeStoryType(story: Story, type: keyof typeof storyTypes): Story {
  const next = { ...story }
  delete next.section
  if (type === 'report' || type === 'activity') {
    return { ...next, category: 'news', section: type }
  }
  return { ...next, category: type }
}

export const filePrefix = '/school-media/edition/'
export function portalFiles(board: Board) {
  const shared=board.settings?.portal
  return [shared?.featured1, shared?.featured2, shared?.featured3, shared?.artwork].flatMap(photo=>photo?.src?[photo.src]:[])
}
export function boardFiles(board: Board) {
  const files = new Set<string>()
  if (board.settings?.crest) files.add(board.settings.crest)
  for (const image of portalFiles(board)) files.add(image)
  for (const slide of board.slides) {
    if (slide.src && slide.src !== 'original') files.add(slide.src)
    if (slide.mobile) files.add(slide.mobile)
  }
  for (const story of board.stories) {
    for (const photo of story.photos) files.add(photo.src)
    if (story.pdf) files.add(story.pdf)
    if (story.document?.poster) files.add(story.document.poster)
    if (story.video?.poster) files.add(story.video.poster)
  }
  return files
}
