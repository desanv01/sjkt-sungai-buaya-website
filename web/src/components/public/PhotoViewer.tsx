"use client";
import { useRef, useState, type ReactNode } from "react";
import type { Locale } from "../../domain/public";

type Photo = { src: string; alt: string; caption: string };

export function PhotoViewer({ children, locale }: { children: ReactNode; locale: Locale }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const finger = useRef<number | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [index, setIndex] = useState(0);
  const [large, setLarge] = useState(false);
  const photo = photos[index];
  const t = (ms: string, ta: string) => locale === "ta" ? ta : ms;
  function move(step: number) {
    setLarge(false);
    setIndex(i => (i + step + photos.length) % photos.length);
  }
  return <div className="school-photo-viewer" onClick={event=>{
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const target = event.target as HTMLElement;
    const link = target.closest<HTMLAnchorElement>(".school-source-image > a");
    if (!link) return;
    const group = link.closest(".school-source-gallery") ?? event.currentTarget;
    const links = [...group.querySelectorAll<HTMLAnchorElement>(".school-source-image > a")];
    const position = links.indexOf(link);
    if (position < 0) return;
    event.preventDefault();
    setPhotos(links.map(a=>({src:a.href,alt:a.querySelector("img")?.alt ?? "",caption:a.closest("figure")?.querySelector("figcaption p")?.textContent ?? ""})));
    setLarge(false);
    setIndex(position);
    dialog.current?.showModal();
  }}>
    {children}
    <dialog ref={dialog} className="photo-lightbox" aria-label={t("Paparan foto","படக் காட்சி")}
      onClose={()=>setPhotos([])} onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close()}}
      onKeyDown={e=>{if(e.key==="ArrowLeft")move(-1);if(e.key==="ArrowRight")move(1)}}>
      <div className="photo-controls">
        <button type="button" onClick={()=>dialog.current?.close()}>{t("Tutup","மூடு")} ×</button>
        <output>{index+1} / {photos.length}</output>
        <button type="button" aria-pressed={large} onClick={()=>setLarge(v=>!v)}>{large?t("Kecilkan","சிறிதாக்கு"):t("Besarkan","பெரிதாக்கு")}</button>
      </div>
      {photo && <div className="photo-stage" data-zoom={large}
        onTouchStart={e=>{finger.current=e.touches.length===1?e.touches[0].clientX:null}}
        onTouchEnd={e=>{const dx=finger.current===null?0:e.changedTouches[0].clientX-finger.current;if(!large && Math.abs(dx)>48)move(dx<0?1:-1);finger.current=null}}>
        {/* Original published file on demand. Preserve the archive's visibility check. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo.src} alt={photo.alt}/>
      </div>}
      <div className="photo-controls">
        <button type="button" disabled={photos.length<2} aria-label={t("Foto sebelumnya","முந்தைய படம்")} onClick={()=>move(-1)}>←</button>
        <span>{photo?.caption || photo?.alt}</span>
        <button type="button" disabled={photos.length<2} aria-label={t("Foto seterusnya","அடுத்த படம்")} onClick={()=>move(1)}>→</button>
      </div>
    </dialog>
  </div>
}
