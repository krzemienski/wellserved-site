// Member SPA service worker (scope /app/): keeps the shell and the last loaded card for offline use (§2.13).
const CACHE = "ws-app-v1";
const CARD = "/api/v1/me/card";

self.addEventListener("install", (e) => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname === CARD) return e.respondWith(card(e.request));
  if (url.pathname.startsWith("/app/assets/")) return e.respondWith(cacheFirst(e.request));
  if (e.request.mode === "navigate" && url.pathname.startsWith("/app")) return e.respondWith(networkFirst(e.request, "/app/"));
});

async function card(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) await cache.put(CARD, res.clone());
    return res;
  } catch {
    const hit = await cache.match(CARD);
    if (!hit) throw new Error("offline");
    const body = await hit.json();
    return new Response(JSON.stringify({ ...body, offline: true }), { headers: { "Content-Type": "application/json" } });
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) await cache.put(req, res.clone());
  return res;
}

async function networkFirst(req, shell) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) await cache.put(shell, res.clone());
    return res;
  } catch {
    return (await cache.match(shell)) ?? Response.error();
  }
}
