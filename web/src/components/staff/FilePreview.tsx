'use client'

import { useCallback } from 'react'

// The object URL only lives while its image is mounted. Retained drafts own
// the File itself, so remounting after a route change gets a fresh URL.
export function FilePreview({file}:{file:File}) {
  const show=useCallback((node:HTMLImageElement|null)=>{
    if (!node) return
    const url=URL.createObjectURL(file)
    node.src=url
    return ()=>URL.revokeObjectURL(url)
  },[file])
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) return null
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={show} alt="" width={100} height={75} style={{objectFit:'contain'}}/>
}
