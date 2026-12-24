const BUILD_ID = "__BUILD_ID__";
const ASSETS = /*__PRECACHE_ASSETS__*/ [];
const CACHE_PREFIX = `kanjigpt-${self.registration.scope}-`;
const LEGACY_CACHE = `kanjigpt-v1-${self.registration.scope}`;
const CACHE = `${CACHE_PREFIX}${BUILD_ID}`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      await Promise.all(
        ASSETS.map(async (url) => {
          const res = await fetch(new Request(url, { cache: "reload" }));
          if (!res.ok) {
            throw new Error(`Failed to precache ${url}: ${res.status}`);
          }
          await cache.put(url, res);
        }),
      );
    }),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (k) =>
                (k.startsWith(CACHE_PREFIX) && k !== CACHE) ||
                k === LEGACY_CACHE,
            )
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (
    event.request.method !== "GET" ||
    !event.request.url.startsWith(self.location.origin)
  ) {
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      // Only fall back for this scope's own entry page: nested apps such as
      // /staging/ share the origin and must not be served this build.
      const path = new URL(event.request.url).pathname;
      const scopePath = new URL(self.registration.scope).pathname;
      if (
        event.request.mode === "navigate" &&
        (path === scopePath || path === `${scopePath}index.html`)
      ) {
        return caches
          .match("./index.html")
          .then((fallback) => fallback || fetch(event.request));
      }
      return fetch(event.request).then((res) => {
        if (res.ok && res.type === "basic") {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return res;
      });
    }),
  );
});
