"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

type VisitTotal = { total: number; startedAt: string };
const storageKey = "school-visit-session";
const minimumRefreshMs = 60_000;

async function sessionKey() {
  const getKey = () => {
    const now = Date.now();
    const stored = localStorage.getItem(storageKey)?.split(".");
    const key = stored?.[0] && now - Number(stored[1]) < 60 * 60_000
      ? stored[0] : crypto.randomUUID();
    localStorage.setItem(storageKey, key + "." + now);
    return key;
  };
  if (navigator.locks) return navigator.locks.request(storageKey, getKey);
  return getKey();
}

export default function VisitCounter({ locale = "ms", enabled = true }: {
  locale?: "ms" | "ta";
  enabled?: boolean;
}) {
  const pathname = usePathname();
  const [result, setResult] = useState<VisitTotal | null>(null);

  useEffect(() => {
    if (!enabled || !pathname || window.self !== window.top || /^\/staff(?:\/|$)/u.test(pathname)) return;
    const controller = new AbortController();
    let activated = false;
    let lastRefresh = -minimumRefreshMs;
    let hiddenAt: number | undefined;

    async function load(record: boolean) {
      if (document.visibilityState !== "visible" || (document as Document & { prerendering?: boolean }).prerendering) return;
      if (record ? activated : !activated || performance.now() - lastRefresh < minimumRefreshMs) return;
      activated = true;
      lastRefresh = performance.now();
      try {
        const key = record ? await sessionKey().catch(() => undefined) : undefined;
        if (controller.signal.aborted) return;
        const response = await fetch("/api/visits", {
          method: key ? "POST" : "GET",
          headers: key ? { "Content-Type": "application/json" } : undefined,
          body: key ? JSON.stringify({ key, pathname }) : undefined,
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.ok && response.status !== 204) {
          const data: VisitTotal = await response.json();
          if (!controller.signal.aborted && Number.isSafeInteger(data.total) && Number.isFinite(Date.parse(data.startedAt))) {
            setResult(data);
          }
        }
      } catch {
        // Public content remains usable if the counter or temporary storage is unavailable.
      }
    }

    const onVisible = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = performance.now();
        return;
      }
      if (hiddenAt !== undefined && performance.now() - hiddenAt >= 30 * 60_000) activated = false;
      hiddenAt = undefined;
      void load(!activated);
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) activated = false;
      onVisible();
    };
    onVisible();
    document.addEventListener("visibilitychange", onVisible);
    document.addEventListener("prerenderingchange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", onVisible);
      document.removeEventListener("prerenderingchange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [enabled, pathname]);

  if (!enabled) return null;
  const tamil = locale === "ta";
  const started = result && new Intl.DateTimeFormat(tamil ? "ta-MY" : "ms-MY", {
    dateStyle: "long", timeZone: "Asia/Kuala_Lumpur",
  }).format(new Date(result.startedAt));
  const method = tamil
    ? `தொடக்கத் தேதி ${started}. 30 நிமிடச் செயலின்மைக்குப் பின் புதிய வருகை கணக்கிடப்படும்.`
    : `Sejak ${started}. Lawatan baharu dikira selepas 30 minit tanpa aktiviti.`;

  return (
    <span className="visit-counter" lang={locale}>
      {result && <span className="visit-counter-label">{tamil ? "மொத்த வருகைகள்" : "Jumlah Lawatan"}</span>}
      <span className="visit-counter-total" title={result ? method : undefined}
        aria-label={result ? `${new Intl.NumberFormat(locale).format(result.total)}. ${method}` : undefined}>
        {result && new Intl.NumberFormat(locale).format(result.total)}
      </span>
    </span>
  );
}