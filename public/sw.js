// Minimal safe Service Worker for PWA installability.
// Private API routes and admin pages always bypass cache (network-only).

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  // Always use network to ensure real-time POS/booking/auth state and zero private data caching
  event.respondWith(fetch(event.request));
});
