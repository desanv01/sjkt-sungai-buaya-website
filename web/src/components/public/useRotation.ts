"use client";

import { createContext, useContext, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore,
  type FocusEvent, type MouseEvent, type RefObject, type TouchEvent } from "react";
import { useSchoolSettings } from "./SchoolSettings";

export const MotionPreference = createContext({ quiet: false, stopped: false });
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)");
function watch(callback: () => void) {
  const query = reduced();
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

type RotationArea = "banner" | "news" | "gallery";

export function useRotation(
  root: RefObject<HTMLElement | null>, area: RotationArea, seconds: number, enabled: boolean, position: number,
  advance: (signal?: AbortSignal) => void,
) {
  const { editing, settings, frame } = useSchoolSettings();
  const progress = useRef<HTMLSpanElement>(null);
  const visitor = useContext(MotionPreference);
  const deviceQuiet = useSyncExternalStore(watch, () => reduced().matches, () => false);
  const [paused, pause] = useState(false);
  const quiet = editing || settings.quiet || deviceQuiet || visitor.quiet;
  const automatic = enabled && !quiet && !visitor.stopped;
  const step = useEffectEvent(advance);

  useEffect(() => {
    if (!frame || window.parent === window) return;
    function test(event: MessageEvent) {
      if (event.origin !== location.origin || event.source !== window.parent ||
        event.data?.type !== "school-motion-test" || event.data.area !== area) return;
      root.current?.scrollIntoView({ block: "center", behavior: "instant" });
      if (!editing && enabled) step();
    }
    window.addEventListener("message", test);
    // A loaded frame may still be showing the editing canvas. Acknowledge
    // only after this visitor row has committed its date-filtered content.
    if (!editing) window.parent.postMessage({ type: "school-motion-ready", area, enabled, quiet }, location.origin);
    return () => window.removeEventListener("message", test);
  }, [area, editing, enabled, frame, quiet, root]);

  // The bar is the timer. Its elapsed time freezes with the row, including
  // while a modal is open or the row is outside the viewport.
  useEffect(() => {
    const element = root.current;
    const bar = progress.current;
    if (!automatic || paused || !element || !bar) return;
    const clock = bar.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
      { duration: seconds * 1000, fill: "both" });
    clock.pause();
    let visible = false;
    let pending: AbortController | undefined;
    const hover = window.matchMedia("(hover: hover)");
    const blocked = () => !visible || document.hidden || (hover.matches && element.matches(":hover"))
      || !!document.querySelector("dialog[open], details.portal-menu[open]");
    function sync() {
      if (blocked()) {
        if (pending || clock.playState === "finished") {
          pending?.abort();
          pending = undefined;
          clock.currentTime = 0;
        }
        clock.pause();
      } else if (clock.playState !== "running" && !pending) clock.play();
    }
    clock.onfinish = () => {
      if (!blocked()) {
        pending = new AbortController();
        step(pending.signal);
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(element);
    const dialogs = new MutationObserver(sync);
    dialogs.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });
    document.addEventListener("visibilitychange", sync);
    element.addEventListener("pointerenter", sync);
    element.addEventListener("pointerleave", sync);
    return () => {
      pending?.abort();
      clock.onfinish = null;
      clock.cancel();
      observer.disconnect();
      dialogs.disconnect();
      document.removeEventListener("visibilitychange", sync);
      element.removeEventListener("pointerenter", sync);
      element.removeEventListener("pointerleave", sync);
    };
  }, [automatic, paused, root, seconds, position]);

  function onFocusCapture(event: FocusEvent<HTMLElement>) {
    if (event.target.matches(":focus-visible")) pause(true);
  }
  return { automatic, paused, pause, quiet, progress, onFocusCapture };
}

export function useSwipe(move: (delta: number) => void, enabled: boolean) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const ignoreUntil = useRef(0);
  return {
    onTouchStart(event: TouchEvent) {
      const touch = event.touches[0];
      start.current = enabled && event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
    },
    onTouchCancel() { start.current = null; },
    onTouchEnd(event: TouchEvent) {
      const origin = start.current;
      start.current = null;
      const touch = event.changedTouches[0];
      if (!origin || !enabled || !touch) return;
      const dx = touch.clientX - origin.x;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(touch.clientY - origin.y)) {
        ignoreUntil.current = Date.now() + 400;
        move(dx < 0 ? 1 : -1);
      }
    },
    onClickCapture(event: MouseEvent) {
      if (event.detail > 0 && Date.now() < ignoreUntil.current) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
  };
}
