'use server'

import type { CanvasDraft } from '@/components/staff/studio/model'
import { projectReleasedArchive } from '@/cms/archive-projection'
import { projectHomeDraft } from '@/cms/home-preview'
import { readPublishedHome } from '@/lib/public/published-home'
import { duplicatePage } from '@/cms/page-tree'
import { APIError, createLocalReq } from 'payload'
import { requireStaff } from '@/cms/session'
import { MissingDestination } from '@/cms/release-links'
import { relationshipId } from '@/cms/access'
import { createTeacherDraft, saveTeacherDraft } from '@/cms/author-draft'
import { readWorkflowRecord, runEditorialWorkflow } from '@/cms/workflow'

function failure(error: unknown) {
  if (error instanceof MissingDestination) return { error: error.message }
  if (error instanceof APIError) {
    if (error.status === 409 || error.status === 423) return { error: 'Versi telah berubah. Salin perubahan anda atau buka versi terkini dalam tab baharu.', conflict: true }
    if (error.status === 403 || error.status === 404) return { error: 'Akses tidak dibenarkan.' }
    if (error.status === 400) return { error: 'Semak tajuk, tarikh, teks dan gambar setiap bahagian.' }
  }
  return { error: 'Tidak dapat menyimpan perubahan. Sila cuba lagi.' }
}

export async function studioCommand(raw: number, intent: string, input: unknown) {
  const id = relationshipId(raw)
  const { payload, user } = await requireStaff(id ? '/staff?id=' + id : '/staff')
  const req = await createLocalReq({ user }, payload)
  if (!id) return { error: 'Halaman tidak sah.' }
  try {
    if (intent==='duplicate') {
      const revision=relationshipId((input as {expectedRevision?:unknown})?.expectedRevision)
      if(!revision)return {error:'Versi tidak sah.'}
      const doc=await duplicatePage(req,id,revision)
      return {created:Number(doc.id)}
    }
    if (intent === 'create') {
      const doc = await createTeacherDraft(req, input)
      return { created: Number(doc.id) }
    }
    if (!['save', 'request-review', 'publish', 'unpublish', 'restore'].includes(intent)) return { error: 'Tindakan tidak sah.' }
    if(intent==='unpublish' && (await readWorkflowRecord(req,id)).doc.kind==='home')return {error:'Laman utama dilindungi.'}
    const result = intent === 'save' ? await saveTeacherDraft(req, id, input)
      : await runEditorialWorkflow(req, id, { ...input as object, action: intent })
    const latest = await readWorkflowRecord(req, id)
    if (latest.revisionId !== result.revisionId) throw new APIError('Conflict', 409)
    return { revision: Number(result.revisionId), noticeIds:Array.isArray(latest.doc.home?.notices)?latest.doc.home.notices.map(n=>String(n.id)):[], ids: latest.doc.sections?.map(row => row.id) ?? [] }
  } catch (err) {
    if(intent==='save' && err instanceof APIError && err.status===409){
      const {doc,revisionId}=await readWorkflowRecord(req,id)
      const source=doc.archiveSourceId?projectReleasedArchive({...doc,pageDesign:undefined},doc.pathname??'/'):undefined
      const home=doc.kind==='home'?await projectHomeDraft(payload,user,doc,'ms',(await readPublishedHome()).home):undefined
      const noticeRows=Array.isArray(doc.home?.notices)?doc.home.notices:[]
      const remote:Partial<CanvasDraft>={
        revision:Number(revisionId),name:doc.name,parent:relationshipId(doc.parent),
        date:doc.pageDesign?.date||doc.date||source?.date||'',design:doc.pageDesign??{},
        title:{ms:doc.kind!=='home'&&source?.title||doc.title?.ms||'',ta:doc.title?.ta||'',en:doc.pageDesign?.en||''},
        sections:(doc.sections??[]).map((row,i)=>({
          id:row.id,key:row.id??String(i),text:{ms:row.text?.ms??'',ta:row.text?.ta??'',en:row.design?.en??''},
          layout:(row as {layout?:string}).layout??'plain',destination:(row as {destination?:string}).destination??'',
          design:row.design??{},photos:(row.photos??[]).flatMap(item=>{
            const photo=relationshipId(item)
            return photo?[{id:photo,alt:'Gambar '+photo}]:[]
          }),
        })),
        notices:(home?.notices??[]).map((n,i)=>({key:noticeRows[i]?.id??n.id,title:{ms:n.title.ms,ta:n.title.ta??''},date:n.date??'',year:n.year,href:n.href??''})),
        archive:(doc.archiveEdits??[]).map(r=>({key:r.sourceKey,label:r.label,value:r.value??''})),
      }
      return {...failure(err),remote}
    }
    return failure(err)
  }
}
