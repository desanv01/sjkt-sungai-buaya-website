"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Locale } from "../../lib/public/content";

const controls = {
  spacing: ["Jarak huruf", "Letter spacing", "எழுத்து இடைவெளி"],
  lines: ["Jarak baris", "Line spacing", "வரி இடைவெளி"],
  underline: ["Garis bawah pautan", "Underline links", "இணைப்புகளை அடிக்கோடிடு"],
  contrast: ["Kontras tinggi", "High contrast", "அதிக நிற வேறுபாடு"],
  grey: ["Skala kelabu", "Greyscale", "சாம்பல் நிறம்"],
  focus: ["Serlahkan fokus", "Highlight focus", "கவனத்தைத் தெளிவாக்கு"],
  pointer: ["Penuding besar", "Large pointer", "பெரிய சுட்டி"],
  guide: ["Panduan membaca", "Reading guide", "வாசிப்பு வழிகாட்டி"],
  quiet: ["Kurangkan gerakan", "Reduce motion", "இயக்கத்தைக் குறைக்கவும்"],
  stopped: ["Jeda semua tayangan", "Pause all slideshows", "அனைத்துக் காட்சிகளையும் இடைநிறுத்து"],
} as const;
const steps = ["small", "", "larger", "large", "largest"];
const labels = ["90%", "100%", "110%", "120%", "140%"];
export function accessFlags(value: string) {
  return value.split(" ").filter(key => key && (steps.includes(key) || Object.hasOwn(controls, key)));
}

function ReadAloud({ locale, root }: { locale: Locale; root: RefObject<HTMLElement | null> }) {
  const [voice, setVoice] = useState<SpeechSynthesisVoice>();
  const [playing, setPlaying] = useState(false);
  const active = useRef(false);
  const t = (ms: string, en: string, ta: string) => ({ ms, en, ta })[locale];
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const engine = window.speechSynthesis;
    const load = () => setVoice(engine.getVoices().find(v => v.localService && v.lang.split(/[-_]/)[0] === locale));
    load();
    engine.addEventListener("voiceschanged", load);
    return () => {
      engine.removeEventListener("voiceschanged", load);
      if (active.current) { active.current = false; engine.cancel(); }
    };
  }, [locale]);

  const [empty, setEmpty] = useState(false);
  function speak() {
    if (!voice) return;
    if (active.current) {
      active.current = false;
      speechSynthesis.cancel();
      setPlaying(false);
      return;
    }
    const nodes = root.current?.querySelectorAll<HTMLElement>("main :is(h1,h2,h3,p,li,figcaption)") ?? [];
    const text = [...nodes].filter(node => node.getClientRects().length && !node.closest("[aria-hidden=true], [inert], .portal-home-visually-hidden")
      && !node.querySelector("h1,h2,h3,p,li") && (node.querySelector("[lang]") ?? node).closest("[lang]")?.getAttribute("lang") === locale)
      .map(node => node.innerText.trim()).filter(Boolean);
    setEmpty(!text.length);
    if (!text.length) return;
    active.current = true;
    setPlaying(true);
    const finish = () => { active.current = false; setPlaying(false); };
    function next() {
      if (!active.current) return;
      const part = text.shift();
      if (!part) return finish();
      const speech = new SpeechSynthesisUtterance(part);
      speech.lang = locale;
      speech.voice = voice ?? null;
      speech.onend = next;
      speech.onerror = finish;
      speechSynthesis.speak(speech);
    }
    next();
  }
  return <div className="visitor-speech">
    <button type="button" disabled={!voice} onClick={speak}>
      {playing ? t("Hentikan bacaan", "Stop reading", "வாசிப்பை நிறுத்து") : t("Baca halaman", "Read page aloud", "பக்கத்தை வாசி")}
    </button>
    <small role="status">{!voice ? t("Tiada suara tempatan", "No on-device voice", "சாதனத்தில் குரல் இல்லை") + " · " + locale :
      empty ? t("Tiada teks dalam bahasa ini", "No text in this language", "இந்த மொழியில் உரை இல்லை") : voice.lang}</small>
  </div>;
}

export function VisitorAccess({ dialog, root, title, locale, flags, save, close, frame }: {
  dialog: RefObject<HTMLDialogElement | null>; root: RefObject<HTMLElement | null>;
  title: string; locale: Locale; flags: string[]; save: (value: string) => void; close: ReactNode; frame: boolean;
}) {
  const guide = useRef<HTMLDivElement>(null);
  const enabled = flags.includes("guide");
  useEffect(() => {
    if (!enabled) return;
    function move(y: number) {
      if (guide.current) guide.current.style.top = Math.max(root.current?.querySelector(".portal-mast")?.getBoundingClientRect().bottom ?? 0, Math.min(innerHeight - 5, y + 12)) + "px";
    }
    function point(event: PointerEvent) { move(event.clientY); }
    function focus(event: FocusEvent) {
      if (event.target instanceof HTMLElement) move(event.target.getBoundingClientRect().bottom);
    }
    window.addEventListener("pointermove", point);
    window.addEventListener("focusin", focus);
    return () => {
      window.removeEventListener("pointermove", point);
      window.removeEventListener("focusin", focus);
    };
  }, [enabled, root]);
  const t = (ms: string, en: string, ta: string) => ({ ms, en, ta })[locale];
  const level = steps.indexOf(flags.find(key => steps.includes(key)) ?? "");
  const scale = (delta: number) => save([...flags.filter(key => !steps.includes(key)), steps[level + delta]].join(" ").trim());
  function group(keys: (keyof typeof controls)[]) {
    return keys.map(key => <button key={key} data-option={key} type="button" aria-pressed={flags.includes(key)}
      onClick={() => save((flags.includes(key) ? flags.filter(value => value !== key) : [...flags, key]).join(" "))}>
      {controls[key][{ ms: 0, en: 1, ta: 2 }[locale]]}
    </button>);
  }
  return <>
    {enabled && <div className="visitor-guide" aria-hidden="true" ref={guide} />}
    <dialog ref={dialog} className="portal-dialog visitor-access" aria-label={title}>
      {close}
      <div className="visitor-options">
      <h2>{title}</h2>
      <fieldset><legend>{t("Teks", "Text", "உரை")}</legend>
        <div className="visitor-scale">
          <button type="button" disabled={!level} aria-label={t("Kecilkan teks", "Smaller text", "எழுத்தைச் சிறிதாக்கு")} onClick={() => scale(-1)}>A−</button>
          <output>{labels[level]}</output>
          <button type="button" disabled={level === steps.length - 1} aria-label={t("Besarkan teks", "Larger text", "எழுத்தைப் பெரிதாக்கு")} onClick={() => scale(1)}>A+</button>
        </div>
        {group(["spacing", "lines", "underline"])}
      </fieldset>
      <fieldset><legend>{t("Paparan", "Display", "காட்சி")}</legend>
        {group(["contrast", "grey", "focus", "pointer", "guide"])}
      </fieldset>
      <fieldset><legend>{t("Gerakan", "Motion", "இயக்கம்")}</legend>{group(["quiet", "stopped"])}</fieldset>
      {!frame && <ReadAloud key={locale} locale={locale} root={root} />}
      </div>
      <button type="button" className="visitor-reset" onClick={() => save("")}>
        {t("Tetapkan semula", "Reset settings", "மீட்டமை")}
      </button>
    </dialog>
  </>;
}
