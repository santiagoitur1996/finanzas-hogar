/*
 * Service worker mínimo de Brújula.
 * A propósito NO guarda datos financieros en caché: solo la página sin conexión (autocontenida).
 * Las navegaciones van siempre a la red; si no hay red, se muestra /offline.html.
 */
const CACHE = "brujula-offline-v1";
const OFFLINE_ASSETS = ["/offline.html"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(OFFLINE_ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(() => caches.match("/offline.html")));
});
