// PWA Service Worker with safe Offline App-Shell & Static Asset Cache (v3).
// Never caches /api/* or auth endpoints so live data & sessions stay fresh when online,
// while allowing /admin and static chunks to load when internet is offline.

const CACHE_NAME = "monokrom-pwa-v3";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      if (typeof caches !== "undefined") {
        const keys = await caches.keys();
        await Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
        );
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept API calls or login routes
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname === "/login" ||
    url.pathname === "/admin/login"
  ) {
    return;
  }

  const isStaticAsset =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/images/") ||
    url.pathname.startsWith("/sounds/");
  const isNavigation = req.mode === "navigate";

  if (!isStaticAsset && !isNavigation) return;

  event.respondWith(
    (async () => {
      try {
        const networkRes = await fetch(req);
        if (networkRes && networkRes.ok && networkRes.type === "basic") {
          const cache = await caches.open(CACHE_NAME);
          cache.put(req, networkRes.clone()).catch(() => {});
        }
        return networkRes;
      } catch {
        const cached = await caches.match(req);
        if (cached) return cached;
        if (isNavigation) {
          const adminFallback = await caches.match("/admin");
          if (adminFallback) return adminFallback;
        }
        return new Response("Offline", { status: 503, statusText: "Offline" });
      }
    })()
  );
});
