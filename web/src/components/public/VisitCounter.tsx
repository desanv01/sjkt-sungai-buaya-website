"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

type VisitTotal = { total: number; startedAt: string };
const storageKey = "school-visit-session";
const refreshMs = 45_000;
const sessionSeconds = 30 * 60;

async function sessionKey() {
  const getKey = () => {
    const read = () => document.cookie.split(/;\s*/).find(pair => pair.startsWith(storageKey + "="))?.split("=")[1];
    const previous = read();
    const key = previous && /^[a-f0-9-]{36}$/.test(previous) ? previous : crypto.randomUUID();
    // Expire even when the tab is closed. If cookies are blocked, only read the total.
    document.cookie = storageKey + "=" + key + "; Path=/; Max-Age=" + sessionSeconds + "; SameSite=Strict"
      + (location.protocol === "https:" ? "; Secure" : "");
    return read() === key ? key : undefined;
  };
  return navigator.locks ? navigator.locks.request(storageKey, getKey) : getKey();
}

export default function VisitCounter({ locale = "ms", enabled = true }: {
  locale?: "ms" | "ta" | "en";
  enabled?: boolean;
}) {
  const pathname = usePathname();
  const [result, setResult] = useState<VisitTotal | null>(null);
  const footer = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!enabled || !pathname || window.self !== window.top || /^\/(?:staff|admin|preview|editor)(?:\/|$)/iu.test(pathname)
      || [...new URLSearchParams(location.search).keys()].some(key => /^(?:preview|draft|editor|frame)$/i.test(key))) return;
    const controller = new AbortController();
    let lastActivity = -Infinity;
    let lastRead = -Infinity;
    let onScreen = false;
    let pending = false;
    let retryActivity = false;

    async function load(record: boolean) {
      if (document.visibilityState !== "visible" || (document as Document & { prerendering?: boolean }).prerendering) return;
      const now = Date.now();
      if (record ? now - lastActivity < 60_000 : !onScreen || now - lastRead < 30_000) return;
      if (pending) { retryActivity ||= record; return; }
      pending = true;
      lastRead = now;
      if (record) lastActivity = now;
      try {
        const key = record ? await sessionKey().catch(() => undefined) : undefined;
        if (controller.signal.aborted) return;
        const response = await fetch("/api/visits", {
          method: key ? "POST" : "GET",
          headers: key ? { "Content-Type": "application/json" } : undefined,
          body: key ? JSON.stringify({ key, pathname }) : undefined,
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
        });
        if (response.ok && response.status !== 204) {
          const data: VisitTotal = await response.json();
          if (!controller.signal.aborted && Number.isSafeInteger(data.total) && data.total >= 0 && Number.isFinite(Date.parse(data.startedAt))) {
            setResult(data);
          }
        } else if (response.status === 204) setResult(null);
      } catch {
        // An unavailable counter must never block the school page.
      } finally {
        pending = false;
        if (retryActivity && !controller.signal.aborted) { retryActivity = false; void load(true); }
      }
    }

    // Only a page visit or actual interaction extends the session. Polling never does.
    const interact = () => { void load(true); };
    const visible = () => { void load(Date.now() - lastActivity >= sessionSeconds * 1000); };
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      if (onScreen) void load(false);
    });
    if (footer.current) observer.observe(footer.current);
    const interval = window.setInterval(() => void load(false), refreshMs);
    const options = { signal: controller.signal, passive: true };
    for (const event of ["pointerdown", "keydown", "wheel", "touchstart"]) window.addEventListener(event, interact, options);
    document.addEventListener("visibilitychange", visible, options);
    document.addEventListener("prerenderingchange", visible, options);
    window.addEventListener("pageshow", visible, options);
    visible();
    return () => {
      controller.abort();
      observer.disconnect();
      window.clearInterval(interval);
    };
  }, [enabled, pathname]);
  if (!enabled) return null;
  const tamil = locale === "ta";
  const started = result && new Intl.DateTimeFormat(locale + "-MY", {
    dateStyle: "long", timeZone: "Asia/Kuala_Lumpur",
  }).format(new Date(result.startedAt));
  const method = tamil
    ? `தொடக்கத் தேதி ${started}. 30 நிமிடச் செயலின்மைக்குப் பின் புதிய வருகை கணக்கிடப்படும்.`
    : locale === "en" ? `Since ${started}. A new visit is counted after 30 minutes of inactivity.`
    : `Sejak ${started}. Lawatan baharu dikira selepas 30 minit tanpa aktiviti.`;

  return (
    <span className="visit-counter" ref={footer} lang={locale}>
      {result && <span className="visit-counter-label">{tamil ? "மொத்த வருகைகள்" : locale === "en" ? "Total visits" : "Jumlah Lawatan"}</span>}
      <span className="visit-counter-total">
        {result && new Intl.NumberFormat(locale).format(result.total)}
      </span>
      {result && <small>{method}</small>}
    </span>
  );
}