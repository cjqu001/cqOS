// Keeps a copy of the app (not its data) so CQ OS opens without a connection. Data lives in the
// page's own storage and syncs through /api, which this worker never touches.
const CACHE = "cqos-app-v1";

self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(saveApp()); });
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const path = url.pathname.slice(new URL(self.registration.scope).pathname.length);
  if (path.startsWith("api/") || path.startsWith("private/")) return;
  if (path.startsWith("assets/")) { e.respondWith(hashed(e.request)); return; }
  if (e.request.mode === "navigate" || /^(index\.html|manifest\.webmanifest|icons\/.*)?$/.test(path)) e.respondWith(fresh(e.request));
});

/** On the first visit the page loaded before this worker existed, so fetch it and its files once more. */
async function saveApp() {
  const cache = await caches.open(CACHE);
  const res = await fetch(self.registration.scope);
  if (!res.ok) return;
  const html = await res.clone().text();
  await cache.put(self.registration.scope, res);
  await cache.addAll([...html.matchAll(/(?:src|href)="\.\/([^"]+)"/g)].map((m) => m[1]));
}

/** Built files have a content hash in their name: a cached one never goes stale. */
async function hashed(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) await cache.put(req, res.clone());
  return res;
}

/** The page itself: newest when the computer answers within 3 s, otherwise the saved copy. */
async function fresh(req) {
  const cache = await caches.open(CACHE);
  const key = req.mode === "navigate" ? self.registration.scope : req;
  const net = fetch(req).then(async (res) => {
    if (!res.ok) return res.status >= 500 ? Promise.reject(new Error(String(res.status))) : res;
    const copy = res.clone();
    if (req.mode === "navigate") await dropOldBuild(cache, await res.clone().text());
    await cache.put(key, copy);
    return res;
  });
  const saved = await cache.match(key);
  if (!saved) return net;
  const late = new Promise((r) => { setTimeout(() => r(saved), 3000); });
  return Promise.race([net.catch(() => saved), late]);
}

/** Once a new page arrives, files only the old one used can go. */
async function dropOldBuild(cache, html) {
  for (const r of await cache.keys()) {
    const name = new URL(r.url).pathname.split("/assets/")[1];
    if (name && !html.includes(name)) await cache.delete(r);
  }
}
