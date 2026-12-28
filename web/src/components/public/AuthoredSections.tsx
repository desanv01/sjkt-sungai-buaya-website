import Image from 'next/image'
import type { ReactNode } from 'react'
import type { AuthorBlock } from '@/cms/author-projection'
import type { Locale } from '@/domain/public'
import { normalizeLinks, type Mark } from '@/domain/page-design'
import { localizedHref, localize } from '@/lib/public/content'
import './authored-sections.css'

function styled(text:string, marks:Mark[], locale:Locale, offset=0) {
  if (!marks.length) return text
  const boundaries=[...new Set([0,text.length,...marks.flatMap(m=>[m.start-offset,m.end-offset])])]
    .filter(i=>i>=0&&i<=text.length).sort((a,b)=>a-b)
  return boundaries.slice(1).map((end,i)=>{
    const from=boundaries[i]
    const active=marks.filter(m=>m.start<=offset+from&&m.end>=offset+end)
    let piece:ReactNode=text.slice(from,end)
    if(active.some(m=>m.kind==='bold'))piece=<strong>{piece}</strong>
    if(active.some(m=>m.kind==='italic'))piece=<em>{piece}</em>
    const link=active.find(m=>m.kind==='link')?.href
    return link?<a key={from} href={localizedHref(link,locale)}>{piece}</a>:<span key={from}>{piece}</span>
  })
}

export function AuthoredSections({ blocks, locale }: { blocks: AuthorBlock[]; locale: Locale }) {
  const headings = blocks.flatMap(({layout,text},i)=>layout==='heading'||layout==='subheading'?
    [{href:'#school-heading-'+(i+1),text:localize(text,locale).text}]:[])
  return blocks.map(({ text, photos, layout, destination, editorKey, design }, index) => {
    const words=localize(text,locale)
    const marks=normalizeLinks(design?.marks?.[words.lang]??[])
    const copy=styled(words.text,marks,locale)
    const lines=words.text.split('\n')
    const List=layout==='numbered'?'ol':'ul'
    const anchor='school-heading-'+(index+1)
    return <div className="school-authored-section" data-layout={layout} data-editor-key={editorKey}
      data-spacing={design?.spacing} style={{textAlign:design?.align}} lang={words.lang} key={editorKey??index}>
      {layout === 'heading' ? <h2 data-copy="" id={anchor}>{copy}</h2>
        : layout === 'subheading' ? <h3 data-copy="" id={anchor}>{copy}</h3>
        : layout === 'toc' ? <nav aria-label={words.text}><strong data-copy="">{copy}</strong><ol>{headings.map(h=><li key={h.href}><a href={h.href}>{h.text}</a></li>)}</ol></nav>
        : layout === 'divider' ? <hr />
        : layout === 'quote' ? <blockquote data-copy="">{copy}</blockquote>
        : layout === 'button' && destination ? <a data-copy="" className="school-inline-link" href={localizedHref(destination, locale)}>{words.text}</a>
        : layout === 'list'||layout==='numbered' ? <List>{lines.map((line,i)=><li key={i}>{styled(line,marks,locale,lines.slice(0,i).join('\n').length+(i?1:0))}</li>)}</List>
        : layout === 'fold' ? <details><summary>{styled(lines[0],marks,locale)}</summary><p style={{whiteSpace:'pre-wrap'}}>{styled(lines.slice(1).join('\n'),marks,locale,lines[0].length+1)}</p></details>
        : <p data-copy="" style={{ whiteSpace: 'pre-wrap' }}>{copy}</p>}
      {photos.length > 0 && (
        <ul className="school-authored-gallery" aria-label={locale === 'ta' ? 'படத் தொகுப்பு' : locale === 'en' ? 'Photo gallery' : 'Galeri gambar'}>
          {photos.map(({ src, alt, width, height }, position) => (
            <li key={src + position}><Image src={src} alt={alt} width={width} height={height} unoptimized /></li>
          ))}
        </ul>
      )}
    </div>
  })
}
