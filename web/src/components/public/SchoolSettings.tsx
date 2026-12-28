'use client'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { visibleAttachments } from '@/domain/family-media'
import { schoolDefaults, activeOn, approvedLink, networks, visibleEdition, type SchoolSettings } from '@/domain/school-settings'
import { words, type Lang } from '@/domain/family'

type View = {settings: SchoolSettings; publishedAt?:string; frame:boolean; editing:boolean}
const Context = createContext<View>({settings:schoolDefaults,frame:false,editing:false})
export const useSchoolSettings=()=>useContext(Context)
export function SchoolSettingsProvider({children,initial,frame=false,review=false,publishedAt,today}:{
  children:ReactNode; initial?:SchoolSettings; frame?:boolean; review?:boolean; publishedAt?:string; today:string
}) {
  const [draft, setDraft]=useState<{settings:SchoolSettings;editing:boolean}>()
  useEffect(()=>{
    if (!frame) return
    function receive(event:MessageEvent) {
      if(event.origin!==location.origin || event.source!==parent || event.data?.type!=='family:update')return
      const { board, preview } = event.data
      if (!board || !Array.isArray(board.stories) || !Array.isArray(board.slides)) return
      const settings: SchoolSettings = (preview ? visibleEdition(board, event.data.day || today, visibleAttachments) : board).settings ?? schoolDefaults
      const social = { ...schoolDefaults.social }
      for (const network of networks) {
        const href = settings.social[network]
        if (approvedLink(network, href)) social[network] = href
      }
      const map = approvedLink('Map', settings.map) ? settings.map : ''
      setDraft({settings:{ ...settings, map, social },editing:!preview})
    }
    window.addEventListener('message',receive)
    parent.postMessage({type:'family:ready'},location.origin)
    return ()=>window.removeEventListener('message',receive)
  },[frame,today])
  const settings=draft?.settings ?? initial ?? schoolDefaults
  const editing=draft?.editing ?? frame
  const invalid=!!(settings.from && settings.through && settings.from>settings.through)
  // A dated preview has already been filtered for its selected Malaysia day.
  const visible=!invalid && (!!draft || editing || activeOn({starts:settings.from,expires:settings.through},today))
  return <Context.Provider value={{frame:frame||review,publishedAt,editing,settings:visible?settings:{...settings,message:schoolDefaults.message}}}>
    {children}
  </Context.Provider>
}

export function SchoolBulletin({locale}:{locale:Lang}) {
  const {settings}=useSchoolSettings()
  const value=words(settings.message,locale)
  if(!value)return null
  return <p className="school-bulletin" data-shared="bulletin" lang={settings.message[locale]?locale:settings.message.ms?'ms':settings.message.en?'en':'ta'}>{value}</p>
}
