import { APIError, Forbidden, type PayloadRequest } from 'payload'
import { randomUUID } from 'node:crypto'
import { CONTENT, relationshipId, staffScope } from './access'
import { currentPublicPath } from './withdrawals'
import { managedSchoolPath } from './fields'
import { lockSchoolReleaseRevision, readWorkflowRecord } from './workflow'
import type { PageDesign } from '../domain/page-design'

type RecordDraft=Awaited<ReturnType<typeof readWorkflowRecord>>['doc']

export async function pageStructure(req:PayloadRequest,doc:RecordDraft,design:PageDesign,parent:unknown){
  const previous=doc.pageDesign
  const moving=parent!==undefined && relationshipId(parent)!==relationshipId(doc.parent)
  const changing=!!design.archived!==!!previous?.archived || !!design.hideFromNavigation!==!!previous?.hideFromNavigation
  design.parentPath=previous?.parentPath
  if(!moving && !changing)return {}
  if(staffScope(req.user)?.role!=='owner' || doc.kind==='home')throw new Forbidden()
  if(parent!=null && !relationshipId(parent))throw new APIError('Halaman induk tidak sah.',400)
  await lockSchoolReleaseRevision(req)
  const {docs}=await req.payload.find({collection:CONTENT,req,draft:true,depth:0,overrideAccess:false,pagination:false,
    select:{parent:true,kind:true,pathname:true,pageDesign:true}})
  const pages=new Map(docs.map(row=>[Number(row.id),row]))
  if(design.archived && await currentPublicPath(req,Number(doc.id)))throw new APIError('Tarik balik penerbitan dahulu.',400)
  if(design.archived && docs.some(row=>relationshipId(row.parent)===Number(doc.id)))throw new APIError('Pindahkan halaman anak dahulu.',400)
  if(!moving)return {}
  const seen=new Set([Number(doc.id)])
  const destination=relationshipId(parent)
  let ancestor=destination
  while(ancestor){
    const page=pages.get(ancestor)
    if(seen.has(ancestor)||!page||!['page','home'].includes(String(page.kind))||!managedSchoolPath(page.pathname)||(page.pageDesign as PageDesign|undefined)?.archived)
      throw new APIError('Semak susunan halaman induk.',400)
    seen.add(ancestor)
    ancestor=relationshipId(page.parent)
  }
  design.parentPath=destination?managedSchoolPath(pages.get(destination)?.pathname):'/'
  return {parent:destination??null}
}

// Clone text and original public artwork only. Private uploads belong to one record.
export async function duplicatePage(req:PayloadRequest,id:number,revision:number){
  const staff=staffScope(req.user)
  if(!staff || (staff.role!=='owner'&&!staff.mayCreateDrafts))throw new Forbidden()
  const {doc,revisionId}=await readWorkflowRecord(req,id)
  if(Number(revisionId)!==revision)throw new APIError('Versi berubah.',409)
  if(doc.kind==='home'||!['page','activity','notice'].includes(doc.kind))throw new Forbidden()
  const key=randomUUID()
  const path='/halaman/'+key
  const archive=doc.archiveSource?structuredClone(doc.archiveSource) as {page:{id:string;pathname:string;parentPathname:string|null;headlineId?:string}}:undefined
  const originalId=archive?.page.id
  const sourceId='page:halaman/'+key
  if(archive)Object.assign(archive.page,{id:sourceId,pathname:path,parentPathname:null})
  const pageDesign:PageDesign=structuredClone(doc.pageDesign??{})
  delete pageDesign.archived
  delete pageDesign.parentPath
  pageDesign.hideFromNavigation=true
  for(const edit of Object.values(pageDesign.pictures??{}))delete edit.media
  req.context.schoolAuthorDraftPath=path
  req.context.schoolArchiveImport=!!archive
  try{
    return await req.payload.create({collection:CONTENT,req,overrideAccess:false,depth:0,draft:true,data:{
      name:('Salinan · '+doc.name).slice(0,180), title:doc.title, kind:'page', pathname:path, date:doc.date,
      pageDesign, sections:doc.sections?.map(row=>({...row,id:undefined,photos:[]})),
      ...(archive?{archiveSource:archive,archiveSourceId:sourceId,archiveEdits:doc.archiveEdits?.map(row=>({
        ...row,id:undefined,sourceKey:row.sourceKey==='title:'+originalId?'title:'+sourceId:row.sourceKey,
      }))}:{}),_status:'draft',
    }})
  }finally{
    delete req.context.schoolAuthorDraftPath
    delete req.context.schoolArchiveImport
  }
}
