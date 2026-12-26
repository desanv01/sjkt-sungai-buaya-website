'use client'

import { useEffect, useState } from 'react'

export function Ready({ revision }: { revision?: number }) {
  const [active,setActive] = useState(false)
  useEffect(() => {
    const timer = setTimeout(()=>setActive(true), 250)
    return ()=>clearTimeout(timer)
  }, [])
  useEffect(() => {
    if(!active)return
    if (window.parent !== window) window.parent.postMessage('school-preview-ready', window.location.origin)
  }, [active])
  return active ? <span hidden data-preview-ready="" data-revision={revision} /> : null
}
