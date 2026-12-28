import type { Board, Lang } from '@/domain/family'
import { bannerEligibility, schoolDay, schoolDefaults } from '@/domain/school-settings'
import { rotationItems, type ArchivePaths } from '@/domain/home-rotation'
import { pickFor } from './Appearance'
import { useEffect, useState } from 'react'
import './motion-test.css'
import { Icon, Thumbnail } from './StudioControls'

export type MotionArea='banner'|'gallery'|'news'
export function motionHint(ui:Lang, reason:'short'|'quiet', area:MotionArea) {
  const t=pickFor(ui)
  if(reason==='quiet')return t('Gerakan dimatikan dalam tetapan atau pada peranti.','Motion is off in settings or on this device.','அமைப்புகளில் அல்லது சாதனத்தில் இயக்கம் நிறுத்தப்பட்டுள்ளது.')
  return area==='banner'
    ? t('Semak tarikh. Dua sepanduk perlu aktif.','Check display dates. Two banners must be active.','தேதிகளைப் பாருங்கள். இரு பதாகைகள் தேவை.')
    : t('Sekurang-kurangnya dua kad perlu dipaparkan. Semak pilihan, tarikh dan had kad.',
      'Rotation needs two visible cards. Check the selection, dates and card limit.',
      'சுழற்சிக்கு இரண்டு அட்டைகள் தெரிய வேண்டும். தேர்வு, தேதிகள் மற்றும் வரம்பைச் சரிபார்க்கவும்.')
}

export function MotionTest({area,board,ui,play,railPaths,held,addBanner,outline}:{
  railPaths?:ArchivePaths;area:MotionArea;board:Board;ui:Lang;play:(area:MotionArea)=>void
  held?:ReadonlySet<string>;addBanner?:React.ReactNode;outline?:boolean
}) {
  const t=pickFor(ui)
  const settings=board.settings??schoolDefaults
  const timer=area==='banner'?board:settings.rails[area]
  const day=schoolDay(new Date())
  const statuses=board.slides.map(s=>bannerEligibility(s,day,held))
  const candidates=board.slides.filter((_,i)=>statuses[i]==='active')
  const eligible=area==='banner'?candidates.length:railPaths?rotationItems(board,area,day,railPaths).length:undefined
  const [sample,showSample]=useState(0)
  const [reduced,setReduced]=useState(false)
  useEffect(()=>{
    const query=window.matchMedia('(prefers-reduced-motion: reduce)')
    const update=()=>setReduced(query.matches)
    update()
    query.addEventListener('change',update)
    return ()=>query.removeEventListener('change',update)
  },[])
  const rail=area==='banner'?undefined:settings.rails[area]
  const short=eligible!==undefined ? eligible<2 : !!rail && (rail.limit<2 || ((rail.curated || rail.members.length>0) && new Set(rail.members).size<2))
  const disabled=timer.motion==='none'||settings.quiet
  const quiet=disabled||reduced
  const mode=timer.motion==='fade'?t('Pudar','Fade','மறைதல்'):timer.motion==='slide'?t('Luncur','Slide','நகர்வு'):t('Manual','Manual','கைமுறை')
  return <div className="fs-motion-test">
    <div className="fs-motion-summary" role="status">
      <strong data-eligible={eligible}>{area==='banner'
        ? t('Sepanduk layak hari ini','Eligible banners today','இன்று தகுதியுள்ள பதாகைகள்')
        : t('Kad layak hari ini','Eligible cards today','இன்று தகுதியுள்ள அட்டைகள்')} · {eligible??'—'}{area==='banner'?' / '+board.slides.length:''}</strong>
      <span>{short?t('Belum cukup untuk putaran','Too few to rotate','சுழற்சிக்குப் போதவில்லை')
        :timer.motion==='none'?t('Manual sahaja','Manual only','கைமுறை மட்டும்')
        :settings.quiet?t('Gerakan laman dimatikan','School motion disabled','தள இயக்கம் முடக்கப்பட்டது')
        :reduced?t('Gerakan dikurangkan pada peranti ini','Reduced motion on this device','சாதனத்தில் இயக்கம் குறைக்கப்பட்டுள்ளது')
        :t('Putaran automatik','Automatic rotation','தானியங்கிச் சுழற்சி')}</span>
    </div>
    <span className="fs-timing">{mode} · {timer.motion==='none'?t('Tiada pemasa','No timer','நேரக்கணிப்பு இல்லை'):t('Sela','Interval','இடைவெளி')+' '+timer.seconds+'s'}</span>
    <small>{short
      ? area==='banner'?t('Putaran memerlukan dua sepanduk yang diluluskan dan aktif pada hari yang sama. Satu sepanduk kekal statik.',
        'Rotation needs two approved banners active on the same day. A single banner stays still.',
        'ஒரே நாளில் அனுமதிக்கப்பட்ட இரண்டு பதாகைகள் செயலில் இருந்தால் மட்டுமே சுழற்சி நடக்கும். ஒரே பதாகை அசையாது.')
        :motionHint(ui,'short',area)
      :timer.motion==='none'?t('Pilih Luncur atau Pudar untuk putaran automatik.','Choose Slide or Fade for automatic rotation.','தானியங்கிச் சுழற்சிக்கு நகர்வு அல்லது மறைதலைத் தேர்ந்தெடுக்கவும்.')
      :settings.quiet?t('Semak tetapan gerakan laman dalam Tema dan pelawat.','Check the site motion setting in Theme and visitors.','தோற்றமும் பார்வையாளர்களும் பகுதியில் இயக்க அமைப்பைச் சரிபார்க்கவும்.')
      :reduced?t('Pratonton menghormati tetapan peranti ini.','Preview respects this device’s motion preference.','முன்னோட்டம் இந்தச் சாதனத்தின் விருப்பத்தைப் பின்பற்றுகிறது.')
      :t('Putaran dijeda semasa menyunting. Cuba dalam pratonton.','Rotation pauses while editing. Try it in preview.','திருத்தும்போது இயக்கம் நிற்கும். முன்னோட்டத்தில் பார்க்கவும்.')}</small>
    {area==='banner'&&eligible===0&&!statuses.includes('pending')&&<small>{t('Sepanduk asal sekolah dipaparkan sementara.','The original school banner is shown until a banner is active.','பதாகை செயலில் வரும் வரை பள்ளியின் அசல் பதாகை தெரியும்.')}</small>}
    {area==='banner'&&short&&<small>{board.slides.length>=12
      ? t('Had 12 sepanduk. Ganti imej atau semak tarikh dalam Paparan dan jadual.',
          'All 12 slots are in use. Replace an image or check dates under Framing and schedule.',
          '12 பதாகைகளும் உள்ளன. படத்தை மாற்றவும் அல்லது தோற்றமும் காலவரையும் பகுதியில் தேதிகளைச் சரிபார்க்கவும்.')
      : t('Pilih Tambah sepanduk atau Pustaka. Masukkan penerangan Bahasa Melayu dan semak tarikh dalam Paparan dan jadual.',
          'Choose Add banner or Library. Add a Malay description and check dates under Framing and schedule.',
          'பதாகை சேர் அல்லது நூலகம் என்பதைத் தேர்ந்தெடுக்கவும். மலாய் விளக்கத்தைச் சேர்த்து தோற்றமும் காலவரையும் பகுதியில் தேதிகளைச் சரிபார்க்கவும்.')}</small>}
    {area==='banner' && (short || outline) && board.slides.length<12 && addBanner}
    <details className="fs-motion-why">
      <summary>{t('Mengapa ia berhenti?','Why might it pause?','ஏன் இயக்கம் நிற்கிறது?')}</summary>
      <small>{t('Kiraan untuk draf hari ini mengikut waktu Malaysia. Penuding, fokus papan kekunci, tab tersembunyi atau bahagian di luar skrin boleh menjeda putaran. Semak juga butang Main dan tetapan kebolehcapaian pelawat.',
        'Counts use today’s draft in Malaysian time. Hover, keyboard focus, an open dialog, a hidden tab or scrolling out of view can pause rotation. Check Play and the visitor’s motion and slideshow settings.',
        'மலேசிய நேரப்படி இன்றைய வரைவு கணக்கிடப்படுகிறது. சுட்டி, விசைப்பலகைக் கவனம், திறந்த உரையாடல் அல்லது திரையில் தெரியாத பகுதியால் இயக்கம் நிற்கலாம். இயக்கு பொத்தானையும் அணுகல் அமைப்புகளையும் சரிபார்க்கவும்.')}</small>
    </details>
    {area==='banner'&&board.slides.some((s,i)=>s.starts||s.expires||statuses[i]!=='active')&&<details open={short}>
      <summary>{t('Tarikh paparan','Display dates','காட்சித் தேதிகள்')} · {day}</summary>
      {board.slides.map((s,i)=><div key={s.id}>
        {i+1} · {s.starts||'…'} — {s.expires||'…'} · {{
          missing:t('Tiada imej','Missing image','படம் இல்லை'),
          pending:t('Izin belum disahkan','Permission pending','அனுமதி நிலுவையில் உள்ளது'),
          active:t('Aktif','Active','செயலில்'),
          scheduled:t('Dijadualkan','Scheduled','திட்டமிடப்பட்டது'),
          ended:t('Tamat','Ended','முடிந்தது'),
        }[statuses[i]]}
      </div>)}
    </details>}
    {area==='banner'&&short&&<>
      <small>{t('Contoh tidak menambah sepanduk. Pelawat boleh menjeda atau mengurangkan gerakan.',
        'The sample does not add a banner. Visitors can pause or reduce motion.',
        'மாதிரி ஒரு பதாகையைச் சேர்க்காது. பார்வையாளர்கள் இயக்கத்தை நிறுத்தலாம் அல்லது குறைக்கலாம்.')}</small>
      {quiet&&<small>{motionHint(ui,'quiet',area)}</small>}
      <button type="button" className="fs-action" onClick={()=>showSample(n=>n+1)}>
        <Icon name="preview"/>{sample?t('Ulang contoh','Replay sample','மீண்டும் காண்க'):t('Cuba contoh','Try a sample','மாதிரியை முயற்சி செய்')}
      </button>
      {sample>0&&<>
        <div key={sample+'-'+mode} className="fs-sample" data-effect={quiet?'none':timer.motion}>
          <Thumbnail src={candidates[0]?.src||'original'}/>
          <strong>{t('Contoh sepanduk','Sample banner','மாதிரிப் பதாகை')} 2</strong>
        </div>
        <small role="status">{t('Contoh sahaja. Tidak disimpan atau diterbitkan.','Sample only. Never saved or published.','மாதிரி மட்டும். சேமிக்கவோ வெளியிடவோ முடியாது.')}</small>
        <button type="button" className="fs-action" onClick={()=>showSample(0)}>{t('Tutup contoh','Close sample','மாதிரியை மூடு')}</button>
      </>}
    </>}
    {!short&&<button type="button" className="fs-action" onClick={()=>play(area)}><Icon name="preview"/>{quiet
      ? t('Pratonton tanpa gerakan','Preview without motion','இயக்கமற்ற முன்னோட்டம்')
      : t('Uji peralihan','Test transition','மாற்றத்தைச் சோதி')}</button>}
  </div>
}
