"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Locale, PublicImage } from "../../lib/public/content";
import { PortalIcon } from "./PortalIcon";
import { SchoolImage } from "./SchoolImage";

export function PortalBanner({ image, locale }: { image: PublicImage; locale: Locale }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [zoomed, setZoomed] = useState(false);
  const tamil = locale === "ta";
  const enlarge = tamil ? "பள்ளிப் பதாகையை பெரிதாக்கு" : "Besarkan panji sekolah";

  return (
    <>
      <figure className="portal-home-banner">
        <SchoolImage image={image} sizes="(min-width: 1440px) 1360px, 100vw" featured />
        <button type="button" className="portal-home-expand" aria-haspopup="dialog" aria-label={enlarge}
          onClick={() => dialog.current?.showModal()}>
          <PortalIcon name="expand" size={21} />
        </button>
      </figure>
      <dialog ref={dialog} className="portal-home-banner-view" aria-labelledby={title}
        onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
        onClose={() => setZoomed(false)}>
        <div className="portal-home-banner-content">
          <header className="portal-home-banner-tools">
            <h2 id={title}>{tamil ? "பள்ளிப் பதாகை" : "Panji sekolah"}</h2>
            <button type="button" onClick={() => dialog.current?.close()}>{tamil ? "மூடு" : "Tutup"}</button>
          </header>
          <div className="portal-home-banner-image" data-zoomed={zoomed} tabIndex={zoomed ? 0 : undefined}
            role={zoomed ? "region" : undefined} aria-labelledby={zoomed ? title : undefined}>
            <SchoolImage image={image} sizes="(min-width: 1480px) 1400px, 96vw" />
          </div>
          <div className="portal-home-banner-tools">
            <button type="button" aria-pressed={zoomed} onClick={() => setZoomed(!zoomed)}>
              {tamil ? "பெரிதாக்கு" : "Zum"}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}

export function PortalHomeDetails({ id, label, children }: { id: string; label: ReactNode; children: ReactNode }) {
  const detail = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function revealAnchor() {
      if (window.location.hash !== "#" + id || !detail.current) return;
      detail.current.open = true;
      detail.current.scrollIntoView();
    }
    revealAnchor();
    window.addEventListener("hashchange", revealAnchor);
    return () => window.removeEventListener("hashchange", revealAnchor);
  }, [id]);

  return (
    <details className="portal-home-details" id={id} ref={detail}>
      <summary>{label}</summary>
      <div className="portal-home-details-copy">{children}</div>
    </details>
  );
}

export function PortalHomeAnchor({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  return (
    <a href={"#" + id} className={className} onClick={() => {
      const section = document.getElementById(id);
      if (section instanceof HTMLDetailsElement) section.open = true;
    }}>{children}</a>
  );
}
