'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { StaffNavigation } from '../staff/StaffNavigation'
import { editorPath, useStaffLanguage } from '@/lib/staff/editor-language'
import { staffFetch } from '@/lib/staff/session'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { language, storyLabel, words, type FamilyProps, type Lang, type Story, type Board } from '@/domain/family'
import { changedPlacements, draftName, photoCount, publicationReview, type ReviewGroup, type ReviewIssue } from './publicationReview'
import { ReviewErrors, ReviewFields } from './ReviewFields'
import { correction, removalPlan, withoutStory } from './editorActions'
import { schoolDay } from '@/domain/school-settings'
import { ThemeComparison } from './SchoolAppearance'
import { Appearance, pickFor } from './Appearance'
import { albumCount, Desk, DeskMenu } from './Desk'
import { canOpenTool, familyRoute, toolName, validTool, workspacePath, type DeskTool, type Workspace } from '@/domain/family-route'
import { Inspector, type Selection } from './Inspector'
import { PdfComparison } from './Attachments'
import { Icon, Modal, Thumbnail, Tool } from './StudioControls'
import { languages, locales, translator } from './labels'
import { motionHint, type MotionArea } from './MotionTest'
import { HomeConfirmation, HomeReviewBar } from './HomeReview'
import { useDraft } from './useDraft'
import { compareDrafts } from './reconcile'
import { reviewFieldName } from './reviewFieldName'
import { LibrarySession } from './LibrarySession'
import { resolveField, sourcePath, type DirectField } from './directSelection'
import { FieldScope, Guidance, useDirectFocus } from './DirectField'
import './family-studio.css'

function directQuery(params:Pick<URLSearchParams,'get'>):DirectField|undefined {
  const field=params.get('field')
  if (!field) return
  return {field,lang:language(params.get('fieldLang')||params.get('lang')),placement:params.get('placement')||undefined}
}

function queryRoute(params:Pick<URLSearchParams,'get'>,owner:boolean) {
  const tool=params.get('tool')
  return familyRoute(tool==='contact' && params.get('field')==='counter' ? 'theme' : tool,params.get('item'),owner)
}

const sizes = ['desktop', 'half', 'tablet', 'phone'] as const
type Size = typeof sizes[number] | 'width'
type Popup = 'account' | 'review' | 'restore' | 'compare' | 'width' | 'remove'

function differences(mine: Board, latest: Board) {
  const rows: {path: string; local: string; server: string}[] = []
  function compare(a: unknown, b: unknown, path: string) {
    if (a === b) return
    if (typeof a === 'object' && a && typeof b === 'object' && b) {
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
        compare(Reflect.get(a, key), Reflect.get(b, key), path ? path + ' / ' + key : key)
      }
    } else rows.push({path, local: JSON.stringify(a) ?? '—', server: JSON.stringify(b) ?? '—'})
  }
  compare(mine, latest, '')
  return rows
}

export function FamilyStudio({railPaths,menuLoss=0,initial, role, name, mayCreate, pages, noticeKeys, editorLanguage, pageLanguage}: FamilyProps & {menuLoss?:number;editorLanguage: Lang; pageLanguage: Lang}) {
  const router = useRouter()
  const owner = role === 'owner'
  const params=useSearchParams()
  const [route,setRoute]=useState(()=>queryRoute(params,owner))
  const [direct,setDirect]=useState(()=>directQuery(params))
  const opener=useRef<{element:HTMLElement|null;top:number}|null>(null)
  const moveSave=useRef<Promise<boolean>|undefined>(undefined)
  const pendingLanguage=useRef<Lang|undefined>(undefined)
  const history=route.tool==='history'
  const tool=route.tool==='history'?undefined:route.tool
  const selection=route.selection
  const [popup, show] = useState<Popup>()
  const [pendingPath,setPendingPath] = useState<string>()
  const navigationAttempt=useRef(0)
  function cancelMove() {
    navigationAttempt.current++
    setPendingPath(undefined)
  }
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const conflictIntro=useRef<HTMLParagraphElement>(null)
  useLayoutEffect(()=>{
    // A native dialog otherwise jumps to Reapply below a long list of changes.
    if(popup==='compare' && conflictIntro.current) {
      conflictIntro.current.focus({preventScroll:true})
      conflictIntro.current.closest('dialog')?.scrollTo(0,0)
    }
  },[popup])
  const [notice, notify] = useState<string | {review: true} | {removed:Board; name:string; published:boolean}>('')
  const [returnTool,setReturnTool] = useState<'desk'|'notices'>('desk')
  const [homeCompanion,setHomeCompanion] = useState<string>()
  const [reviewOpener,setReviewOpener] = useState<HTMLButtonElement>()
  const [focusRequest,focusField] = useState<{field:string}>()
  const workspace = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!focusRequest) return
    const field=workspace.current?.querySelector<HTMLElement>('.fs-scroll [data-review-field="'+CSS.escape(focusRequest.field)+'"]')
    const details=field?.closest('details')
    if (details) details.open=true
    field?.focus({preventScroll:true})
    field?.scrollIntoView({block:'center'})
  }, [focusRequest])
  const draft = useDraft(initial, owner && !popup, next => notify(next.status === 'review' ? {review: true} : ''))
  const {board, snapshot, changed, failure, conflict, busy, uploading} = draft
  const [ui, setUI, hydrated] = useStaffLanguage(editorLanguage)
  const locked = !hydrated || busy || uploading
  const [lang, chooseLanguage] = useState(pageLanguage)
  function setLang(next: Lang) {
    chooseLanguage(next)
    const url=new URL(editorPath(location.pathname + location.search, ui, next),location.origin)
    url.searchParams.delete('fieldLang')
    if(direct)setDirect({...direct,lang:next})
    window.history.replaceState(null, '', url)
  }
  const [restore, setRestore] = useState(0)
  const [panel, setPanel] = useState<boolean|undefined>(route.tool||selection||direct?true:undefined)
  const lastField=useRef<HTMLElement|null>(null)
  const toggle=useRef<HTMLButtonElement>(null)
  const [preview, setPreview] = useState(false)
  const [demo,setDemo]=useState<MotionArea>()
  const [motionState,setMotionState]=useState<'ready'|'short'|'quiet'>()
  const pendingDemo=useRef(false)
  function play(area:MotionArea) {
    if(locked||frameOffline)return
    pendingDemo.current=true
    setMotionState(undefined)
    setDemo(area)
    setDay('')
    setPreview(true)
    notify('')
  }
  function advance(area:MotionArea) {
    frame.current?.contentWindow?.postMessage({type:'school-motion-test',area},location.origin)
  }
  const [day,setDay] = useState('')
  const [frameOffline,reportFrame] = useState(false)
  const frameReady = useRef(false)
  const [pinned, setSize] = useState<Size>()
  const [custom, setCustom] = useState(1024)
  const [space, setSpace] = useState({width:0, height:0, viewport:0})
  const starting = !hydrated || !space.viewport
  const toolbarDisabled = starting || uploading
  const [frameKey, resetFrame] = useState(0)
  const frame = useRef<HTMLIFrameElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const t = translator(ui)
  const l=pickFor(ui)
  const destination=pendingPath?.startsWith('/staff/site-links') ? toolName(ui,'navigation')
    : pendingPath?.startsWith('/staff/invitations') ? l('Staf dan akses','Staff & access','ஊழியர் அணுகல்')
    : pendingPath?.startsWith('/staff/records') ? l('Semua rekod','All records','எல்லாப் பதிவுகளும்')
    : pendingPath?.startsWith('/staff/content/') ? l('Editor rekod','Record editor','பதிவுத் தொகுப்பான்')
    : pendingPath?.includes('pages=1') ? t('pages') : l('Editor halaman','Page editor','பக்கத் தொகுப்பான்')
  const stay=l('Kekal di sini','Stay here','இங்கேயே இரு')
  const editLang=direct?.lang??lang
  const destinationField=direct && resolveField(route,direct,board,owner)
  const guidance=destinationField && 'reason' in destinationField ? destinationField.reason : undefined
  const selected = !guidance && selection && (selection.kind === 'slide' ? board.slides : board.stories)
    .some(item => item.id === selection.id) ? selection : undefined
  const size = pinned ?? (space.viewport < 700 ? 'phone' : space.viewport < 1000 ? 'tablet' : 'desktop')
  const open = !preview && (panel ?? space.viewport >= 960)
  const active = history?'history':tool==='library'||tool==='albums'?'library':tool==='theme'?'theme':
    tool==='pages'||tool==='desk'||tool==='notices'?'pages':'home'
  const recent=pages.filter(page=>!page.review && page.status==='draft')
    .sort((a,b)=>(b.updatedAt??'').localeCompare(a.updatedAt??''))
  const waiting=pages.filter(page=>page.review).length
  function restoreOpener(){
    const previous=opener.current
    if(!previous) return
    opener.current=null
    requestAnimationFrame(()=>{
      if(!frame.current?.contentDocument) return
      if(previous.element?.isConnected) previous.element.focus({preventScroll:true})
      else frame.current.focus({preventScroll:true})
      frame.current.contentWindow?.scrollTo({top:previous.top,behavior:'instant'})
    })
  }
  function dismissField(close=false){
    visit({})
    if(close || space.viewport<960)setPanel(false)
    restoreOpener()
  }
  function toggleSheet(){
    if(open && direct){dismissField(true);return}
    setPanel(!open)
    if(open) toggle.current?.focus({preventScroll:true})
  }
  // Keep the inspector mounted so its scroll position, filters and queued work
  // survive a full preview or collapse. Restore focus only to the same field.
  useEffect(()=>{
    if(!open||direct)return
    const field=lastField.current
    if(field?.isConnected) field.focus({preventScroll:true})
  },[open,direct])
  useDirectFocus(workspace,direct,destinationField,open&&!starting&&!locked)
  useEffect(()=>{
    const viewport=window.visualViewport
    const root=workspace.current
    if(!viewport || !root)return
    function resize(){
      if(!root||!viewport)return
      const keyboard=viewport.scale===1 && window.innerHeight-viewport.height>100 && window.innerWidth<960
      root.style.top=keyboard?viewport.offsetTop+'px':''
      root.style.height=keyboard?viewport.height+'px':''
      root.toggleAttribute('data-keyboard',keyboard)
    }
    viewport.addEventListener('resize',resize)
    viewport.addEventListener('scroll',resize)
    resize()
    return ()=>{
      viewport.removeEventListener('resize',resize)
      viewport.removeEventListener('scroll',resize)
    }
  },[])
  const width = {desktop: Math.max(1280, space.viewport), half:Math.max(320, Math.round(space.viewport/2)),
    tablet:768, phone:390, width:custom}[size]
  const scale = space.width ? Math.min(1, space.width / width) : 1
  const label = uploading ? 'uploading' : failure ? 'failed' : draft.saving ? 'saving' : changed ? 'unsaved' : 'saved'
  const saveStatus = label === 'saved' && draft.savedAt ? t(label) + ' ' + draft.savedAt : t(label)
  const previewLabel = preview ? t('edit') : l('Pratonton penuh','Full preview','முழு முன்னோட்டம்')
  const accountInitial = name.slice(0,1).toLocaleUpperCase()
  const viewportLabel = !space.viewport ? '— px · —%' : width + ' px · ' + Math.round(scale * 100) + '%'
  const action = owner ? 'approve' : 'submit'
  const shortReview = l('Semak','Review','மீளாய்வு')
  const actionLabel = t(action).toLowerCase().includes(shortReview.toLowerCase())
    ? t(action) : shortReview + ' · ' + t(action)

  // In-document history keeps the editor, draft queue and undo stack mounted.
  // Never push on popstate, or Back would erase the user's Forward entry.
  useEffect(()=>{
    function followHistory() {
      cancelMove()
      setConfirmDiscard(false)
      if(location.pathname!=='/staff/family')return
      const query=new URLSearchParams(location.search)
      setRoute(queryRoute(query,owner))
      const target=directQuery(query)
      setDirect(target)
      chooseLanguage(language(query.get('lang')))
      const returning=!target && !!opener.current
      setPanel(!returning || window.innerWidth>=960)
      if(returning) restoreOpener()
      setPreview(false)
      pendingDemo.current=false
      setDemo(undefined)
      show(undefined)
      notify('')
    }
    window.addEventListener('popstate',followHistory)
    return ()=>window.removeEventListener('popstate',followHistory)
  },[owner])

  function visit(next:Workspace,target?:DirectField) {
    cancelMove()
    const query=new URLSearchParams(location.search)
    const args=new URLSearchParams({lang:query.get('lang')||lang,ui})
    if(target){
      if(!next.selection && !next.tool)args.set('tool','fixed')
      args.set('field',target.field)
      if(target.placement)args.set('placement',target.placement)
      if(target.lang!==lang)args.set('fieldLang',target.lang)
    }
    const path=workspacePath(args.toString(),next)
    const same=route.tool===next.tool && selection?.kind===next.selection?.kind && selection?.id===next.selection?.id
    if(!same || (target||direct) && path!==location.pathname+location.search) window.history.pushState(null,'',path)
    lastField.current=null
    setDirect(target)
    setRoute(next)
    setPanel(true)
    notify('')
  }
  function select(value?: Selection) {
    if (value?.kind === 'slide' && !owner) { notify(t('locked')); return }
    if(value?.kind==='story')setReturnTool(tool==='notices'?'notices':'desk')
    visit(familyRoute(value?.kind,value?.id,owner))
  }
  function showHistory(visible:boolean) {
    visit(visible?{tool:'history'}:{})
  }
  function openTool(key:DeskTool) {
    if(!canOpenTool(key,owner)) {
      notify(l('Hanya pemilik boleh mengubah tetapan bersama.','Only owners can edit shared settings.','உரிமையாளர் மட்டுமே பகிரப்பட்ட அமைப்புகளைத் திருத்த முடியும்.'))
      return
    }
    if(key==='navigation') { void go('/staff/site-links'); return }
    visit({tool:key})
  }
  async function go(href:string,content=lang) {
    if (locked && !moveSave.current) return
    // The save still completes if staff cancel or use Back while waiting.
    // Only the latest requested move can leave this mounted editor.
    const attempt=++navigationAttempt.current
    setPendingPath(href)
    pendingLanguage.current=content
    const saving=moveSave.current??draft.run()
    moveSave.current=saving
    const saved=await saving
    if(moveSave.current===saving) moveSave.current=undefined
    if (navigationAttempt.current!==attempt || !workspace.current?.isConnected) return
    if (saved) {
      cancelMove()
      router.push(editorPath(href,ui,content))
    } else if (draft.hasConflict()) show('compare')
  }
  function saveOrContinue() {
    if (pendingPath) void go(pendingPath,pendingLanguage.current)
    else void draft.save()
  }
  function sync() {
    const target = frame.current?.contentWindow
    if (!target) return
    try {
      if (target.location.pathname !== '/staff/family/frame') return
      target.postMessage({type:'family:update', board, lang, preview, selection:selected, day:preview ? (day || schoolDay(new Date())) : undefined}, location.origin)
    } catch { /* A followed external link must never receive draft data. */ }
  }

  function retryFrame() {
    frameReady.current=false
    reportFrame(false)
    resetFrame(n=>n+1)
  }

  // A proxy error can still fire iframe.onload. Only the embedded editor
  // itself can complete the ready handshake after its JavaScript loads.
  useEffect(()=>{
    frameReady.current=false
    const timeout=window.setTimeout(()=>{
      if(!frameReady.current)reportFrame(true)
    },15000)
    return ()=>window.clearTimeout(timeout)
  },[frameKey,lang])

  function togglePreview() {
    if(uploading)return
    setDemo(undefined)
    pendingDemo.current=false
    if (preview) {
      try {
        if (frame.current?.contentWindow?.location.pathname !== '/staff/family/frame') resetFrame(n => n + 1)
      } catch { resetFrame(n => n + 1) }
    }
    setDay('')
    setPreview(!preview)
    notify('')
  }

  useEffect(() => {
    const node = stage.current!
    function measure() {
      setSpace({width:node.clientWidth, height:node.clientHeight, viewport:window.innerWidth})
    }
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    window.addEventListener('resize', measure)
    return () => {
      window.removeEventListener('resize', measure)
      observer.disconnect()
    }
  }, [])

  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow) return
      const data = event.data
      if (data?.type === 'family:ready') {
        frameReady.current=true
        reportFrame(false)
        sync()
      }
      if (preview && demo && data?.type === 'school-motion-ready' && data.area === demo) {
        const timer=demo==='banner'?board:board.settings?.rails[demo]
        const state=timer?.motion==='none'?'quiet':!data.enabled?'short':data.quiet?'quiet':'ready'
        setMotionState(state)
        if(pendingDemo.current) {
          pendingDemo.current=false
          advance(demo)
        }
      }
      if (preview && data?.type === 'family:locked') notify(t('previewScope'))
      if (preview || (locked && !moveSave.current) || popup || !frame.current?.contentDocument ||
        frame.current.contentDocument.location.pathname!=='/staff/family/frame') return
      if (!['family:tool','family:select','family:locked'].includes(data?.type)) return
      const content:Lang=['ms','en','ta'].includes(data.lang)?data.lang:lang
      const field=typeof data.field==='string'?data.field:''
      const doc=frame.current.contentDocument
      const caption=typeof data.label==='string'?data.label:doc.querySelector('[data-edit-hit]')?.textContent
      const target:DirectField={field,lang:content,label:caption?.trim().slice(0,160)}
      opener.current={element:doc.activeElement as HTMLElement|null,top:doc.defaultView?.scrollY??0}
      const unavailable=(reason='missing')=>visit({},{...target,field:reason})
      if (data.type==='family:locked') return unavailable(owner?'missing':'restricted')
      if (data.type==='family:select' || data.tool==='banner') {
        const kind=data.tool==='banner'?'slide':data.kind
        if(kind==='slide'&&!owner)return unavailable('restricted')
        const next=familyRoute(kind,data.tool==='banner'?data.placement:data.id,owner)
        if(!next.selection)return unavailable()
        if(field==='photo' && typeof data.placement==='string')target.placement=data.placement
        if(!field)target.field=kind==='slide'?'image':'title'
        if(kind==='story')setReturnTool(tool==='notices'?'notices':'desk')
        if ('reason' in resolveField(next,target,board,owner))return unavailable()
        return visit(next,target)
      }
      if(data.tool==='navigation'&&!owner)return unavailable('restricted')
      if(['navigation','source','notices'].includes(data.tool)){
        const path=sourcePath(data,pages,noticeKeys,owner)
        if(path)void go(path,content)
        else unavailable(data.tool==='notices'?'missing-notice':'missing')
        return
      }
      if(data.tool==='fixed')return visit({},target)
      const key=data.tool==='contact' && field==='counter'?'theme':data.tool
      if(!validTool(key))return unavailable()
      if(!canOpenTool(key,owner))return unavailable('restricted')
      if(!field)return openTool(key)
      const route=familyRoute(key,undefined,owner)
      const destination=resolveField(route,target,board,owner)
      if('reason' in destination)return unavailable(destination.reason)
      visit(route,target)
    }
    window.addEventListener('message', receive)
    sync()
    return () => window.removeEventListener('message', receive)
  })

  async function signOut() {
    show(undefined)
    if (!await draft.run() && !window.confirm(t('discardSignOut'))) return
    try {
      if ((await staffFetch('/api/school-staff/logout', {method:'POST'})).ok) return
    } catch { /* Show an actionable message and preserve the session. */ }
    notify(t('error'))
  }

  const problem=board.settings && correction(board.settings)
  const groups=useMemo(()=>publicationReview(board,ui,lang,snapshot.pendingPhotos)
    .map(group=>group.tool?{...group,name:toolName(ui,group.tool)}:group),[board,ui,lang,snapshot.pendingPhotos])
  const activeIssues=reviewOpener && !history ? groups
    .filter(group=>group.tool===tool && group.selection?.id===selected?.id)
    .flatMap(group=>group.issues.filter(issue=>!issue.lang || issue.lang===editLang)) : []
  const currentStory = selected?.kind==='story' && board.stories.find(item=>item.id===selected.id)
  const pendingRemoval = currentStory && popup==='remove' ? currentStory : undefined
  const removed = notice && typeof notice==='object' && 'removed' in notice && notice.removed===board ? notice : undefined
  function removeStory(story: Story) {
    const published=removalPlan(snapshot,story)!=='draft'
    if (published && popup!=='remove') { show('remove'); return }
    const next=draft.change(withoutStory(board,story.id,owner))
    show(undefined)
    openTool(returnTool)
    notify({removed:next,name:words(story.title,lang)||storyLabel(story,ui),published})
  }
  function showProblem() {
    if (!problem) return
    show(undefined)
    setPreview(false)
    if ('malay' in problem) setLang('ms')
    openTool(problem.tool)
    if (problem.field) focusField({field:problem.field})
  }
  function goToField(group:ReviewGroup,issue:ReviewIssue) {
    show(undefined)
    if (preview) togglePreview()
    if (issue.lang) setLang(issue.lang)
    if (group.tool) openTool(group.tool)
    else select(group.selection)
    focusField({field:issue.field})
  }
  const invalid=groups.length>0
  const issue = failure && t(failure)
  const message = typeof notice === 'string' ? notice : 'review' in notice ? t('newReview') : removed
    ? removed.name+' · '+(removed.published
      ? l('Penarikan balik berkuat kuasa selepas diterbitkan.','Withdrawal takes effect after publication.','வெளியிட்ட பிறகு பதிவு நீங்கும்.')
      : l('Dikeluarkan daripada draf.','Removed from draft.','வரைவிலிருந்து நீக்கப்பட்டது.'))
    : ''
  const proposed = popup === 'compare' ? draft.proposedBoard(owner) : undefined
  const close = () => {
    if (popup === 'compare') {
      setConfirmDiscard(false)
      cancelMove()
    }
    show(undefined)
  }
  async function resolveConflict(next: Board) {
    const resolved = draft.resolve(next)
    if (!resolved) return
    close()
    if (pendingPath) await go(pendingPath,pendingLanguage.current)
    else if (!await draft.run() && draft.hasConflict()) show('compare')
  }

  return <main ref={workspace} className="family-studio" lang={ui} data-full={preview} data-tools={!space.viewport && panel === undefined ? 'auto' : open}
    onFocusCapture={event=>{
      if(event.target.closest('.fs-scroll') && event.target.matches('input,select,textarea,[contenteditable=true]'))lastField.current=event.target
    }}
    onCompositionStart={() => draft.setComposing(true)} onCompositionEnd={() => draft.setComposing(false)}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing || popup || locked) return
      if (event.key === 'Escape') {
        if (preview) togglePreview()
        else if(direct) dismissField()
        else if (selected || history || tool) select()
        else if(open) toggleSheet()
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        saveOrContinue()
      }
    }}>
    {starting && <div className="fs-alert fs-starting" role="status">
      {l('Memuatkan editor…','Loading editor…','தொகுப்பான் ஏற்றப்படுகிறது…')}
    </div>}
    <header className="fs-header" inert={starting} aria-busy={starting}>
      {!preview&&<StaffNavigation {...{ui,lang,owner,active}} canCreate={mayCreate} disabled={locked}
        navigate={go} actions={{create:()=>openTool('desk'), home:()=>select(), pages:()=>openTool('pages'),
          library:()=>openTool('library'), theme:()=>openTool('theme'), history:()=>showHistory(true)}}/>}
      <div className="fs-school">
        <div><h1>{preview?t('preview'):history?t('history'):tool?toolName(ui,tool):t('home')}</h1>
          <small><Icon name="lock"/>{t('pilot')} · #{snapshot.revision}</small></div>
      </div>
      <div className="fs-save">
        <button title={t('save')} aria-label={t('save') + ' · ' + saveStatus} onClick={saveOrContinue} disabled={locked || !!conflict}>
          <Icon name="save"/><span role="status" data-save-attempted={draft.attempt?.attempted}
            data-save-current={draft.attempt?.current}>{saveStatus}</span>
        </button>
        <Tool icon="undo" label={t('undo')} disabled={locked || !draft.undoable} onClick={() => draft.travel()}/>
        <Tool icon="redo" label={t('redo')} disabled={locked || !draft.redoable} onClick={() => draft.travel(true)}/>
      </div>
      <div className="fs-header-actions">
        <button disabled={toolbarDisabled} className="fs-preview" title={t(preview ? 'edit' : 'preview')} aria-label={previewLabel} onClick={togglePreview}>
          <Icon name={preview ? 'edit' : 'preview'}/><span>{previewLabel}</span>
        </button>
        <button className="fs-primary" aria-label={actionLabel} disabled={locked || !!conflict || (!changed &&
          (snapshot.status === 'published' || (!owner && snapshot.status === 'review')))}
          onClick={async event => {
            const opener=event.currentTarget
            if (await draft.run() || invalid) {
              setHomeCompanion(undefined)
              setReviewOpener(opener)
              show('review')
            }
          }}><span className="fs-long-review">{t(action)}</span>
          <span className="fs-short-review">{shortReview}</span></button>
        <button disabled={toolbarDisabled} className="fs-account" title={t('account') + ' · ' + name} aria-label={t('account') + ' · ' + accountInitial + ' ' + t(role)} onClick={() => show('account')}>
          <span>{accountInitial}</span>{' '}<b>{t(role)}</b>
        </button>
      </div>
    </header>
    {!preview && <HomeReviewBar source="board" ui={ui} lang={lang} revision={snapshot.revision}
      save={()=>draft.run()} disabled={locked || !!conflict} go={go}/>}
    <div className="fs-toolbar" inert={starting} aria-busy={starting}>
      <label className="fs-language" title={t('interface')}>
        <Icon name="globe"/>
        <select disabled={toolbarDisabled} aria-label={t('interface')} value={ui} onChange={event => setUI(language(event.target.value))}>{locales.map(code => <option key={code} value={code} lang={code}>{languages[code]}</option>)}</select>
      </label>
      <div className="fs-devices">
        {sizes.map(device => <Tool key={device} disabled={starting} icon={device} label={t(device)} aria-pressed={size === device} onClick={() => setSize(device)}/>)}
        <button disabled={starting} title={t('width')} aria-label={t('width') + ' · ' + viewportLabel} onClick={() => show('width')}>
          {viewportLabel}
        </button>
      </div>
      <div className="fs-row">
        <label className="fs-language">
          <span>{t('content')}</span>
          <select disabled={toolbarDisabled} aria-label={t('content')} value={lang} onChange={event => setLang(language(event.target.value))}>
            {locales.map(code => <option key={code} value={code} lang={code}>{code.toUpperCase()}</option>)}
          </select>
        </label>
        {!preview && <button disabled={toolbarDisabled} className="fs-toggle" aria-pressed={open} ref={toggle} onClick={toggleSheet}>
          <Icon name="tools"/>{t('tools')}
        </button>}
      </div>
    </div>
    {preview && <div className="fs-preview-date">
      <label>{l('Pratonton pelawat','Visitor preview','பார்வையாளர் முன்னோட்டம்')}
        <input type="date" value={day||schoolDay(new Date())} onChange={event=>setDay(event.target.value)}/>
      </label>
      <button onClick={()=>setDay('')}>{l('Hari ini','Today','இன்று')}</button>
      {demo&&<button disabled={motionState!=='ready'||frameOffline} onClick={()=>advance(demo)}>{l('Uji lagi','Play again','மீண்டும் இயக்கு')}</button>}
      {demo&&motionState&&motionState!=='ready'&&<small role="status">{motionHint(ui,motionState,demo)}</small>}
      <small>{l('Waktu Malaysia','Malaysia time','மலேசிய நேரம்')}</small>
    </div>}
    {frameOffline && <div className="fs-alert" role="alert">
      <span>{l('Pratonton tidak tersedia. Draf masih terbuka.','The preview did not load. Your draft is still open.','முன்னோட்டம் திறக்கவில்லை. வரைவு இன்னும் திறந்துள்ளது.')}</span>
      <button onClick={retryFrame}>{t('retry')}</button>
    </div>}
    {problem && !issue && (owner || problem.tool==='theme') && (tool!==problem.tool || !open || ('malay' in problem && lang!=='ms')) &&
      <div className="fs-alert fs-setting-alert" role="alert">
        <span>{l('Semak sebelum terbit','Check before publishing','வெளியிடும் முன் சரிபார்க்கவும்')} · {toolName(ui,problem.tool)}</span>
        <button disabled={locked} onClick={showProblem}>{l('Semak medan','Review field','புலத்தைச் சரிபார்')}</button>
      </div>}
    {pendingPath && (busy || !issue) && <div role="status" className="fs-alert" data-pending-move="">
      <span>{busy||draft.saving?t('saving'):changed?t('unsaved'):t('saved')} → {destination}</span>
      {!busy&&!draft.saving&&<button disabled={locked} onClick={saveOrContinue}>{changed?t('continueAfterSave'):l('Teruskan','Continue','தொடரவும்')}</button>}
      <button onClick={cancelMove}>{stay}</button>
    </div>}
    {(issue || message) && !(pendingPath && busy) && <div role={issue ? 'alert' : 'status'} className="fs-alert">
      <span>{issue && pendingPath && <strong data-pending-move="">{destination} · {t('paused')} </strong>}{issue || message}</span>
      {!issue && removed && draft.undoable &&
        <button disabled={locked} onClick={()=>{draft.travel();notify('')}}>{l('Buat asal penyingkiran','Undo removal','நீக்கத்தைச் செயல்தவிர்')}</button>}
      {failure === 'conflict'
        ? <button onClick={() => show('compare')}>{t('reviewTitle')}</button>
        : failure ? <button disabled={locked || draft.saving} onClick={saveOrContinue}>
          {t(pendingPath ? 'continueAfterSave' : 'retry')}</button>
        : <Tool label={t('close')} icon="close" onClick={() => notify('')}/>}
      {issue && pendingPath && <button onClick={cancelMove}>{stay}</button>}
    </div>}
    <div className="fs-workspace" inert={starting} data-work={open && tool ? tool : undefined}>
      <div className="fs-canvas" inert={open && space.viewport < 800}>
        <div className="fs-stage" ref={stage}>
          <div className="fs-paper" style={space.width ? {width:width * scale} : undefined}>
            <iframe ref={frame} key={frameKey} title={t('preview') + ' · ' + t('home')} onLoad={sync}
              src={'/staff/family/frame?lang=' + lang} referrerPolicy="same-origin"
              style={space.width ? {width, height:Math.ceil(space.height / scale), transform:'scale(' + scale + ')'} : undefined}/>
          </div>
        </div>
      </div>
      <LibrarySession>
      <ReviewFields.Provider value={activeIssues}>
      <Inspector back={direct?()=>dismissField():undefined}
        scope={direct && destinationField && 'scope' in destinationField && <FieldScope ui={ui} target={direct} scope={destinationField.scope}/>}
        reviewPhoto={src => draft.run('review-photo', undefined, src)} removeStory={removeStory} {...{play,board, snapshot, owner, mayCreate, lang:editLang, ui, t, select, history, showHistory, notify, setLang, locked}}
        tools={<>
          {owner&&menuLoss>0&&<button type="button" className="fs-action" data-menu-loss={menuLoss}
            style={{background:'#fff6e6',borderColor:'#dca754',color:'#733c00',justifyContent:'flex-start',whiteSpace:'normal',height:'auto',padding:10,textAlign:'left'}}
            onClick={()=>void go('/staff/site-links')}>
            <span>{l('Semak draf menu yang disimpan','Review saved menu draft','சேமித்த பட்டி வரைவைச் சரிபார்க்கவும்')} · {menuLoss} {l(
              'pautan akan hilang jika menu diterbitkan. Halaman kekal.',
              'links would disappear if you publish the menu. The pages stay published.',
              'இணைப்புகள் பட்டியை வெளியிட்டால் நீங்கும். பக்கங்கள் தொடர்ந்து கிடைக்கும்.')}</span>
          </button>}
          <DeskMenu {...{ui,owner,openTool}}/>
          <div className="fs-quick">
            <button onClick={()=>openTool('albums')}>{toolName(ui,'albums')} · {albumCount(pages,board)}</button>
            {owner&&<button onClick={()=>void go('/staff/invitations')}>{l('Jemput staf','Invite staff','ஊழியரை அழை')}</button>}
            <button onClick={()=>void go('/staff/records')}>{l('Rekod','Records','பதிவுகள்')}</button>
            {owner&&<button onClick={()=>openTool('navigation')}>{toolName(ui,'navigation')}</button>}
            <button onClick={()=>openTool('theme')}>{toolName(ui,'theme')}</button>
          </div>
          <div className="sw-summary">
            <button onClick={()=>openTool('pages')}>{l('Halaman sekolah','School pages','பள்ளிப் பக்கங்கள்')} <b>{pages.length}</b></button>
            <button onClick={()=>void go('/staff/records?status=draft')}>{t('draft')} <b>{recent.length}</b></button>
            <button onClick={()=>void go('/staff/records?status=review')}>{t('review')} <b>{waiting}</b></button>
          </div>
          {recent.length>0&&<details className="sw-recent">
            <summary>{l('Draf terkini','Recent page drafts','அண்மைய பக்க வரைவுகள்')}</summary>
            {recent.slice(0,3).map(page=><button key={page.id} onClick={()=>void go(['page','home','activity','notice'].includes(page.kind)?'/staff?id='+page.id:'/staff/content/'+page.id)}>{page.name}</button>)}
          </details>}
        </>}
        activeKey={guidance||tool} activeTitle={guidance?l('Baca sahaja','Read only','படிக்க மட்டும்'):tool && toolName(ui,tool)}
        activeTool={guidance && direct ? <Guidance ui={ui} reason={guidance} target={direct}
          compare={direct.field==='missing-notice' && pages.some(page=>page.kind==='home')?
            ()=>void go('/staff?id='+pages.find(page=>page.kind==='home')!.id+'&field=notices'):undefined}/>
          :tool && <Desk railPaths={railPaths} key={tool} published={(snapshot.status==='published'?snapshot.board:snapshot.publishedBoard)?.settings} {...{play,board,pages,go,change:draft.change,owner,mayCreate,lang:editLang,ui,select,openTool,tool}}/>}
        extras={<Appearance {...{board,lang:editLang,ui,change:draft.change,selection:selected}}/>}
        selection={selected} close={toggleSheet} change={draft.change} setUploading={draft.setUploading}
        restore={revision => {setRestore(revision); show('restore')}}/>
      </ReviewFields.Provider>
      </LibrarySession>
    </div>
    {popup && <Modal opener={popup==='review'?reviewOpener:undefined} title={t(({account:'account',review:'reviewTitle',restore:'restore',width:'width',compare:'reviewTitle',remove:'withdraw'} as const)[popup])} close={close}>
      {pendingRemoval && <>
        <strong>{words(pendingRemoval.title,lang)||storyLabel(pendingRemoval,ui)}</strong>
        <p>{removalPlan(snapshot,pendingRemoval)==='internal'
          ? l('Siaran ini untuk staf sahaja. Perubahan berkuat kuasa selepas diterbitkan.', 'This post is for staff only. Removal takes effect after publication.', 'இது பணியாளர்களுக்கான பதிவு. வெளியிட்ட பிறகு நீங்கும்.')
          : l('Siaran ini akan dikeluarkan daripada draf. Laman pelawat hanya berubah selepas diterbitkan.',
              'This removes the post from the draft. The visitor site changes only after publication.',
              'இந்தப் பதிவு வரைவிலிருந்து நீங்கும். வெளியிட்ட பிறகே பார்வையாளர் தளம் மாறும்.')}</p>
        <button className="fs-danger" disabled={locked} onClick={()=>removeStory(pendingRemoval)}>
          {l('Sahkan penarikan balik','Confirm withdrawal','நீக்கத்தை உறுதிசெய்')}
        </button>
      </>}
      {popup === 'account' && <>
        <strong>{name} · {t(role)}</strong>
        <p>{t(owner ? 'pilot' : 'locked')}</p>
        <button className="fs-action" disabled={locked} onClick={async () => {
          close()
          await go('/staff?pages=1')
        }}>{t('pages')}</button>
        <button className="fs-action" disabled={locked} onClick={signOut}>{t('signOut')}</button>
      </>}
      {popup === 'width' && <form onSubmit={event => {
        event.preventDefault()
        setCustom(Number(new FormData(event.currentTarget).get('width')))
        setSize('width')
        close()
      }}>
        <label>320 – 2560 px<input type="number" name="width" min="320" max="2560" required defaultValue={width}/></label>
        <button className="fs-primary">{t('preview')}</button>
        <button type="button" onClick={()=>{setSize(undefined); close()}}>{l('Saiz automatik','Automatic size','தானியங்கி அளவு')}</button>
      </form>}
      {popup === 'restore' && <>
        <strong>{t('revision')} {restore}</strong><p>{t('restoreHint')}</p>
        <button className="fs-primary" onClick={async () => {
          close()
          if (await draft.run('restore', restore)) select()
        }}>{t('restore')}</button>
        <p>{t('keepPosts')}</p>
        <button className="fs-action" onClick={async () => {
          close()
          if (await draft.run('restore-banners', restore)) select()
        }}>{t('bannerRestore')}</button>
      </>}
      {popup === 'review' && <>
        <strong>{t('revision')} {snapshot.revision} · {t(snapshot.status)}</strong>
        {!invalid && !changed && <HomeConfirmation source="board" ui={ui} lang={lang} revision={snapshot.revision} confirm={setHomeCompanion}/>}
        <ReviewErrors {...{groups,ui,owner}} go={goToField}/>
        <p>{t(owner ? 'visitors' : 'private')}</p>
        {board.settings && <p>{l('Tetapan sekolah turut digunakan pada semua halaman.','Shared school details apply across the website.','பள்ளியின் பொது அமைப்புகள் அனைத்துப் பக்கங்களுக்கும் பொருந்தும்.')}</p>}
        {snapshot.publishedBoard && <ThemeComparison ui={ui} published={snapshot.publishedBoard.settings} draft={board.settings}/>}
        {snapshot.publishedBoard&&<div className="fs-diff">
          <strong>{l('Perubahan sejak terbitan','Changes since publication','வெளியீட்டிலிருந்து மாற்றங்கள்')} · #{snapshot.live}</strong>
          {changedPlacements(snapshot.publishedBoard,board,lang,ui).map(row=>
            <p key={row.key}><b>{row.label}</b><br/><del>{row.before}</del> → <ins>{row.after}</ins></p>)}
          {differences({...snapshot.publishedBoard,stories:[],slides:[]},{...board,stories:[],slides:[]}).map(row=>{
            const summary=(value:string)=>value.startsWith('{')||value.startsWith('[')
              ? toolName(ui,'settings') : value.replace(/^"|"$/gu,'').slice(0,90)
            return <p key={row.path}><b>{reviewFieldName(row.path,ui)}</b><br/><del>{summary(row.local)}</del> → <ins>{summary(row.server)}</ins></p>
          })}
        </div>}
        {board.stories.map((story,index)=><PdfComparison key={story.id} {...{story,snapshot,ui}}
          heading={draftName(story,index,lang,ui)}/>)}
        <div className="fs-review-list">
          {board.slides.map((slide, index) => <div key={slide.id} className="fs-row">
            <span className="fs-thumb"><Thumbnail src={slide.src}/></span>
            <span>{draftName(slide,index,lang,ui)}</span>
          </div>)}
          <strong>{t('stories')} · {board.stories.length}</strong>
          {board.stories.map((story,index) => <div key={story.id} className="fs-row">
            <span className="fs-thumb"><Thumbnail src={story.photos[0]?.src}/></span>
            <span>{draftName(story,index,lang,ui)}<small>{story.date} · {story.audience==='staff' && l('Editor sahaja · ','Editors only · ','தொகுப்பாளர்கள் மட்டும் · ')}{story.starts||story.expires ? (story.starts||'…')+' – '+(story.expires||'…')+' · ':''}{storyLabel(story,ui)} · {photoCount(story.photos.length,ui)} {story.pdf && '· PDF'}</small></span>
          </div>)}
        </div>
        <button className="fs-action" onClick={() => { close(); setPreview(true); setSize('phone') }}>
          <Icon name="phone"/>{t('preview')} · {t('phone')}
        </button>
        <button className="fs-primary" disabled={invalid || locked || changed || !homeCompanion} onClick={async () => {
          close()
          if (await draft.run(owner ? 'publish' : 'submit',undefined,undefined,homeCompanion)) notify(t(owner ? 'published' : 'review'))
        }}>{t(owner ? 'publish' : 'submit')}</button>
      </>}
      {popup === 'compare' && conflict && proposed && <>
        <p ref={conflictIntro} tabIndex={-1}>{t('conflict')}</p>
        {pendingPath && <p data-pending-move=""><strong>{destination} · {t('paused')}</strong> {l(
          'Semak cadangan di bawah. Selepas berjaya disimpan, destinasi ini akan dibuka. Pilih “Kekal di sini” untuk membatalkan peralihan sahaja.',
          'Review the proposed draft below. After a successful save, this destination will open. “Stay here” cancels only the move.',
          'கீழே உள்ள வரைவைச் சரிபார்க்கவும். சேமித்ததும் இந்தப் பக்கம் திறக்கும். “இங்கேயே இரு” என்பதைத் தேர்ந்தெடுத்தால் அடுத்த பக்கத்திற்குச் செல்வது மட்டும் ரத்தாகும்.')}</p>}
        <strong>{t('attempted')} {draft.attempt?.attempted ?? snapshot.revision} · {t('latest')} {conflict.revision}</strong>
        <p>{t('compareHint')}</p>
        {compareDrafts(board, conflict.board, proposed).map(row => <div className="fs-entry" key={row.path} style={{overflowWrap:'anywhere'}}>
          <strong data-conflict-field="">{reviewFieldName(row.path,ui)}</strong>
          <small>{t('draft')} · {row.local}</small>
          <small>{t('latest')} · {row.latest}</small>
          <small>{t('proposed')} · {row.proposed}</small>
        </div>)}
        {confirmDiscard ? <>
          <p role="alert">{t('confirmDiscard')}</p>
          <button disabled={locked} className="fs-danger" onClick={()=>void resolveConflict(conflict.board)}>{t('keepLatest')}</button>
          <button onClick={()=>setConfirmDiscard(false)}>{t('cancel')}</button>
        </> : <>
          <button disabled={locked} className="fs-primary" onClick={()=>void resolveConflict(proposed)}>
            {t('reapply')}{pendingPath && ' · '+t('continueAfterSave')}
          </button>
          {pendingPath
            ? <button disabled={locked} className="fs-danger" onClick={()=>setConfirmDiscard(true)}>{t('discard')}</button>
            : <button disabled={locked} className="fs-danger" onClick={()=>location.reload()}>{t('reload')}</button>}
        </>}
      </>}
      <button onClick={close}>{popup==='compare'&&pendingPath?stay:t(popup==='remove'?'cancel':'close')}</button>
    </Modal>}
  </main>
}
