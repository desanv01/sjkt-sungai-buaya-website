"use client";

import { useEffect, useState } from "react";
import type { Locale } from "../../lib/public/content";

const day = 24 * 60 * 60 * 1000;
const hour = day / 24;
const minute = hour / 60;

export function SchoolCountdown({ at, sourceTime, locale }: { at: string; sourceTime?: string; locale: Locale }) {
  const [remaining, setRemaining] = useState<number | null>(null);
  useEffect(() => {
    const deadline = new Date(at).getTime();
    const update = () => setRemaining(Math.max(deadline - Date.now(), 0));
    update();
    if (deadline <= Date.now()) return;
    const timer = window.setInterval(() => {
      update();
      if (deadline <= Date.now()) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [at]);
  const duration = remaining ? [
    Math.floor(remaining / day),
    Math.floor(remaining % day / hour),
    Math.floor(remaining % hour / minute),
  ] : null;
  return (
    <p>
      <time dateTime={at}>{sourceTime ?? at} (MYT)</time>
      {remaining === 0 && <span>{locale === "ta" ? " நிகழ்வு முடிந்தது" : locale === "en" ? " · Event ended" : " · Acara telah berlalu"}</span>}
      {duration && <span>{locale === "ta"
        ? " · " + duration[0] + " நாட்கள் " + duration[1] + " மணி " + duration[2] + " நிமிடம்"
        : locale === "en" ? " · " + duration[0] + " d " + duration[1] + " h " + duration[2] + " min"
        : " · " + duration[0] + " hari " + duration[1] + " jam " + duration[2] + " minit"}</span>}
    </p>
  );
}
