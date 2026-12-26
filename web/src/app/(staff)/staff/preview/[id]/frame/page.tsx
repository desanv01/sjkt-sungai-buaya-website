import { relationshipId } from '@/cms/access'
import { readWorkflowRecord } from '@/cms/workflow'
import { Ready } from '@/components/staff/studio/Ready'
import { createLocalReq } from 'payload'
import { authorBlockProjection } from '@/cms/author-projection'
import { readPublishedHome } from '@/lib/public/published-home'
import { notFound } from 'next/navigation'
import { projectReleasedArchive } from '@/cms/archive-projection'
import { projectHomeDraft } from '@/cms/home-preview'
import { projectPublicContent, readSchoolPublicSnapshot } from '@/cms/published'
import { requireSchoolDraft } from '@/cms/session'
import { Words } from '@/components/public/PublicChrome'
import { PublicContentPage } from '@/components/public/PublicContentPage'
import { portalStories } from '@/lib/public/albums'
import { PublicHome } from '@/components/public/PublicHome'
import { SchoolCalendar } from '@/components/public/SchoolCalendar'
import { visibleCalendarEntries } from '@/lib/public/calendar'
import { readCalendarRequestTime } from '@/lib/public/calendar-clock'
import { StaffProfileDetails } from '@/components/public/StaffProfiles'
import { releasedProfileUpdates } from '@/domain/profile'
import { labels } from '@/lib/public/content'
import { readPublishedArchive } from '@/lib/public/published-archive'
import { readPublicRelease } from '@/lib/public/read-release-index'
import { homeWithSiteLinks } from '@/lib/public/site-links'
import { availableHref, availableSiteLinks, contentLocale, contentTitle, effectiveArchive, releasedContent } from '@/lib/public/release-routing'
import { publicBreadcrumb, sourceLink } from '@/lib/public/routes'

export const metadata = { title: 'Paparan draf' }

export const dynamic = 'force-dynamic'

export default async function PreviewDocument(props: Parameters<typeof PreviewBody>[0]) {
  return PreviewBody(props)
}

async function PreviewBody({
  params, searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ lang?: string; revision?: string }>
}) {
  const [{ id }, { lang, revision }] = await Promise.all([params, searchParams])
  const session = await requireSchoolDraft(id)
  const { pathname, payload, user } = session
  const req = await createLocalReq({ user }, payload)
  const snapshot = revision ? await readWorkflowRecord(req, Number(id)) : undefined
  if (snapshot && relationshipId(revision) !== Number(snapshot.revisionId)) {
    return <p role="alert">Versi ini telah berubah. Muat semula penyunting untuk menyemak versi terkini.</p>
  }
  const draft = snapshot?.doc ?? session.draft
  const ready = <Ready revision={snapshot ? Number(snapshot.revisionId) : undefined} />
  const locale = contentLocale(lang)
  const draftArchive = draft.archiveSourceId ? projectReleasedArchive(draft, pathname) : undefined
  if (draft.archiveSourceId && !draftArchive) notFound()

  const [{ routes: releases, siteLinks }, baseline, mounted] = await Promise.all([readPublicRelease(locale), readPublishedArchive(), readPublishedHome()])
  const releasedHome = releasedContent(releases, '/')
  const blocks = (await authorBlockProjection(payload, [draft], 'draft', req))(draft)

  if (draft.kind === 'home') {
    const home = await projectHomeDraft(payload, user, draft, locale, mounted.home)
    const data = homeWithSiteLinks(releases, home, siteLinks, baseline?.pages)
    const archive = draftArchive ?? releasedHome?.archive ?? baseline?.pages.find((page) => page.pathname === '/') ?? null
    return (
      <>
      {ready}
      {home.notices.map((notice,index)=><span hidden key={notice.id} data-notice-id={notice.id} data-notice-index={index} />)}
      <PublicHome
        stories={portalStories(effectiveArchive(releases, baseline?.pages ?? []), releases, locale)}
        data={data}
        motto={mounted.motto}
        locale={locale}
        archive={archive}
        authorBlocks={blocks}
        featuredHref={availableHref(releases, data.activity.href) ?? null}
        siteLinks={availableSiteLinks(releases)}
      />
      </>
    )
  }

  const entry = projectPublicContent(draft, pathname)
  if (!entry) notFound()
  const profile = entry.profile && {
    ...entry.profile,
    updates: releasedProfileUpdates(draft.profile, (await readSchoolPublicSnapshot(payload, locale, mounted.home)).releasedUpdatesById),
  }

  const publishedArchive = effectiveArchive(releases, baseline?.pages ?? [])
  const home = homeWithSiteLinks(releases, releasedHome?.home ?? mounted.home, siteLinks, publishedArchive)
  const kindParent = entry.kind === 'event' ? '/kalendar' : entry.kind === 'profile' ? '/direktori' : undefined
  const parent = publicBreadcrumb(releases, publishedArchive, pathname, draftArchive?.parentPathname ?? kindParent)
  const calendarNow = pathname === '/kalendar' ? await readCalendarRequestTime() : undefined
  return (
    <>{ready}<PublicContentPage
      locale={locale}
      schoolName={home.schoolName}
      motto={mounted.motto}
      navigation={home.navigation}
      customNavigation={home.standardNavigation !== undefined}
      siteLinks={availableSiteLinks(releases)}
      pathname={pathname}
      title={contentTitle({ ...entry, archive: draftArchive })}
      date={draftArchive?.date ?? entry.date}
      event={entry.event}
      sections={entry.sections}
      authorBlocks={blocks}
      archive={draftArchive}
      parent={parent}
    >
      {calendarNow !== undefined && <SchoolCalendar entries={visibleCalendarEntries(releases, baseline?.pages ?? [])} locale={locale} now={calendarNow} />}
      {profile && <StaffProfileDetails profile={profile} locale={locale} />}
      {draftArchive && (
        <a className="school-inline-link" href={sourceLink(pathname.slice(1))}>
          <Words value={labels.original} locale={locale} /><span aria-hidden="true">↗</span>
        </a>
      )}
    </PublicContentPage></>
  )
}
