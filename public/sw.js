/* global self, caches, fetch, Response, URL */
// Code Finance — Security-First Service Worker (Phase 09: Always On)
// Strict policy:
//  - NEVER cache authenticated routes (/app*), /api/*, /login, RSC payloads, or POST requests.
//  - Cache ONLY /offline and static public assets (/icons/*, /_next/static/*).
//  - Offline navigations fall back exclusively to the zero-data /offline screen.
//  - Supports W3C Web Push notifications with strictly internal /app/* navigation targets.

const STATIC_CACHE = "codefinance-static-v1";
const PRECACHE_URLS = [
  "/offline",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== STATIC_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isSafeInternalAppUrl(rawUrl) {
  if (typeof rawUrl !== "string") return "/app/notificacoes";
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith("/app") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  return "/app/notificacoes";
}

function isStaticCacheableAsset(url, request) {
  if (request.method !== "GET") return false;
  if (url.origin !== self.location.origin) return false;
  // Never cache RSC or authenticated/API/login requests
  if (
    request.headers.get("RSC") === "1" ||
    url.searchParams.has("_rsc") ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/app") ||
    url.pathname === "/login"
  ) {
    return false;
  }
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/offline"
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Private / authenticated routes and API calls: strict network-only, ZERO cache!
  if (url.pathname.startsWith("/api/") || url.pathname === "/login") {
    return;
  }

  // Navigation requests (including /app*): network-only with safe zero-data /offline fallback
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cachedOffline = await caches.match("/offline");
        if (cachedOffline) return cachedOffline;
        return new Response(
          "<!doctype html><html lang='pt-BR'><meta charset='utf-8'><title>Sem conexão | Code Finance</title><body style='font-family:system-ui;padding:2rem'><h1>Você está sem conexão</h1><p>Reconecte-se à internet para acessar seus dados financeiros com segurança.</p></body></html>",
          {
            status: 503,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
            },
          },
        );
      }),
    );
    return;
  }

  // Static public assets only
  if (isStaticCacheableAsset(url, request)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response && response.ok && response.type === "basic") {
              const copy = response.clone();
              caches
                .open(STATIC_CACHE)
                .then((cache) => cache.put(request, copy))
                .catch(() => null);
            }
            return response;
          }),
      ),
    );
  }
});

// Handle logout / session-end cleanup messages cleanly
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "CODEFINANCE_CLEAR_PRIVATE") {
    event.waitUntil(
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys.filter((k) => k !== STATIC_CACHE).map((k) => caches.delete(k)),
          ),
        ),
    );
  }
});

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data = {
    title: "Code Finance",
    body: "Há uma nova atualização disponível no Code Finance.",
    url: "/app/notificacoes",
    tag: "codefinance-update",
  };
  try {
    const parsed = event.data.json();
    data = {
      title: typeof parsed.title === "string" ? parsed.title : data.title,
      body: typeof parsed.body === "string" ? parsed.body : data.body,
      url: isSafeInternalAppUrl(parsed.url),
      tag: typeof parsed.tag === "string" ? parsed.tag : data.tag,
    };
  } catch {
    // Fallback to safe generic copy if payload is non-JSON
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: data.tag,
      data: { url: data.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = isSafeInternalAppUrl(
    event.notification.data && event.notification.data.url,
  );
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (
            client.url &&
            client.url.startsWith(self.location.origin) &&
            "focus" in client
          ) {
            return client.focus().then(() => {
              if ("navigate" in client) {
                return client.navigate(targetUrl);
              }
              return undefined;
            });
          }
        }
        return self.clients.openWindow(targetUrl);
      }),
  );
});
