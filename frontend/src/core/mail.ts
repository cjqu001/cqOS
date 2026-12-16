// Live mail adapter (browser side). Gmail and Outlook stay the source of truth:
// the CQ OS backend reads them on demand (backend/app/mail.py) and keeps the
// passwords and tokens; the browser only ever sees messages, never secrets.
import { apiBase } from "./backend";
import type { Email } from "./types";

export interface MailAccount { id: string; provider: "gmail" | "imap" | "outlook"; label: string; address: string }
export interface MailAccounts { accounts: MailAccount[]; outlookReady: boolean }
export interface LiveEmail extends Email { accountId: string; webLink?: string }
export interface MailList { messages: LiveEmail[]; errors: { accountId: string; account: string; error: string }[] }
export interface OutlookFlow { flowId: string; userCode: string; verificationUri: string; expiresIn: number }

/** Thrown with the backend's readable message (bad app password, expired sign-in, LAN blocked…). */
export class MailApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${apiBase()}/api/mail${path}`, { ...init, headers: init?.body ? { "Content-Type": "application/json" } : undefined });
  } catch {
    throw new MailApiError("Couldn’t reach the CQ OS backend.", 0);
  }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new MailApiError(typeof body.detail === "string" ? body.detail : `The backend answered ${r.status}.`, r.status);
  return body as T;
}

const post = <T>(path: string, body: unknown = {}) => call<T>(path, { method: "POST", body: JSON.stringify(body) });
const enc = encodeURIComponent;

export const mailApi = {
  accounts: () => call<MailAccounts>("/accounts"),
  addImap: (b: { label?: string; address: string; password: string; host?: string; port?: number }) => post<MailAccount>("/accounts/imap", b),
  startOutlook: (b: { label?: string; clientId?: string }) => post<OutlookFlow>("/accounts/outlook/start", b),
  pollOutlook: (flowId: string) => post<{ status: "pending" | "ok"; account?: MailAccount }>("/accounts/outlook/poll", { flowId }),
  remove: (id: string) => call<MailAccounts>(`/accounts/${enc(id)}`, { method: "DELETE" }),
  messages: (refresh = false) => call<MailList>(`/messages${refresh ? "?refresh=true" : ""}`),
  body: (m: LiveEmail) => call<{ body: string; webLink?: string }>(`/messages/${enc(m.accountId)}/${enc(m.id)}`),
  setRead: (m: LiveEmail, read: boolean) => post<{ ok: boolean }>(`/messages/${enc(m.accountId)}/${enc(m.id)}/read`, { read }),
  archive: (m: LiveEmail) => post<{ ok: boolean }>(`/messages/${enc(m.accountId)}/${enc(m.id)}/archive`),
};

/** "Dr. Lee <lee@x.org>" → "Dr. Lee". Pure, for tests. */
export function senderName(from: string): string {
  const m = /^\s*"?([^"<]*?)"?\s*<[^>]+>\s*$/.exec(from);
  return (m && m[1].trim()) || from.replace(/[<>]/g, "").trim();
}

/** Where "Reply" goes: the message in Gmail or Outlook on the web. */
export function providerName(m: Pick<LiveEmail, "webLink">): string {
  return m.webLink?.includes("mail.google.com") ? "Gmail" : m.webLink?.includes("outlook") ? "Outlook" : "your mail app";
}
