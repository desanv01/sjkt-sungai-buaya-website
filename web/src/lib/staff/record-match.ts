export type RecordMatch={ field:'name'|'ms'|'ta'|'en'; text:string }

// English lives in the design JSON. Match only the title property, never
// arbitrary styling, captions, or other private material stored alongside it.
export function recordMatch(doc:{name:unknown; title?:unknown; pageDesign?:unknown}, query:string):RecordMatch|undefined {
  const title=doc.title as {ms?:unknown;ta?:unknown}|undefined
  const fields={name:doc.name,ms:title?.ms,ta:title?.ta,en:(doc.pageDesign as {en?:unknown}|undefined)?.en}
  const needle=query.trim().normalize().toLowerCase()
  if(!needle)return
  for(const field of ['name','ms','ta','en'] as const){
    const text=fields[field]
    if(typeof text==='string'&&text.normalize().toLowerCase().includes(needle))return {field,text}
  }
}
