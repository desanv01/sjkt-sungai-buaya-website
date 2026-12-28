'use client'

import { useEffect, useRef } from 'react'

export function Ready({ revision }: { revision?: number }) {
  const marker = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const element = marker.current
    if (!element) return
    // The marker precedes the page. Wait for both hydration and the rest of
    // the document, without blocking on images or an arbitrary settling delay.
    let observer: IntersectionObserver | undefined
    function hydrateImage(image: HTMLImageElement) {
      if (!image.dataset.frameSrc) return
      if (image.dataset.frameSet) image.srcset = image.dataset.frameSet
      image.src = image.dataset.frameSrc
      observer?.unobserve(image)
    }
    function signal() {
      if (!element?.isConnected) return
      // Chrome's native lazy-loading distance can fetch almost a whole album
      // while this frame is still inert. Watch this frame's own scrolling area
      // so even jumping directly to a selected photo works in a small preview.
      const images = document.querySelectorAll<HTMLImageElement>('img[data-frame-src]')
      if (images.length && typeof IntersectionObserver !== 'undefined') {
        observer = new IntersectionObserver(entries => {
          for (const entry of entries) if (entry.isIntersecting) hydrateImage(entry.target as HTMLImageElement)
        }, { root: document, rootMargin: '120px 0px' })
        for (const image of images) observer.observe(image)
      } else {
        for (const image of images) hydrateImage(image)
      }
      element.dataset.previewReady = ''
      if (window.parent !== window) window.parent.postMessage('school-preview-ready', window.location.origin)
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', signal, { once: true })
    else signal()
    return () => {
      document.removeEventListener('DOMContentLoaded', signal)
      observer?.disconnect()
      delete element.dataset.previewReady
    }
  }, [revision])
  return <span ref={marker} hidden data-preview-frame="" data-revision={revision} />
}
