import { useEffect, useRef } from 'react'
import { languages } from '@/components/family/labels'
import { localize } from '@/lib/public/content'
import type { Lang } from '@/domain/family'
import { text } from './LinkComparison'
import type { Link } from './link-review'
import type { LinkTarget, Selection } from './link-selection'

export function LinkSelection({target, selection, ui, customize, busy}: {
  target: LinkTarget | null
  selection: Selection
  ui: Lang
  customize: (copy: Link[], item: Link) => void
  busy: boolean
}) {
  const t = text(ui)
  const ref = useRef<HTMLDivElement>(null)
  const key = selection.kind === 'saved' ? selection.key : undefined
  const lang = target?.lang
  const field = target?.field
  useEffect(() => {
    const source = ref.current
    const form = source?.closest('form')
    if (!source || !form) return
    let control: HTMLElement | null = source.querySelector('input') ?? source
    if (key) {
      const row = document.getElementById(key)
      if (!row || !form.contains(row)) return
      for (let node: HTMLElement | null = row; node; node = node.parentElement) {
        if (node instanceof HTMLDetailsElement) node.open = true
      }
      control = row.querySelector<HTMLInputElement>(field === 'href'
        ? ':scope > fieldset > label > input[list]'
        : `:scope > fieldset > label > input[lang="${lang}"]`)
    }
    if (!control) return
    control.focus({preventScroll:true})
    if (control instanceof HTMLInputElement && !control.readOnly) {
      control.setSelectionRange(control.value.length,control.value.length)
    }
    const frame = requestAnimationFrame(() => control.scrollIntoView({block:'center',behavior:'instant'}))
    return () => cancelAnimationFrame(frame)
  }, [key, lang, field, target?.link, target?.surface, selection.kind])

  if (!target || selection.kind === 'missing') {
    return <div className="sl-warning sl-source" ref={ref} tabIndex={-1} role="alert" data-link-source="missing">
      {t('Pautan ini tiada atau tidak dapat dikenal pasti dalam draf semasa. Semak pratonton dan pilih semula pautan.',
        'This link is missing or cannot be identified in the current draft. Check the preview and select the link again.',
        'இந்த இணைப்பை தற்போதைய வரைவில் அடையாளம் காண முடியவில்லை. முன்னோட்டத்தைச் சரிபார்த்து மீண்டும் தேர்ந்தெடுக்கவும்.')}
    </div>
  }
  const {surface,link} = target
  const title = {
    navigation:t('Menu · Semua halaman','Menu · All pages','பட்டி · எல்லாப் பக்கங்களும்'),
    shortcuts:t('Perkhidmatan · Laman utama','Services · Homepage','சேவைகள் · முகப்புப் பக்கம்'),
    information:t('Maklumat · Laman utama','Information · Homepage','தகவல் · முகப்புப் பக்கம்'),
    footer:t('Pengaki · Semua halaman','Footer · All pages','அடிக்குறிப்பு · எல்லாப் பக்கங்களும்'),
  }[surface]
  if (selection.kind === 'saved') return <div ref={ref} className="sl-hidden" id="sl-selection" data-link-source="saved">{title}</div>
  const value = selection.item && localize(selection.item.label, target.lang)
  const path = selection.item?.href ?? (surface === 'footer' ? link : undefined)
  const showPath = !value || field === 'href'
  const copy = selection.kind === 'default' && selection.copy
  const item = selection.item
  return <div className="sl-source" ref={ref} tabIndex={-1} data-link-source={selection.kind}>
    <strong>{title}</strong>
    <label>{showPath ? t('Destinasi','Destination','இலக்கு') : languages[value.lang]}
      <input readOnly lang={showPath ? undefined : value.lang} value={(showPath ? path : value.text) ?? ''} aria-describedby="sl-source-note"/>
    </label>
    {!showPath && path && <bdi>{path}</bdi>}
    <small id="sl-source-note">{selection.kind === 'fixed' ? t(
      'Pautan ini ditetapkan dalam reka letak laman. Menukar menu tidak menukar label ini.',
      'This link is part of the school layout. Editing the menu does not change this label.',
      'இணைப்பு தள வடிவமைப்பின் பகுதி. பட்டியைத் திருத்தினாலும் இந்தப் பெயர் மாறாது.')
    : selection.parked ? t(
      'Pautan asal. Menyimpan salinan akan menggantikan senarai tersuai anda. Salinan lama boleh dipulihkan dalam tab ini sehingga dimuat semula.',
      'Default link. Saving a copy will replace your custom list. You can restore the earlier list in this tab until reload.',
      'இயல்பு இணைப்பு. நகலைச் சேமித்தால் தனிப்பயன் பட்டியல் மாறும். மீளேற்றும் வரை இந்தத் தாவலில் பழைய பட்டியலை மீட்டெடுக்கலாம்.')
    : !copy ? t(
      'Pautan asal ini tidak boleh disalin. Pautan tersuai hanya menerima laluan halaman sekolah.',
      'This default link cannot be copied. Custom links support school page paths only.',
      'இயல்பு இணைப்பை நகலெடுக்க முடியாது. பள்ளிப் பக்கப் பாதைகளை மட்டுமே சேர்க்கலாம்.')
    : surface === 'shortcuts' ? t(
      'Pautan asal. Salin perkhidmatan untuk mengedit dalam tab ini.',
      'Default service. Copy the services to edit in this tab.',
      'இயல்புச் சேவை. இத்தாவலில் திருத்த சேவைகளை நகலெடுக்கவும்.')
    : t('Menu asal. Salin menu untuk mengedit dalam tab ini.',
      'Default menu. Copy the menu to edit in this tab.',
      'இயல்புப் பட்டி. இந்தத் தாவலில் திருத்த பட்டியை நகலெடுக்கவும்.')}</small>
    {copy && item && <button type="button" disabled={busy} onClick={()=>customize(copy,item)}>
      {t('Salin dan edit pautan ini','Copy and edit this link','நகலெடுத்து இந்த இணைப்பைத் திருத்து')}
    </button>}
  </div>
}
