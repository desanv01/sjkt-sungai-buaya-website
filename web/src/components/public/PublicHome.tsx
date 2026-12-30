import { groupHomeStories } from "../../domain/home-rotation";
import { noticeDestinations } from "../../lib/public/archive-links";
import { HomeEdition, type EditionView } from './HomeEdition';
import { EditionNoticeRows } from "./EditionLinks";
import type { AuthorBlock } from "../../cms/author-projection";
import type { SiteLinksHome } from "../../lib/public/site-links";
import { AuthoredSections } from "./AuthoredSections";
import Link from "next/link";
import type { ReactNode } from "react";
import { homeLabels, portalHomeLinks, type Shortcut } from "../../lib/public/portal-links";
import { defaultPublicSiteLinks, formatActivityDate, labels, localize, localizedHref, type Locale, type PublicNotice, type PublicSiteLinks } from "../../lib/public/content";
import { readPublishedArchive, type ArchivePage } from "../../lib/public/published-archive";
import { PortalBanner, PortalHomeAnchor, PortalHomeDetails } from "./PortalHomeControls";
import { PortalIcon } from "./PortalIcon";
import { PortalStories, type PortalStory } from "./PortalStories";
import { SchoolBulletin } from "./SchoolSettings";
import { PublicPage } from "./PublicPage";
import { PublishedArchive } from "./PublishedArchive";
import { PortalTextValue, PortalArtwork, FeaturedDate } from './PortalFields'
import { Words } from "./PublicChrome";
import "./portal-home.css";

export function NoticeRows({ notices, locale, seasonal = false, children }: { notices: PublicNotice[]; locale: Locale; seasonal?: boolean | "archive"; children?: ReactNode }) {
  return (
    <ul className="school-notices">
      {children}
      {notices.map((notice) => (
        <li key={notice.id} id={notice.id}>
          <time dateTime={notice.date ?? String(notice.year)}>{notice.date ? formatActivityDate(notice.date, locale) : notice.year}</time>
          {notice.href
            ? <Link href={localizedHref(notice.href, locale)}><Words value={notice.title} locale={locale} /></Link>
            : <span><Words value={notice.title} locale={locale} /></span>}
        </li>
      ))}
      {seasonal && (
        <li>
          <small>{locale === "ta" ? "பண்டிகைக் காப்பகம்" : locale === "en" ? "Festival archive" : "Arkib perayaan"}</small>
          {seasonal === "archive"
            ? <Link href={localizedHref("/#ucapan", locale)}><Words value={labels.deepavali} locale={locale} /></Link>
            : <PortalHomeAnchor id="ucapan"><Words value={labels.deepavali} locale={locale} /></PortalHomeAnchor>}
        </li>
      )}
    </ul>
  );
}

function HomeLinkText({ href, locale, children, newTab }: { href: string; locale: Locale; children: ReactNode; newTab?: boolean }) {
  if (href.startsWith("#")) return <PortalHomeAnchor id={href.slice(1)}>{children}</PortalHomeAnchor>;
  return <Link href={localizedHref(href, locale)} target={newTab ? "_blank" : undefined}
    rel={newTab ? "noopener noreferrer" : undefined}>{children}{newTab && " ↗"}</Link>;
}

function HomeShortcuts({ links, locale }: { links: Shortcut[]; locale: Locale }) {
  if (!links.length) return null;

  return (
    <nav className="portal-home-panel portal-home-shortcuts" aria-label={localize(labels.services, locale).text}>
      <ul>
        {links.flatMap(({ id, href, label, icon, newTab }, index) => href ? [(
          <li key={href + ":" + index} data-edit-tool="navigation" data-edit-field="shortcut" data-edit-path={id??href}>
            <HomeLinkText href={href} locale={locale} newTab={newTab}>
              <PortalIcon name={icon} size={48} />
              <Words value={label} locale={locale} />
            </HomeLinkText>
          </li>
        )] : [])}
      </ul>
    </nav>
  );
}

type PublicHomeProps = {
  edition?: EditionView;
  review?: boolean;
  data: SiteLinksHome;
  locale?: Locale;
  archive?: ArchivePage | null;
  featuredHref?: string | null;
  siteLinks?: PublicSiteLinks;
  /** Released sources are assigned by permanent school path. */
  motto?: string;
  stories?: PortalStory[];
  authorBlocks?: AuthorBlock[];
};

export async function PublicHome({
  data, locale = data.locale, archive: suppliedArchive, featuredHref = data.activity.href,
  siteLinks = defaultPublicSiteLinks, motto, stories = [], authorBlocks, edition, review,
}: PublicHomeProps) {
  const archive = suppliedArchive === undefined
    ? (await readPublishedArchive())?.pages.find(({ pathname }) => pathname === "/")
    : suppliedArchive;
  const { history, information, shortcuts } = portalHomeLinks(data, siteLinks, !!archive, featuredHref);
  const { activity } = data;
  const [lead] = activity.photos;
  const seasonal = Boolean(data.seasonalGreeting.ms || data.seasonalGreeting.ta);

  const {gallery:activityStories,news:newsStories} = groupHomeStories(stories);
  if (!newsStories.length && featuredHref && lead) {
    const { text, lang } = localize(activity.title, locale);
    newsStories.push({ title: text, lang, href: featuredHref, date: activity.date, image: lead });
  }

  function portalText(field: import('../../domain/school-settings').PortalText,value:Parameters<typeof localize>[0]){
    const {lang,text}=localize(value,locale)
    return <PortalTextValue field={field} locale={locale} lang={lang} initial={text}/>
  }
  const sections = (
    <>
        <SchoolBulletin locale={locale} />
        <div className="portal-home-band">
          <div className="portal-home-wrap">
            <div className="portal-home-panels">
              <section className="portal-home-panel portal-home-notices" aria-labelledby="school-notice-heading">
                <h2 id="school-notice-heading">{portalText("notices",labels.notices)}</h2>
                <NoticeRows notices={noticeDestinations(data.notices, archive)} locale={locale} seasonal={seasonal}>
                  {edition && <EditionNoticeRows locale={locale} />}
                </NoticeRows>
                {siteLinks.notices && (
                  <Link className="portal-home-all-notices" href={localizedHref(siteLinks.notices, locale)}>
                    {portalText("allNotices",homeLabels.allNotices)}
                    <PortalIcon name="arrow" size={17} />
                  </Link>
                )}
              </section>
              <section className="portal-home-panel portal-home-information" aria-labelledby="portal-home-information">
                <h2 id="portal-home-information">{portalText("information",homeLabels.information)}</h2>
                <ul>
                  {information.flatMap(({ href, label }) => href ? [(
                    <li key={label.ms} data-edit-tool="navigation" data-edit-field="information" data-edit-path={href}>
                      <HomeLinkText href={href} locale={locale}>
                        <PortalIcon name="file" size={20} />
                        <Words value={label} locale={locale} />
                      </HomeLinkText>
                    </li>
                  )] : [])}
                </ul>
              </section>
            </div>
            <HomeShortcuts links={shortcuts} locale={locale} />
          </div>
        </div>

        {(edition || activityStories.length > 0 || newsStories.length > 0) && (
          <div className="portal-home-wrap portal-home-stories" id="school-news-heading">
            <PortalStories category="gallery" stories={activityStories} locale={locale} title={localize(homeLabels.activities, locale).text} />
            <PortalStories category="news" stories={newsStories} locale={locale} title={localize(homeLabels.news, locale).text} />
          </div>
        )}

        <div className="portal-home-wrap portal-home-archive">
          <PortalHomeDetails id="profil-sekolah" label={portalText("profile",homeLabels.profile)}>
            <p>{portalText("greeting",data.greeting)}</p>
            {history && <p><Link data-edit-tool="navigation" data-edit-field="information" data-edit-path={history} href={localizedHref(history, locale)}><Words value={labels.history} locale={locale} /></Link></p>}
          </PortalHomeDetails>
          {featuredHref && (
            <PortalHomeDetails id="galeri-sekolah" label={portalText("featuredTitle",activity.title)}>
              <FeaturedDate initial={activity.date} locale={locale}/>
              <p>{portalText("featuredBody",activity.description)}</p>
              <p><Link data-edit-tool="source" data-edit-field="title" data-edit-path={featuredHref} href={localizedHref(featuredHref, locale)}><Words value={labels.readReport} locale={locale} /></Link></p>
              {lead && <div className="portal-home-featured-photos">
                {activity.photos.map((photo, index) => <PortalArtwork key={photo.src + index} initial={photo} field={(['featured1','featured2','featured3'] as const)[index]} locale={locale} sizes="(max-width: 639px) 100vw, 32vw" />)}
              </div>}
            </PortalHomeDetails>
          )}
          {seasonal && (
            <PortalHomeDetails id="ucapan" label={portalText("seasonal",labels.deepavali)}>
              <p lang="ms"><PortalTextValue field="seasonalBody" locale="ms" initial={data.seasonalGreeting.ms}/></p>
              {data.seasonalGreeting.ta && <p className="school-tamil-prose" lang="ta"><PortalTextValue field="seasonalBody" locale="ta" initial={data.seasonalGreeting.ta}/></p>}
            </PortalHomeDetails>
          )}
          {archive && (
            <PortalHomeDetails id="arkib-sekolah" label={portalText("archive",homeLabels.archive)}>
              <PublishedArchive page={archive} locale={locale} />
            </PortalHomeDetails>
          )}
        </div>
        {authorBlocks?.length ? <div className="portal-home-wrap"><AuthoredSections blocks={authorBlocks} locale={locale} /></div> : null}
    </>
  );
  return (
    <PublicPage reviewBoard={review ? edition?.board : undefined} frame={edition?.frame} editionLang={edition?.lang} schoolName={data.schoolName} locale={locale} pathname="/" navigation={data.navigation} customNavigation={data.standardNavigation !== undefined} siteLinks={siteLinks} motto={motto}>
      <div className="portal-home">
        <h1 className="portal-home-visually-hidden" id="school-home-heading"><Words value={data.schoolName} locale={locale} /></h1>
        {edition ? <HomeEdition initial={edition} original={data.banner.src}>{sections}</HomeEdition> : <>
          <div className="portal-home-wrap"><PortalBanner image={data.banner} locale={locale} /></div>
          {sections}
        </>}
      </div>
    </PublicPage>
  );
}
