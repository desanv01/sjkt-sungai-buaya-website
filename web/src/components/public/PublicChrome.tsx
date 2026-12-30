"use client";

import { usePathname, useRouter } from "next/navigation";
import { useSchoolSettings } from "./SchoolSettings";
import { MotionPreference } from "./useRotation";
import { VisitorAccess, accessFlags } from "./VisitorAccess";
import { phoneHref, SchoolContact } from "./SchoolContact";
import VisitCounter from "./VisitCounter";
import Image from "next/image";
import Link from "next/link";
import { PortalTextValue, PortalArtwork } from "./PortalFields";
import { useEffect, useId, useRef, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import type { PublicNavigationItem } from "../../domain/public";
import { labels, localize, localizedHref, type Localized, type Locale, type PublicSiteLinks } from "../../lib/public/content";
import { PortalIcon } from "./PortalIcon";

import { activeScheme, designVariables, foreground, isPalette, paletteKeys, paletteNames, presets, resolveScheme } from "@/domain/appearance";

const languageKey = "sungai-buaya-language";
let pendingLanguage: Locale | undefined;
function keepSelection(path: string, lang: Locale) {
  const next = new URL(localizedHref(path, lang), location.origin);
  const current = new URLSearchParams(location.search);
  for (const key of ["q", "album", "tahun", "year", "page", "halaman"]) {
    const value = current.get(key);
    if (value && value.length <= 512 && !next.searchParams.has(key)) next.searchParams.set(key, value);
  }
  return next.pathname + next.search + location.hash;
}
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
    try {
      if (next) localStorage.setItem(item, next);
      else localStorage.removeItem(item);
      memory.delete(item);
    }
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
  languagePath?: string;
  navigation: PublicNavigationItem[];
  siteLinks: PublicSiteLinks;
};

function revealFragment(shell: HTMLElement, fragment: string) {
  if (!fragment) return;
  let id: string;
  try { id = decodeURIComponent(fragment.slice(1)); } catch { return; }
  const target = document.getElementById(id);
  if (!target || !shell.contains(target) || target.closest("dialog:not([open])")) return;
  // A deep link can identify a gallery inside a collapsed archive.
  for (let parent: HTMLElement | null = target; parent; parent = parent.parentElement) {
    if (parent instanceof HTMLDetailsElement) parent.open = true;
    if (parent === shell) break;
  }
  const focus = target instanceof HTMLDetailsElement ? target.querySelector("summary") ?? target : target;
  if (focus.tabIndex < 0) focus.tabIndex = -1;
  focus.focus({ preventScroll: true });
  target.scrollIntoView({ block: "start" });
}

export function PublicChrome({ children, editionLang, locale, schoolName, pathname, query, languagePath, navigation, siteLinks, motto }: ChromeProps) {
  const router = useRouter();
  const { settings: defaults, frame, publishedAt } = useSchoolSettings();
  const staffPage = usePathname()?.startsWith("/staff/") ?? false;
  const inFrame = frame || staffPage;
  const [storedTheme, setTheme] = usePreference("theme", "");
  const experiment = useSyncExternalStore(subscribe,
    () => document.documentElement.dataset.previewPalette ?? "", () => "");
  const choice = inFrame ? experiment : storedTheme;
  const theme = isPalette(choice) ? choice : defaults.theme;
  const scheme = resolveScheme(activeScheme(defaults, choice));
  const base = presets[theme];
  const heading = scheme.ink === base.ink && scheme.mist === base.mist
    ? ({ johor:"#282768", navy:"#103853", green:"#154932" } as Partial<Record<typeof theme,string>>)[theme] : undefined;
  const style = {
    "--scheme-bar":scheme.bar, "--scheme-on-bar":foreground(scheme.bar),
    "--scheme-ink":scheme.ink, "--scheme-head":heading ?? scheme.ink,
    "--scheme-link":scheme.link, "--scheme-accent":scheme.accent,
    "--scheme-on-accent":foreground(scheme.accent), "--scheme-mist":scheme.mist,
    ...designVariables(scheme),
  } as CSSProperties;
  const [access, setAccess] = usePreference("access", "");
  const flags = accessFlags(access);
  const root = useRef<HTMLDivElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const accessibility = useRef<HTMLDialogElement>(null);
  const sitemap = useRef<HTMLDialogElement>(null);
  const faq = useRef<HTMLDialogElement>(null);
  const settings = useRef<HTMLDialogElement>(null);
  const id = useId();
  const alternate = languagePath ?? (query ? pathname + "?q=" + encodeURIComponent(query) : pathname);
  const t = (ms: string, ta: string, en: string) => ({ ms, ta, en })[locale];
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

  useEffect(() => {
    if (inFrame || window.self !== window.top) return;
    if (pendingLanguage === locale) {
      pendingLanguage = undefined;
      const toggle = root.current?.querySelector<HTMLElement>(".portal-bar .portal-prefs summary");
      (toggle?.getClientRects().length ? toggle : root.current?.querySelector<HTMLElement>(".portal-hamb"))?.focus({ preventScroll: true });
      return;
    }
    if (new URLSearchParams(location.search).has("lang")) return;
    let selected = memory.get(languageKey);
    try { selected ??= localStorage.getItem(languageKey) ?? undefined; } catch { /* Device storage is optional. */ }
    if ((selected === "en" || selected === "ta") && selected !== locale) {
      router.replace(keepSelection(alternate, selected), { scroll: false });
    }
  }, [alternate, inFrame, locale, router]);

  // The shared App Router layout survives in-place language switches.
  useEffect(() => {
    const html = document.documentElement;
    const previous = html.lang;
    html.lang = locale;
    return () => { html.lang = previous; };
  }, [locale]);

  useEffect(() => {
    const shell = root.current;
    if (!shell) return;
    const show = () => revealFragment(shell, window.location.hash);
    const frame = requestAnimationFrame(show);
    window.addEventListener("hashchange", show);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", show);
    };
  }, [pathname, locale]);

  useEffect(() => {
    const shell = root.current;
    function outside(event: Event) {
      if (!(event.target instanceof Node)) return;
      for (const menu of shell?.querySelectorAll<HTMLDetailsElement>("details.portal-menu[open]") ?? []) {
        // Collapsing an in-flow disclosure on pointerdown can move the button before click lands.
        if (!menu.closest("dialog") && !menu.contains(event.target)) menu.open = false;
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

  function openTool(panel: HTMLDialogElement | null) {
    // Closing the drawer first lets native focus restoration return to the hamburger.
    dismiss();
    panel?.showModal();
  }

  function links(items: PublicNavigationItem[], depth = 0): ReactNode {
    return items.map(item => {
      const { children, href: path, label } = item;
      const name = <Words value={label} locale={locale} />;
      const icon = (depth === 0 || item.icon) && <PortalIcon name={item.icon ?? icons[path ?? ""] ?? "world"} />;
      const link = path && (
        <Link data-edit-tool="navigation" data-edit-field="menu" data-edit-path={item.id} href={href(path)} onClick={dismiss} target={item.newTab ? "_blank" : undefined}
          rel={item.newTab ? "noopener noreferrer" : undefined} aria-current={pathname === path ? "page" : undefined}
          data-active={path !== "/" && pathname.startsWith(path + "/") || undefined}>
          {!children.length && icon}{name}{item.newTab && <span aria-label={t("Tab baharu", "புதிய தாவல்", "New tab")}>↗</span>}
        </Link>
      );
      return <li key={item.id}>{children.length ? (
        <details className="portal-menu" name={depth === 0 ? id : undefined}>
          <summary>{icon}<span data-edit-tool="navigation" data-edit-field="menu" data-edit-path={item.id}>{name}</span><PortalIcon name="down" size={13} /></summary>
          <ul>{link && <li>{link}</li>}{links(children, depth + 1)}</ul>
        </details>
      ) : link}</li>;
    });
  }

  const nav = <nav aria-label={t("Navigasi utama", "முதன்மை வழிசெலுத்தல்", "Main navigation")}><ul>{links(navigation)}</ul></nav>;
  const preferences = <div className="portal-prefs">
    <details className="portal-menu" name={id}>
      <summary>{t("Bahasa Melayu", "தமிழ்", "English")} <PortalIcon name="down" size={13} /></summary>
      <div>
        {(["ms", "en", "ta"] as const).map(lang => (
          <Link key={lang} href={localizedHref(alternate, lang)} lang={lang} aria-current={(editionLang ?? locale) === lang || undefined}
            onClick={event => {
              if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              const summary = event.currentTarget.closest("details")?.querySelector("summary");
              dismiss();
              if (inFrame) return;
              try { localStorage.setItem(languageKey, lang); memory.delete(languageKey); }
              catch { memory.set(languageKey, lang); }
              if (lang === locale) { summary?.focus(); return; }
              pendingLanguage = lang;
              router.push(keepSelection(alternate, lang), { scroll: false });
            }}>
            {{ ms: "Bahasa Melayu", en: "English", ta: "தமிழ்" }[lang]}
          </Link>
        ))}
      </div>
    </details>
    <details className="portal-menu" name={id}>
      <summary><PortalIcon name="palette" size={17} />{labels.theme[locale]}<PortalIcon name="down" size={13} /></summary>
      <div className="portal-palettes">{inFrame ?
        <span>{t("Gunakan panel tema editor.", "தொகுப்பியின் தோற்றப் பலகையைப் பயன்படுத்தவும்.", "Use the editor’s appearance panel.")}</span> :
        (["school", ...paletteKeys] as const).map(key => {
          const sample = activeScheme(defaults, key);
          return <button key={key} type="button" data-palette={key}
            style={{"--swatch-bar":sample.bar,"--swatch-accent":sample.accent} as CSSProperties}
            aria-pressed={key === "school" ? !isPalette(choice) : choice === key}
            onClick={event => {
              setTheme(key === "school" ? "" : key);
              const menu = event.currentTarget.closest("details");
              if (menu) { menu.open = false; menu.querySelector("summary")?.focus(); }
            }}>{key === "school"
              ? t("Ikut tema sekolah", "பள்ளியின் இயல்புநிலையைப் பின்பற்று", "Follow school default")
              : paletteNames[key][locale]}</button>
        })}</div>
    </details>
  </div>;
  const search = <form className="portal-search" action="/carian" role="search" aria-label={labels.searchPrompt[locale]}>
    {locale !== "ms" && <input type="hidden" name="lang" value={locale} />}
    <button type="submit" aria-label={labels.search[locale]}><PortalIcon name="search" size={18} /></button>
    <input name="q" type="search" placeholder={labels.search[locale]} aria-label={labels.searchPrompt[locale]} maxLength={120} pattern={String.raw`.*\S.*`} title={labels.searchPrompt[locale]} required defaultValue={query} />
  </form>;
  const mapTitle = t("Peta Laman", "தள வரைபடம்", "Site map");
  const faqTitle = t("Soalan Lazim", "அடிக்கடி கேட்கப்படும் கேள்விகள்", "Frequently asked questions");
  const accessTitle = t("Kebolehcapaian", "அணுகல்தன்மை", "Accessibility");
  const tools = <div className="portal-tools">
    <button type="button" aria-label={mapTitle} onClick={() => openTool(sitemap.current)}><PortalIcon name="tree" size={20} /></button>
    {phoneHref(defaults.phone) && <a data-edit-tool="contact" data-edit-field="phone" href={phoneHref(defaults.phone)} onClick={dismiss} aria-label={t("Telefon Sekolah", "பள்ளித் தொலைபேசி", "School phone")}><PortalIcon name="tel" size={20} /></a>}
    <button type="button" aria-label={faqTitle} onClick={() => openTool(faq.current)}><PortalIcon name="chat" size={20} /></button>
    {defaults.email && <a data-edit-tool="contact" data-edit-field="email" href={"mailto:" + defaults.email} onClick={dismiss} aria-label={t("E-mel sekolah", "பள்ளி மின்னஞ்சல்", "School email")}><PortalIcon name="mail" size={20} /></a>}
    {contactPath && (!defaults.phone || !defaults.email) && <Link data-edit-tool="contact" data-edit-field="address" href={href(contactPath)} onClick={dismiss} aria-label={labels.contact[locale]}><PortalIcon name="contact" size={20} /></Link>}
  </div>;
  const close = <form method="dialog"><button type="submit" aria-label={t("Tutup", "மூடு", "Close")}><PortalIcon name="close" /></button></form>;
  const address = defaults.address.trim() || process.env.NEXT_PUBLIC_SCHOOL_ADDRESS;
  const name = defaults.name.ms.trim() || schoolName.ms;
  const english = locale === "en" && defaults.name.en.trim();
  const tamil = defaults.name.ta.trim() || schoolName.ta;
  const updated = publishedAt && new Intl.DateTimeFormat(locale+"-MY",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kuala_Lumpur"}).format(new Date(publishedAt));
  const privacy = t("Dasar Privasi", "தனியுரிமைக் கொள்கை", "Privacy policy");
  return (
    <MotionPreference.Provider value={{ quiet: flags.includes("quiet"), stopped: flags.includes("stopped") }}>
    <div ref={root} className="school-ui" data-theme={theme} style={style} data-heading={scheme.heading} data-access={flags.join(" ")} lang={locale}
      data-body={scheme.body} data-tamil={scheme.tamil} data-layout={scheme.layout}
      data-cards={scheme.cards} data-links={scheme.links} data-width={scheme.width}
      onClickCapture={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        const anchor = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
        if (!anchor?.hash || anchor.target || anchor.origin !== location.origin || anchor.pathname !== location.pathname || anchor.search !== location.search) return;
        // Next Link may push a same-page hash without a hashchange event.
        const shell = event.currentTarget;
        requestAnimationFrame(() => { if (shell.isConnected) revealFragment(shell, anchor.hash); });
      }}
      onKeyDown={event => {
        if (event.key !== "Escape") return;
        const open = (event.target as HTMLElement).closest<HTMLDetailsElement>("details.portal-menu[open]");
        if (open) { event.preventDefault(); open.open = false; open.querySelector("summary")?.focus(); }
      }}>
      <a className="school-skip" href={"#" + id + "-main"}>{labels.skip[locale]}</a>
      <div id={id + "-top"} className="portal-bar" role="region" aria-label={t("Alatan portal", "இணையதளக் கருவிகள்", "Portal tools")}>{tools}{preferences}{search}</div>
      <header className="portal-mast" tabIndex={-1}>
        <Link data-shared="identity" className="portal-logo" href={href("/")}>
          {process.env.NEXT_PUBLIC_SCHOOL_ARTWORK === "true" && <Image src={defaults.crest || "/school-crest.png"} alt={defaults.crest ? defaults.crestAlt[locale] || defaults.crestAlt.ms : ""} width={82} height={77} unoptimized={Boolean(defaults.crest)} loading="eager" />}
          <span><PortalTextValue field="label" locale={locale} initial={t("Portal Rasmi", "அதிகாரப்பூர்வ இணையதளம்", "Official portal")} />
            <strong data-edit-tool="identity" data-edit-field="name" lang={english ? "en" : "ms"}>{english || name}</strong>
            {tamil && <b lang="ta" data-edit-tool="identity" data-edit-field="name">{tamil}</b>}
          </span>
        </Link>
        {nav}
        <button type="button" className="portal-access" aria-label={accessTitle} aria-haspopup="dialog"
          onClick={() => accessibility.current?.showModal()}><PortalIcon name="access" size={28} /></button>
        <button type="button" className="portal-hamb" aria-label={t("Buka menu", "பட்டியைத் திற", "Open menu")} aria-haspopup="dialog"
          onClick={() => drawer.current?.showModal()}><PortalIcon name="menu" size={23} /></button>
      </header>
      <dialog ref={drawer} className="portal-dialog portal-drawer" aria-label={labels.menu[locale]}>
        {close}{nav}{search}{preferences}{tools}
      </dialog>
      <main id={id + "-main"} tabIndex={-1}>{children}</main>
      <footer data-shared="contact" className="portal-footer">
        <div>
          <div className="portal-legal">
            <button type="button" onClick={() => sitemap.current?.showModal()}>{mapTitle}</button>
            <button type="button" onClick={() => settings.current?.showModal()}>{privacy}</button>
            {siteLinks.activities && <Link data-edit-tool="navigation" data-edit-field="footer" data-edit-path={siteLinks.activities} href={href(siteLinks.activities)}>{t("Arkib", "பதிவுகள்", "Archive")}</Link>}
            {contactPath && <Link data-edit-tool="navigation" data-edit-field="footer" data-edit-path={contactPath} href={href(contactPath)}>{labels.contact[locale]}</Link>}
          </div>
          {motto && <p lang="ta"><PortalTextValue field="motto" locale="ta" initial={motto}/></p>}
          {process.env.NEXT_PUBLIC_SCHOOL_VISITS === "true" && defaults.counter && <VisitCounter enabled={!inFrame} locale={locale} />}
          {updated && <small>{t("Laman utama dikemas kini", "முகப்புப் பக்கப் புதுப்பிப்பு", "Homepage updated")} <time dateTime={publishedAt}>{updated}</time> MYT</small>}
          <p>© {new Date().getFullYear()} <span data-edit-tool="identity" data-edit-field="name" lang="ms">{name}</span>. {t("Hak cipta terpelihara.", "அனைத்து உரிமைகளும் பாதுகாக்கப்பட்டவை.", "All rights reserved.")}</p>
          {process.env.NEXT_PUBLIC_SCHOOL_ARTWORK === "true" && <PortalArtwork field="artwork" locale={locale} sizes="(max-width: 959px) min(100vw, 520px), 42vw"><Image src="/school-campus.png" alt="" width={1200} height={400} sizes="(max-width: 959px) min(100vw, 520px), 42vw" /></PortalArtwork>}
        </div>
        <div className="portal-resources">
          {siteLinks.calendar && <Link data-edit-tool="navigation" data-edit-field="footer" data-edit-path={siteLinks.calendar} href={href(siteLinks.calendar)}>{t("Takwim Persekolahan", "பள்ளி நாட்காட்டி", "School calendar")}</Link>}
          {siteLinks.activities && <Link data-edit-tool="navigation" data-edit-field="footer" data-edit-path={siteLinks.activities} href={href(siteLinks.activities)}>{labels.archive[locale]}</Link>}
          {associationPath && <Link data-edit-tool="navigation" data-edit-field="footer" data-edit-path={associationPath} href={href(associationPath)}>{t("PIBG", "பெ.ஆ.ச.", "PTA")}</Link>}
        </div>
        <div>
          <strong data-edit-tool="identity" data-edit-field="name" lang={english ? "en" : "ms"}>{english || name}</strong>
          <SchoolContact locale={locale} />
          {contactPath && <Link data-edit-tool="navigation" data-edit-field="footer" data-edit-path={contactPath} href={href(contactPath)}><PortalIcon name="contact" size={17} />{t("Direktori Sekolah", "பள்ளித் தொடர்பு", "School directory")}</Link>}
          <button type="button" onClick={() => {
            root.current?.querySelector<HTMLElement>(".portal-mast")?.focus({ preventScroll: true });
            root.current?.scrollIntoView({ block: "start" });
          }}>
            {t("Kembali ke Atas", "மேலே செல்க", "Back to top")} <span aria-hidden="true">⌃</span>
          </button>
        </div>
      </footer>
      <VisitorAccess dialog={accessibility} root={root} locale={locale} flags={flags} save={setAccess}
        close={close} title={accessTitle} frame={inFrame} />
      <dialog ref={sitemap} className="portal-dialog portal-map" aria-label={mapTitle}>
        {close}<h2>{mapTitle}</h2>{nav}
      </dialog>
      <dialog ref={faq} className="portal-dialog" aria-label={faqTitle}>
        {close}<h2>{faqTitle}</h2>
        {address && <>
        <h3>{t("Di manakah sekolah ini?", "பள்ளி எங்கே உள்ளது?", "Where is the school?")}</h3>
        <p>{address}</p>
        </>}
        {siteLinks.activities && <>
          <h3>{t("Di manakah foto dan laporan sekolah?", "பள்ளிப் படங்களையும் அறிக்கைகளையும் எங்கே காணலாம்?", "Where can I find school photos and reports?")}</h3>
          <p><Link href={href("/galeri")} onClick={dismiss}>{labels.gallery[locale]}</Link> · <Link href={href(siteLinks.activities)} onClick={dismiss}>{labels.archive[locale]}</Link></p>
        </>}
      </dialog>
      <dialog ref={settings} className="portal-dialog" aria-label={privacy}>
        {close}<h2>{privacy}</h2>
        <p>{t("Pelayar anda menyimpan pilihan bahasa, tema dan kebolehcapaian pada peranti ini. Pertanyaan carian dimasukkan dalam alamat halaman hasil carian.", "மொழி, வண்ணத் தோற்றம் மற்றும் அணுகல்தன்மைத் தேர்வுகளை உங்களின் உலாவி இந்தச் சாதனத்தில் சேமிக்கிறது. தேடல் சொற்கள் முடிவுப் பக்கத்தின் முகவரியில் சேர்க்கப்படும்.", "Your browser stores language, theme and accessibility preferences on this device. Search terms appear in the results page address.")}</p>
        {process.env.NEXT_PUBLIC_SCHOOL_VISITS === "true" && defaults.counter && !inFrame &&
          <p>{t("Kuki pihak pertama menyimpan kod rawak selama 30 minit untuk mengelakkan pengiraan lawatan berulang.", "ஒரே வருகையை மீண்டும் எண்ணாமல் இருக்க, இந்தத் தளம் ஒரு சீரற்ற குறியீட்டை 30 நிமிடங்களுக்கு குக்கியில் சேமிக்கிறது.", "This site uses a first-party cookie with a random code for 30 minutes to avoid counting the same visit twice.")}</p>}
        {contactPath && <Link href={href(contactPath)} onClick={dismiss}>{labels.contact[locale]}</Link>}
      </dialog>
    </div>
    </MotionPreference.Provider>
  );
}
