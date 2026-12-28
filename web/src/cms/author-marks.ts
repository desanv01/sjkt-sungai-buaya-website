import { normalizeLinks, type Mark } from '../domain/page-design'

// Records sends plain text and has no selection or formatting controls. Work
// in UTF-16 offsets, as the Studio textarea does. Never let a stale range
// become active merely because the new text is longer.
export function rebaseAuthorMarks(marks: Mark[], before: string, after: string): Mark[] {
  const valid = marks.filter(({start,end}) => start >= 0 && start < end && end <= before.length)
  if (before === after) return valid
  let prefix = 0, suffix = 0
  while (prefix < before.length && before[prefix] === after[prefix]) prefix++
  while (suffix < Math.min(before.length, after.length) - prefix &&
    before.at(-1 - suffix) === after.at(-1 - suffix)) suffix++

  const oldEnd = before.length - suffix
  const newEnd = after.length - suffix
  const delta = after.length - before.length
  const moved: Mark[] = []
  for (const mark of normalizeLinks(valid)) {
    const {start,end} = mark
    const label = before.slice(start,end)
    if (mark.kind === 'link' && before.split(label).length !== after.split(label).length) continue
    if (end <= prefix) moved.push(mark)
    else if (start >= oldEnd) moved.push({...mark,start:start+delta,end:end+delta})
    else if (mark.kind === 'link') {
      // Several edits can straddle a link in one submission. Only carry it
      // forward when the original label can still be identified unambiguously.
      const at = after.indexOf(label)
      if (at >= 0 && after.lastIndexOf(label) === at && before.indexOf(label) === before.lastIndexOf(label)) {
        moved.push({...mark,start:at,end:at+label.length})
      }
    } else {
      const left = Math.min(start,prefix)
      const right = end >= oldEnd ? end+delta : newEnd
      if (right > left) moved.push({...mark,start:left,end:right})
    }
  }
  return normalizeLinks(moved)
}
