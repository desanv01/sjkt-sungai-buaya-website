'use client'

import { useEffect } from 'react'

export function Ready() {
  useEffect(() => {
    if (window.parent !== window) window.parent.postMessage('school-preview-ready', window.location.origin)
  }, [])
  return <span hidden data-preview-ready="" />
}
