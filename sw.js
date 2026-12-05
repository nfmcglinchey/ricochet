/**
 * RICOCHET
 * Service Worker
 * Version: 0.0.3
 *
 * Offline support, asset caching,
 * and application update management.
 */

"use strict";

// ==========================================
// CACHE CONFIGURATION
// ==========================================

const VERSION = "0.0.3";

const CACHE_PREFIX = "ricochet-";

const CACHE_NAME =
  `${CACHE_PREFIX}v${VERSION}`;

const BASE_URL =
  self.registration.scope;

const ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./manifest.webmanifest",
  "./icon.svg",

  "./js/config.js",
  "./js/arenas.js",
  "./js/physics.js",
  "./js/controls.js",
  "./js/renderer.js",
  "./js/ai.js",
  "./js/powerups.js",
  "./js/game.js",
  "./js/main.js"
];

const ASSET_URLS = ASSETS.map(
  path => new URL(
    path,
    BASE_URL
  ).href
);

const KNOWN_ASSETS = new Set(
  ASSET_URLS
);

const INDEX_URL = new URL(
  "./index.html",
  BASE_URL
).href;

// ==========================================
// RESPONSE VALIDATION
// ==========================================

function isValidResponse(response) {
  return Boolean(
    response &&
    response.ok &&
    response.status === 200 &&
    response.type !== "opaque"
  );
}

function isWithinScope(url) {
  return (
    url.origin === self.location.origin &&
    url.href.startsWith(BASE_URL)
  );
}

function canonicalURL(url) {
  const result = new URL(url);

  result.search = "";
  result.hash = "";

  return result.href;
}

function isExpectedAsset(
  url,
  response
) {
  if (!isValidResponse(response)) {
    return false;
  }

  const path = new URL(url).pathname;

  const contentType = (
    response.headers.get(
      "content-type"
    ) || ""
  ).toLowerCase();

  if (path.endsWith(".js")) {
    return (
      contentType.includes("javascript") ||
      contentType.includes("ecmascript")
    );
  }

  if (path.endsWith(".css")) {
    return contentType.includes(
      "text/css"
    );
  }

  if (path.endsWith(".svg")) {
    return contentType.includes(
      "image/svg+xml"
    );
  }

  if (path.endsWith(".webmanifest")) {
    return (
      contentType.includes("json") ||
      contentType.includes("manifest") ||
      contentType.includes("octet-stream")
    );
  }

  if (
    path.endsWith(".html") ||
    path.endsWith("/")
  ) {
    return contentType.includes(
      "text/html"
    );
  }

  return true;
}

// ==========================================
// INSTALLATION
// ==========================================

self.addEventListener(
  "install",

  event => {
    event.waitUntil(
      installApplication()
    );
  }
);

async function installApplication() {
  console.info(
    `[Ricochet] Installing ${VERSION}`
  );

  try {
    // Fetch and validate every required
    // asset before writing the cache.
    //
    // An incomplete deployment must not
    // replace a working installation.

    const responses = await Promise.all(
      ASSET_URLS.map(
        async url => {
          const request = new Request(
            url,

            {
              cache: "reload",
              credentials: "same-origin"
            }
          );

          const response =
            await fetch(request);

          if (
            !isExpectedAsset(
              url,
              response
            )
          ) {
            throw new Error(
              `Invalid or missing asset: ${url}`
            );
          }

          return {
            url,
            response
          };
        }
      )
    );

    const cache = await caches.open(
      CACHE_NAME
    );

    await Promise.all(
      responses.map(
        ({ url, response }) =>
          cache.put(
            url,
            response
          )
      )
    );

    console.info(
      `[Ricochet] Cached ${responses.length} assets`
    );

    // Do not force activation while
    // an older version is being played.
    //
    // The new worker activates when
    // the old application is closed.

  } catch (error) {
    console.error(
      "[Ricochet] Installation failed:",
      error
    );

    await caches.delete(
      CACHE_NAME
    );

    throw error;
  }
}

// ==========================================
// ACTIVATION
// ==========================================

self.addEventListener(
  "activate",

  event => {
    event.waitUntil(
      activateApplication()
    );
  }
);

async function activateApplication() {
  const cacheNames =
    await caches.keys();

  await Promise.all(
    cacheNames.map(
      name => {
        if (
          name.startsWith(CACHE_PREFIX) &&
          name !== CACHE_NAME
        ) {
          return caches.delete(name);
        }

        return Promise.resolve(false);
      }
    )
  );

  await self.clients.claim();

  console.info(
    `[Ricochet] Version ${VERSION} active`
  );

  await notifyClients({
    type: "VERSION_ACTIVATED",
    version: VERSION
  });
}

// ==========================================
// CLIENT COMMUNICATION
// ==========================================

async function notifyClients(message) {
  const clients =
    await self.clients.matchAll({
      type: "window",
      includeUncontrolled: false
    });

  for (const client of clients) {
    client.postMessage(message);
  }
}

self.addEventListener(
  "message",

  event => {
    const message = event.data;

    if (
      !message ||
      typeof message !== "object"
    ) {
      return;
    }

    switch (message.type) {

      case "GET_VERSION":

        event.source?.postMessage({
          type: "VERSION_INFO",
          version: VERSION,
          cache: CACHE_NAME
        });

        break;

      case "SKIP_WAITING":

        event.waitUntil(
          self.skipWaiting()
        );

        break;

      default:
        break;
    }
  }
);

// ==========================================
// OFFLINE FALLBACK
// ==========================================

function offlineResponse() {
  return new Response(
    `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta
    name="viewport"
    content="width=device-width, initial-scale=1"
  >
  <meta
    name="theme-color"
    content="#101318"
  >
  <title>Ricochet - Offline</title>
  <style>
    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      min-height: 100vh;
      min-height: 100dvh;
      display: grid;
      place-items: center;
      padding: 24px;
      background: #101318;
      color: #eef1f4;
      font-family: system-ui, sans-serif;
      text-align: center;
    }

    main {
      width: 100%;
      max-width: 340px;
    }

    h1 {
      font-size: 32px;
      letter-spacing: 2px;
    }

    p {
      color: #929ca8;
      font-size: 14px;
      line-height: 1.6;
    }

    button {
      width: 100%;
      min-height: 48px;
      margin-top: 20px;
      border: 0;
      border-radius: 6px;
      background: #4b9fe8;
      color: #101318;
      font-size: 14px;
      font-weight: 800;
    }
  </style>
</head>
<body>
  <main>
    <h1>RICOCHET</h1>
    <p>
      The game is not fully available offline yet.
      Connect to the internet and try again.
    </p>
    <button onclick="location.reload()">
      RETRY
    </button>
  </main>
</body>
</html>`,

    {
      status: 503,

      headers: {
        "Content-Type":
          "text/html; charset=utf-8",

        "Cache-Control":
          "no-store"
      }
    }
  );
}

// ==========================================
// NAVIGATION HANDLING
// ==========================================

async function handleNavigation(request) {
  const cache = await caches.open(
    CACHE_NAME
  );

  // Serve the HTML belonging to this
  // worker's version.
  //
  // This prevents newer HTML from
  // loading older JavaScript modules.

  const cached = await cache.match(
    INDEX_URL
  );

  if (cached) {
    return cached;
  }

  try {
    const response = await fetch(
      request
    );

    if (isValidResponse(response)) {
      return response;
    }

  } catch {
    // Continue to offline fallback.
  }

  return offlineResponse();
}

// ==========================================
// APPLICATION ASSETS
// ==========================================

async function handleApplicationAsset(
  request,
  assetURL
) {
  const cache = await caches.open(
    CACHE_NAME
  );

  // Keep the complete application
  // on one consistent version.

  const cached = await cache.match(
    assetURL
  );

  if (cached) {
    return cached;
  }

  // Recover a missing asset if the
  // browser has partially evicted
  // its local cache.

  try {
    const response = await fetch(
      request
    );

    if (
      isExpectedAsset(
        assetURL,
        response
      )
    ) {
      return response;
    }

  } catch {
    // Return an explicit error below.
  }

  return new Response(
    "Ricochet application asset unavailable.",

    {
      status: 503,

      headers: {
        "Content-Type":
          "text/plain; charset=utf-8",

        "Cache-Control":
          "no-store"
      }
    }
  );
}

// ==========================================
// OTHER NETWORK REQUESTS
// ==========================================

async function handleNetworkRequest(
  request
) {
  try {
    return await fetch(request);

  } catch {
    return new Response(
      "Network unavailable.",

      {
        status: 503,

        headers: {
          "Content-Type":
            "text/plain; charset=utf-8",

          "Cache-Control":
            "no-store"
        }
      }
    );
  }
}

// ==========================================
// FETCH ROUTING
// ==========================================

self.addEventListener(
  "fetch",

  event => {
    const request = event.request;

    // Do not interfere with requests
    // that modify server-side data.

    if (request.method !== "GET") {
      return;
    }

    const url = new URL(
      request.url
    );

    if (
      url.protocol !== "http:" &&
      url.protocol !== "https:"
    ) {
      return;
    }

    // Never intercept resources
    // belonging to another website
    // or GitHub Pages application.

    if (!isWithinScope(url)) {
      return;
    }

    // Leave range requests to the
    // browser and network.

    if (
      request.headers.has("range")
    ) {
      return;
    }

    // Never serve the service worker
    // itself from the application cache.

    if (
      url.pathname.endsWith("/sw.js")
    ) {
      return;
    }

    const assetURL =
      canonicalURL(request.url);

    // Main application navigation.

    if (
      request.mode === "navigate" &&
      (
        assetURL === BASE_URL ||
        assetURL === INDEX_URL
      )
    ) {
      event.respondWith(
        handleNavigation(request)
      );

      return;
    }

    // Version-controlled game assets.

    if (
      KNOWN_ASSETS.has(assetURL)
    ) {
      event.respondWith(
        handleApplicationAsset(
          request,
          assetURL
        )
      );

      return;
    }

    // Unknown resources are not
    // added to the permanent cache.

    event.respondWith(
      handleNetworkRequest(request)
    );
  }
);

// ==========================================
// END OF SERVICE WORKER
// ==========================================
