"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Locale } from "../../domain/public";
import { useSwipe } from "./useRotation";

type Photo = { src: string; thumbnail?: string; alt: string; caption: string; lang?: string };

export function PhotoViewer({ children, locale }: { children: ReactNode; locale: Locale }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLAnchorElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [index, setIndex] = useState(0);
  const [large, setLarge] = useState(false);
  const photo = photos[index];
  const caption = photo?.caption || photo?.alt;
  const captionId = useId();
  const sample = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);
  const [reading, setReading] = useState(false);
  useEffect(() => {
    const node = sample.current;
    if (!node) return;
    const observer = new ResizeObserver(() => {
      const overflow = node.scrollHeight > node.clientHeight + 1;
      setClipped(overflow);
      if (!overflow) setReading(false);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [index, caption]);
  const t = (ms: string, ta: string, en: string) => ({ ms, ta, en })[locale];
  function move(step: number) {
    if (!photos.length) return;
    setLarge(false);
    setReading(false);
    setIndex(i => (i + step + photos.length) % photos.length);
  }
  const swipe = useSwipe(move, !large && photos.length > 1);
  function zoom() {
    setReading(false);
    setLarge(!large);
    if (!large) requestAnimationFrame(() => {
      const pane = stage.current;
      if (!pane) return;
      pane.scrollLeft = (pane.scrollWidth - pane.clientWidth) / 2;
      pane.scrollTop = (pane.scrollHeight - pane.clientHeight) / 2;
      pane.focus({ preventScroll: true });
    });
  }
  return <div className="school-photo-viewer" onClick={event => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.defaultPrevented) return;
    const target = event.target as HTMLElement;
    const link = target.closest<HTMLAnchorElement>(".school-source-image > a, .edition-photos figure > a");
    if (!link) return;
    const group = link.closest(".school-source-gallery, .edition-photos") ?? event.currentTarget;
    const links = [...group.querySelectorAll<HTMLAnchorElement>(".school-source-image > a, .edition-photos figure > a")];
    const position = links.indexOf(link);
    if (position < 0) return;
    event.preventDefault();
    setPhotos(links.map(a => ({
      src: a.href, thumbnail: a.querySelector("img")?.currentSrc, alt: a.querySelector("img")?.alt ?? "", lang: a.lang || undefined,
      caption: a.closest("figure")?.querySelector("figcaption [data-source-caption], .edition-photos figcaption")?.textContent ?? "",
    })));
    setLarge(false);
    setReading(false);
    setIndex(position);
    // Pointer activation in WebKit can leave focus on the page body.
    // Make the actual thumbnail the dialog's native return target.
    opener.current = link;
    link.focus({ preventScroll: true });
    dialog.current?.showModal();
  }}>
    {children}
    <dialog ref={dialog} className="photo-lightbox" aria-label={t("Paparan foto", "படக் காட்சி", "Photo viewer")}
      onClose={() => {
        setPhotos([]);
        opener.current?.focus({ preventScroll: true });
        opener.current = null;
      }} onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}
      onKeyDown={e => {
        if (e.key === "+" || e.key === "-") {
          if ((e.key === "+") !== large && !e.ctrlKey && !e.metaKey) zoom();
          return;
        }
        if (large && e.target === stage.current) return; // Native arrows scroll the zoomed picture.
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          move(e.key === "ArrowLeft" ? -1 : 1);
        }
      }}>
      <div className="photo-controls">
        <button type="button" onClick={() => dialog.current?.close()}>{t("Tutup", "மூடு", "Close")} ×</button>
        <output>{index + 1} / {photos.length}</output>
        <button type="button" aria-pressed={large} onClick={zoom}>{large ? t("Kecilkan", "சிறிதாக்கு", "Zoom out") : t("Besarkan", "பெரிதாக்கு", "Zoom in")}</button>
      </div>
      {reading && <div className="photo-caption-full" id={captionId} tabIndex={0} role="region"
        aria-label={t("Keterangan foto", "பட விளக்கம்", "Photo caption")}>
        <p lang={photo?.lang}>{caption}</p>
      </div>}
      {photo && <div hidden={reading} className="photo-stage" key={index} ref={stage} data-zoom={large} {...swipe}
        role="group" tabIndex={large ? 0 : -1} aria-label={photo.caption || photo.alt || String(index + 1)}
        onPointerDown={event => {
          if (!large || event.pointerType !== "mouse" || event.button !== 0) return;
          const target = event.currentTarget;
          drag.current = { x: target.scrollLeft + event.clientX, y: target.scrollTop + event.clientY };
          target.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => {
          if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
          event.currentTarget.scrollTo(drag.current.x - event.clientX, drag.current.y - event.clientY);
        }}
        onLostPointerCapture={() => { drag.current = null; }}>
        {/* Fetch the original published file only when requested. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo.src} alt={photo.alt} lang={photo.lang} draggable={false}
          style={!large && photo.thumbnail ? { backgroundImage: "url(" + JSON.stringify(photo.thumbnail) + ")" } : undefined}
          onLoad={event => { event.currentTarget.dataset.loaded = "true"; }} />
      </div>}
      <div className="photo-controls">
        <button type="button" disabled={photos.length < 2} aria-label={t("Foto sebelumnya", "முந்தைய படம்", "Previous photo")} onClick={() => move(-1)}>←</button>
        <div className="photo-caption">
          <span key={index} ref={sample} lang={photo?.lang} aria-hidden={clipped}>{caption}</span>
          {clipped && <button type="button" aria-expanded={reading} aria-controls={reading ? captionId : undefined}
            onClick={() => setReading(!reading)}>
            {reading ? t("Lihat foto", "படம்", "View photo") : t("Keterangan", "விளக்கம்", "View caption")}
          </button>}
        </div>
        <button type="button" disabled={photos.length < 2} aria-label={t("Foto seterusnya", "அடுத்த படம்", "Next photo")} onClick={() => move(1)}>→</button>
      </div>
    </dialog>
  </div>;
}
