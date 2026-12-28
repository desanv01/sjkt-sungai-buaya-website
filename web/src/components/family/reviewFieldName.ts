import type { Lang } from '@/domain/family'
import { toolName } from '../../domain/family-route'
import { translator, type Label } from './labels'

const shared:Record<string,Label> = {
  slides:'banner',stories:'story',photos:'photos',alt:'description',mobile:'mobile',href:'link',
  motion:'motion',seconds:'seconds',news:'news',title:'title',body:'body',date:'date',until:'until',category:'category',
}
const fields:Record<string,[string,string,string]> = {
  ms:['Bahasa Melayu','Malay','மலாய்'],en:['Bahasa Inggeris','English','ஆங்கிலம்'],ta:['Bahasa Tamil','Tamil','தமிழ்'],
  message:['Ucapan bermusim','Seasonal greeting','பண்டிகை வாழ்த்து'],
  from:['Tarikh mula ucapan','Greeting start date','வாழ்த்து தொடங்கும் தேதி'],
  through:['Tarikh akhir ucapan','Greeting end date','வாழ்த்து முடியும் தேதி'],
  quiet:['Kurangkan gerakan','Reduced motion','இயக்கத்தைக் குறை'],
  counter:['Bilangan pelawat','Visitor counter','பார்வையாளர் எண்ணிக்கை'],
  crest:['Lencana sekolah','School crest','பள்ளிச் சின்னம்'],
  crestAlt:['Penerangan lencana','Crest description','சின்னத்தின் விளக்கம்'],
  name:['Nama sekolah','School name','பள்ளிப் பெயர்'],address:['Alamat','Address','முகவரி'],
  phone:['Telefon','Phone','தொலைபேசி'],email:['E-mel','Email','மின்னஞ்சல்'],map:['Peta','Map','வரைபடம்'],
  heading:['Tajuk','Heading','தலைப்பு'],count:['Kad dipaparkan','Visible cards','தெரியும் அட்டைகள்'],
  limit:['Had siaran','Post limit','பதிவு வரம்பு'],members:['Pilihan siaran','Selected posts','தேர்ந்த பதிவுகள்'],
  curated:['Pilihan manual','Manual selection','கைமுறைத் தேர்வு'],
  theme:['Tema','Theme','தோற்றம்'],appearance:['Penampilan','Appearance','தோற்ற அமைப்புகள்'],
  schemes:['Tema disimpan','Saved theme','சேமித்த தோற்றம்'],bar:['Bar menu','Menu bar','பட்டிப் பட்டை'],
  ink:['Warna teks','Text colour','உரை நிறம்'],link:['Warna pautan','Link colour','இணைப்பு நிறம்'],
  accent:['Warna aksen','Accent colour','சிறப்பு நிறம்'],mist:['Latar','Background','பின்னணி'],
  size:['Saiz teks','Text size','உரை அளவு'],gap:['Jarak','Spacing','இடைவெளி'],radius:['Bucu','Corners','மூலைகள்'],
  starts:['Tarikh mula','Start date','தொடக்கத் தேதி'],expires:['Tarikh akhir','End date','முடிவுத் தேதி'],
  section:['Bahagian','Section','பகுதி'],audience:['Pembaca','Audience','பார்வையாளர்கள்'],
  byline:['Penulis','Author','ஆசிரியர்'],tags:['Tag','Tags','குறிச்சொற்கள்'],
  document:['Dokumen','Document','ஆவணம்'],video:['Video','Video','காணொளி'],poster:['Poster','Poster','சுவரொட்டி'],
  approved:['Kelulusan','Approval','ஒப்புதல்'],captions:['Sari kata','Subtitles','வசனங்கள்'],
  transcript:['Transkrip','Transcript','எழுத்துப்படி'],caption:['Kapsyen','Caption','படக்குறிப்பு'],
  id:['Rujukan','Reference','குறிப்பு'],src:['Imej','Image','படம்'],decorative:['Hiasan','Decorative','அலங்காரம்'],
  consent:['Izin foto','Photo permission','பட அனுமதி'],confirmationId:['Pengesahan','Confirmation','உறுதிப்படுத்தல்'],
  rotate:['Putaran','Rotation','சுழற்சி'],crop:['Potongan','Crop','செதுக்கல்'],
  phoneCrop:['Potongan telefon','Phone crop','கைப்பேசிச் செதுக்கல்'],
  desktopCrop:['Potongan komputer','Desktop crop','கணினிச் செதுக்கல்'],
}

// Paths stay stable for reconciliation. Only the review UI uses one-based positions.
export function reviewFieldName(path:string,ui:Lang) {
  const index=ui==='ms'?0:ui==='en'?1:2
  const t=translator(ui)
  const keys=path.split(' / ')
  const parts:string[]=[]
  if(keys[0]==='motion'||keys[0]==='seconds')parts.push(t('banner'))
  for (const key of keys) {
    if (/^\d+$/u.test(key)) {
      parts[parts.length-1]+=' '+(Number(key)+1)
      continue
    }
    if (['settings','rails','social'].includes(key)) continue
    if (key==='gallery') parts.push(toolName(ui,'gallery'))
    else if (key==='name' && keys.includes('schemes')) parts.push(['Nama tema','Theme name','தோற்றப் பெயர்'][index])
    else if (key==='pdf') parts.push('PDF')
    else if (/^(?:focus[XY]|phone[XY]|x|y)$/u.test(key)) {
      const device=key.startsWith('phone')?t('phone')+' ':''
      parts.push(device+['Titik fokus','Focal point','குவியப் புள்ளி'][index]+' '+key.slice(-1).toUpperCase())
    }
    else if (Object.hasOwn(shared,key)) parts.push(t(shared[key]))
    else if (Object.hasOwn(fields,key)) parts.push(fields[key][index])
    else parts.push(key.replace(/([a-z])([A-Z])/gu,'$1 $2').replace(/^./u,s=>s.toUpperCase()))
  }
  return parts.join(' · ') || toolName(ui,'settings')
}
