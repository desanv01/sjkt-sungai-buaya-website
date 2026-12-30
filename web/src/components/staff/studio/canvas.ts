import { sharedIntent, storyField } from '../../public/editIntent'
import { studioLabels } from './labels'
import { photoPosition, resolvePoint, reference, textAt, type CanvasDraft, type CanvasIntent, type Lang, type Point } from './model'

// Source IDs are rendered by the archive. Record, revision, grants and action
// metadata are attached only to the authenticated, same-origin editing frame.
export function bindCanvas(doc: Document, current:()=>CanvasDraft, lang: Lang,
  select: (p: Point, open:boolean, origin:HTMLElement) => void, input: (p: Point, value: string) => void,
  follow: (intent:CanvasIntent|null, origin:HTMLElement) => void, escape:()=>void) {
  delete doc.documentElement.dataset.studioUi
  const style = doc.createElement('style')
  style.textContent = [
    '[data-studio]{cursor:pointer;outline-offset:3px;border-radius:2px;scroll-margin:80px}',
    '[data-studio][contenteditable]{cursor:text!important}',
    '[data-studio-shared]{cursor:pointer;scroll-margin:72px}',
    '[data-studio-shared]:focus-visible,[data-studio-shared]:hover{outline:2px solid #226bda;outline-offset:3px}',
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
      if(target)select(target,!el.isContentEditable,el)
      else follow(null,el)
    }
    // Tab must not open a different sheet or move focus out of the frame.
    if(text)el.addEventListener('focus',()=>{if(!el.hasAttribute('data-returning'))activate()})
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
      if(!text && (event.key==='Enter'||event.key===' ')){event.preventDefault();event.stopPropagation();activate()}
      if(text && event.key==='Enter' && ['title','notice'].includes(point.type)){event.preventDefault();el.blur()}
    })
  }
  bind(doc.querySelector('.school-inner-banner h1'),'title',true)
  bind(doc.querySelector('.school-breadcrumb [aria-current=page]'),'title',true)
  bind(doc.querySelector('.school-post-date'),'date')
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
    const key=sources.get(el.id)
    if(!key)continue
    const row=current().notices.find(notice=>notice.key===key)
    bind(el.querySelector('a,span'),'notice:'+key,lang==='ms'||(lang==='ta'&&!!row?.title.ta))
    bind(el.querySelector('time'),'notice-date:'+key)
  }
  // Give distinct non-interactive parts of links a keyboard target in Edit
  // only. A native summary keeps Enter/Space to toggle its contents.
  const candidates='[data-edit-tool], .portal-logo img, .portal-home-carousel h2, .portal-home-slide :is(img,time,h3), .edition-stories [data-part], .school-notices time, .school-banner-line, .school-bulletin'
  function enableShared(el:HTMLElement){
    if(el.matches('a,button,input,select,textarea,summary')||el.closest('[data-studio]')||el.querySelector('a,button,input,select'))return
    el.tabIndex=0
    el.dataset.studioShared=''
    el.setAttribute('role','button')
  }
  for(const el of doc.querySelectorAll<HTMLElement>(candidates))enableShared(el)
  const observer=new MutationObserver(records=>{
    for(const change of records)for(const child of change.addedNodes){
      if(child.nodeType!==1)continue
      const root=child as HTMLElement
      if(root.matches(candidates))enableShared(root)
      for(const el of root.querySelectorAll<HTMLElement>(candidates))enableShared(el)
    }
  })
  observer.observe(doc.body,{childList:true,subtree:true})
  doc.defaultView?.addEventListener('pagehide',()=>observer.disconnect(),{once:true})
  doc.addEventListener('keydown',event=>{
    const target=event.target as HTMLElement
    if(event.isComposing || !target.matches('[data-studio-shared]') || !['Enter',' '].includes(event.key))return
    event.preventDefault()
    event.stopPropagation()
    if(!event.repeat)target.click()
  },true)
  doc.addEventListener('submit',event=>{
    const form=event.target as HTMLFormElement
    if(!form.querySelector('input[type="search"]'))return
    event.preventDefault()
    event.stopPropagation()
    follow({tool:'fixed',field:'search'},form.querySelector('input')??form)
  },true)
  doc.addEventListener('click',event=>{
    const target=event.target as HTMLElement
    const item=target.closest<HTMLElement>('[data-studio]')
    const link=target.closest('a')
    if(target.closest('summary')&&!item?.isContentEditable&&!target.closest('[data-edit-tool]'))return
    if(item){
      const point=resolvePoint(current(),item.dataset.studio)
      if(!point){event.preventDefault();event.stopPropagation();follow(null,item);return}
      if(link||item.matches('figure')||target.closest('summary')&&item.isContentEditable)event.preventDefault()
      event.stopPropagation()
      select(point,!item.isContentEditable,item)
      if(item.isContentEditable&&item!==doc.activeElement)item.focus()
      return
    }
    const storyLink=link??target.closest('.school-notices li')?.querySelector<HTMLAnchorElement>('a[data-edition]')
    const story=storyLink?.origin===doc.location.origin && storyLink.pathname.match(/^\/khabar\/([a-f0-9-]+)$/u)
    const details=target.closest<HTMLDetailsElement>('.portal-home-details')
    if(details&&target.closest('summary'))details.open=true
    const caption=target.closest('.school-banner-line')
    const intent=caption?{tool:'banner',field:'caption',placement:doc.querySelector<HTMLElement>('.edition-slide[data-place=current]')?.dataset.placement}:sharedIntent(target)
    if(story && !intent){
      event.preventDefault()
      event.stopPropagation()
      const hit=storyField(target)
      const field=target.closest('.edition-excerpt')?'body':hit.field
      const placement=target.closest<HTMLElement>('[data-photo-id], [data-edit-placement]')?.dataset
      const language=hit.lang==='ms'||hit.lang==='en'||hit.lang==='ta'?hit.lang:lang
      follow({tool:'story',key:story[1],field,lang:language,placement:placement?.photoId??placement?.editPlacement},target)
    }else if(intent){
      event.preventDefault()
      event.stopPropagation()
      follow(intent,target)
    }else if(target.closest('.school-notices li[id]')){
      event.preventDefault()
      event.stopPropagation()
      follow(null,target)
    }else if(link && !link.hash){
      event.preventDefault()
      event.stopPropagation()
      follow(link.origin===doc.location.origin?{tool:'source',path:link.pathname,field:'title'}:null,link)
    }
  },true)
}

export function paintCanvas(doc:Document,draft:CanvasDraft,lang:Lang,ui:Lang,selection?:Point){
  const relabel=doc.documentElement.dataset.studioUi!==ui
  const t=studioLabels(ui)
  if(relabel)doc.documentElement.dataset.studioUi=ui
  for(const el of doc.querySelectorAll<HTMLElement>('[data-studio]')){
    const point=resolvePoint(draft,el.dataset.studio)
    if(!point){
      el.removeAttribute('data-selected')
      if(el.isContentEditable)el.contentEditable='false'
      continue
    }
    if(relabel){
      const label=({title:'Tajuk',date:'Tarikh',notice:point.part==='date'?'Tarikh':'Pengumuman',section:'Bahagian',source:'Bahagian asal',archive:'Arkib',photo:'Gambar'})[point.type]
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
    el.toggleAttribute('data-selected',point.type===selection?.type && point.index===selection.index && point.part===selection.part)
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
