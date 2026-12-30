import { useState } from 'react'
import { toolName, validTool, type DeskTool } from '@/domain/family-route'
import { words, categories, storyLabel, type DeskPage, type Board, type Lang, type Story } from '@/domain/family'
import { schoolDefaults, blank, schoolDay, activeOn, approvedLink, checkSchool, networks, type SchoolSettings, type Rail } from '@/domain/school-settings'
import { matchesArchive } from '@/domain/archive-search'
import { mediaReady } from '@/domain/family-media'
import { correction } from './editorActions'
import { useReviewField } from './ReviewFields'
import { pickFor } from './Appearance'
import { SchoolAppearance } from './SchoolAppearance'
import { HomeDetails } from './HomeDetails'
import type { Selection } from './Inspector'
import { languages } from './labels'
import { MotionTest, type MotionArea } from './MotionTest'
import { MediaShelf } from './MediaShelf'
import { useLibrary } from './LibrarySession'
import { MediaPicker } from './MediaPicker'
import { Icon, Thumbnail, Tool } from './StudioControls'
import './desk.css'

function isPhotoPost(s:Story){
  return s.category==='gallery'||s.photos.length>1
}

export function albumCount(pages:DeskPage[],board:Board){
  return pages.reduce((sum,p)=>sum+(p.albums?.length??0),0)+board.stories.filter(isPhotoPost).length
}

export type DeskProps={railPaths?:import('@/domain/home-rotation').ArchivePaths;published?:SchoolSettings;play:(area:MotionArea)=>void;board:Board; owner:boolean; mayCreate:boolean; lang:Lang; ui:Lang; pages:DeskPage[]
  openTool:(tool:DeskTool)=>void; go:(href:string)=>void; select:(next?:Selection)=>void; change:(next:Board,group?:string)=>void}

export function DeskMenu({ui,owner,openTool}:Pick<DeskProps,'ui'|'owner'|'openTool'>) {
  const tools=[['desk','outline'],['pages','file'],['library','photo'],['settings','tools']] as const
  return <div className="fs-jumps fs-shortcuts">{tools.filter(([key])=>key!=='settings'||owner).map(([key,icon])=>
    <button type="button" key={key} onClick={()=>openTool(key)}><Icon name={icon}/>{toolName(ui,key)}</button>)}</div>
}
const shared=['identity','contact','navigation','theme','bulletin','gallery','news','homeDetails'] as const
const reportPaths=['/aktiviti/bengkel-motivasi','/aktiviti/dekorat-makanan','/aktiviti/bengkel-safe','/aktiviti/lawatan-melaka']
const newsPaths=['/aktiviti/merdeka-dihargai','/aktiviti/karnival-pendidikan','/panitia','/aktiviti/gb-jaya']
export function Desk({tool,...props}:DeskProps & {tool:DeskTool}){
  const {board,owner,lang,ui,change,pages,go,openTool}=props
  const l=pickFor(ui)
  const settings=board.settings??schoolDefaults
  const problem=correction(settings)
  const review=useReviewField()
  function validation(field:string) {
    return problem?.tool===tool && problem.field===field
      ? {...review(field),'aria-invalid':true,'aria-describedby':'school-field-warning'} as const : review(field)
  }
  const [term,search]=useState('')
  function patch(update:Partial<SchoolSettings>,group?:string) {
    change({...board,settings:{...settings,...update}},group && 'school/'+lang+'/'+group)
  }
  function field(key:'name'|'crestAlt'|'message',title:string,max:number){
    const values={...validation(key),value:settings[key][lang],lang,maxLength:max,onChange:(e:{target:{value:string}})=>patch({[key]:{...settings[key],[lang]:e.target.value}},key)}
    return <label>{title} · {languages[lang]}{key==='message'? <textarea {...values}/>:<input {...values}/>}</label>
  }
  const sharedMenu=<label className="fs-setting-switch">{toolName(ui,'settings')}
    {ui==='ta' && <span aria-hidden="true">{toolName(ui,tool)}<Icon name="down"/></span>}
    <select value={tool} onChange={e=>{if(validTool(e.target.value)) openTool(e.target.value)}}>
      <option value="settings">{l('Semua tetapan','All settings','எல்லா அமைப்புகளும்')}</option>
      {shared.map(key=><option key={key} value={key}>{toolName(ui,key)}</option>)}
    </select>
  </label>
  const query=term.trim().normalize().toLowerCase()
  const matches=pages.filter(p=>[p.name,p.path,p.keywords,...(p.albums??[]).map(a=>a.title)].join(' ').normalize().toLowerCase().includes(query))
  const foundPosts=board.stories.filter(post=>[...Object.values(post.title),post.byline,post.tags,storyLabel(post,ui)].join(' ').normalize().toLowerCase().includes(query))
  if(tool==='library')return <Library {...props}/>
  if(tool==='albums')return <Albums {...props}/>
  if(tool==='settings' && owner)return <div className="fs-site-index">
    {shared.map((key,i)=><button className="fs-list-item" key={key} onClick={()=>openTool(key)}>
      <Icon name={(['globe','edit','outline','tools','file','photo','file','edit'] as const)[i]}/>
      <span><strong>{toolName(ui,key)}</strong></span><Icon name="next"/>
    </button>)}
  </div>
  if(tool==='desk'||tool==='notices')return <Posts {...props} notices={tool==='notices'}/>
  if(tool==='pages')return <>
    <button className="fs-action fs-blue" onClick={()=>go('/staff?pages=1&field=pages')}><Icon name="outline"/>{l('Urus pokok halaman','Manage page tree','பக்க வரிசையைத் திருத்து')}</button>
    <button className="fs-action" onClick={()=>go('/staff/records')}>{l('Kalendar, profil dan rekod','Calendar, profiles and records','நாள்காட்டி, சுயவிவரங்கள், பதிவுகள்')}</button>
    <label>{l('Cari halaman dan siaran','Find a page or post','பக்கங்கள், பதிவுகளைத் தேடு')}
      <input type="search" value={term} onChange={e=>search(e.target.value)}/></label>
    {!matches.length && !foundPosts.length && <p role="status" className="fs-muted">{l('Tiada padanan. Cuba nama lain.','No matching pages or posts. Try a different name.','பக்கங்களோ பதிவுகளோ கிடைக்கவில்லை.')}</p>}
    {!!foundPosts.length && <h3>{l('Siaran baharu','New posts','புதிய பதிவுகள்')} · {foundPosts.length}</h3>}
    {foundPosts.map(post=><button className="fs-list-item" key={post.id} onClick={()=>props.select({kind:'story',id:post.id})}>
      <Icon name="edit"/><span><strong>{words(post.title,lang)||'…'}</strong><small>{storyLabel(post,ui)} · {post.date}</small></span><Icon name="next"/>
    </button>)}
    {!!matches.length && <h3>{l('Halaman sekolah','School pages','பள்ளிப் பக்கங்கள்')} · {matches.length}</h3>}
    {matches.map(p=>
      <button className="fs-list-item" key={p.id} onClick={()=>go('/staff?id='+p.id+'&field=title')}>
        <Icon name="file"/><span><strong>{p.name}</strong><small>{p.path} · {p.status==='draft'?l('Draf','Draft','வரைவு'):l('Diterbitkan','Published','வெளியிடப்பட்டது')}</small></span><Icon name="next"/>
      </button>)}
  </>
  if(!owner && tool!=='theme')return <p>{l('Hanya pemilik boleh mengubah tetapan ini.','Only the owner can change these settings.','உரிமையாளரால் மட்டுமே இதை மாற்ற முடியும்.')}</p>
  const railKey=tool==='gallery'||tool==='news'?tool:null
  function configure(key:'gallery'|'news') {
    const rail=settings.rails[key]
    const set=(value:Partial<Rail>,group?:string)=>patch({rails:{...settings.rails,[key]:{...rail,...value}}},group && key+group)
    const pathSet=key==='gallery'?reportPaths:newsPaths
    const items=[...board.stories.filter(post=>key==='news' ? post.category==='news'&&!post.section : post.category==='gallery'||(post.category==='news'&&post.section)).map(post=>({href:'/khabar/'+post.id,name:words(post.title,lang)||'…'})),
      ...pages.filter(p=>pathSet.includes(p.path)||(key==='gallery'&&p.kind==='activity'&&!newsPaths.includes(p.path)&&p.status==='published')).map(p=>({href:p.path,name:p.name}))]
    const move=(i:number,by:number)=>{
      const next=[...rail.members]
      next.splice(i+by,0,...next.splice(i,1))
      set({members:next})
    }
    return <>
      <label>{l('Tajuk','Heading','தலைப்பு')} · {languages[lang]}<input {...validation('heading')} value={rail.heading[lang]} maxLength={100} lang={lang} onChange={e=>set({heading:{...rail.heading,[lang]:e.target.value}},'heading')}/></label>
      <label>{l('Pautan semua','View all link','அனைத்துப் பதிவுகளின் இணைப்பு')}<input {...validation('href')} value={rail.href} maxLength={180} onChange={e=>set({href:e.target.value},'href')}/></label>
      <div className="fs-fields"><label>{l('Peralihan','Transition','மாற்றம்')}<select value={rail.motion} onChange={e=>set({motion:e.target.value as Rail['motion']})}>
        <option value="slide">{l('Luncur','Slide','சறுக்கு')}</option><option value="fade">{l('Pudar','Fade','மங்கல்')}</option><option value="none">{l('Tiada','None','இல்லை')}</option></select></label>
        <label>{l('Saat','Seconds','வினாடி')}<select value={rail.seconds} onChange={e=>set({seconds:+e.target.value})}>{Array.from({length:28},(_,i)=><option key={i}>{i+3}</option>)}</select></label>
        <label>{l('Kad sebaris','Cards per row','வரிசைக்கு')}<select value={rail.count} onChange={e=>set({count:e.target.value==='1'?1:2})}><option>1</option><option>2</option></select></label>
        <label>{l('Had','Limit','வரம்பு')}<select value={rail.limit} onChange={e=>set({limit:+e.target.value})}>{Array.from({length:50},(_,i)=><option key={i}>{i+1}</option>)}</select></label>
      </div>
      <MotionTest railPaths={props.railPaths} area={key} play={props.play} board={board} ui={ui}/>
      <small>{l('Pilih untuk tetapkan susunan. Tanpa pilihan, senarai dikemas kini secara automatik.','Choose items to set a fixed order. Clear the list for automatic updates.','வரிசையை அமைக்கத் தேர்ந்தெடுக்கவும். தானியங்கிப் பட்டியலுக்கு அனைத்தையும் நீக்கவும்.')}</small>
      {rail.members.map((href,i)=><div className="fs-row fs-sequence" key={href}><span>{items.find(item=>item.href===href)?.name||href}</span>
        <Tool icon="up" label={l('Naik','Move up','மேலே')} disabled={!i} onClick={()=>move(i,-1)}/>
        <Tool icon="down" label={l('Turun','Move down','கீழே')} disabled={i===rail.members.length-1} onClick={()=>move(i,1)}/>
        <Tool {...review('member-'+i)} icon="close" label={l('Keluarkan','Remove','நீக்கு')} onClick={()=>set({members:rail.members.filter(p=>p!==href)})}/></div>)}
      {items.filter(item=>!rail.members.includes(item.href)).map(item=><button className="fs-action" disabled={rail.members.length>=50} key={item.href} onClick={()=>set({members:[...rail.members,item.href]})}><Icon name="add"/>{item.name}</button>)}
    </>
  }
  return <>
    {owner && sharedMenu}
    <small>{tool==='homeDetails'
      ? l('Label portal, moto dan gambar pengaki dikongsi di semua halaman.','The portal label, motto and footer picture appear on every page.','தளப் பெயர், குறிக்கோள் மற்றும் அடிக்குறிப்புப் படம் அனைத்துப் பக்கங்களிலும் தோன்றும்.')
      : railKey||tool==='bulletin'
      ? l('Laman utama · Berkuat kuasa selepas terbit','Homepage · Changes take effect after publication','முகப்பு · வெளியிட்ட பின் மாற்றங்கள் தெரியும்')
      : l('Semua halaman · Berkuat kuasa selepas terbit','All pages · Changes take effect after publication','எல்லாப் பக்கங்களும் · வெளியிட்ட பின் மாற்றங்கள் தெரியும்')}</small>
    {tool==='identity' && <>
      <span className="fs-thumb"><Thumbnail src={settings.crest||'/school-crest.png'}/></span>
      <MediaPicker reviewField="crest" text={l('Tukar lencana','Change crest','சின்னத்தை மாற்று')} apply={([{src}])=>patch({crest:src})}/>
      {settings.crest && <><button className="fs-action" onClick={()=>patch({crest:'',crestAlt:blank()})}>{l('Lencana asal','Restore original crest','முதல் சின்னம்')}</button>{field('crestAlt',l('Huraian lencana','Crest description','சின்ன விளக்கம்'),300)}</>}
      {field('name',l('Nama sekolah','School name','பள்ளிப் பெயர்'),160)}
      <small>{l('Kosongkan untuk menggunakan nama asal.','Leave blank to keep the original name.','அசல் பெயருக்கு காலியாக விடவும்.')}</small>
    </>}
    {tool==='contact' && <>
      <label>{l('Alamat','Address','முகவரி')}<textarea {...validation('address')} placeholder={process.env.NEXT_PUBLIC_SCHOOL_ADDRESS} maxLength={400} value={settings.address} onChange={e=>patch({address:e.target.value},'address')}/></label>
      <label>{l('Telefon','Phone number','தொலைபேசி')}<input type="tel" autoComplete="tel" {...validation('phone')} maxLength={24} value={settings.phone} onChange={e=>patch({phone:e.target.value},'phone')}/></label>
      <label>{l('E-mel','Email','மின்னஞ்சல்')}<input type="email" {...validation('email')} maxLength={180} value={settings.email} onChange={e=>patch({email:e.target.value},'email')}/></label>
      <label>{l('Pautan peta','Map link','வரைபட இணைப்பு')}<input type="url" maxLength={512} {...validation('map')} value={settings.map} onChange={e=>patch({map:e.target.value},'map')}/></label>
      <small>{l('Gunakan pautan rasmi HTTPS sahaja.','Use verified school HTTPS links only.','உறுதிசெய்யப்பட்ட பள்ளி HTTPS இணைப்புகள் மட்டும்.')}</small>
      {networks.map(net=><label key={net}>{net}<input type="url" maxLength={512} {...validation(net)} value={settings.social[net]} onChange={e=>patch({social:{...settings.social,[net]:e.target.value}},net)}/></label>)}
    </>}
    {tool==='theme' && <>
      <SchoolAppearance {...{settings,ui,patch}} published={props.published}/>
      {owner && <>
      <label className="fs-choice"><input type="checkbox" checked={settings.quiet} onChange={e=>patch({quiet:e.target.checked})}/>{l('Kurangkan gerakan','Reduce motion','இயக்கத்தைக் குறை')}</label>
      <label className="fs-choice"><input type="checkbox" {...review('counter')} checked={settings.counter} onChange={e=>patch({counter:e.target.checked})}/>{l('Paparkan kiraan lawatan','Show visit count','வருகைகளைக் காட்டு')}</label>
      <small>{l('Kiraan sesi automatik. Pratonton tidak dikira.','Visits are counted automatically. Previews are excluded.','வருகைகள் தானாக எண்ணப்படும். முன்னோட்டம் விலக்கப்படும்.')}</small>
      </>}
    </>}
    {tool==='bulletin' && <>
      {field('message',l('Pesanan','Message','செய்தி'),1000)}
      <label>{l('Mula','Show from','தொடக்கம்')}<input type="date" {...review('from')} value={settings.from} onChange={e=>patch({from:e.target.value})}/></label>
      <label>{l('Hingga','Show through','முடிவு')}<input type="date" {...validation('through')} min={settings.from} value={settings.through} onChange={e=>patch({through:e.target.value})}/></label>
    </>}
    {tool==='homeDetails' && <HomeDetails {...props}/>}
    {railKey && configure(railKey)}
    {problem?.tool===tool && <p className="fs-field-error" role="alert" id="school-field-warning">{schoolIssue(settings,ui)}</p>}
  </>
}


function Posts({board,pages,lang,ui,go,select,notices,mayCreate,change,openTool}:DeskProps & {notices:boolean}) {
  const l=pickFor(ui)
  const [term,search]=useState('')
  const [kind,filter]=useState(notices?'notice':'')
  const [status,setStatus]=useState('')
  const [year,setYear]=useState('')
  const today=schoolDay(new Date())
  const kinds={news:l('Berita','News','செய்தி'),notice:categories.notice[ui],gallery:categories.gallery[ui],report:l('Kejayaan','Achievement','சாதனை'),activity:l('Aktiviti','Activity','நடவடிக்கை')}
  const states={staff:l('Editor sahaja','Editors only','தொகுப்பாளர்கள் மட்டும்'),timed:l('Di luar jadual','Outside display dates','கால வரம்புக்கு வெளியே'),media:l('Semak media','Review media','ஊடகம் சரிபார்'),language:l('Perlu terjemahan','Missing translation','மொழிபெயர்ப்பு தேவை'),file:l('Dokumen','Documents','ஆவணங்கள்'),video:l('Video','Video','காணொளி')}
  const home=pages.find(page=>page.kind==='home')
  const list=board.stories.map((story,index)=>{
    const type:keyof typeof kinds=story.category==='news'?story.section||'news':story.category
    const flags=(['staff','timed','media','language','file','video'] as const).filter(key=>({
      staff:story.audience==='staff', timed:!activeOn(story,today),media:!mediaReady(story),
      language:Object.values(story.title).some(value=>!value.trim())||Object.values(story.body).some(value=>!value.trim()),
      file:!!story.pdf,video:!!story.video,
    })[key])
    return {story,index,type,flags}
  }).filter(({story,type,flags})=>(!kind||type===kind)&&(!year||story.date.startsWith(year))&&(!status||flags.some(key=>key===status))&&
    [...Object.values(story.title),...Object.values(story.body),story.byline,story.tags,story.date].join(' ').toLowerCase().includes(term.trim().toLowerCase()))
  function create(key:keyof typeof kinds) {
    const post:Story={id:crypto.randomUUID(),title:blank(),body:blank(),date:today,until:'',pdf:'',photos:[],
      ...((key==='report'||key==='activity')?{category:'news',section:key}:{category:key})}
    change({...board,stories:[post,...board.stories]})
    select({kind:'story',id:post.id})
  }
  function move(id:string,to:number){
    const stories=[...board.stories]
    const from=stories.findIndex(post=>post.id===id)
    if(from<0||from===to||to<0||to>=stories.length)return
    stories.splice(to,0,...stories.splice(from,1))
    change({...board,stories})
  }
  return <>
    <div className="fs-origin">
      <button className="fs-list-item" onClick={()=>go('/staff?pages=1&field=pages')}><Icon name="file"/><span><strong>{l('Halaman sekolah','School pages','பள்ளிப் பக்கங்கள்')} · {pages.length}</strong>
      <small>{l('Halaman dan galeri asal','Existing pages and galleries','தற்போதைய பக்கங்களும் படத்தொகுப்புகளும்')}</small></span><Icon name="next"/></button>
    </div>
    <button className="fs-action" onClick={()=>openTool('albums')}><Icon name="photo"/>{toolName(ui,'albums')} · {albumCount(pages,board)}</button>
    <h3 id="fs-new-posts">{l('Siaran baharu','New posts','புதிய பதிவுகள்')} · {board.stories.length}</h3>
    {mayCreate && <div className="fs-jumps fs-post-types" role="group" aria-labelledby="fs-new-posts">{(Object.keys(kinds) as (keyof typeof kinds)[]).map(key=>
      <button type="button" key={key} onClick={()=>create(key)} disabled={board.stories.length>=50}><Icon name="add"/>{kinds[key]}</button>)}</div>}
    {home && <button className="fs-action" onClick={()=>go('/staff?id='+home.id+'&field=notices')}><Icon name="outline"/>{l('Pengumuman asal','Original announcements','அசல் அறிவிப்புகள்')}</button>}
    <button className="fs-action" onClick={()=>go('/staff/records')}><Icon name="file"/>{l('Rekod dan kalendar','Records and calendar','பதிவுகளும் நாள்காட்டியும்')}</button>
    <label>{l('Cari kandungan','Find posts','பதிவுகளைத் தேடு')} · {list.length} / {board.stories.length}
      <input type="search" value={term} onChange={e=>search(e.target.value)}/>
    </label>
    <div className="fs-fields fs-post-filters">
      <select aria-label={l('Jenis','Type','வகை')} value={kind} onChange={e=>filter(e.target.value)}><option value="">{l('Semua jenis','All types','அனைத்து வகைகள்')}</option>{Object.entries(kinds).map(([k,name])=><option key={k} value={k}>{name}</option>)}</select>
      <select aria-label={l('Tahun','Year','ஆண்டு')} value={year} onChange={e=>setYear(e.target.value)}><option value="">{l('Semua tahun','All years','அனைத்து ஆண்டுகள்')}</option>{[...new Set(board.stories.map(p=>p.date.slice(0,4)))].filter(Boolean).sort().reverse().map(y=><option key={y}>{y}</option>)}</select>
    </div>
    <select aria-label={l('Tapis','Filter','வடிகட்டு')} value={status} onChange={e=>setStatus(e.target.value)}><option value="">{l('Semua rekod','All posts','அனைத்துப் பதிவுகள்')}</option>{Object.entries(states).map(([k,name])=><option key={k} value={k}>{name}</option>)}</select>
    {list.map(({story,index,type,flags})=><div className="fs-entry" key={story.id} draggable onDragStart={e=>e.dataTransfer.setData('application/x-school-story',story.id)}
      onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();move(e.dataTransfer.getData('application/x-school-story'),index)}}>
      <button className="fs-list-item" onClick={()=>select({kind:'story',id:story.id})}>
        <span className="fs-thumb"><Thumbnail src={story.photos[0]?.src}/></span>
        <span><strong lang={lang}>{words(story.title,lang)||'…'}</strong><small>{story.date} · {kinds[type as keyof typeof kinds]}</small></span><Icon name="next"/>
      </button>
      <div className="fs-row fs-sequence"><span><small>{flags.map(k=>states[k]).join(' · ')||story.byline}</small></span>
        <Tool icon="up" label={l('Naik','Move up','மேலே')} disabled={!index} onClick={()=>move(story.id,index-1)}/>
        <Tool icon="down" label={l('Turun','Move down','கீழே')} disabled={index===board.stories.length-1} onClick={()=>move(story.id,index+1)}/>
      </div>
    </div>)}
    {!list.length && <p role="status" className="fs-muted">{board.stories.length ? l('Tiada padanan.','No posts match these filters.','பொருத்தமான பதிவுகள் இல்லை.') : l('Belum ada siaran baharu. Halaman sedia ada disenaraikan di atas.','No new posts yet. Use School pages above for existing material.','புதிய பதிவுகள் இல்லை. முந்தையவற்றுக்குப் பள்ளிப் பக்கங்களைப் பார்க்கவும்.')}</p>}
  </>
}

export function schoolIssue(settings:SchoolSettings,ui:Lang) {
  const l=pickFor(ui)
  switch(checkSchool(settings)){
    case 'theme':return l('Betulkan kontras warna sebelum menghantar.','Fix colour contrast before submitting.','அனுப்பும் முன் நிற வேறுபாட்டைச் சரிசெய்யவும்.')
    case 'dates': return l('Tarikh akhir pesanan mesti pada atau selepas tarikh mula.','Seasonal message must end on or after its start date.','செய்தியின் முடிவுத் தேதி தொடக்கத் தேதிக்கு முன் இருக்கக்கூடாது.')
    case 'phone': return l('Masukkan 7–15 digit untuk telefon atau kosongkan medan.','Enter a phone number with 7–15 digits or leave it blank.','7–15 இலக்க எண்ணை உள்ளிடவும் அல்லது காலியாக விடவும்.')
    case 'email': return l('Semak e-mel sekolah.','Check the school email address.','பள்ளி மின்னஞ்சலைச் சரிபார்க்கவும்.')
    case 'map': return l('Gunakan pautan HTTPS daripada Google Maps atau OpenStreetMap.','Use an HTTPS link from Google Maps or OpenStreetMap.','Google Maps அல்லது OpenStreetMap HTTPS இணைப்பைப் பயன்படுத்தவும்.')
    case 'social': return l('Gunakan pautan HTTPS rasmi untuk','Use an official HTTPS link for','அதிகாரப்பூர்வ HTTPS இணைப்பு தேவை')+' '+networks.filter(n=>!approvedLink(n,settings.social[n])).join(', ')
    case 'crest': return l('Masukkan huraian lencana dalam Bahasa Melayu.','Add a Malay description of the school crest.','பள்ளிச் சின்னத்தை மலாயில் விவரிக்கவும்.')
    case 'rail': return l('Semak tajuk dan pautan senarai pada halaman utama.','Check the Malay heading and school link for each carousel.','ஒவ்வொரு பட்டியலின் மலாய் தலைப்பையும் பள்ளி இணைப்பையும் சரிபார்க்கவும்.')
    default: return ''
  }
}

function Albums({pages,board,lang,ui,select,go,openTool}:DeskProps) {
  const l=pickFor(ui)
  const [term,find]=useState('')
  const [source,filter]=useState('')
  const [year,setYear]=useState('')
  const albums=[
    ...pages.flatMap(p=>(p.albums??[]).map(a=>({...a,origin:p.name,kind:'page',keywords:[p.keywords,a.keywords].join(' '),
      open:()=>go('/staff?'+new URLSearchParams({id:String(p.id),field:a.field})),id:p.id+'-'+a.field}))),
    ...board.stories.filter(isPhotoPost).map(s=>({
      id:s.id,title:words(s.title,lang),date:s.date,count:s.photos.length,cover:s.photos[0]?.src,
      origin:storyLabel(s,ui),kind:'post',keywords:[...Object.values(s.title),...s.photos.flatMap(p=>Object.values(p.caption??{}))].join(' '),
      open:()=>select({kind:'story',id:s.id})}))
  ]
  const results=albums.filter(a=>(!source||a.kind===source)&&(!year||(year==='-'?!a.date:a.date?.startsWith(year)))&&
    matchesArchive(term,a.title,a.origin,a.keywords,a.date))
  return <>
    <label>{l('Cari album atau kapsyen','Find an album or caption','ஆல்பம் அல்லது தலைப்பைத் தேடு')}
      <input type="search" value={term} onChange={e=>find(e.target.value)}/></label>
    <div className="fs-fields">
      <select aria-label={l('Sumber','Source','மூலம்')} value={source} onChange={e=>filter(e.target.value)}>
        <option value="">{l('Semua sumber','All sources','எல்லா மூலங்களும்')}</option>
        <option value="page">{toolName(ui,'pages')}</option><option value="post">{toolName(ui,'desk')}</option>
      </select>
      <select aria-label={l('Tahun','Year','ஆண்டு')} value={year} onChange={e=>setYear(e.target.value)}>
        <option value="">{l('Semua tahun','All years','அனைத்து ஆண்டுகள்')}</option>
        {[...new Set(albums.map(a=>a.date?.slice(0,4)).filter(Boolean))].sort().reverse().map(y=><option key={y}>{y}</option>)}
        <option value="-">{l('Tanpa tarikh','Undated','தேதியில்லை')}</option>
      </select>
    </div>
    <div className="fs-between"><strong role="status">{results.length} / {albums.length} · {results.reduce((n,a)=>n+a.count,0)} {l('foto','photos','படங்கள்')}</strong>
    <button onClick={()=>openTool('library')}>{toolName(ui,'library')}</button></div>
    {!results.length&&<button className="fs-action" onClick={()=>{find('');filter('');setYear('')}}>{l('Kosongkan penapis','Clear filters','வடிகட்டிகளை அகற்று')}</button>}
    <div className="fs-album-grid">{results.map(a=><button key={a.id} onClick={a.open}>
      <span className="fs-album-cover"><Thumbnail src={a.cover}/></span>
      <strong>{a.title||a.origin}</strong><small>{a.origin}</small><small>{a.date||'—'} · {a.count} {l('foto','photos','படங்கள்')}</small>
    </button>)}</div>
  </>
}

function Library({board,ui,lang,owner,mayCreate,change,select,openTool}:DeskProps) {
  const l=pickFor(ui)
  const {reset}=useLibrary()
  const canAdd=mayCreate && board.stories.length<50
  function add(items:{src:string;name:string}[],pdf=false) {
    if(!canAdd || !items.length)return
    const id=crypto.randomUUID()
    const story:Story={id,title:blank(),body:blank(),date:schoolDay(new Date()),until:'',category:items.length>1?'gallery':'news',
      photos:pdf?[]:items.map(({src})=>({id:crypto.randomUUID(),src,alt:blank(),consent:'pending'})),
      pdf:pdf?items[0].src:''}
    if(pdf)story.document={title:{...blank(),ms:items[0].name.replace(/\.pdf$/i,'')},poster:'',starts:'',expires:'',audience:'staff'}
    change({...board,stories:[story,...board.stories]})
    reset()
    select({kind:'story',id})
  }
  return <>
    <button className="fs-action fs-blue" onClick={()=>openTool('albums')}><Icon name="photo"/>{l('Sunting galeri sekolah','Edit existing galleries','பள்ளிப் படத்தொகுப்புகளைத் திருத்து')}</button>
    {canAdd ? <div className="fm-new">
      <div className="fm-new-actions">
        <MediaPicker direct text={l('Muat naik foto','Upload photos','படங்களைப் பதிவேற்று')} gallery many={30} apply={items=>add(items)}/>
        <MediaPicker direct pdf text={l('Muat naik PDF','Upload PDF','PDF பதிவேற்று')} apply={items=>add(items,true)}/>
      </div>
      <small>{l('Pilih atau lepas fail untuk draf baharu. Beberapa foto membentuk album.','Choose or drop files to start a draft. Multiple photos create an album.','புதிய வரைவுக்குக் கோப்புகளைத் தேர்வு செய்யவும் அல்லது இழுத்து விடவும். பல படங்கள் ஆல்பமாகும்.')}</small>
    </div> : <p className="fs-muted">{l('Buka siaran sedia ada untuk menambah media.','Open an existing post to add media.','ஊடகத்தைச் சேர்க்க தற்போதைய பதிவைத் திறக்கவும்.')}</p>}
    <MediaShelf {...{board,ui,lang,owner,select,add,canAdd}}/>
  </>
}
