/* global self, caches, fetch, Response, URL */
// Code Finance — Security-First Service Worker (Phase 09: Always On)
// Strict policy:
//  - NEVER cache authenticated routes (/app*), /api/*, /login, RSC payloads, or POST requests.
//  - Cache ONLY /offline and static public assets (/icons/*, /_next/static/*).
//  - Cache cleanup is strictly restricted to caches prefixed with `codefinance-`.
//  - Offline navigations fall back exclusively to the zero-data /offline screen.
//  - Notification click targets are validated by resolved origin and effective pathname.

const CACHE_PREFIX = "codefinance-";
const STATIC_CACHE = "codefinance-static-v2";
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
            .filter(
              (key) => key.startsWith(CACHE_PREFIX) && key !== STATIC_CACHE,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

/**
 * Validates notification target URL by resolved origin AND effective normalized
 * pathname (blocks protocol-relative //, path traversal /app/../login, backslashes, etc.).
 */
function isSafeInternalAppUrl(rawUrl) {
  if (typeof rawUrl !== "string") return "/app/notificacoes";
  const trimmed = rawUrl.trim();
  if (
    !trimmed ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\r\n\0]/.test(trimmed)
  ) {
    return "/app/notificacoes";
  }
  try {
    const parsed = new URL(trimmed, self.location.origin);
    if (
      parsed.origin !== self.location.origin ||
      parsed.username ||
      parsed.password
    ) {
      return "/app/notificacoes";
    }
    if (parsed.pathname !== "/app" && !parsed.pathname.startsWith("/app/")) {
      return "/app/notificacoes";
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/app/notificacoes";
  }
}

function isStaticCacheableAsset(url, request) {
  if (request.method !== "GET") return false;
  if (url.origin !== self.location.origin) return false;
  // Never cache RSC, router prefetches, or authenticated/API/login requests
  if (
    request.headers.get("RSC") === "1" ||
    request.headers.has("Next-Router-State-Tree") ||
    request.headers.has("Next-Router-Prefetch") ||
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

function isResponseCacheable(response) {
  if (!response || !response.ok || response.type !== "basic") return false;
  const cc = (response.headers.get("Cache-Control") || "").toLowerCase();
  if (cc.includes("no-store") || cc.includes("private")) return false;
  if (response.headers.has("Set-Cookie")) return false;
  return true;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Private / authenticated API, login, and RSC payloads: strict network-only, ZERO cache!
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname === "/login" ||
    request.headers.get("RSC") === "1" ||
    url.searchParams.has("_rsc")
  ) {
    return;
  }

  // Navigation requests (including /app*): strict network-only, ZERO caching of responses,
  // with safe zero-data /offline fallback on network failure.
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
            if (isResponseCacheable(response)) {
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

// Handle logout / session-end cleanup strictly scoped to Code Finance caches + notifications
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "CODEFINANCE_CLEAR_PRIVATE") {
    event.waitUntil(
      Promise.all([
        caches
          .keys()
          .then((keys) =>
            Promise.all(
              keys
                .filter((k) => k.startsWith(CACHE_PREFIX) && k !== STATIC_CACHE)
                .map((k) => caches.delete(k)),
            ),
          ),
        self.registration
          .getNotifications()
          .then((list) => list.forEach((n) => n.close()))
          .catch(() => null),
      ]),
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
