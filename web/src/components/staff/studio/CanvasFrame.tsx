import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react'
import { useLabels } from './labels'
import { observePreview, type PreviewStatus } from './previewReadiness'

type Props = {
  frame: RefObject<HTMLIFrameElement | null>
  src: string
  width: number
  scale: number
  editing: boolean
  bind: (doc: Document | null) => boolean
  retry: () => void
  retryFocusRef: RefObject<boolean>
}

// Remount with each requested document so an old frame can never unlock a new one.
export function CanvasFrame({ frame, src, width, scale, editing, bind, retry, retryFocusRef }: Props) {
  const t = useLabels()
  const [status, setStatus] = useState<PreviewStatus>('loading')
  const blocked = editing && status !== 'ready'
  const notice = useRef<HTMLDivElement>(null)
  const focusFrame = useRef(false)
  const attach = useEffectEvent((doc: Document | null) => bind(doc))

  useEffect(() => {
    const element = frame.current
    if (!element) return
    if (retryFocusRef.current && document.activeElement === document.body) {
      notice.current?.focus({ preventScroll: true })
    }
    retryFocusRef.current = false
    return observePreview(element, doc => element === frame.current && attach(doc), state => {
      if (!editing || element !== frame.current) return
      // Let someone who has moved on to the inspector keep their typing focus.
      focusFrame.current = state === 'ready' && !!notice.current?.contains(document.activeElement)
      setStatus(state)
    })
  }, [frame, retryFocusRef, editing])

  useEffect(() => {
    if (status === 'ready' && focusFrame.current && document.activeElement === document.body) {
      frame.current?.focus({ preventScroll: true })
    }
  }, [frame, status])

  return <>
    <div className="st-paper" style={width ? {width:width*scale} : undefined}>
      <iframe ref={frame} title={t('Laman sekolah')} src={src} inert={blocked}
        style={width ? { width, maxWidth: 'none', height:100/scale+'%', transform:'scale('+scale+')' } : undefined} />
    </div>
    {blocked && <div ref={notice} className="st-frame-status" data-state={status} role="status" tabIndex={-1}>
      {status !== 'failed' && <progress aria-hidden="true" />}
      <span>{status === 'loading' ? t('Memuatkan halaman…') :
        status === 'slow' ? t('Halaman masih dimuatkan. Anda boleh menunggu atau mencuba lagi.') :
          t('Halaman tidak dapat dimuatkan.')}</span>
      {status !== 'loading' && <button type="button" className="st-primary" onClick={() => {
        retryFocusRef.current = true
        retry()
      }}>{t('Cuba lagi')}</button>}
    </div>}
  </>
}
