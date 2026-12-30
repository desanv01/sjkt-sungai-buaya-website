"use client";

import { useContext, useId, useRef, useState } from "react";
import { formatActivityDate, localize, type Locale, type PublicImage } from "../../lib/public/content";
import { railCategory, railOrder } from "../../domain/home-rotation";
import { editionListings } from "../../lib/public/edition-listings";
import { EditionLink, EditionLinks } from "./EditionLinks";
import { PortalIcon } from "./PortalIcon";
import { SchoolImage } from "./SchoolImage";
import { useSchoolSettings } from "./SchoolSettings";
import { useRotation, useSwipe } from "./useRotation";

export type PortalStory = {
  title: string;
  date?: string;
  href: string;
  image?: PublicImage;
  placementId?: string;
  lang?: Locale;
};

const wrap = (index: number, count: number) => (index + count) % count;

export function PortalStories({ title, stories: archive, locale, category }: {
  title: string; stories: PortalStory[]; locale: Locale; category: "gallery" | "news";
}) {
  const edition = useContext(EditionLinks);
  const { settings } = useSchoolSettings();
  const rail = settings.rails[category];
  const heading = localize(rail.heading, locale);
  // A report or activity is stored as a section of news but belongs with achievements.
  const assigned = edition.stories.map(item => ({ ...item, category:railCategory(item) }));
  const currentPosts = editionListings(assigned, category).map(item => {
    const { text, lang } = localize(item.title, locale);
    return { title: text, lang, href: item.href, date: item.date, image: item.cover };
  });
  const candidates = new Map([...archive, ...currentPosts].map(item => [item.href, item]));
  const order = railOrder(rail,currentPosts.map(item=>item.href),archive.map(item=>item.href));
  const stories: PortalStory[] = order.flatMap(href => candidates.get(href) ?? []);
  const id = useId();
  const section = useRef<HTMLElement>(null);
  const [track, setTrack] = useState({ position: 0, from: 0, direction: 0 });
  const [announcement, setAnnouncement] = useState("");
  const count = stories.length;
  const current = count ? wrap(track.position, count) : 0;
  const columns = Math.min(count, rail.count);
  const pending = useRef<{ position: number } | null>(null);
  const t = (ms: string, en: string, ta: string) => ({ ms, en, ta })[locale];

  async function advance(index: number, announce = false, signal?: AbortSignal) {
    const next = wrap(index, count);
    const request = { position: next };
    pending.current = request;
    if (next !== current) {
      // Retain the current cards until the incoming covers are decoded. A slow or failed
      // image must not lock navigation, and a later selection supersedes this request.
      const incoming = Array.from({ length: columns }, (_, offset) => {
        const src = stories[wrap(next + offset, count)].image?.src;
        if (!src) return;
        const cover = new Image();
        cover.src = src;
        return cover.decode().catch(() => undefined);
      });
      let timer: number | undefined;
      await Promise.race([Promise.all(incoming), new Promise(resolve => { timer = window.setTimeout(resolve, 1500); })]);
      window.clearTimeout(timer);
      if (pending.current !== request || !section.current) return;
      if (signal?.aborted) {
        pending.current = null;
        return;
      }
      setTrack({ position: next, from: current, direction: Math.sign(index - current) });
      if (announce) setAnnouncement(stories[next].title);
    }
    pending.current = null;
  }
  const { automatic, paused, pause, quiet, progress, onFocusCapture } = useRotation(
    section, category, rail.seconds, count > 1 && rail.motion !== "none", current, signal => advance(current + 1, false, signal),
  );
  function jump(index: number) {
    pause(true);
    void advance(index, true);
  }
  const step = (delta: number) => jump((pending.current?.position ?? current) + delta);
  const swipe = useSwipe(step, count > 1);
  if (!count) return null;

  // The outgoing edge travels with the new cards. Keep it inert and out of the reading order.
  const motion = quiet || !track.direction || count === 1 ? "none" :
    wrap(track.from + track.direction, count) === current ? rail.motion : rail.motion === "slide" ? "fade" : rail.motion;
  const offsets = Array.from({ length: columns }, (_, i) => i);
  if (motion === "slide") offsets.push(track.direction > 0 ? -1 : columns);

  return (
    <section ref={section} className="portal-home-carousel" aria-labelledby={id}
      data-shared={category} onFocusCapture={onFocusCapture}>
      <h2 id={id} lang={heading.text ? heading.lang : locale}>
        {rail.href ? <EditionLink href={rail.href} locale={locale}>{heading.text || title}</EditionLink> : heading.text || title}
      </h2>
      <div className="portal-home-slides" data-count={columns} data-motion={motion} data-direction={track.direction}
        {...swipe}>
        {offsets.map(offset => {
          const { title, date, href, image, lang, placementId } = stories[wrap(current + offset, count)];
          const edge = offset < 0 || offset >= columns;
          return <article className="portal-home-slide" key={current + ":" + offset} data-slot={offset}
            data-source-placement={placementId} aria-hidden={edge || undefined} inert={edge}>
            <EditionLink href={href} locale={locale}>
              {image && <SchoolImage image={image} eager={Boolean(track.direction)} sizes="(max-width: 639px) 100vw, (max-width: 959px) 48vw, 23vw" />}
              <div className="portal-home-slide-copy">
                {date && <time data-part="date" dateTime={date}>{formatActivityDate(date, locale)}</time>}
                <h3 data-part="title" lang={lang ?? "ms"}>{title}</h3>
              </div>
            </EditionLink>
          </article>;
        })}
      </div>
      {automatic && <div className="school-rotation-progress" aria-hidden="true"><span ref={progress} /></div>}
      {count > 1 && (
        <div className="portal-home-carousel-controls" role="group" aria-labelledby={id}>
          <button className="portal-home-back" type="button" onClick={() => step(-1)}
            aria-label={t("Sebelum", "Previous", "முந்தையது")}>
            <PortalIcon name="next" size={18} />
          </button>
          {count <= 5 && stories.map(({ href, title }, index) => (
            <button className="portal-home-dot" key={href} type="button" aria-current={index === current || undefined}
              aria-label={title} onClick={() => jump(index)} />
          ))}
          <button type="button" onClick={() => step(1)} aria-label={t("Seterusnya", "Next", "அடுத்து")}>
            <PortalIcon name="next" size={18} />
          </button>
          <span className="school-rotation-position">{current + 1} / {count}</span>
          {automatic && <button type="button" className="school-rotation-toggle" onClick={() => pause(!paused)}
            aria-label={paused ? t("Main", "Play", "இயக்கு") : t("Jeda", "Pause", "இடைநிறுத்து")}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={paused ? "M6 4l13 8-13 8z" : "M9 5v14m6-14v14"} />
            </svg>
            {paused ? t("Main", "Play", "இயக்கு") : t("Jeda", "Pause", "இடைநிறுத்து")}
          </button>}
        </div>
      )}
      <p className="portal-home-visually-hidden" aria-live="polite">{announcement}</p>
    </section>
  );
}
