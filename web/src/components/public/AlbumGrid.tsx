"use client";

import { useEffect, useRef, type ReactNode } from "react";

// Remember the card's position within this tab, including when returning via
// browser Back. A shared link still works via the fragment without any state.
let lastCard: { id: string; list: string; top: number } | undefined;

export function AlbumGrid({ children }: { children: ReactNode }) {
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = location.pathname + location.search;
    const previous = lastCard;
    lastCard = undefined;
    const fragment = location.hash;
    if (!fragment && previous?.list !== list) return;
    const card = [...grid.current?.querySelectorAll<HTMLAnchorElement>("a.album-card") ?? []].find(link =>
      fragment ? "#" + encodeURIComponent(link.id) === fragment : link.id === previous?.id);
    if (!card) return;
    const frame = requestAnimationFrame(() => {
      card.focus({ preventScroll: true });
      if (previous?.id === card.id && previous.top < innerHeight && previous.top + card.offsetHeight > 0) {
        window.scrollBy({ top: card.getBoundingClientRect().top - previous.top, behavior: "instant" });
      } else card.scrollIntoView({ block: "center", behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return <div ref={grid} className="album-grid" onClickCapture={event => {
    const card = (event.target as HTMLElement).closest("a.album-card");
    if (!card || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    lastCard = { id: card.id, list: location.pathname + location.search, top: card.getBoundingClientRect().top };
  }}>{children}</div>;
}
