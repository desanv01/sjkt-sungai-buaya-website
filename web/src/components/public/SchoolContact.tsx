"use client";

import { schoolNumber } from "../../domain/school-settings";
import type { Locale } from "../../lib/public/content";
import { PortalIcon } from "./PortalIcon";
import { useSchoolSettings } from "./SchoolSettings";

export const phoneHref = (phone: string) => schoolNumber(phone) ? "tel:" + schoolNumber(phone) : "";

export function SchoolContact({ locale, directory }: { locale: Locale; directory?: boolean }) {
  const { settings } = useSchoolSettings();
  const { email, map, social } = settings;
  const phone = schoolNumber(settings.phone) ? settings.phone : "";
  const address = settings.address.trim() || process.env.NEXT_PUBLIC_SCHOOL_ADDRESS;
  const t = (ms: string, en: string, ta: string) => ({ ms, en, ta })[locale];
  const available = address || phone || email || map || Object.values(social).some(Boolean);
  if (!available) return directory ? <p className="school-contact-empty">
    {t("Maklumat hubungan pejabat sekolah belum diterbitkan.", "School office contact details have not been published yet.", "பள்ளி அலுவலகத்தின் தொடர்பு விவரங்கள் இன்னும் வெளியிடப்படவில்லை.")}
  </p> : null;
  const content = <>
    {address && <p data-edit-tool="contact" data-edit-field="address" lang="ms"><PortalIcon name="pin" size={17} />{address}</p>}
    {phone && <a data-edit-tool="contact" data-edit-field="phone" href={phoneHref(phone)}><PortalIcon name="tel" size={17} />{phone}</a>}
    {email && <a data-edit-tool="contact" data-edit-field="email" href={"mailto:" + email}><PortalIcon name="mail" size={17} />{email}</a>}
    {map && <a data-edit-tool="contact" data-edit-field="map" target="_blank" rel="noopener noreferrer" href={map}>{t("Peta sekolah", "School map", "பள்ளி வரைபடம்")} ↗</a>}
    <div className="school-social">{Object.entries(social).map(([label, url]) => url && <a data-edit-tool="contact" data-edit-field={"social:"+label} key={label} href={url} target="_blank" rel="noopener noreferrer">{label} ↗</a>)}</div>
  </>;
  return directory ? <address className="school-directory-contact">{content}</address> : content;
}
