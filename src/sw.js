const V = "fl-v10",
  A = [
    "./",
    "index.html",
    "styles.css",
    "app.js",
    "manifest.webmanifest",
    "species.js",
    "vendor/suncalc.js",
    "vendor/astronomy.js",
    "vendor/jszip.js",
    "vendor/idb-keyval.js",
    "vendor/dexie.js",
    "vendor/leaflet.js",
    "vendor/leaflet.css",
    "vendor/marked.js",
    "vendor/purify.js",
    "icon-192.png",
    "icon-512.png",
    "apple-touch-icon.png",
  ];
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(V)
      .then((c) => c.addAll(A.map((u) => new Request(u, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((k) =>
        Promise.all(k.filter((x) => x !== V).map((x) => caches.delete(x))),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  e.respondWith(
    new Promise((res) => {
      const fb = () => caches.match(r, { ignoreSearch: true }),
        t = setTimeout(() => fb().then((c) => c && res(c)), 3000);
      fetch(r.mode === "navigate" ? r.url : r, { cache: "no-cache" })
        .then((n) => {
          clearTimeout(t);
          if (n.ok) {
            const k = n.clone();
            caches.open(V).then((c) => c.put(r, k));
          }
          res(n);
        })
        .catch(() => {
          clearTimeout(t);
          fb().then((c) => res(c || Response.error()));
        });
    }),
  );
});
