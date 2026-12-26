import { notFound } from 'next/navigation'
import { readEdition } from '@/cms/family'
import { language, words } from '@/domain/family'
import { StoryDetail } from '@/components/public/HomeEdition'
import { PublicPage } from '@/components/public/PublicPage'
import { readPublishedHome } from '@/lib/public/published-home'
import { readPublicRelease } from '@/lib/public/read-release-index'
import { availableSiteLinks, contentLocale, effectiveHome } from '@/lib/public/release-routing'
import { homeWithSiteLinks } from '@/lib/public/site-links'

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ lang?: string }> }
export const dynamic = 'force-dynamic'

async function article({ params, searchParams }: Props) {
  const [{ id }, query, edition] = await Promise.all([params, searchParams, readEdition()])
  const story = edition?.stories.find(row => row.id === id)
  if (!story) notFound()
  return { story, lang: language(query.lang), locale: contentLocale(query.lang) }
}

export async function generateMetadata(props: Props) {
  const { story, lang } = await article(props)
  return { title: words(story.title, lang), robots: { index: false, follow: false } }
}

export default async function News(props: Props) {
  const { story, lang, locale } = await article(props)
  const [{ routes, siteLinks }, mounted] = await Promise.all([readPublicRelease(locale), readPublishedHome()])
  const home = effectiveHome(routes, mounted.home)
  if (!home) notFound()
  const data = homeWithSiteLinks(routes, home, siteLinks)
  return <PublicPage locale={locale} editionLang={lang} pathname={'/khabar/' + story.id} schoolName={data.schoolName}
    navigation={data.navigation} customNavigation={data.standardNavigation !== undefined} siteLinks={availableSiteLinks(routes)} motto={mounted.motto}>
    <StoryDetail story={story} lang={lang} />
  </PublicPage>
}
