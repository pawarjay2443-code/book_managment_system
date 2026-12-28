/* eslint-disable no-restricted-globals */
// Book Management System — Security-first Service Worker
// Caches ONLY static shell & immutable build assets.
// NEVER caches Supabase responses, auth tokens, bills, or user-specific data.

const CACHE_VERSION = "bms-static-v1";
const OFFLINE_URL = "/offline";

const PRECACHE_ASSETS = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/icons/icon-192x192.png",
  "/icons/icon-512x512.png",
  "/icons/apple-touch-icon.png",
];

// Paths that must ALWAYS bypass caching
const SENSITIVE_PATH_PREFIXES = [
  "/api/",
  "/auth/",
  "/rest/",
  "/realtime/",
  "/storage/",
  "/dashboard",
  "/billing",
  "/bills",
  "/quick-sales",
  "/books",
  "/stock",
  "/parties",
  "/authors",
  "/purchases",
  "/payments",
  "/other-income",
  "/expenses",
  "/reports",
  "/settings",
  "/login",
  "/signup",
  "/forgot-password",
];

function isSensitiveRequest(request, url) {
  if (request.method !== "GET") return true;
  if (url.origin !== self.location.origin) return true; // Never cache Supabase or external origins
  if (request.headers.has("authorization")) return true;
  if (request.headers.get("accept")?.includes("text/x-component")) return true; // Next.js RSC data
  if (url.searchParams.has("_rsc")) return true;

  for (const prefix of SENSITIVE_PATH_PREFIXES) {
    if (url.pathname === prefix || url.pathname.startsWith(prefix + "/") || url.pathname.startsWith(prefix)) {
      // Allow static assets under _next/static even if path happens to match nothing
      return true;
    }
  }
  return false;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_ASSETS.map((asset) =>
            cache.add(new Request(asset, { cache: "reload" }))
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_VERSION)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Only handle GET same-origin HTTP(S) requests
  if (request.method !== "GET") return;
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  // Navigation requests: network-first (NEVER cache user/auth pages), offline fallback on failure
  if (request.mode === "navigate") {
    if (url.origin !== self.location.origin) return;
    event.respondWith(
      fetch(request).catch(async () => {
        const cachedOffline = await caches.match(OFFLINE_URL);
        if (cachedOffline) return cachedOffline;
        return new Response(
          "<!DOCTYPE html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>Offline</title></head><body style='font-family:system-ui;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f8fafc;color:#0f172a;text-align:center;padding:24px'><div><h1 style='font-size:20px;margin-bottom:8px'>You are offline</h1><p style='font-size:14px;color:#64748b'>Please check your internet connection and try again.</p><button onclick='location.reload()' style='margin-top:16px;padding:10px 20px;background:#2563EB;color:#fff;border:none;border-radius:8px;font-size:14px;cursor:pointer'>Retry</button></div></body></html>",
          {
            status: 503,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          }
        );
      })
    );
    return;
  }

  // Immutable Next.js build assets (JS, CSS, fonts): Cache-first
  if (url.origin === self.location.origin && url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok && response.type === "basic") {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
    return;
  }

  // Public static icons & manifest: Stale-while-revalidate
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/icons/") ||
      url.pathname === "/manifest.webmanifest" ||
      url.pathname === "/favicon.ico")
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === "basic") {
              const copy = response.clone();
              caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
    return;
  }

  // Sensitive / dynamic / Supabase / API requests: strictly network-only (never cached)
  if (isSensitiveRequest(request, url)) {
    return;
  }
});
