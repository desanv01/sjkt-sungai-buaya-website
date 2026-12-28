import { activeScheme, colourIssue } from '@/domain/appearance'
import type { Board, Snapshot, Story } from '@/domain/family'
import { approvedLink, checkSchool, networks, type Rail, type SchoolSettings } from '@/domain/school-settings'

export function removalPlan(snapshot: Pick<Snapshot,'status'|'publishedBoard'|'board'>, story: Story) {
  // A clean published head omits its redundant publishedBoard payload.
  const published = snapshot.status === 'published' ? snapshot.board : snapshot.publishedBoard
  const previous = published?.stories.find(entry => entry.id === story.id)
  if (!previous) return 'draft'
  return previous.audience === 'staff' ? 'internal' : 'public'
}

export function withoutStory(board: Board, id: string, owner: boolean): Board {
  const clean = (rail: Rail) => ({...rail, members: rail.members.filter(href => href !== '/khabar/' + id)})
  const settings = board.settings
  const result = {...board, stories: board.stories.filter(item => item.id !== id)}
  if (owner && settings) result.settings = {...settings, rails: {
    gallery: clean(settings.rails.gallery), news: clean(settings.rails.news),
  }}
  return result
}

export function correction(settings: SchoolSettings) {
  const issue = checkSchool(settings)
  switch (issue) {
    case 'theme': return {tool:'theme', field:'scheme-'+colourIssue(activeScheme(settings))} as const
    case 'email': case 'phone': case 'map':
      return {tool:'contact', field:issue} as const
    case 'social':
      return {tool:'contact', field:networks.find(net => !approvedLink(net,settings.social[net]))} as const
    case 'dates': return {tool:'bulletin', field:'through'} as const
    case 'crest': return {tool:'identity', field:'crestAlt', malay:true} as const
    case 'rail':
      for (const tool of ['gallery','news'] as const) {
        const rail = settings.rails[tool]
        if (!rail.heading.ms.trim()) return {tool, field:'heading', malay:true} as const
        if (!/^\/(?!\/)[^\s\\]*$/u.test(rail.href)) return {tool, field:'href'} as const
      }
  }
}
