import { createContext, useContext, useLayoutEffect, useState, type ReactNode, type RefObject } from 'react'
import { emptyLibrary, type LibraryState } from '@/domain/media-shelf'

type Session = {
  state: LibraryState
  update: (changes: Partial<LibraryState>) => void
  reset: () => void
}
const Library = createContext<Session | null>(null)

// Lives above the temporary Tools panel, inside the session-keyed staff tree.
// Keep only choices in memory. Each reopening rechecks available media.
export function LibrarySession({children}: {children: ReactNode}) {
  const [state, setState] = useState(emptyLibrary)
  const update = (changes: Partial<LibraryState>) => setState(value => ({...value, ...changes}))
  return <Library.Provider value={{state,update,reset:()=>setState(emptyLibrary())}}>
    {children}
  </Library.Provider>
}

export function useLibrary() {
  const session = useContext(Library)
  if (!session) throw Error('Missing media library session')
  return session
}

// Wait for the freshly authorized rows before restoring scroll. An empty list
// would clamp the previous position to zero. Never re-scroll while typing.
export function useLibraryScroll(ready:boolean, scroll?:LibraryState['scroll'], root?:RefObject<HTMLElement|null>) {
  useLayoutEffect(()=>{
    if (!ready || !scroll) return
    const panel=root?.current?.closest('fieldset')
    if (!panel) return
    panel.scrollTop=scroll.get('panel')??0
    const remember=()=>{scroll.set('panel',panel.scrollTop)}
    panel.addEventListener('scroll',remember)
    return ()=>panel.removeEventListener('scroll',remember)
  },[ready,scroll,root])
}
