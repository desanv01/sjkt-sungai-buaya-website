import { studioLabels } from './labels'
import { photoPosition, resolvePoint, reference, textAt, type CanvasDraft, type Lang, type Point } from './model'

// Source IDs are rendered by the archive. Record, revision, grants and action
// metadata are attached only to the authenticated, same-origin editing frame.
export function bindCanvas(doc: Document, current:()=>CanvasDraft, lang: Lang,
  select: (p: Point, open:boolean) => void, input: (p: Point, value: string) => void,
  follow: (path: string, placement?:string) => void, escape:()=>void) {
  delete doc.documentElement.dataset.studioUi
  const style = doc.createElement('style')
  style.textContent = [
    '[data-studio]{cursor:pointer;outline-offset:3px;border-radius:2px;scroll-margin:80px}',
    '[data-studio][contenteditable]{cursor:text!important}',
    '[data-studio]:hover:not(:has([data-studio]:hover)){outline:1px solid #4088eb}',
    '[data-studio]:focus,[data-studio][data-selected]{outline:2px solid #226bda;background:#5095ff12}',
    '[data-studio][contenteditable]:empty:after{content:attr(data-studio-placeholder);opacity:.6}',
  ].join('')
  doc.head.appendChild(style)
  const bind = (el:HTMLElement|null, ref:string, text=false) => {
    if(!el||el.dataset.studio||!resolvePoint(current(),ref))return
    const draft=current()
    el.dataset.studio=ref
    el.dataset.record=String(draft.id)
    el.dataset.revision=doc.querySelector<HTMLElement>('[data-preview-ready]')?.dataset.revision
    el.dataset.language=lang
    el.dataset.scope=draft.path
    el.dataset.operations=text?'select edit':'select'
    el.tabIndex=0
    const point=resolvePoint(draft,ref)!
    const activate=()=>{
      const target=resolvePoint(current(),ref)
      if(target)select(target,!text)
    }
    el.addEventListener('focus',activate)
    if(text){
      el.contentEditable='plaintext-only'
      el.setAttribute('role','textbox')
      el.spellcheck=false
      const change=()=>{
        const target=resolvePoint(current(),ref)
        if(target) input(target,el.innerText)
      }
      el.addEventListener('input',event=>{if(!(event as InputEvent).isComposing)change()})
      el.addEventListener('compositionend',change)
    }
    el.addEventListener('keydown',event=>{
      if(event.target!==el || event.isComposing)return
      if(event.key==='Escape'){el.blur();escape()}
      if(!text && (event.key==='Enter'||event.key===' ')){event.preventDefault();activate()}
      if(text && event.key==='Enter' && ['title','notice'].includes(point.type)){event.preventDefault();el.blur()}
    })
  }
  bind(doc.querySelector('.school-inner-banner h1'),'title',true)
  for(const el of doc.querySelectorAll<HTMLElement>('.school-source-archive [data-source-id]')){
    const key=el.dataset.sourceId
    if(el.matches('figure'))bind(el,'photo:'+key)
    else if(el.matches('.school-source-section'))bind(el,'source:'+key)
    else if(!el.matches('details,a')){
      const target=el.matches('[data-widget=countdown]')?el.querySelector<HTMLElement>('strong'):el.querySelector<HTMLElement>('a')??el
      bind(target,'archive:text:'+key,true)
    }
  }
  for(const el of doc.querySelectorAll<HTMLElement>('[data-source-caption]'))bind(el,'archive:caption:'+el.dataset.sourceCaption,true)
  for(const el of doc.querySelectorAll<HTMLElement>('[data-editor-key]')){
    const ref='section:'+el.dataset.editorKey
    bind(el,ref)
    bind(el.querySelector('[data-copy]'),ref,true)
  }
  const sources=new Map([...doc.querySelectorAll<HTMLElement>('[data-notice-id]')].map(el=>[el.dataset.noticeId,el.dataset.noticeKey]))
  for(const el of doc.querySelectorAll<HTMLElement>('.school-notices li[id]')){
    const ref='notice:'+sources.get(el.id)
    bind(el.querySelector('a,span'),ref,lang!=='en')
    bind(el.querySelector('time'),ref)
  }
  doc.addEventListener('click',event=>{
    const target=event.target as HTMLElement
    const item=target.closest<HTMLElement>('[data-studio]')
    const link=target.closest('a')
    if(item){
      const point=resolvePoint(current(),item.dataset.studio)
      if(!point)return
      if(link||item.matches('figure')||target.closest('summary')&&item.isContentEditable)event.preventDefault()
      event.stopPropagation()
      select(point,!item.isContentEditable)
      if(item.isContentEditable&&item!==doc.activeElement)item.focus()
    }else if(link){
      event.preventDefault()
      event.stopPropagation()
      if(link.origin===doc.location.origin&&!link.hash)follow(link.pathname,target.closest<HTMLElement>('[data-source-placement]')?.dataset.sourcePlacement)
    }
  },true)
}

export function paintCanvas(doc:Document,draft:CanvasDraft,lang:Lang,ui:Lang,selection?:Point){
  const relabel=doc.documentElement.dataset.studioUi!==ui
  const t=studioLabels(ui)
  if(relabel)doc.documentElement.dataset.studioUi=ui
  for(const el of doc.querySelectorAll<HTMLElement>('[data-studio]')){
    const point=resolvePoint(draft,el.dataset.studio)
    if(!point)continue
    if(relabel){
      const label=({title:'Tajuk',notice:'Pengumuman',section:'Bahagian',source:'Bahagian asal',archive:'Arkib',photo:'Gambar'})[point.type]
      if(point.type!=='photo')el.setAttribute('aria-label',t(label)+' '+(point.index+1))
      if(el.isContentEditable)el.dataset.studioPlaceholder=t('Tambah teks')
    }
    if(point.type==='photo'){
      const {section,gallery,index,count}=photoPosition(draft,draft.outline.photos[point.index].key)
      const position=gallery?t('Galeri')+' '+gallery:t('Gambar bahagian')
      el.setAttribute('aria-label',t('Bahagian')+' '+section+' · '+position+' · '+t('Gambar')+' '+index+' / '+count)
    }
    if(el.isContentEditable && el!==doc.activeElement){
      const text=textAt(draft,point,lang)
      if(el.textContent!==text)el.textContent=text
    }
    el.toggleAttribute('data-selected',point.type===selection?.type && point.index===selection.index)
  }
}

export function reveal(doc:Document|undefined|null,draft:CanvasDraft,p:Point){
  if(!doc)return
  const ref=reference(draft,p)
  const matches=[...doc.querySelectorAll<HTMLElement>('[data-studio]')].filter(el=>el.dataset.studio===ref)
  const target=matches.find(el=>el.isContentEditable)??matches[0]
  if(!target)return
  for(let node=target.parentElement;node;node=node.parentElement)if(node.tagName==='DETAILS')(node as HTMLDetailsElement).open=true
  // Scroll only the inner document. An outer scrollIntoView can move the
  // inspector or browser viewport when the software keyboard is visible.
  const view=doc.defaultView
  if(!view)return
  const box=target.getBoundingClientRect()
  const top=Math.max(12,(view.innerHeight-box.height)/2)
  view.scrollBy({top:box.top-top,behavior:'instant'})
}
