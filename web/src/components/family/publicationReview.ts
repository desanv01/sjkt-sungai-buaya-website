import { isSchoolPath } from '../../cms/fields'
import { portalFiles, words, type Board, type Lang, type PendingPhoto, type Slide, type Story } from '../../domain/family'
import { pendingSources } from '../../domain/family-archive'
import { videoDestination } from '../../domain/family-media'
import { isCalendarDay } from '../../domain/publication'
import { activeScheme, colourIssue } from '../../domain/appearance'
import { approvedLink, checkSchool, networks, schoolDefaults } from '../../domain/school-settings'
import { safeDestination } from '../../domain/section-style'
import { languages, translator } from './labels'
import type { Selection } from './Inspector'

type SettingsTool = 'homeDetails' | 'theme' | 'contact' | 'identity' | 'bulletin' | 'gallery' | 'news'
export type ReviewIssue = { field:string; message:string; lang?:Lang; image?:string }
export type ReviewGroup = {
  selection?:Selection; tool?:SettingsTool; name:string; image?:string; issues:ReviewIssue[]
}

export const localize = (ui:Lang) => (ms:string,en:string,ta:string) => ({ms,en,ta})[ui]

export function photoCount(count:number, ui:Lang) {
  return count + ' ' + localize(ui)('foto', count===1?'photo':'photos', count===1?'படம்':'படங்கள்')
}

export function draftName(item:Story|Slide, index:number, lang:Lang, ui:Lang) {
  const l=localize(ui)
  const post='title' in item
  const title=words(post ? item.title : item.alt,lang)
  const name=post ? l('Siaran tanpa tajuk','Untitled post','தலைப்பில்லாத பதிவு')
    : l('Sepanduk tanpa penerangan','Banner without a description','விளக்கமில்லாத பதாகை')
  return title || name+' '+(index+1)
}

// Compare by placement ID, so inserting an untitled post at the top is one
// addition rather than a cascade of apparent edits to every existing post.
export function changedPlacements(before:Board, after:Board, lang:Lang, ui:Lang) {
  const l=localize(ui)
  const changes:{key:string; label:string; before:string; after:string}[]=[]
  for (const area of ['slides','stories'] as const) {
    const previous=before[area], current=after[area]
    const oldIds=new Set(previous.map(item=>item.id))
    const currentIds=new Set(current.map(item=>item.id))
    const oldOrder=previous.filter(item=>currentIds.has(item.id)).map(item=>item.id)
    const newOrder=current.filter(item=>oldIds.has(item.id)).map(item=>item.id)
    const summary=(item:Story|Slide,index:number)=>draftName(item,index,lang,ui)+
      ('photos' in item ? ' · '+photoCount(item.photos.length,ui) : '')
    for (const id of new Set([...currentIds,...oldIds])) {
      const oldIndex=previous.findIndex(item=>item.id===id), index=current.findIndex(item=>item.id===id)
      const old=previous[oldIndex], item=current[index]
      const moved=oldOrder.indexOf(id)!==newOrder.indexOf(id)
      const fields=old && item ? Object.keys({...old,...item}).filter(field=>
        JSON.stringify(Reflect.get(old,field))!==JSON.stringify(Reflect.get(item,field))) : []
      if (item && old && !moved && !fields.length) continue
      const action=!old ? l('Ditambah','Added','சேர்க்கப்பட்டது') : !item ? l('Dikeluarkan','Removed','நீக்கப்பட்டது')
        : fields.length ? l('Dikemas kini','Updated','புதுப்பிக்கப்பட்டது') : l('Dialih','Moved','நகர்த்தப்பட்டது')
      const label=translator(ui)(area==='slides'?'banner':'story')+' · '+action
      const order=(index:number)=>moved?' · '+(index+1):''
      changes.push({key:id,label,before:old ? summary(old,oldIndex)+order(oldIndex) : '—',after:item ? summary(item,index)+order(index) : '—'})
    }
  }
  return changes
}

function validLink(href:string, board:Board) {
  const url=href.trim()
  if (!url) return true
  if (!safeDestination(url) || Array.from(url).some(c=>c.charCodeAt(0)<32)) return false
  if (!url.startsWith('/')) return true
  // The server additionally checks whether this page is still published.
  const path=url.split(/[?#]/u,1)[0].replace(/\/$/u,'') || '/'
  return isSchoolPath(path) && !/^\/(?:staff|admin|api|school-media)(?:\/|$)/u.test(path) &&
    (!path.startsWith('/khabar/') || board.stories.some(post=>'/khabar/'+post.id===path))
}

export function publicationReview(board:Board, ui:Lang, lang:Lang, prior:PendingPhoto[] = []) {
  const l=localize(ui), t=translator(ui)
  const groups:ReviewGroup[]=[]
  const held=pendingSources(board,prior.map(item=>item.src))
  const end=l('Tarikh akhir mesti pada atau selepas tarikh mula.','Set the end date on or after the start date.','முடிவுத் தேதி தொடக்கத் தேதிக்கு முன்னதாக இருக்கக்கூடாது.')
  const date=l('Masukkan tarikh yang sah.','Enter a valid date.','சரியான தேதியை உள்ளிடவும்.')
  const title=l('Masukkan tajuk.','Add a title.','தலைப்பை உள்ளிடவும்.')
  const description=l('Masukkan penerangan imej.','Add an image description.','பட விளக்கத்தைச் சேர்க்கவும்.')
  const permission=l('Sahkan izin penggunaan foto atau ganti foto.','Confirm permission to use this photo or replace it.','படத்தைப் பயன்படுத்த அனுமதியை உறுதிப்படுத்தவும் அல்லது படத்தை மாற்றவும்.')
  function add(group:ReviewGroup,field:string,message:string,malay=false,image?:string) {
    if (!group.issues.length) groups.push(group)
    group.issues.push({field,message:malay ? languages.ms+' · '+message : message,lang:malay?'ms':undefined,image})
  }
  function schedule(group:ReviewGroup,item:{starts?:string;expires?:string},prefix='',label='') {
    const {starts,expires}=item
    if (starts && !isCalendarDay(starts)) add(group,prefix+'starts',label+t('date')+' · '+date)
    if (expires && !isCalendarDay(expires)) add(group,prefix+'expires',label+t('until')+' · '+date)
    else if (starts && expires && expires<starts) add(group,prefix+'expires',label+end)
  }

  board.slides.forEach((slide,index)=>{
    const group:ReviewGroup={selection:{kind:'slide',id:slide.id},image:slide.src,name:draftName(slide,index,lang,ui),issues:[]}
    if (!slide.src) add(group,'src',l('Pilih imej sepanduk.','Choose a banner image.','பதாகைப் படத்தைத் தேர்ந்தெடுக்கவும்.'))
    if (!slide.alt.ms.trim()) add(group,'alt',description,true)
    if (!validLink(slide.href,board)) add(group,'href',t('invalidLink'))
    schedule(group,slide)
  })

  const pdf='PDF · ', video=l('Video','Video','காணொளி')+' · '
  board.stories.forEach((story,index)=>{
    const group:ReviewGroup={selection:{kind:'story',id:story.id},image:story.photos[0]?.src||story.document?.poster||story.video?.poster,
      name:draftName(story,index,lang,ui),issues:[]}
    if (!story.title.ms.trim()) add(group,'title',title,true)
    if (!story.body.ms.trim()) add(group,'body',l('Masukkan teks siaran.','Add the post body.','பதிவின் உரையை உள்ளிடவும்.'),true)
    if (!isCalendarDay(story.date)) add(group,'date',t('date')+' · '+date)
    if (story.until && !isCalendarDay(story.until)) add(group,'until',t('until')+' · '+date)
    else if (story.until && story.until<story.date) add(group,'until',t('until')+' · '+l('Pilih tarikh pada atau selepas tarikh siaran.','Choose the post date or a later date.','பதிவுத் தேதியை அல்லது அதற்குப் பிந்தைய தேதியைத் தேர்ந்தெடுக்கவும்.'))
    schedule(group,story)
    if (story.category==='gallery' && !story.photos.length) add(group,'photos',l('Tambah sekurang-kurangnya satu foto galeri.','Add at least one gallery photo.','படத்தொகுப்பில் ஒரு படமாவது சேர்க்கவும்.'))
    story.photos.forEach((photo,i)=>{
      const label=l('Foto','Photo','படம்')+' '+(i+1)+' · '
      if (photo.consent==='pending') add(group,'consent-'+photo.id,label+permission,false,photo.src)
      if (!photo.decorative && !photo.alt.ms.trim()) add(group,'alt-'+photo.id,label+
        l('Masukkan penerangan atau tandakan sebagai hiasan.','Add a description or mark as decorative.','விளக்கம் சேர்க்கவும் அல்லது அலங்காரம் எனக் குறிக்கவும்.'),true,photo.src)
    })
    if (story.document) {
      if (!story.pdf) add(group,'pdf',l('Pilih fail PDF.','Choose a PDF file.','PDF கோப்பைத் தேர்ந்தெடுக்கவும்.'))
      else {
        if (!story.document.title.ms.trim()) add(group,'document-title',pdf+title,true)
        schedule(group,story.document,'document-',pdf)
      }
    }
    const v=story.video
    if (v) {
      if (!videoDestination(v.href)) add(group,'video-href',video+l('Masukkan pautan terus YouTube atau Vimeo untuk diluluskan.','Enter a direct YouTube or Vimeo link for approval.','அங்கீகரிக்க நேரடி YouTube அல்லது Vimeo இணைப்பை உள்ளிடவும்.'))
      else if (!v.approved) add(group,'video-approved',video+l('Sahkan kelulusan sekolah.','Confirm school approval of the link.','இணைப்புக்கான பள்ளியின் அனுமதியை உறுதிப்படுத்தவும்.'))
      if (!v.title.ms.trim()) add(group,'video-title',video+title,true)
      schedule(group,v,'video-',video)
      if (!v.poster) add(group,'video-poster',video+l('Pilih imej muka.','Choose a poster image.','முகப்புப் படத்தைத் தேர்ந்தெடுக்கவும்.'))
      if (!v.captions.ms.trim()) add(group,'video-captions',video+l('Masukkan sari kata.','Add captions.','வசனங்களைச் சேர்க்கவும்.'),true)
      if (!v.transcript.ms.trim()) add(group,'video-transcript',video+l('Masukkan transkrip.','Add a transcript.','உரைவடிவத்தைச் சேர்க்கவும்.'),true)
    }
  })

  const s=board.settings
  if (s) {
    const weak=colourIssue(activeScheme(s))
    if(weak)add({tool:'theme',name:'',issues:[]},'scheme-'+weak,l('Betulkan kontras warna.','Fix colour contrast.','நிற வேறுபாட்டைச் சரிசெய்யவும்.'))
    const contact:ReviewGroup={tool:'contact',name:'',issues:[]}
    if (checkSchool({...schoolDefaults,email:s.email})) add(contact,'email',l('Semak e-mel sekolah.','Check the school email address.','பள்ளி மின்னஞ்சலைச் சரிபார்க்கவும்.'))
    if (checkSchool({...schoolDefaults,phone:s.phone})) add(contact,'phone',l('Masukkan 7–15 digit untuk telefon atau kosongkan medan.','Enter a phone number with 7–15 digits or leave it blank.','7–15 இலக்க எண்ணை உள்ளிடவும் அல்லது காலியாக விடவும்.'))
    if (!approvedLink('Map',s.map)) add(contact,'map',l('Gunakan pautan HTTPS Google Maps atau OpenStreetMap.','Use a Google Maps or OpenStreetMap HTTPS link.','Google Maps அல்லது OpenStreetMap HTTPS இணைப்பைப் பயன்படுத்தவும்.'))
    for (const network of networks) if (!approvedLink(network,s.social[network])) add(contact,network,network+' · '+l('Gunakan pautan HTTPS rasmi.','Use an official HTTPS link.','அதிகாரப்பூர்வ HTTPS இணைப்பைப் பயன்படுத்தவும்.'))
    if (s.from && s.through && s.from>s.through) add({tool:'bulletin',name:'',issues:[]},'through',end)
    for (const key of ['featured1','featured2','featured3'] as const) {
      const photo=s.portal?.[key]
      if (photo?.src && !photo.alt.ms.trim()) add({tool:'homeDetails',name:l('Foto aktiviti','Featured photo','சிறப்புப் படம்')+' '+key.slice(-1),image:photo.src,issues:[]},key+'-ms',description,true)
    }
    if (s.crest && !s.crestAlt.ms.trim()) add({tool:'identity',name:'',image:s.crest,issues:[]},'crestAlt',description,true)
    for (const tool of ['gallery','news'] as const) {
      const rail=s.rails[tool], group:ReviewGroup={tool,name:'',issues:[]}
      if (!rail.heading.ms.trim()) add(group,'heading',title,true)
      if (!/^\/(?!\/)[^\s\\]*$/u.test(rail.href) || !validLink(rail.href,board))
        add(group,'href',l('Pilih pautan halaman sekolah untuk semua siaran.','Choose a school page for the view all link.','அனைத்துப் பதிவுகளுக்கும் பள்ளிப் பக்க இணைப்பைத் தேர்ந்தெடுக்கவும்.'))
      rail.members.forEach((href,i)=>{
        if (!validLink(href,board)) add(group,'member-'+i,l('Keluarkan pautan yang tiada','Remove unavailable link','கிடைக்காத இணைப்பை நீக்கவும்')+' · '+href)
      })
    }
  }

  // Shared artwork can still be on hold after its post was removed. The
  // outline exposes a permission review button for each remaining source.
  for (const src of held) {
    if (board.stories.some(story=>story.photos.some(photo=>photo.src===src && photo.consent==='pending'))) continue
    if (s?.crest===src || portalFiles(board).includes(src) || board.slides.some(b=>b.src===src || b.mobile===src) ||
        board.stories.some(p=>p.document?.poster===src || p.video?.poster===src)) {
      add({name:prior.find(photo=>photo.src===src)?.name||t('photos'),image:src,issues:[]},'permission-'+src,permission)
    }
  }
  return groups
}
