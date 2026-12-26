"use client";

import VisitCounter from "./VisitCounter";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useRef, useSyncExternalStore, type ReactNode } from "react";
import type { PublicNavigationItem } from "../../domain/public";
import { labels, localize, localizedHref, type Localized, type Locale, type PublicSiteLinks } from "../../lib/public/content";
import { PortalIcon } from "./PortalIcon";

const themeNames = {
  johor: { ms: "A · Johor Blue", ta: "கருநீலம் மற்றும் நீலம்" },
  navy: { ms: "B · Navy & Teal", ta: "அடர்நீலம் மற்றும் நீலப்பச்சை" },
  green: { ms: "C · Green & Gold", ta: "பச்சை மற்றும் பொன்" },
};
const options = {
  large: { ms: "Teks besar", ta: "பெரிய எழுத்து" },
  contrast: { ms: "Kontras tinggi", ta: "அதிக நிற வேறுபாடு" },
  quiet: { ms: "Kurangkan gerakan", ta: "இயக்கத்தைக் குறைக்கவும்" },
};
const change = "school-theme-change";
const memory = new Map<string, string>();
function subscribe(callback: () => void) {
  window.addEventListener(change, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(change, callback);
    window.removeEventListener("storage", callback);
  };
}

function usePreference(key: string, fallback: string) {
  const item = "sungai-buaya-" + key;
  const value = useSyncExternalStore(subscribe, () => {
    try { return memory.get(item) ?? localStorage.getItem(item) ?? fallback; }
    catch { return memory.get(item) ?? fallback; }
  }, () => fallback);
  function save(next: string) {
    try { localStorage.setItem(item, next); memory.delete(item); }
    catch { memory.set(item, next); }
    window.dispatchEvent(new Event(change));
  }
  return [value, save] as const;
}

export function Words({ value, locale }: { value: Localized; locale: Locale }) {
  const { text, lang } = localize(value, locale);
  return <span lang={lang}>{text}</span>;
}

const icons: Record<string, string> = {
  "/": "home", "/aktiviti": "grid", "/panitia": "book", "/pibg": "people", "/galeri": "photo",
  "/pengumuman": "bell", "/direktori": "contact", "/kalendar": "calendar", "/berita": "file",
};

type ChromeProps = {
  editionLang?: import('@/domain/family').Lang;
  children: ReactNode;
  locale: Locale;
  schoolName: Localized;
  pathname: string;
  motto?: string;
  query?: string;
  navigation: PublicNavigationItem[];
  siteLinks: PublicSiteLinks;
};

export function PublicChrome({ children, editionLang, locale, schoolName, pathname, query, navigation, siteLinks, motto }: ChromeProps) {
  const [storedTheme, setTheme] = usePreference("theme", "johor");
  const theme = Object.hasOwn(themeNames, storedTheme) ? storedTheme : "johor";
  const [access, setAccess] = usePreference("access", "");
  const flags = access.split(" ").filter(key => Object.hasOwn(options, key));
  const root = useRef<HTMLDivElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const accessibility = useRef<HTMLDialogElement>(null);
  const sitemap = useRef<HTMLDialogElement>(null);
  const faq = useRef<HTMLDialogElement>(null);
  const settings = useRef<HTMLDialogElement>(null);
  const id = useId();
  const alternate = query ? pathname + "?q=" + encodeURIComponent(query) : pathname;
  const t = (ms: string, ta: string) => locale === "ta" ? ta : ms;
  function destination(items: PublicNavigationItem[], id: string, fallback: string): string | undefined {
    for (const item of items) {
      if (item.id === id || item.href === fallback) return item.href;
      const nested = destination(item.children, id, fallback);
      if (nested) return nested;
    }
  }
  const contactPath = destination(navigation, "contact", "/direktori");
  const associationPath = destination(navigation, "pibg", "/pibg");
  const href = (path: string) => localizedHref(path, locale);

  // The shared App Router layout survives in-place language switches.
  useEffect(() => {
    const html = document.documentElement;
    const previous = html.lang;
    html.lang = locale;
    return () => { html.lang = previous; };
  }, [locale]);

  useEffect(() => {
    const shell = root.current;
    function outside(event: Event) {
      if (!(event.target instanceof Node)) return;
      for (const menu of shell?.querySelectorAll<HTMLDetailsElement>("details.portal-menu[open]") ?? []) {
        if (!menu.contains(event.target)) menu.open = false;
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, []);

  function dismiss() {
    root.current?.querySelectorAll<HTMLDetailsElement>("details.portal-menu[open]").forEach(el => el.open = false);
    root.current?.querySelectorAll<HTMLDialogElement>("dialog.portal-dialog[open]").forEach(el => el.close());
  }

  function links(items: PublicNavigationItem[], depth = 0): ReactNode {
    return items.map(item => {
      const { children, href: path, label } = item;
      const name = <Words value={label} locale={locale} />;
      const icon = depth === 0 && <PortalIcon name={icons[path ?? ""] ?? "world"} />;
      const link = path && (
        <Link href={href(path)} onClick={dismiss} aria-current={pathname === path ? "page" : undefined}
          data-active={path !== "/" && pathname.startsWith(path + "/") || undefined}>
          {!children.length && icon}{name}
        </Link>
      );
      return <li key={item.id}>{children.length ? (
        <details className="portal-menu" name={depth === 0 ? id : undefined}>
          <summary>{icon}{name}<PortalIcon name="down" size={13} /></summary>
          <ul>{link && <li>{link}</li>}{links(children, depth + 1)}</ul>
        </details>
      ) : link}</li>;
    });
  }

  const nav = <nav aria-label={t("Navigasi utama", "முதன்மை வழிசெலுத்தல்")}><ul>{links(navigation)}</ul></nav>;
  const preferences = <div className="portal-prefs">
    <details className="portal-menu" name={id}>
      <summary>{editionLang === "en" ? "English" : t("Bahasa Melayu", "தமிழ்")} <PortalIcon name="down" size={13} /></summary>
      <div>
        <Link href={alternate} lang="ms" onClick={dismiss} aria-current={(editionLang ?? locale) === "ms" || undefined}>Bahasa Melayu</Link>
        {editionLang && <Link href={alternate + (query ? "&" : "?") + "lang=en"} onClick={dismiss} lang="en" aria-current={editionLang === "en" || undefined}>English</Link>}
        <Link href={localizedHref(alternate, "ta")} lang="ta" onClick={dismiss} aria-current={locale === "ta" || undefined}>தமிழ்</Link>
      </div>
    </details>
    <details className="portal-menu" name={id}>
      <summary><PortalIcon name="palette" size={17} />{labels.theme[locale]}<PortalIcon name="down" size={13} /></summary>
      <div>{Object.entries(themeNames).map(([key, label]) => (
        <button key={key} type="button" data-palette={key} aria-pressed={theme === key}
          onClick={event => {
            setTheme(key);
            const menu = event.currentTarget.closest("details");
            if (menu) { menu.open = false; menu.querySelector("summary")?.focus(); }
          }}>{label[locale]}</button>
      ))}</div>
    </details>
  </div>;
  const search = <form className="portal-search" action="/carian" role="search">
    {locale === "ta" && <input type="hidden" name="lang" value="ta" />}
    <button type="submit" aria-label={labels.search[locale]}><PortalIcon name="search" size={18} /></button>
    <input name="q" type="search" placeholder={labels.search[locale]} aria-label={labels.searchPrompt[locale]} maxLength={120} required defaultValue={query} />
  </form>;
  const mapTitle = t("Peta Laman", "தள வரைபடம்");
  const faqTitle = t("Soalan Lazim", "அடிக்கடி கேட்கப்படும் கேள்விகள்");
  const accessTitle = t("Kebolehcapaian", "அணுகல்தன்மை");
  const tools = <div className="portal-tools">
    <button type="button" aria-label={mapTitle} onClick={() => sitemap.current?.showModal()}><PortalIcon name="tree" size={20} /></button>
    {contactPath && <Link href={href(contactPath)} onClick={dismiss} aria-label={t("Telefon Sekolah", "பள்ளித் தொலைபேசி")}><PortalIcon name="tel" size={20} /></Link>}
    <button type="button" aria-label={faqTitle} onClick={() => faq.current?.showModal()}><PortalIcon name="chat" size={20} /></button>
    {contactPath && <Link href={href(contactPath)} onClick={dismiss} aria-label={t("E-mel dan Hubungi Kami", "மின்னஞ்சல் மற்றும் தொடர்பு")}><PortalIcon name="mail" size={20} /></Link>}
  </div>;
  const close = <form method="dialog"><button type="submit" aria-label={t("Tutup", "மூடு")}><PortalIcon name="close" /></button></form>;
  const address = process.env.NEXT_PUBLIC_SCHOOL_ADDRESS;
  const privacy = t("Dasar Privasi", "தனியுரிமைக் கொள்கை");
  return (
    <div ref={root} className="school-ui" data-theme={theme} data-access={flags.join(" ")} lang={locale}
      onKeyDown={event => {
        if (event.key !== "Escape") return;
        const open = (event.target as HTMLElement).closest<HTMLDetailsElement>("details.portal-menu[open]");
        if (open) { event.preventDefault(); open.open = false; open.querySelector("summary")?.focus(); }
      }}>
      <a className="school-skip" href={"#" + id + "-main"}>{labels.skip[locale]}</a>
      <div id={id + "-top"} className="portal-bar">{tools}{preferences}{search}</div>
      <header className="portal-mast">
        <Link className="portal-logo" href={href("/")}>
          {process.env.NEXT_PUBLIC_SCHOOL_ARTWORK === "true" && <Image src="/school-crest.png" alt="" width={82} height={77} unoptimized loading="eager" />}
          <span>{t("Portal Rasmi", "அதிகாரப்பூர்வ இணையதளம்")}
            <strong lang="ms">{schoolName.ms}</strong>
            {schoolName.ta && <b lang="ta">{schoolName.ta}</b>}
          </span>
        </Link>
        {nav}
        <button type="button" className="portal-access" aria-label={accessTitle} aria-haspopup="dialog"
          onClick={() => accessibility.current?.showModal()}><PortalIcon name="access" size={28} /></button>
        <button type="button" className="portal-hamb" aria-label={t("Buka menu", "பட்டியைத் திற")} aria-haspopup="dialog"
          onClick={() => drawer.current?.showModal()}><PortalIcon name="menu" size={23} /></button>
      </header>
      <dialog ref={drawer} className="portal-dialog portal-drawer" aria-label={labels.menu[locale]}>
        {close}{nav}{search}{preferences}{tools}
      </dialog>
      <main id={id + "-main"} tabIndex={-1}>{children}</main>
      <footer className="portal-footer">
        <div>
          <div className="portal-legal">
            <button type="button" onClick={() => sitemap.current?.showModal()}>{mapTitle}</button>
            <button type="button" onClick={() => settings.current?.showModal()}>{privacy}</button>
            {siteLinks.activities && <Link href={href(siteLinks.activities)}>{t("Arkib", "பதிவுகள்")}</Link>}
            {contactPath && <Link href={href(contactPath)}>{labels.contact[locale]}</Link>}
          </div>
          {motto && <p lang="ta">{motto}</p>}
          {process.env.NEXT_PUBLIC_SCHOOL_VISITS === "true" && <VisitCounter locale={locale} />}
          <p>© 2026 {schoolName.ms}. {t("Hak cipta terpelihara.", "அனைத்து உரிமைகளும் பாதுகாக்கப்பட்டவை.")}</p>
          {process.env.NEXT_PUBLIC_SCHOOL_ARTWORK === "true" && <Image src="/school-campus.png" alt="" width={544} height={115} unoptimized />}
        </div>
        <div className="portal-resources">
          {siteLinks.calendar && <Link href={href(siteLinks.calendar)}>{t("Takwim Persekolahan", "பள்ளி நாட்காட்டி")}</Link>}
          {siteLinks.activities && <Link href={href(siteLinks.activities)}>{labels.archive[locale]}</Link>}
          {associationPath && <Link href={href(associationPath)}>{t("PIBG", "பெ.ஆ.ச.")}</Link>}
        </div>
        <div>
          <strong lang="ms">{schoolName.ms}</strong>
          {address && <p lang="ms"><PortalIcon name="pin" size={17} />{address}</p>}
          {contactPath && <Link href={href(contactPath)}><PortalIcon name="tel" size={17} />{t("Direktori Sekolah", "பள்ளித் தொடர்பு")}</Link>}
          <button type="button" onClick={() => root.current?.scrollIntoView({ block: "start" })}>
            {t("Kembali ke Atas", "மேலே செல்க")} <span aria-hidden="true">⌃</span>
          </button>
        </div>
      </footer>
      <dialog ref={accessibility} className="portal-dialog" aria-label={accessTitle}>
        {close}<h2>{accessTitle}</h2>
        {Object.entries(options).map(([key, text]) => (
          <button key={key} type="button" aria-pressed={flags.includes(key)} onClick={() =>
            setAccess((flags.includes(key) ? flags.filter(value => value !== key) : [...flags, key]).join(" "))
          }>{text[locale]}</button>
        ))}
      </dialog>
      <dialog ref={sitemap} className="portal-dialog portal-map" aria-label={mapTitle}>
        {close}<h2>{mapTitle}</h2>{nav}
      </dialog>
      <dialog ref={faq} className="portal-dialog" aria-label={faqTitle}>
        {close}<h2>{faqTitle}</h2>
        {address && <>
        <h3>{t("Di manakah sekolah ini?", "பள்ளி எங்கே உள்ளது?")}</h3>
        <p>{address}</p>
        </>}
        {siteLinks.activities && <>
          <h3>{t("Di manakah foto dan laporan sekolah?", "பள்ளிப் படங்களையும் அறிக்கைகளையும் எங்கே காணலாம்?")}</h3>
          <p><Link href={href("/galeri")} onClick={dismiss}>{labels.gallery[locale]}</Link> · <Link href={href(siteLinks.activities)} onClick={dismiss}>{labels.archive[locale]}</Link></p>
        </>}
      </dialog>
      <dialog ref={settings} className="portal-dialog" aria-label={privacy}>
        {close}<h2>{privacy}</h2>
        <p>{t("Pelayar anda menyimpan pilihan tema dan kebolehcapaian pada peranti ini. Pertanyaan carian dimasukkan dalam alamat halaman hasil carian.",
          "வண்ணத் தோற்றம் மற்றும் அணுகல்தன்மைத் தேர்வுகளை உங்களின் உலாவி இந்தச் சாதனத்தில் சேமிக்கிறது. தேடல் சொற்கள் முடிவுப் பக்கத்தின் முகவரியில் சேர்க்கப்படும்.")}</p>
        {contactPath && <Link href={href(contactPath)} onClick={dismiss}>{labels.contact[locale]}</Link>}
      </dialog>
    </div>
  );
}
