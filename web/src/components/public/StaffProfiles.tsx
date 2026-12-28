import Link from "next/link";
import type { ProfileListing, PublicProfile } from "../../domain/profile";
import { localize, localizedHref, type Locale, type Localized } from "../../lib/public/content";
import { Words } from "./PublicChrome";

const directoryTitle = { ms: "Profil warga sekolah", en: "School staff profiles", ta: "பள்ளிப் பணியாளர் சுயவிவரங்கள்" };
const detailsTitle = { ms: "Butiran profil", en: "Profile details", ta: "சுயவிவரம்" };
const skillsTitle = { ms: "Kemahiran", en: "Skills", ta: "திறன்கள்" };
const updatesTitle = { ms: "Karya dan kemas kini", en: "Posts and updates", ta: "எழுதிய பதிவுகள்" };
const detailLabels = [
  ["role", { ms: "Jawatan", en: "Position", ta: "பதவி" }],
  ["biography", { ms: "Biografi", en: "Biography", ta: "வாழ்க்கைக் குறிப்பு" }],
  ["education", { ms: "Pendidikan", en: "Education", ta: "கல்வி" }],
  ["experience", { ms: "Pengalaman", en: "Experience", ta: "அனுபவம்" }],
] as const;

function profileLocale(value: Localized, locale: Locale): Locale {
  return !value.ms && value.ta ? "ta" : locale;
}

export function StaffProfileDirectory({ profiles, locale }: { profiles: ProfileListing[]; locale: Locale }) {
  if (!profiles.length) return null;
  return (
    <section className="school-archive-section" aria-labelledby="school-staff-profiles">
      <div className="school-section-heading"><h2 id="school-staff-profiles"><Words value={directoryTitle} locale={locale} /></h2></div>
      <ul className="school-list">
        {profiles.map(({ pathname, title, role }) => (
          <li key={pathname}>
            <Link href={localizedHref(pathname, locale)}>
              <Words value={title} locale={locale} />
              {role ? <small><Words value={role} locale={profileLocale(role, locale)} /></small> : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function StaffProfileDetails({ profile, locale }: { profile: PublicProfile; locale: Locale }) {
  const skills = profile.skills ? localize(profile.skills, profileLocale(profile.skills, locale)) : undefined;
  const skillItems = skills ? skills.text.split(/\r?\n/u).map((skill) => skill.trim()).filter(Boolean) : [];
  const details = detailLabels.flatMap(([field, label]) => {
    const value = profile[field];
    return value ? [{ field, label, value }] : [];
  });
  if (!details.length && !skillItems.length && !profile.updates.length) return null;
  return (
    <section className="school-inner-copy school-archive-section" aria-labelledby="school-profile-details">
      <h2 id="school-profile-details"><Words value={detailsTitle} locale={locale} /></h2>
      {details.map(({ field, label, value }) => (
        <div key={field}>
          <h3><Words value={label} locale={locale} /></h3>
          <p style={{ whiteSpace: "pre-line" }}><Words value={value} locale={profileLocale(value, locale)} /></p>
        </div>
      ))}
      {skillItems.length ? (
        <div>
          <h3><Words value={skillsTitle} locale={locale} /></h3>
          <ul lang={skills?.lang}>{skillItems.map((item, index) => <li key={index}>{item}</li>)}</ul>
        </div>
      ) : null}
      {profile.updates.length ? (
        <div>
          <h3><Words value={updatesTitle} locale={locale} /></h3>
          <ul className="school-list">
            {profile.updates.map(({ pathname, title }) => (
              <li key={pathname}><Link href={localizedHref(pathname, locale)}><Words value={title} locale={locale} /></Link></li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
