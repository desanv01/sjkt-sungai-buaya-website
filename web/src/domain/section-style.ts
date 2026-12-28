export const layouts = ['plain','feature','pair','photos','columns','sides','four','heading','quote','button','divider','list','fold','numbered','toc','subheading'] as const
export type Layout = typeof layouts[number]
export function layoutFor(value:unknown): Layout {
  return layouts.find(v=>v===value) ?? 'plain'
}
export function safeDestination(value:unknown) {
  if(typeof value !== 'string' || value.length>512 || /[\s\\]/u.test(value)) return ''
  if(/^\/(?!\/)/.test(value)) return value
  try {
    const url = new URL(value)
    return url.protocol==='https:' && !url.username && !url.password ? url.href : ''
  } catch { return '' }
}
