"use client";

import { useId, useRef, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import type { PublicNavigationItem } from "../../domain/public";
import { labels, localize, localizedHref, type Localized, type Locale } from "../../lib/public/content";

const themeEvent = "school-theme-change";
const themeKey = "sungai-buaya-theme";
type Theme = "navy" | "green";

function readTheme(): Theme {
  try {
    return localStorage.getItem(themeKey) === "green" ? "green" : "navy";
  } catch {
    return "navy";
  }
}

let selectedTheme: Theme | undefined;

function subscribe(callback: () => void) {
  window.addEventListener(themeEvent, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(themeEvent, callback);
    window.removeEventListener("storage", callback);
  };
}

function chooseTheme(theme: Theme) {
  try {
    localStorage.setItem(themeKey, theme);
    selectedTheme = undefined;
  } catch {
    selectedTheme = theme;
  }
  window.dispatchEvent(new Event(themeEvent));
}

const defaultNav: PublicNavigationItem[] = [
  { id: "home", href: "/", label: labels.home, children: [] },
  {
    id: "school", label: labels.school, children: [
      { id: "history", href: "/sejarah", label: labels.history, children: [] },
      { id: "environment", href: "/ekosistem", label: labels.ecosystem, children: [] },
      { id: "contact", href: "/direktori", label: labels.contact, children: [] },
    ],
  },
  { id: "activity", href: "/aktiviti", label: labels.activity, children: [] },
  { id: "panitia", href: "/panitia", label: { ms: "Panitia", ta: "பாடக் குழுக்கள்" }, children: [] },
  { id: "pibg", href: "/pibg", label: { ms: "PIBG", ta: "பெற்றோர் ஆசிரியர் சங்கம்" }, children: [] },
  { id: "notices", href: "/pengumuman", label: labels.notices, children: [] },
];

export function Words({ value, locale }: { value: Localized; locale: Locale }) {
  const { text, lang } = localize(value, locale);
  return <span lang={lang}>{text}</span>;
}

function closeOnEscape(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== "Escape") return;
  const open = (event.target as HTMLElement).closest("details[open]");
  if (!(open instanceof HTMLDetailsElement)) return;
  open.open = false;
  open.querySelector("summary")?.focus();
  event.stopPropagation();
}

type ChromeProps = {
  children: ReactNode;
  locale: Locale;
  schoolName: Localized;
  pathname: string;
  query?: string;
  navigation?: PublicNavigationItem[];
  footer?: ReactNode;
};

export function PublicChrome({ children, locale, schoolName, pathname, query, navigation = defaultNav, footer }: ChromeProps) {
  const theme = useSyncExternalStore(subscribe, () => selectedTheme ?? readTheme(), () => "navy");
  const mainId = useId();
  const disclosureGroup = useId();
  const searchId = useId();
  const mobileNav = useRef<HTMLDetailsElement>(null);
  const themeMenu = useRef<HTMLDetailsElement>(null);
  const searchMenu = useRef<HTMLDetailsElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const alternatePath = query ? pathname + "?q=" + encodeURIComponent(query) : pathname;

  function changeTheme(theme: Theme) {
    chooseTheme(theme);
    const panel = themeMenu.current;
    if (!panel) return;
    panel.open = false;
    panel.querySelector("summary")?.focus();
  }

  function renderNavigation(items: PublicNavigationItem[]): ReactNode {
    return items.map(({ id, href, label, children }) => {
      const current = pathname === href;
      const active = current || (href && href !== "/" && pathname.startsWith(href + "/"));
      const link = href && (
        <Link
          href={localizedHref(href, locale)}
          aria-current={current ? "page" : undefined}
          data-active={active || undefined}
          onClick={(event) => {
            if (mobileNav.current) mobileNav.current.open = false;
            const parentMenu = event.currentTarget.closest<HTMLDetailsElement>(".school-nav-group");
            if (parentMenu) parentMenu.open = false;
          }}
        >
          <Words value={label} locale={locale} />
        </Link>
      );
      return (
        <li key={id}>
          {children.length ? (
            <details className="school-nav-group">
              <summary><Words value={label} locale={locale} /><span aria-hidden="true">⌄</span></summary>
              <ul>
                {link && <li>{link}</li>}
                {renderNavigation(children)}
              </ul>
            </details>
          ) : link}
        </li>
      );
    });
  }

  const links = renderNavigation(navigation);

  return (
    <div className="school-ui" data-theme={theme} lang={locale} onKeyDown={closeOnEscape}>
      <a className="school-skip" href={"#" + mainId}><Words value={labels.skip} locale={locale} /></a>
      <header className="school-header">
        <div className="school-utility">
          <div className="school-wrap school-utility-row">
            <span className="school-utility-name"><Words value={labels.portal} locale={locale} /></span>
            <div className="school-utility-actions">
              <div className="school-languages" role="group" aria-label={locale === "ta" ? "மொழி" : "Bahasa"}>
                <Link href={alternatePath} lang="ms" aria-label="Bahasa Melayu" aria-current={locale === "ms" ? "true" : undefined}>
                  <span className="school-lang-long">Bahasa Melayu</span><span className="school-lang-short" aria-hidden="true">BM</span>
                </Link>
                <Link href={localizedHref(alternatePath, "ta")} lang="ta" aria-current={locale === "ta" ? "true" : undefined}>தமிழ்</Link>
              </div>
              <details className="school-disclosure" name={disclosureGroup} ref={themeMenu}>
                <summary><span className="school-theme-symbol" aria-hidden="true" /><Words value={labels.theme} locale={locale} /></summary>
                <div className="school-popover school-theme-options">
                  <button type="button" aria-pressed={theme === "navy"} onClick={() => changeTheme("navy")}>
                    <span className="school-swatch school-swatch-navy" aria-hidden="true" />
                    <Words value={{ ms: "Biru / Teal", ta: "நீலம் / பச்சை" }} locale={locale} />
                  </button>
                  <button type="button" aria-pressed={theme === "green"} onClick={() => changeTheme("green")}>
                    <span className="school-swatch school-swatch-green" aria-hidden="true" />
                    <Words value={{ ms: "Hijau / Emas", ta: "பச்சை / தங்கம்" }} locale={locale} />
                  </button>
                </div>
              </details>
              <details className="school-disclosure school-search-disclosure" name={disclosureGroup} ref={searchMenu} onToggle={() => {
                if (searchMenu.current?.open) searchInput.current?.focus();
              }}>
                <summary><span className="school-search-symbol" aria-hidden="true" /><Words value={labels.search} locale={locale} /></summary>
                <form className="school-popover school-search-popover" action="/carian" role="search">
                  {locale === "ta" && <input type="hidden" name="lang" value="ta" />}
                  <label htmlFor={searchId}><Words value={labels.searchPrompt} locale={locale} /></label>
                  <div className="school-form-row">
                    <input id={searchId} name="q" type="search" maxLength={120} required ref={searchInput} defaultValue={query} />
                    <button className="school-button" type="submit"><Words value={labels.search} locale={locale} /></button>
                  </div>
                </form>
              </details>
            </div>
          </div>
        </div>
        <div className="school-masthead">
          <div className="school-wrap school-brand">
            <Link className="school-brand-link" href={localizedHref("/", locale)}>
              <span className="school-brand-name" lang="ms">{schoolName.ms}</span>
              {schoolName.ta && <span className="school-brand-tamil" lang="ta">{schoolName.ta}</span>}
            </Link>
            <div className="school-brand-decoration" aria-hidden="true" />
          </div>
        </div>
        <nav className="school-nav" aria-label={locale === "ta" ? "முதன்மை வழிசெலுத்தல்" : "Navigasi utama"}>
          <div className="school-wrap">
            <ul className="school-large-nav">{links}</ul>
            <details className="school-mobile-nav" ref={mobileNav}>
              <summary><span className="school-menu-symbol" aria-hidden="true" /><Words value={labels.menu} locale={locale} /></summary>
              <ul>{links}</ul>
            </details>
          </div>
        </nav>
      </header>
      <main id={mainId} tabIndex={-1}>{children}</main>
      {footer}
    </div>
  );
}
