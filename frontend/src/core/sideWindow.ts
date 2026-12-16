import { store } from "./store";

type ScreenBox = { availLeft?: number; availTop?: number; availWidth: number; availHeight: number };

/** window.open features for a tall window docked to the right edge of the screen (~40% wide). Pure, for tests. */
export function sideWindowFeatures(s: ScreenBox, share = 0.4): string {
  const width = Math.max(480, Math.round(s.availWidth * share));
  const left = (s.availLeft ?? 0) + s.availWidth - width;
  return `popup=yes,width=${width},height=${s.availHeight},left=${left},top=${s.availTop ?? 0}`;
}

/** Outlook on the web, from the app registry (so a changed link is honoured). */
export const outlookUrl = () => store.get("apps").find((a) => a.id === "outlook")?.url || "https://outlook.office.com/mail/";

/**
 * Opens a site that refuses to be embedded (Outlook blocks framing) in its own window beside CQ OS.
 * Reuses the same window on later clicks. Falls back to a normal tab if popups are blocked.
 */
export function openSideWindow(url: string, name = "cqos-side") {
  const s = window.screen as Screen & { availLeft?: number; availTop?: number };
  const w = window.open(url, name, sideWindowFeatures(s));
  if (w) w.focus();
  else window.open(url, "_blank", "noopener");
}
