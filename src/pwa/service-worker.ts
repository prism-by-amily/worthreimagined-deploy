/// <reference lib="webworker" />

const worker = globalThis as unknown as ServiceWorkerGlobalScope;

const CACHE_NAME = "worth-offline-v3";
const OFFLINE_URL = "/offline.html";

worker.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.add(OFFLINE_URL)));
});

worker.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key.startsWith("worth-offline-") && key !== CACHE_NAME)
        .map((key) => caches.delete(key)),
    )).then(() => worker.clients.claim()),
  );
});

// Never cache application pages, API responses, RSC payloads or stock mutations.
// Offline navigation receives a generic page with no tenant information.
worker.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || event.request.mode !== "navigate") return;
  if (new URL(event.request.url).origin !== worker.location.origin) return;
  event.respondWith(fetch(event.request).catch(async () =>
    (await caches.match(OFFLINE_URL)) ?? Response.error(),
  ));
});
