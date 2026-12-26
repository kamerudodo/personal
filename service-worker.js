/* Personal Ledger offline shell, scoped to /personal/. */
const CACHE_PREFIX = "personal-ledger-";
const CACHE_NAME = CACHE_PREFIX + "shell-v1";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./app-icon-192.png",
  "./app-icon-512.png",
  "./apple-touch-icon.png"
];
const EXTERNAL_ASSETS = [
  "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(SHELL_ASSETS);
    // Excel export is optional for installation; failure must not block
    // offline app startup. It will be cached on the first successful request.
    for (const asset of EXTERNAL_ASSETS) {
      try {
        const response = await fetch(asset, {mode:"cors", cache:"no-cache"});
        if (response && response.ok) await cache.put(asset, response);
      } catch (error) {
        // Keep installing even when the CDN is temporarily unavailable.
      }
    }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Cache the ExcelJS CDN file so Excel export can still load without a network.
  if (url.origin === "https://cdn.jsdelivr.net" &&
      url.pathname === "/npm/exceljs@4.4.0/dist/exceljs.min.js") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok) await cache.put(request, response.clone());
        return response;
      } catch (error) {
        return new Response("Excel 匯出元件尚未快取，請在有網路時開啟網站一次。", {
          status: 503,
          headers: {"Content-Type":"text/plain; charset=utf-8"}
        });
      }
    })());
    return;
  }

  // Never intercept Google Apps Script/API traffic. It must remain network-only.
  if (url.origin !== self.location.origin) return;

  // For page navigation, prefer the newest site version and fall back to the
  // cached app shell when offline.
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          await cache.put("./index.html", response.clone());
          await cache.put("./", response.clone());
        }
        return response;
      } catch (error) {
        return (await cache.match(request)) ||
               (await cache.match("./")) ||
               (await cache.match("./index.html")) ||
               new Response("請先在有網路時開啟一次記帳網站，完成離線準備。", {
                 status: 503,
                 headers: {"Content-Type":"text/plain; charset=utf-8"}
               });
      }
    })());
    return;
  }

  // App shell assets use cache-first with network fill.
  if (url.pathname.endsWith("/manifest.webmanifest") ||
      url.pathname.endsWith("/app-icon-192.png") ||
      url.pathname.endsWith("/app-icon-512.png") ||
      url.pathname.endsWith("/apple-touch-icon.png") ||
      url.pathname.endsWith("/index.html")) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok) await cache.put(request, response.clone());
        return response;
      } catch (error) {
        return new Response("", {status:503});
      }
    })());
  }
});
