import { normalizeLinks, type Mark, type SectionDesign } from '../../../domain/page-design'

// Build a compact, localizable comparison on the server. No full historical
// document or private file data needs to be serialized to the client.
type Version = {
  id?:unknown
  sections?: { text?: {ms?:string|null;ta?:string|null}|null; design?:SectionDesign|null; photos?:unknown; destination?:string|null }[]|null
  name?: unknown; title?:unknown; date?:unknown; parent?:unknown; home?:unknown
  pageDesign?:unknown; archiveEdits?:{value?:string|null}[]|null
}
export type HistoryDetail = { section?:number; lang?:string; change?:string; excerpt?:string }
const differs=(a:unknown,b:unknown)=>JSON.stringify(a)!==JSON.stringify(b)

function sample(value:string,prior:string) {
  let i=0
  while(i<value.length && value[i]===prior[i])i++
  const start=Math.max(0,i-40)
  return (start?'…':'')+value.slice(start,start+140)+(value.length>start+140?'…':'')
}

// Compare coverage, not array order. When the start of a long link changes,
// the remaining words still belong to the old URL and should not be flagged.
function newLink(next:Mark[],prior:Mark[]){
  return next.find(mark=>mark.kind==='link'&&!prior.some(old=>old.kind==='link'&&
    old.href===mark.href&&old.start<=mark.start&&old.end>=mark.end))
}

export function historyDetail(now?:Version, before?:Version): HistoryDetail {
  const rows=now?.sections??[]
  const prev=before?.sections??[]
  if(before && now){
    for(let i=0;i<Math.max(rows.length,prev.length);i++){
      const row=rows[i], prior=prev[i]
      if(!differs(row,prior))continue
      const section=i+1
      if(!row)return {section,change:'Bahagian dibuang.'}
      for(const lang of ['ms','ta','en'] as const){
        const text=(lang==='en'?row.design?.en:row.text?.[lang])??''
        const old=(lang==='en'?prior?.design?.en:prior?.text?.[lang])??''
        if(text!==old)return {section,lang,change:'Teks',excerpt:sample(text,old)}
      }
      if((row.destination??'')!==(prior?.destination??'')){
        return {section,change:row.destination?'Pautan':'Buang pautan',excerpt:row.destination||prior?.destination||''}
      }
      for(const lang of ['ms','ta','en'] as const){
        const next=normalizeLinks(row.design?.marks?.[lang]??[])
        const old=normalizeLinks(prior?.design?.marks?.[lang]??[])
        const added=newLink(next,old)
        const link=added??newLink(old,next)
        if(link){
          const text=(lang==='en'?row.design?.en:row.text?.[lang])??''
          const words=text.slice(link.start,link.end).trim().slice(0,65)
          return {section,lang,change:added?'Pautan':'Buang pautan',excerpt:[words,link.href].filter(Boolean).join(' → ').slice(0,180)}
        }
        if(differs(next,old))return {section,lang,change:'Format teks'}
      }
      return {section,change:differs(row.photos,prior?.photos)?'Galeri':'Susun atur',excerpt:row.text?.ms?.slice(0,140)}
    }
    const edits=now.archiveEdits??[]
    const edit=edits.findIndex((row,i)=>row.value!==before.archiveEdits?.[i]?.value)
    if(edit>=0)return {change:'Arkib',excerpt:sample(edits[edit].value??'',before.archiveEdits?.[edit]?.value??'')}
    if(differs(now.name,before.name))return {change:'Nama rekod',excerpt:String(now.name??'')}
    if(differs(now.title,before.title))return {change:'Tajuk'}
    if(differs(now.date,before.date))return {change:'Tarikh',excerpt:String(now.date??'')}
    if(differs(now.parent,before.parent))return {change:'Halaman induk'}
    if(differs(now.home,before.home))return {change:'Utama'}
    if(differs(now.pageDesign,before.pageDesign))return {change:'Tetapan halaman'}
  }
  return {excerpt:rows[0]?.text?.ms?.slice(0,140)||now?.archiveEdits?.find(row=>row.value)?.value?.slice(0,140)}
}
