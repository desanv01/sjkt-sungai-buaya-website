import Image from 'next/image'
import type { AuthorBlock } from '@/cms/author-projection'
import type { Locale } from '@/domain/public'
import { Words } from './PublicChrome'
import './authored-sections.css'

export function AuthoredSections({ blocks, locale }: { blocks: AuthorBlock[]; locale: Locale }) {
  return blocks.map(({ text, photos, layout, destination }, index) => (
    <div className="school-authored-section" data-layout={layout} key={index}>
      {layout === 'heading' ? <h2 data-copy=""><Words value={text} locale={locale} /></h2>
        : layout === 'divider' ? <hr />
        : layout === 'quote' ? <blockquote data-copy=""><Words value={text} locale={locale} /></blockquote>
        : layout === 'button' && destination ? <a data-copy="" className="school-inline-link" href={destination}><Words value={text} locale={locale} /></a>
        : layout === 'list' ? <ul>{(text[locale] || text.ms).split('\n').map((line,i)=><li key={i}>{line}</li>)}</ul>
        : layout === 'fold' ? <details><summary>{(text[locale] || text.ms).split('\n')[0]}</summary><p style={{whiteSpace:'pre-wrap'}}>{(text[locale] || text.ms).split('\n').slice(1).join('\n')}</p></details>
        : <p data-copy="" style={{ whiteSpace: 'pre-wrap' }}><Words value={text} locale={locale} /></p>}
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
