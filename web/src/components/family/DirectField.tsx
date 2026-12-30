import { useLayoutEffect, type RefObject } from 'react'
import type { Lang } from '@/domain/family'
import { pickFor } from './Appearance'
import type { Destination, DirectField } from './directSelection'
import { languages } from './labels'

function reveal(control:HTMLElement) {
  const scroll=control.closest('.family-studio[data-keyboard] .fs-panel')??control.closest('.fs-scroll')
  if (!scroll) return
  const margin=window.innerWidth<960?46:Math.min(110,scroll.clientHeight/3)
  scroll.scrollTop+=control.getBoundingClientRect().top-scroll.getBoundingClientRect().top-margin
}

export function useDirectFocus(root:RefObject<HTMLElement|null>,target:DirectField|undefined,destination:Destination|undefined,enabled:boolean) {
  const key=destination && ('control' in destination ? destination.control : 'guidance')
  useLayoutEffect(()=>{
    if (!enabled || !target || !key) return
    const name=CSS.escape(key)
    const field=root.current?.querySelector<HTMLElement>('.fs-scroll :is([data-review-field="'+name+'"],[data-direct-field="'+name+'"])')
    if (!field) return
    for (let parent=field.parentElement;parent;parent=parent.parentElement) {
      if (parent instanceof HTMLDetailsElement) parent.open=true
    }
    field.dataset.directSelected='true'
    field.focus({preventScroll:true})
    if (field instanceof HTMLTextAreaElement || (field instanceof HTMLInputElement && field.selectionStart!==null)) {
      field.setSelectionRange(field.value.length,field.value.length)
    }
    reveal(field)
    // A phone keyboard can resize the panel after focus has moved.
    const adjust=()=>requestAnimationFrame(()=>{if (field===document.activeElement) reveal(field)})
    window.visualViewport?.addEventListener('resize',adjust)
    return ()=>{
      delete field.dataset.directSelected
      window.visualViewport?.removeEventListener('resize',adjust)
    }
  },[root,target,key,enabled])
}

export function Guidance({ui,target,reason,compare}:{ui:Lang;target:DirectField;reason:'fixed'|'restricted'|'missing';compare?:()=>void}) {
  const l=pickFor(ui)
  const text=reason==='restricted'
    ? l('Hanya pemilik boleh menukar tetapan ini. Hubungi pemilik sekolah.','Only the owner can change this setting. Contact the school owner.','உரிமையாளர் மட்டுமே இந்த அமைப்பை மாற்ற முடியும். பள்ளி உரிமையாளரை அணுகவும்.')
    : reason==='missing'
    ? l('Item ini tiada dalam draf anda atau anda tiada akses. Bandingkan dengan versi terbitan sebelum mengedit.','This item is missing from your draft or you do not have access. Compare the published and draft versions before editing.','இந்த உருப்படி வரைவில் இல்லை அல்லது உங்களுக்கு அணுகல் இல்லை. திருத்தும் முன் வெளியிட்ட பதிப்புடன் வரைவை ஒப்பிடவும்.')
    : target.field==='search'
    ? l('Hasil carian dijana daripada halaman terbitan. Pilih halaman dalam senarai untuk mengubah kandungannya.','Search results come from published pages. Select a page in the results to edit its content.','வெளியிட்ட பக்கங்களிலிருந்து தேடல் முடிவுகள் பெறப்படுகின்றன. திருத்த வேண்டிய பக்கத்தைத் தேர்ந்தெடுக்கவும்.')
    : target.field==='updated'
    ? l('Tarikh ini berubah secara automatik apabila kandungan diterbitkan.','This date updates automatically when content is published.','உள்ளடக்கம் வெளியிடப்பட்டதும் இந்தத் தேதி தானாக மாறும்.')
    : target.field==='privacy'
    ? l('Pautan privasi ditetapkan dalam templat pengaki. Minta penyelenggara laman mengubahnya.','The privacy link is part of the footer template. Ask the site maintainer to update it.','தனியுரிமை இணைப்பு அடிக்குறிப்பு வார்ப்புருவில் உள்ளது. தள நிர்வாகியை அணுகவும்.')
    : l('Label ini sebahagian daripada templat laman. Minta penyelenggara laman mengubahnya.','This label is part of the site template. Ask the site maintainer to update it.','இந்த உரை தளத்தின் வார்ப்புருவில் உள்ளது. மாற்றத் தள நிர்வாகியை அணுகவும்.')
  return <>
    <div className="fs-guidance" tabIndex={-1} data-direct-field="guidance" role="status">
      {target.label && <strong lang={target.lang}>{target.label}</strong>}
      <p>{text}</p>
    </div>
    {compare && <button className="fs-action" onClick={compare}>{l('Semak pengumuman dalam draf','Review draft announcements','வரைவு அறிவிப்புகளைச் சரிபார்')}</button>}
  </>
}

export function FieldScope({ui,target,scope}:{ui:Lang;target:DirectField;scope:'shared'|'home'|'post'|'banner'|'photo'}) {
  const l=pickFor(ui)
  const where=scope==='shared'?l('Semua halaman','All pages','எல்லாப் பக்கங்களும்')
    :scope==='post'?l('Siaran ini','This post','இந்தப் பதிவு')
    :scope==='banner'?l('Sepanduk ini','This banner','இந்தப் பதாகை')
    :scope==='photo'?l('Foto ini sahaja','This photo placement','இந்தப் படம் மட்டும்')
    :l('Laman utama','Homepage','முகப்பு')
  const hint=target.field==='body'?l('Petikan daripada teks siaran','Excerpt from the post body','பதிவிலிருந்து எடுக்கப்பட்ட பகுதி')
    :target.field==='counter'?l('Kiraan automatik','Automatic visit count','தானியங்கி வருகை எண்ணிக்கை')
    :['name','heading','message','title','caption','featuredBody','featuredTitle','greeting','seasonalBody','label','motto'].includes(target.field)?languages[target.lang]:undefined
  return <small role="status" className="fs-scope">{where}{hint && ' · '+hint}</small>
}
