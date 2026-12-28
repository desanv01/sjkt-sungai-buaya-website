import { useEffect, useRef, useState } from 'react'
import type { Lang } from '@/domain/family'
import { staffFetch } from '@/lib/staff/session'
import { mediaText } from './MediaPicker'
import { translator } from './labels'

const endpoint = '/staff/family/video-proof'

export function VideoProof({ui}:{ui:Lang}) {
  const tr = mediaText(ui)
  const t = translator(ui)
  const current = useRef<AbortController | null>(null)
  const [state, set] = useState<'idle'|'busy'|'paused'|'done'|'failed'>('idle')
  const [progress, report] = useState(0)
  useEffect(() => () => current.current?.abort(), [])
  async function run() {
    const controller = new AbortController()
    const {signal} = controller
    current.current = controller
    set('busy')
    try {
      const source = await staffFetch(endpoint + '?mode=sample', {signal})
      const status = await staffFetch(endpoint + '?mode=status', {signal})
      if (!source.ok || !status.ok) throw new Error()
      const bytes = await source.arrayBuffer()
      const info = await status.json()
      let offset = info.offset === bytes.byteLength ? 0 : info.offset
      while (offset < bytes.byteLength) {
        const result = await staffFetch(endpoint + '?offset=' + offset, {
          signal, method:'POST', headers:{'Content-Type':'application/octet-stream'},
          body:bytes.slice(offset, offset + info.chunk),
        })
        if (!result.ok) throw new Error()
        offset = (await result.json()).offset
        report(Math.round(offset * 100 / bytes.byteLength))
      }
      set('done')
    } catch { set(signal.aborted ? 'paused' : 'failed') }
    finally { current.current = null }
  }
  return <details>
    <summary>{tr('Ujian video peribadi','Private video test','தனிப்பட்ட காணொளி சோதனை')}</summary>
    <div className="fm-group">
      <small>{tr('Corak ujian senyap sahaja. Pemilik sahaja, 24 jam. Tidak dilampirkan.',
        'Silent test pattern only. Owner access for 24 hours. Never attached to posts.',
        'ஒலியற்ற சோதனைக் காட்சி. உரிமையாளருக்கு மட்டும் 24 மணி நேரம். பதிவில் சேராது.')}</small>
      {state !== 'idle' && <progress aria-label="Video" value={progress} max={100}/>}
      {state === 'failed' && <small role="alert">{t('error')}</small>}
      {state === 'busy'
        ? <button className="fs-action" onClick={() => current.current?.abort()}>{tr('Jeda','Pause','இடைநிறுத்து')}</button>
        : <button className="fs-action" onClick={run}>{state === 'failed' ? t('retry') :
          state === 'paused' ? tr('Sambung','Resume','தொடர்') : tr('Uji muat naik','Test upload','பதிவேற்றத்தைச் சோதி')}</button>}
      {state === 'done' && <video controls muted aria-label={tr('Corak ujian','Silent test pattern','ஒலியற்ற சோதனைக் காட்சி')} src={endpoint}/>}
    </div>
  </details>
}
