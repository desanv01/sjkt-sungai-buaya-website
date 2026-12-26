export type Lang = 'ms' | 'en' | 'ta'
export type Trio = Record<Lang, string>
export type Photo = { id: string; src: string; alt: Trio }
export type Slide = Photo & { mobile: string; href: string }
export type Story = {
  id: string; title: Trio; body: Trio; date: string; until: string
  photos: Photo[]; pdf: string; category: 'news' | 'gallery' | 'notice'
}
export type Board = {
  slides: Slide[]; motion: 'slide' | 'fade' | 'none'; seconds: number; stories: Story[]
}
export type State = 'published' | 'draft' | 'review'
export type Snapshot = {
  revision: number; live: number; board: Board; status: State
  history: { revision: number; at: string; status: State }[]
}
export type FamilyProps = { initial: Snapshot; name: string; mayCreate: boolean; role: 'owner' | 'teacher' | 'publisher' }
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
export const filePrefix = '/school-media/edition/'
export function boardFiles(board: Board) {
  const files = new Set<string>()
  for (const slide of board.slides) {
    if (slide.src && slide.src !== 'original') files.add(slide.src)
    if (slide.mobile) files.add(slide.mobile)
  }
  for (const story of board.stories) {
    for (const photo of story.photos) files.add(photo.src)
    if (story.pdf) files.add(story.pdf)
  }
  return files
}
