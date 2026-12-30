import type { Lang } from '@/domain/family'

export type EditIntent = {
  tool: string
  field: string
  lang?: Lang
  path?: string
  placement?: string
  label?: string
  notice?: string
  key?: string
}

function language(el: Element | null): Lang | undefined {
  const l = el?.closest('[lang]')?.getAttribute('lang')
  return l === 'ms' || l === 'en' || l === 'ta' ? l : undefined
}

// Only a real content target sends an editing command. Native controls, disclosures,
// search, carousel buttons and visitor dialogs keep their normal behavior.
export function sharedIntent(node: Element): EditIntent | null {
  const target = node.closest<HTMLElement>('[data-edit-tool]') ??
    (node.matches('#school-notice-heading, #portal-home-information, .portal-home-all-notices, .portal-home-details-copy > p, .portal-logo > span, .portal-footer p') ? node.querySelector<HTMLElement>('[data-edit-tool]') : null)
  if (target) {
    const {editTool:tool, editField:field, editPath:path, editLang, editPlacement:placement} = target.dataset
    if (!tool || !field) return null
    const lang = editLang==='ms'||editLang==='ta'||editLang==='en' ? editLang : language(target.querySelector('[lang]')??target)
    return {tool,field,lang,path,placement}
  }
  const logo = node.closest('.portal-logo')
  if (logo) {
    if(node.closest('img'))return {tool:'identity',field:'crest'}
    const text=node.closest('strong,b')
    if(text) return {tool:'identity',field:'name',lang:language(text)}
    return {tool:'identity',field:'name',lang:language(logo.querySelector('strong'))}
  }
  if(node.closest('.portal-footer time'))return {tool:'fixed',field:'updated',label:node.textContent??''}
  const banner=node.closest<HTMLElement>('.edition-slide')
  if(banner) return {tool:'banner',field:'image',placement:banner.dataset.placement}
  const article=node.closest<HTMLElement>('.portal-home-slide')
  if(article){
    const link=article.querySelector('a')
    if(!link||link.origin!==node.ownerDocument.location.origin||link.hasAttribute('data-edition'))return null
    const placement=article.dataset.sourcePlacement
    const field=node.closest('time')?'date':node.closest('img, [role="img"]')?'photo':'title'
    return {tool:'source',field,path:link.pathname,lang:language(article.querySelector('h3')),placement:field==='photo'?placement:undefined}
  }
  const heading=node.closest('.portal-home-carousel h2')
  if(heading)return {tool:heading.closest('[data-shared]')?.getAttribute('data-shared')??'news',field:'heading',lang:language(heading)}
  if(node.closest('.school-bulletin'))return {tool:'bulletin',field:'message',lang:language(node)}
  if(node.closest('.visit-counter'))return {tool:'theme',field:'counter'}
  return null
}

export function homeIntent(node:Element): EditIntent | null {
  const shared = sharedIntent(node)
  if(shared)return shared
  const notice=node.closest('.school-notices li[id]')
  if(notice)return {tool:'notices',notice:notice.id,field:node.closest('time')?'date':'title',lang:language(notice.querySelector('a [lang],span[lang]')??node)}
  const caption=node.closest<HTMLElement>('[data-source-caption]')
  if(caption)return {tool:'source',field:'caption',placement:caption.dataset.sourceCaption,path:'/',lang:language(node)}
  const source=node.closest<HTMLElement>('[data-source-id]')
  if(source&&!source.matches('details,a')&&!node.closest('button')){
    const field=source.matches('figure')?'photo':source.matches('.school-source-section')?'section':'archive'
    return {tool:'source',field,placement:source.dataset.sourceId,path:'/',lang:language(node)}
  }
  const block=node.closest<HTMLElement>('[data-editor-key]')
  if(block)return {tool:'source',field:'block',placement:block.dataset.editorKey,path:'/',lang:language(node)}
  return null
}

export function rememberTarget(node:Element) {
  const item = node.closest<HTMLElement>('[data-edit-tool], [data-part], h3, time, img, [data-source-id], [data-source-caption], a, button, h2')
  if(!item)return
  const doc=node.ownerDocument
  doc.querySelector('[data-edit-hit]')?.removeAttribute('data-edit-hit')
  item.dataset.editHit='true'
  if(item.tabIndex<0&&!item.hasAttribute('tabindex'))item.tabIndex=-1
  item.focus({preventScroll:true})
}

export function storyField(node:Element): {field:string;lang?:Lang} {
  const hit=node.closest<HTMLElement>('[data-part]')
  const field=hit?.dataset.part??(node.closest('time')?'date':node.closest('img')?'photo':'title')
  return {field,lang:language(hit?.querySelector('[lang]')??(hit||node))}
}
