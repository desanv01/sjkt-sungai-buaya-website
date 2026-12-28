import { useLayoutEffect, useRef, type ReactNode } from 'react'

// The native top layer also makes nested browsing contexts inert.
export function Dialog({ label, children, cancel, compare = false }: {
  label: string; children: ReactNode; cancel: () => void; compare?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    const opener = document.activeElement
    dialog.showModal()
    dialog.querySelector<HTMLElement>('[data-safe]')?.focus()
    return () => {
      dialog.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [])
  return <dialog ref={ref} role={compare ? 'dialog' : 'alertdialog'} aria-modal="true"
    aria-label={label} className={'st-confirm' + (compare ? ' st-compare' : '')}
    onCancel={event => { event.preventDefault(); cancel() }}
    onKeyDown={event => {
      event.stopPropagation()
      if (event.key === 'Escape') { event.preventDefault(); cancel(); return }
      if (event.key !== 'Tab') return
      const items = [...event.currentTarget.querySelectorAll<HTMLElement>(
        'button:enabled, input:enabled, select:enabled, textarea:enabled, summary, a[href]'
      )].filter(item => item.getClientRects().length)
      const first = items[0], last = items.at(-1)
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }}>{children}</dialog>
}
