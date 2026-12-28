import { englishLabel } from '../lib/public/english'
import type { ArchiveChoice } from './family-archive'

// Search aliases only. Keep the original title on each source record.
const workshopAliases = new Map([
  ['matrix workshop', ['Bengkel Matriks', 'மேட்ரிக்ஸ் பயிலரங்கு', 'மேட்ரிக்ஸ் பட்டறை', 'மேட்ரிக்ஸ் பயிற்சிப் பட்டறை', 'மெட்ரிக்ஸ் பட்டறை', 'அணி பயிலரங்கு']],
  ['motivational workshop', ['Bengkel Motivasi', 'ஊக்கப் பயிலரங்கு', 'ஊக்கப் பட்டறை']],
  ['safe workshop', ['Bengkel SAFE', 'SAFE பயிலரங்கு', 'SAFE பட்டறை']],
])

const normalized = (text:string) => text.normalize().trim().replace(/\s+/gu,' ').toLowerCase()

export function matchesArchive(query:string, ...fields:(string | undefined)[]) {
  const term = normalized(query)
  if (!term) return true
  const text = fields.flatMap(field => {
    if (!field) return []
    const english = englishLabel(field)
    const aliases = workshopAliases.get(normalized(english || field)) ?? []
    return [field, english, ...aliases]
  }).join(' ')
  return normalized(text).includes(term)
}

export function archiveMatches(entries:ArchiveChoice[], query:string) {
  return entries.flatMap(item => {
    const sources = item.sources.filter(source => matchesArchive(query, source.page, source.album,
      source.caption, source.path, source.date, ...(source.titles ?? [])))
    return sources.length ? [{item,sources}] : []
  })
}
