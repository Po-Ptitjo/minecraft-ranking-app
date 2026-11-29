const CACHE_NAME = "minecraft-ranking-pwa-v1";
const BASE_URL = new URL("./", self.registration.scope);
const RANK_SLUGS = [
  "zombie", "piglin", "blaze", "evoker",
  "elder-guardian", "warden", "wither", "ender-dragon"
];
const STATIC_ASSETS = [
  "manifest.webmanifest",
  "minecraft-ranking-logo.webp",
  "pwa-192.png",
  "pwa-512.png",
  "category-badges/fitness.jpg",
  "category-badges/powerlifting.jpg",
  "category-badges/running.jpg",
  "category-badges/calisthenics.jpg",
  ...[
    "bench.gif", "chest-press.webp", "curl-biceps.webp", "deadlift.avif",
    "dev-couche-haltere.jpg",
    "dips.avif", "hammer-curl.webp", "leg-curl.webp", "leg-extension.avif",
    "leg-press.avif", "muscle-ups.avif", "pec-deck.webp", "pompes.jpg",
    "pull-ups.gif", "running.webp", "shoulder-press.jpg", "squat.webp",
    "tirage-horizontal.avif", "tirage-vertical.jpg", "triceps-cable.webp"
  ].map(image => `exercise-images/${image}`),
  ...RANK_SLUGS.flatMap(rank => [1, 2, 3].map(division => `badges/${rank}-${division}.png`))
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const indexUrl = new URL("index.html", BASE_URL);
    const response = await fetch(indexUrl, { cache: "no-cache" });
    if (!response.ok) throw new Error(`Impossible de précharger l’application (${response.status}).`);
    await cache.put(indexUrl, response.clone());

    const html = await response.text();
    const appAssets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)]
      .map(match => new URL(match[1], BASE_URL));
    await Promise.all(appAssets.map(async assetUrl => {
      const asset = await fetch(assetUrl, { cache: "no-cache" });
      if (!asset.ok) throw new Error(`Impossible de précharger ${assetUrl.pathname}.`);
      await cache.put(assetUrl, asset);
    }));
    await cache.addAll(STATIC_ASSETS.map(path => new URL(path, BASE_URL)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter(name => name.startsWith("minecraft-ranking-pwa-") && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const requestUrl = new URL(request.url);
  if (request.method !== "GET" || requestUrl.origin !== self.location.origin || !requestUrl.pathname.startsWith(BASE_URL.pathname)) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(new URL("index.html", BASE_URL), response.clone());
        }
        return response;
      } catch {
        return await caches.match(new URL("index.html", BASE_URL)) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    } catch {
      return await cache.match(request) || Response.error();
    }
  })());
});
