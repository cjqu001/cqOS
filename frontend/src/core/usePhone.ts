import { useSyncExternalStore } from "react";

/** Same width as the CSS that switches to the bottom tab bar. */
const QUERY = "(max-width: 900px)";
const mq = () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(QUERY) : null);

/** Phone (or narrow tablet) layout: sheets instead of inline editing, taps instead of drags. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    (cb) => { const m = mq(); m?.addEventListener?.("change", cb); return () => m?.removeEventListener?.("change", cb); },
    () => !!mq()?.matches,
    () => false,
  );
}
