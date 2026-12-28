'use client'

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import { useStaffText } from './StaffHeader'

// Owned by the authenticated layout. Nothing private goes into URLs, persistent
// browser storage or the next staff member's session.
export const SessionDrafts = createContext<Map<string,unknown> | null>(null)
const subscribe = () => () => {}
const server = () => undefined
const interactive = () => true
export function useFormReady() {
  return useSyncExternalStore(subscribe,interactive,()=>false)
}

export function useWorkingCopy<T>(id:string, initial:T) {
  const session = useContext(SessionDrafts)
  const [fallback] = useState(()=>new Map<string,unknown>())
  const cache = session ?? fallback
  const [local,render] = useState<{value:T} | null>()
  const entry = useSyncExternalStore(subscribe, () => cache.get(id), server) as {value:T} | undefined
  const active = local === undefined ? entry : local
  function change(value:T) {
    const item={value}
    cache.set(id,item)
    render(item)
  }
  function clear() {
    cache.delete(id)
    render(null)
  }
  return { value: active ? active.value : initial, dirty: !!active, change, clear }
}

export function DraftGuard({dirty, busy, clear, save, keep=true, hint}:{
  dirty:boolean; busy:boolean; clear:()=>void; save?:()=>void; keep?:boolean; hint?:string
}) {
  const router=useRouter()
  const {ui,t}=useStaffText()
  const dialog=useRef<HTMLDialogElement>(null)
  const cancel=useRef<HTMLButtonElement>(null)
  const target=useRef('')
  const [internal,setInternal]=useState(false)
  useEffect(()=>{
    if(!dirty&&!busy)return
    function warn(event:BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue=true
    }
    function check(event:MouseEvent) {
      const anchor=event.target instanceof Element ? event.target.closest('a') : null
      if(!anchor || anchor.target || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey ||
          event.altKey || event.shiftKey || anchor.hasAttribute('download') || anchor.origin!==location.origin ||
          anchor.getAttribute('href')?.startsWith('#')) return
      event.preventDefault()
      event.stopPropagation()
      if(busy)return
      setInternal(/^\/staff(?:\/|$)/.test(anchor.pathname))
      target.current=anchor.pathname+anchor.search+anchor.hash
      dialog.current?.showModal()
      cancel.current?.focus()
    }
    document.addEventListener('click',check,true)
    window.addEventListener('beforeunload',warn)
    return ()=>{
      document.removeEventListener('click',check,true)
      window.removeEventListener('beforeunload',warn)
    }
  },[dirty,busy])
  function go(discard:boolean) {
    dialog.current?.close()
    if(discard)clear()
    router.push(target.current)
  }
  return <dialog className="staff-decision" lang={ui} ref={dialog} aria-labelledby="draft-leave-title">
    <h2 id="draft-leave-title">{t('Perubahan belum disimpan','Unsaved changes','சேமிக்காத மாற்றங்கள்')}</h2>
    <p>{hint??t('Salinan sementara kekal dalam tab ini sehingga dimuat semula atau log keluar.',
      'A temporary copy stays in this tab until you reload or sign out.',
      'மீளேற்றும் வரை அல்லது வெளியேறும் வரை தற்காலிக நகல் இந்தத் தாவலில் இருக்கும்.')}</p>
    <button type="button" ref={cancel} onClick={()=>dialog.current?.close()}>{t('Kekal','Stay','இங்கே இரு')}</button>
    {save&&<button type="button" onClick={()=>{dialog.current?.close();save()}}>{t('Simpan draf','Save draft','வரைவைச் சேமி')}</button>}
    {keep&&internal&&<button type="button" onClick={()=>go(false)}>{t('Simpan dalam tab dan teruskan','Keep in tab and continue','தாவலில் வைத்து தொடரவும்')}</button>}
    <button type="button" onClick={()=>go(true)}>{t('Buang perubahan','Discard changes','மாற்றங்களை நீக்கு')}</button>
  </dialog>
}
