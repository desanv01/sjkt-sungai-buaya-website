"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { formatActivityDate, localizedHref, type Locale, type PublicImage } from "../../lib/public/content";
import { PortalIcon } from "./PortalIcon";
import { SchoolImage } from "./SchoolImage";

export type PortalStory = {
  title: string;
  date?: string;
  href: string;
  image: PublicImage;
  lang?: Locale;
};

const rotationMs = 7000;
const wrap = (index: number, count: number) => (index + count) % count;

export function PortalStories({ title, stories, locale }: { title: string; stories: PortalStory[]; locale: Locale }) {
  const id = useId();
  const section = useRef<HTMLElement>(null);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const lastSwipe = useRef(0);
  const [position, setPosition] = useState(0);
  const [paused, setPaused] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const count = stories.length;
  const current = count ? wrap(position, count) : 0;
  const tamil = locale === "ta";

  useEffect(() => {
    if (paused || count < 2) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const hover = window.matchMedia("(hover: hover)");
    const timer = window.setInterval(() => {
      const root = section.current;
      if (!root || document.hidden || motion.matches || root.closest('.school-ui[data-access~="quiet"]')) return;
      const { top, bottom } = root.getBoundingClientRect();
      if (top >= window.innerHeight || bottom <= 0 || document.querySelector("dialog[open]")) return;
      if (root.matches(":focus-within") || (hover.matches && root.matches(":hover"))) return;
      setPosition((previous) => wrap(previous + 1, count));
    }, rotationMs);
    return () => window.clearInterval(timer);
  }, [count, paused]);

  if (!count) return null;

  function jump(index: number) {
    const next = wrap(index, count);
    setPosition(next);
    setAnnouncement(stories[next].title);
  }

  const shown = [stories[current], ...(count > 1 ? [stories[wrap(current + 1, count)]] : [])];

  return (
    <section ref={section} className="portal-home-carousel" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <div className="portal-home-slides"
        onTouchStart={(event) => {
          const touch = event.touches[0];
          swipeStart.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
        }}
        onTouchEnd={(event) => {
          const start = swipeStart.current;
          swipeStart.current = null;
          const touch = event.changedTouches[0];
          if (!start || !touch || count < 2) return;
          const dx = touch.clientX - start.x;
          const dy = touch.clientY - start.y;
          if (Math.abs(dx) <= 45 || Math.abs(dx) <= Math.abs(dy)) return;
          lastSwipe.current = Date.now();
          jump(current + (dx < 0 ? 1 : -1));
        }}
        onTouchCancel={() => { swipeStart.current = null; }}
        onClickCapture={(event) => {
          if (event.detail > 0 && Date.now() - lastSwipe.current < 400) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}>
        {shown.map(({ title, date, href, image, lang }) => (
          <article className="portal-home-slide" key={href}>
            <Link href={localizedHref(href, locale)}>
              <SchoolImage image={image} sizes="(max-width: 639px) 100vw, (max-width: 959px) 48vw, 23vw" />
              <div className="portal-home-slide-copy">
                {date && <time dateTime={date}>{formatActivityDate(date, locale)}</time>}
                <h3 lang={lang ?? "ms"}>{title}</h3>
              </div>
            </Link>
          </article>
        ))}
      </div>
      {count > 1 && (
        <div className="portal-home-carousel-controls" role="group" aria-label={title}>
          <button className="portal-home-back" type="button" onClick={() => jump(current - 1)}
            aria-label={tamil ? "முந்தையது" : "Sebelum"}>
            <PortalIcon name="next" size={18} />
          </button>
          {stories.map(({ href, title }, index) => (
            <button className="portal-home-dot" key={href} type="button" aria-current={index === current ? "true" : undefined}
              aria-label={title} onClick={() => jump(index)} />
          ))}
          <button type="button" onClick={() => jump(current + 1)} aria-label={tamil ? "அடுத்து" : "Seterusnya"}>
            <PortalIcon name="next" size={18} />
          </button>
          <button type="button" onClick={() => setPaused((previous) => !previous)}
            aria-label={paused ? (tamil ? "இயக்கு" : "Main") : (tamil ? "இடைநிறுத்து" : "Jeda")}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={paused ? "M6 4l13 8-13 8z" : "M9 5v14m6-14v14"} />
            </svg>
          </button>
        </div>
      )}
      <p className="portal-home-visually-hidden" aria-live="polite">{announcement}</p>
    </section>
  );
}
