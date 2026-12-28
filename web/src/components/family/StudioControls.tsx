import { useLayoutEffect, useRef, type ReactNode, type ButtonHTMLAttributes } from 'react'
import { originalSrc } from '@/domain/family'

const paths = {
  undo: 'M9 5 3 11l6 6M4 11h10a6 6 0 0 1 6 6v2',
  redo: 'm15 5 6 6-6 6m5-6H10a6 6 0 0 0-6 6v2',
  preview: 'M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  edit: 'm4 16-1 5 5-1L21 7l-4-4L4 16Zm10-10 4 4',
  save: 'M6 18a5 5 0 0 1-.7-9.95A7 7 0 0 1 18.7 10 4 4 0 0 1 19 18M8 15l3 3 5-6',
  desktop: 'M3 4h18v13H3ZM8 21h8m-4-4v4',
  half: 'M3 4h18v16H3ZM12 4v16M6 8h3m-3 4h3',
  tablet: 'M5 2.5h14v19H5ZM11 18h2',
  phone: 'M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1ZM11 18.5h2',
  tools: 'M3 4h18v16H3ZM15 4v16',
  close: 'M6 6l12 12M6 18 18 6',
  back: 'm10 5-7 7 7 7m-7-7h18',
  next: 'm9 5 7 7-7 7',
  add: 'M12 5v14M5 12h14',
  up: 'M12 4v16m-7-9 7-7 7 7',
  down: 'M12 4v16m-7-7 7 7 7-7',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  history: 'M3 4v6h6m-6 0a9 9 0 1 1 .5 6M12 7v5l3 2',
  upload: 'M12 3v13M6 9l6-6 6 6M4 15v5h16v-5',
  outline: 'M4 4h16v16H4ZM8 8h8M8 12h8M8 16h5',
  photo: 'M3 4h18v16H3ZM3 17l5-5 4 4 4-5 5 6M11 9a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  lock: 'M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM3 12h18M12 3q-8 9 0 18 8-9 0-18Z',
  file: 'M6 3h8l5 5v13H6ZM14 3v6h5M9 13h7M9 17h5',
  check: 'm4 12 5 5L20 6',
}

export function Icon({name}: {name: keyof typeof paths}) {
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>
}

export function Tool({icon, label, ...props}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: keyof typeof paths; label: string
}) {
  return <button type="button" className="fs-tool" title={label} aria-label={label} {...props}><Icon name={icon}/></button>
}

export function Modal({title, close, children, opener}: {
  title: string; close: () => void; children: ReactNode; opener?: HTMLElement
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = dialog.current!
    const trigger = opener ?? document.activeElement
    const studio = node.closest('.family-studio')
    node.showModal()
    return () => {
      // Close while still attached so the browser can return focus. After a
      // commit the trigger may have been replaced, disabled, or navigated away.
      node.close()
      queueMicrotask(() => {
        if (!studio?.isConnected || document.activeElement !== document.body) return
        if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
        if (document.activeElement === document.body) {
          const next = studio.querySelector<HTMLElement>('.fs-scroll [data-review-field="title"]:enabled, .fs-panel-header button:enabled')
          ;(next ?? studio.querySelector<HTMLElement>('.fs-preview'))?.focus()
        }
      })
    }
  }, [opener])
  return <dialog ref={dialog} aria-label={title} onCancel={event => { event.preventDefault(); close() }}>
    <h2>{title}</h2>{children}
  </dialog>
}

export function Thumbnail({src}: {src?: string}) {
  return src
    // Protected media needs a direct request with staff cookies.
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={src === 'original' ? originalSrc : src} loading="lazy" alt="" />
    : <Icon name="outline"/>
}
