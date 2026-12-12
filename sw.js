// Stenogym Lightweight PWA Service Worker (Network-First, Zero Stale Data)
const CACHE_NAME = "stenogym-shell-v2";
const SHELL_ASSETS = [
    "/",
    "/index.html",
    "/current-affairs.html",
    "/current-affairs.js",
    "/site-config.js",
    "/manifest.json"
];

self.addEventListener("install", (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
        ).then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    const req = event.request;
    if (req.method !== "GET") return;
    const url = new URL(req.url);

    // Never intercept Firestore, Firebase Auth, AdSense, Analytics, Admin, or SSR SEO routes
    if (
        url.origin !== self.location.origin ||
        url.pathname.startsWith("/api/") ||
        url.pathname.startsWith("/.netlify/") ||
        url.pathname.startsWith("/topics/") ||
        url.pathname.startsWith("/daily/") ||
        url.pathname.startsWith("/blog/") ||
        url.pathname === "/current-affairs-archive" ||
        url.pathname === "/sitemap.xml" ||
        url.pathname.includes("admin")
    ) {
        return;
    }

    // Network-first strategy: always serve freshest HTML/JS, fallback to cache if offline
    event.respondWith(
        fetch(req)
            .then((res) => {
                if (res && res.status === 200 && res.type === "basic") {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
                }
                return res;
            })
            .catch(() => caches.match(req))
    );
});
