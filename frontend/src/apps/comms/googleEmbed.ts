// Google Calendar's own embeddable view. CQ OS stores only the embed address
// (a reference); events stay in Google and are never copied here.

export type EmbedParse =
  | { ok: true; url: string }
  | { ok: false; error: string };

const EMBED_PREFIX = "https://calendar.google.com/calendar/embed";

/**
 * Accepts what people copy from Google Calendar → Settings → Integrate calendar:
 * the "Public URL", the whole "Embed code" (<iframe …>), or just the "Calendar ID".
 * Refuses the secret iCal address, which works like a password.
 */
export function parseGoogleCalendarEmbed(input: string, timeZone?: string): EmbedParse {
  const raw = input.trim();
  if (!raw) return { ok: false, error: "Paste the address from Google Calendar first." };
  if (/\/ical\/|\.ics(\?|$)/i.test(raw)) {
    return { ok: false, error: "That's the secret iCal address, which works like a password. Use the Public URL or Embed code instead." };
  }
  const fromIframe = raw.match(/src=["']([^"']+)["']/i)?.[1];
  const candidate = (fromIframe ?? raw).replace(/&amp;/g, "&");

  if (/^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(candidate)) {
    const params = new URLSearchParams({ src: candidate });
    if (timeZone) params.set("ctz", timeZone);
    return { ok: true, url: `${EMBED_PREFIX}?${params}` };
  }

  let url: URL;
  try { url = new URL(candidate); } catch { return { ok: false, error: "That doesn't look like a Google Calendar address." }; }
  if (url.protocol !== "https:" || url.hostname !== "calendar.google.com" || !url.pathname.startsWith("/calendar/embed")) {
    return { ok: false, error: "Use the address that starts with https://calendar.google.com/calendar/embed" };
  }
  if (!url.searchParams.get("src")) return { ok: false, error: "That embed address has no calendar in it (src=…)." };
  if (timeZone && !url.searchParams.get("ctz")) url.searchParams.set("ctz", timeZone);
  return { ok: true, url: url.toString() };
}
