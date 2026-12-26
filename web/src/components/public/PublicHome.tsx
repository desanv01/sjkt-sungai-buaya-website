import { HomeEdition, type EditionView } from './HomeEdition';
import type { AuthorBlock } from "../../cms/author-projection";
import type { SiteLinksHome } from "../../lib/public/site-links";
import { AuthoredSections } from "./AuthoredSections";
import Link from "next/link";
import type { ReactNode } from "react";
import type { PublicNavigationItem, PublicShortcut } from "../../domain/public";
import { defaultPublicNavigation, defaultPublicSiteLinks, formatActivityDate, labels, localize, localizedHref, type Locale, type Localized, type PublicNotice, type PublicSiteLinks } from "../../lib/public/content";
import { readPublishedArchive, type ArchivePage } from "../../lib/public/published-archive";
import { PortalBanner, PortalHomeAnchor, PortalHomeDetails } from "./PortalHomeControls";
import { PortalIcon } from "./PortalIcon";
import { PortalStories, type PortalStory } from "./PortalStories";
import { PublicPage } from "./PublicPage";
import { PublishedArchive } from "./PublishedArchive";
import { SchoolImage } from "./SchoolImage";
import { Words } from "./PublicChrome";
import "./portal-home.css";

export function NoticeRows({ notices, locale, seasonal = false }: { notices: PublicNotice[]; locale: Locale; seasonal?: boolean }) {
  return (
    <ul className="school-notices">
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
          <small>{locale === "ta" ? "பண்டிகைக் காப்பகம்" : "Arkib perayaan"}</small>
          <PortalHomeAnchor id="ucapan"><Words value={labels.deepavali} locale={locale} /></PortalHomeAnchor>
        </li>
      )}
    </ul>
  );
}

const homeLabels = {
  information: { ms: "Maklumat Sekolah dan Takwim Persekolahan", ta: "பள்ளித் தகவலும் கல்வி நாட்காட்டியும்" },
  calendar: { ms: "Takwim Persekolahan", ta: "கல்வி நாட்காட்டி" },
  ecosystem: { ms: "Ekosistem Sekolah dan Amalan Terbaik", ta: "பள்ளிச் சூழலும் சிறந்த நடைமுறைகளும்" },
  profile: { ms: "Profil Sekolah", ta: "பள்ளி விவரம்" },
  panitia: { ms: "Panitia", ta: "பாடக் குழுக்கள்" },
  association: { ms: "Persatuan Ibu Bapa dan Guru (PIBG)", ta: "பெற்றோர் ஆசிரியர் சங்கம் (PIBG)" },
  pibg: { ms: "PIBG", ta: "பெற்றோர் ஆசிரியர் சங்கம்" },
  directory: { ms: "Direktori", ta: "பள்ளித் தொடர்புகள்" },
  allNotices: { ms: "Lihat Semua Pengumuman", ta: "அனைத்து அறிவிப்புகளையும் பார்க்க" },
  activities: { ms: "Aktiviti Sekolah", ta: "பள்ளிச் செயல்பாடுகள்" },
  news: { ms: "Berita Sekolah", ta: "பள்ளிச் செய்திகள்" },
  archive: { ms: "Arkib sekolah", ta: "பள்ளிக் காப்பகம்" },
} satisfies Record<string, Localized>;

type HomeLink = { label: Localized; href?: string };
type Shortcut = HomeLink & { icon: "school" | "calendar" | "book" | "people" | "photo" | "contact" | "file" };

function navHref(items: PublicNavigationItem[], id: string): string | undefined {
  for (const item of items) {
    if (item.id === id) return item.href;
    const child = navHref(item.children, id);
    if (child) return child;
  }
}

function HomeLinkText({ href, locale, children }: { href: string; locale: Locale; children: ReactNode }) {
  if (href.startsWith("#")) return <PortalHomeAnchor id={href.slice(1)}>{children}</PortalHomeAnchor>;
  return <Link href={localizedHref(href, locale)}>{children}</Link>;
}

function HomeShortcuts({ shortcuts, custom, replaceDefaults, locale, information }: {
  shortcuts: Shortcut[]; custom: PublicShortcut[]; replaceDefaults?: boolean; locale: Locale; information: HomeLink[];
}) {
  const links: Shortcut[] = replaceDefaults
    ? custom.map(item => ({ ...item, icon: shortcuts.find(({ href }) => href === item.href)?.icon ?? "file" }))
    : [...shortcuts];
  if (!replaceDefaults) {
    const seen = new Set([...shortcuts, ...information].map(({ href }) => href));
    for (const item of custom) {
      if (seen.has(item.href)) continue;
      links.push({ ...item, icon: "file" });
      seen.add(item.href);
    }
  }
  if (!links.some(({ href }) => href)) return null;

  return (
    <nav className="portal-home-panel portal-home-shortcuts" aria-label={localize(labels.services, locale).text}>
      <ul>
        {links.flatMap(({ href, label, icon }, index) => href ? [(
          <li key={href + ":" + index}>
            <HomeLinkText href={href} locale={locale}>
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
  data: SiteLinksHome;
  locale?: Locale;
  archive?: ArchivePage | null;
  featuredHref?: string | null;
  siteLinks?: PublicSiteLinks;
  /** Published stories alternate between activities and news in display order. */
  motto?: string;
  stories?: PortalStory[];
  authorBlocks?: AuthorBlock[];
};

export async function PublicHome({
  data, locale = data.locale, archive: suppliedArchive, featuredHref = data.activity.href,
  siteLinks = defaultPublicSiteLinks, motto, stories = [], authorBlocks, edition,
}: PublicHomeProps) {
  const archive = suppliedArchive === undefined
    ? (await readPublishedArchive())?.pages.find(({ pathname }) => pathname === "/")
    : suppliedArchive;
  const navigation = data.standardNavigation ?? data.navigation ?? defaultPublicNavigation;
  const history = navHref(navigation, "history");
  const environment = navHref(navigation, "environment");
  const panitia = navHref(navigation, "panitia");
  const pibg = navHref(navigation, "pibg");
  const contact = navHref(navigation, "contact");
  const calendar = siteLinks.calendar;
  const { activity } = data;
  const [lead] = activity.photos;
  const featureGallery = featuredHref && lead ? "#galeri-sekolah" : undefined;
  const gallery = siteLinks.activities ? "/galeri" : archive ? "#arkib-sekolah" : featureGallery;
  const seasonal = Boolean(data.seasonalGreeting.ms || data.seasonalGreeting.ta);

  const information: HomeLink[] = [
    { label: homeLabels.calendar, href: calendar },
    { label: labels.history, href: history },
    { label: homeLabels.ecosystem, href: environment },
    { label: homeLabels.association, href: pibg },
    { label: labels.archive, href: siteLinks.activities },
  ];
  const shortcuts: Shortcut[] = [
    { label: homeLabels.profile, icon: "school", href: "#profil-sekolah" },
    { label: labels.calendar, icon: "calendar", href: calendar },
    { label: homeLabels.panitia, icon: "book", href: panitia },
    { label: homeLabels.pibg, icon: "people", href: pibg },
    { label: labels.gallery, icon: "photo", href: gallery },
    { label: homeLabels.directory, icon: "contact", href: contact },
  ];

  const activityStories = stories.filter((_, index) => index % 2 === 0);
  const newsStories = stories.filter((_, index) => index % 2 === 1);
  if (!newsStories.length && featuredHref && lead) {
    const { text, lang } = localize(activity.title, locale);
    newsStories.push({ title: text, lang, href: featuredHref, date: activity.date, image: lead });
  }

  return (
    <PublicPage editionLang={edition?.lang} schoolName={data.schoolName} locale={locale} pathname="/" navigation={data.navigation} customNavigation={data.standardNavigation !== undefined} siteLinks={siteLinks} motto={motto}>
      <div className="portal-home">
        <h1 className="portal-home-visually-hidden" id="school-home-heading"><Words value={data.schoolName} locale={locale} /></h1>
        <div className="portal-home-wrap">{edition ? <HomeEdition initial={edition} original={data.banner.src} /> : <PortalBanner image={data.banner} locale={locale} />}</div>

        <div className="portal-home-band">
          <div className="portal-home-wrap">
            <div className="portal-home-panels">
              <section className="portal-home-panel portal-home-notices" aria-labelledby="school-notice-heading">
                <h2 id="school-notice-heading"><Words value={labels.notices} locale={locale} /></h2>
                <NoticeRows notices={data.notices} locale={locale} seasonal={seasonal} />
                {siteLinks.notices && (
                  <Link className="portal-home-all-notices" href={localizedHref(siteLinks.notices, locale)}>
                    <Words value={homeLabels.allNotices} locale={locale} />
                    <PortalIcon name="arrow" size={17} />
                  </Link>
                )}
              </section>
              <section className="portal-home-panel portal-home-information" aria-labelledby="portal-home-information">
                <h2 id="portal-home-information"><Words value={homeLabels.information} locale={locale} /></h2>
                <ul>
                  {information.flatMap(({ href, label }) => href ? [(
                    <li key={label.ms}>
                      <HomeLinkText href={href} locale={locale}>
                        <PortalIcon name="file" size={20} />
                        <Words value={label} locale={locale} />
                      </HomeLinkText>
                    </li>
                  )] : [])}
                </ul>
              </section>
            </div>
            <HomeShortcuts shortcuts={shortcuts} custom={data.shortcuts} replaceDefaults={data.customShortcuts} locale={locale} information={information} />
          </div>
        </div>

        {(activityStories.length > 0 || newsStories.length > 0) && (
          <div className="portal-home-wrap portal-home-stories" id="school-news-heading">
            <PortalStories stories={activityStories} locale={locale} title={localize(homeLabels.activities, locale).text} />
            <PortalStories stories={newsStories} locale={locale} title={localize(homeLabels.news, locale).text} />
          </div>
        )}

        <div className="portal-home-wrap portal-home-archive">
          <PortalHomeDetails id="profil-sekolah" label={<Words value={homeLabels.profile} locale={locale} />}>
            <p><Words value={data.greeting} locale={locale} /></p>
            {history && <p><Link href={localizedHref(history, locale)}><Words value={labels.history} locale={locale} /></Link></p>}
          </PortalHomeDetails>
          {featuredHref && (
            <PortalHomeDetails id="galeri-sekolah" label={<Words value={activity.title} locale={locale} />}>
              <time dateTime={activity.date}>{formatActivityDate(activity.date, locale)}</time>
              <p><Words value={activity.description} locale={locale} /></p>
              <p><Link href={localizedHref(featuredHref, locale)}><Words value={labels.readReport} locale={locale} /></Link></p>
              {lead && <div className="portal-home-featured-photos">
                {activity.photos.map((photo, index) => <SchoolImage key={photo.src + index} image={photo} sizes="(max-width: 639px) 100vw, 32vw" />)}
              </div>}
            </PortalHomeDetails>
          )}
          {seasonal && (
            <PortalHomeDetails id="ucapan" label={<Words value={labels.deepavali} locale={locale} />}>
              <p lang="ms">{data.seasonalGreeting.ms}</p>
              {data.seasonalGreeting.ta && <p className="school-tamil-prose" lang="ta">{data.seasonalGreeting.ta}</p>}
            </PortalHomeDetails>
          )}
          {archive && (
            <PortalHomeDetails id="arkib-sekolah" label={<Words value={homeLabels.archive} locale={locale} />}>
              <PublishedArchive page={archive} locale={locale} />
            </PortalHomeDetails>
          )}
        </div>
        {authorBlocks?.length ? <div className="portal-home-wrap"><AuthoredSections blocks={authorBlocks} locale={locale} /></div> : null}
      </div>
    </PublicPage>
  );
}
