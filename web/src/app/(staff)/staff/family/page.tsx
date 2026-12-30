import { readPublishedArchive } from '@/lib/public/published-archive'
import { readReleaseSource } from '@/lib/public/read-release-index'
import { readOwnerSiteLinksDraft } from '@/cms/site-links'
import { proposedLinks, omittedLinks } from '../site-links/link-review'
import { linkContext } from '../site-links/link-context'
import { projectReleasedArchive } from '@/cms/archive-projection'
import { albumsFor, portalStories } from '@/lib/public/albums'
import { availableHref, effectiveArchive, effectiveHome } from '@/lib/public/release-routing'
import { groupHomeStories, type ArchivePaths } from '@/domain/home-rotation'
import type { PageDesign } from '@/domain/page-design'
import type { DeskAlbum, DeskPage } from '@/domain/family'
import { readPublishedHome } from '@/lib/public/published-home'
import { createLocalReq } from 'payload'
import { CONTENT, MEDIA, relationshipId } from '@/cms/access'
import { privateMediaImages } from '@/cms/media'
import { notFound, redirect } from 'next/navigation'
import { editionSession, homeEditor, pilotEnabled } from '@/cms/family'
import { requireStaff } from '@/cms/session'
import { staffLanguages } from '@/cms/staff-routing'
import { language } from '@/domain/family'
import { familyRoute, workspacePath } from '@/domain/family-route'
import { releasedNoticeKeys } from '@/components/family/directSelection'
import { FamilyStudio } from '@/components/family/FamilyStudio'

export const metadata = { title: 'Homepage editor' }
export const dynamic = 'force-dynamic'

export default async function FamilyEditor({searchParams}: {searchParams: Promise<{lang?: string; ui?: string; tool?: string; item?: string; field?:string}>}) {
  if (!pilotEnabled()) notFound()
  const query = await searchParams
  const lang = language(query.lang), ui = language(query.ui)
  const languages = staffLanguages(query)
  if (query.tool==='navigation') redirect('/staff/site-links'+(languages?'?'+languages:''))
  const route=familyRoute(query.tool,query.item,true)
  const { payload, user, staff } = await requireStaff(workspacePath(languages,route))
  const allowed=familyRoute(query.tool,query.item,staff.role==='owner')
  if ((query.tool||query.item) && !allowed.tool && !allowed.selection && query.tool!=='fixed' && !query.field) redirect(workspacePath(languages,{}))
  const editor = await homeEditor(payload, user)
  if (!editor) redirect('/staff?pages=1' + (languages ? '&' + languages : ''))
  const req=await createLocalReq({user},payload)
  const [initial,{docs}]=await Promise.all([editionSession(editor),payload.find({req,collection:CONTENT,draft:true,depth:0,overrideAccess:false,pagination:false,
    select:{name:true,pathname:true,kind:true,_status:true,review:true,updatedAt:true,title:true,date:true,pageDesign:true,
      archiveSource:true,archiveSourceId:true,archiveEdits:true,home:{notices:true},sections:{layout:true,text:true,photos:true,design:true}},sort:'pathname'})])
  const role = staff.role === 'contributor' ? 'teacher' : staff.role
  const name = String(('name' in user && user.name) || user.email?.split('@')[0] || role)
  // Read the proposed links under the owner's own permissions. No private link
  // content is needed by the dashboard and nothing is sent to a contributor.
  let railPaths:ArchivePaths|undefined
  let menuLoss=0
  if (role==='owner') {
    const [home,archive,source,draft]=await Promise.all([readPublishedHome(),readPublishedArchive(),readReleaseSource(),readOwnerSiteLinksDraft(payload,user)])
    const current=await source?.snapshot('ms',home.home)
    if(current){
      const groups=groupHomeStories(portalStories(effectiveArchive(current.routes,archive?.pages??[]),current.routes,lang))
      const activity=effectiveHome(current.routes,home.home)?.activity
      const fallback=activity && availableHref(current.routes,activity.href)
      railPaths={gallery:groups.gallery.map(s=>s.href),news:groups.news.map(s=>s.href)}
      if (!railPaths.news.length && fallback && activity?.photos.length) railPaths.news.push(fallback)
      const ctx=linkContext(home.home,archive?.pages??[],current.routes,current.siteLinks,current.revision)
      const next=proposedLinks({...draft,customNavigation:!!draft.navigation,customShortcuts:!!draft.shortcuts},ctx)
      menuLoss=omittedLinks(ctx.published.navigation,next.navigation).length+omittedLinks(ctx.published.shortcuts,next.shortcuts).length
    }
  }
  // Build only a compact index of the records returned by the staff access policy.
  // Preserve the original group key even if the first slide was hidden or moved.
  // Resolve only the covers the signed-in staff member may read and only for the matching record.
  const covers=new Map<DeskAlbum,{record:number;id:number}>()
  function withCover(album:DeskAlbum,record:number,value:unknown){
    const id=relationshipId(value)
    if(id)covers.set(album,{record,id})
    return album
  }
  const pages:DeskPage[]=docs.flatMap(doc=>{
    const design=(doc.pageDesign??{}) as PageDesign
    if(design.archived)return []
    const path=String(doc.pathname||'')
    const page=doc.archiveSourceId ? projectReleasedArchive({...doc,pageDesign:undefined},path) : undefined
    const albums:DeskAlbum[]=page ? albumsFor([page]).map(album=>{
      const rows=new Map(album.gallery.slides.map(slide=>[slide.id,slide]))
      const ordered=(design.orders?.[album.gallery.id]??[...rows.keys()]).filter(k=>rows.has(k)&&!design.pictures?.[k]?.hidden)
      const cover=rows.get(ordered[0])?.image
      const keywords=new Set(ordered.flatMap(k=>[rows.get(k)?.caption,...Object.values(design.pictures?.[k]?.caption??{})]).filter(Boolean))
      return withCover({field:'gallery:'+album.gallery.id,title:album.title,date:album.date,count:ordered.length,
        cover:design.pictures?.[ordered[0]]?.media?undefined:cover?.variants[0]?.src??cover?.src,
        keywords:[...keywords].join(' ').slice(0,2500)},Number(doc.id),design.pictures?.[ordered[0]]?.media)
    }) : []
    const sections=(doc.sections??[]) as {id?:string;photos?:unknown[];text?:{ms?:string;ta?:string};design?:{en?:string};layout?:string}[]
    sections.forEach((section,i)=>{
      if(!section.photos?.length&&section.layout!=='photos')return
      albums.push(withCover({field:'section:'+(section.id??i),title:section.text?.ms||section.design?.en||String(doc.name),date:design.date||String(doc.date??'').slice(0,10),count:section.photos?.length??0,
        keywords:[section.text?.ta,section.design?.en].join(' ')},Number(doc.id),section.photos?.[0]))
    })
    return [{id:Number(doc.id),review:doc.review==='requested',updatedAt:String(doc.updatedAt),name:String(doc.name),path,kind:String(doc.kind),status:String(doc._status||'draft'),
      keywords:[...Object.values(doc.title??{}),design.en,page?.title].join(' '),albums}]
  })
  if(covers.size){
    const ids=[...new Set([...covers.values()].map(c=>c.id))]
    const media=await payload.find({req,collection:MEDIA,depth:0,overrideAccess:false,pagination:false,
      where:{and:[{id:{in:ids}},privateMediaImages]},select:{record:true,filename:true}})
    const byId=new Map(media.docs.map(p=>[Number(p.id),p]))
    for(const [album,ref] of covers){
      const img=byId.get(ref.id)
      if(img?.filename&&relationshipId(img.record)===ref.record)
        album.cover='/api/'+MEDIA+'/file/'+encodeURIComponent(String(img.filename))
    }
  }
  const home=pages.find(page=>page.kind==='home')
  let noticeKeys:Record<string,string>={}
  if(home){
    const {docs:[published]}=await payload.find({req,collection:CONTENT,draft:false,depth:0,limit:1,overrideAccess:false,
      where:{and:[{id:{equals:home.id}},{_status:{equals:'published'}}]},select:{home:{notices:true}}})
    type Rows={notices?:Parameters<typeof releasedNoticeKeys>[0]} | undefined
    const rows=(published?.home as Rows)?.notices??[]
    const draft=(docs.find(item=>Number(item.id)===home.id)?.home as Rows)?.notices??[]
    noticeKeys=releasedNoticeKeys(rows,rows.length?[]:(await readPublishedHome()).home.notices,draft)
  }
  return <FamilyStudio railPaths={railPaths} menuLoss={menuLoss} editorLanguage={ui} pageLanguage={lang} noticeKeys={noticeKeys} pages={pages} mayCreate={staff.role === 'owner' || !!staff.mayCreateDrafts} initial={initial} role={role} name={name} />
}
