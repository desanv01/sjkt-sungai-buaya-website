import Image from 'next/image'
import type { AuthorBlock } from '@/cms/author-projection'
import type { Locale } from '@/domain/public'
import { Words } from './PublicChrome'
import './authored-sections.css'

export function AuthoredSections({ blocks, locale }: { blocks: AuthorBlock[]; locale: Locale }) {
  return blocks.map(({ text, photos }, index) => (
    <div className="school-authored-section" key={index}>
      <p style={{ whiteSpace: 'pre-wrap' }}><Words value={text} locale={locale} /></p>
      {photos.length > 0 && (
        <ul className="school-authored-gallery" aria-label={locale === 'ta' ? 'படத் தொகுப்பு' : 'Galeri gambar'}>
          {photos.map(({ src, alt, width, height }, position) => (
            <li key={src + position}><Image src={src} alt={alt} width={width} height={height} unoptimized /></li>
          ))}
        </ul>
      )}
    </div>
  ))
}
