const CACHE = "my-ration-titanium-9.1.24";
const ROOT = new URL("./", self.location);
const SHELL = [
  "index.html",
  "titanium.css",
  "model.js",
  "inventory.js",
  "inventory-ui.js",
  "vendor/zxing.min.js",
  "recipes.js",
  "recipe-library.js",
  "menu-planner.js",
  "custom-recipes.js",
  "legacy.js",
  "app.js",
  "update-engine.js",
  "settings-navigation.js",
  "version.json",
  "market.js",
  "store-locator.js",
  "store-locator-ui.js",
  "store-locator.css",
  "stores-rasskazovka.json",
  "stores-rasskazovka-roads.json",
  "vendor/leaflet.js",
  "vendor/leaflet.css",
  "refined.js",
  "kitchen-studio.js",
  "intelligence.js",
  "receipts.js",
  "analytics.js",
  "experience.js",
  "retail-marks.js",
  "assets/brands/stores/perekrestok.webp",
  "assets/brands/stores/pyaterochka.webp",
  "assets/brands/stores/dixy.webp",
  "assets/brands/stores/magnit.webp",
  "assets/brands/stores/samokat.webp",
  "assets/brands/stores/yandex-lavka.webp",
  "assets/brand/savor-wordmark.svg",
  "experience.css",
  "black-titanium.css",
  "titanium-3.css",
  "savor-controls.js",
  "categories.webp",
  "manifest.webmanifest",
  "assets/brand/savor-apple-touch-180.png",
  "assets/brand/savor-favicon.png",
  "assets/brand/savor-icon-1024.png",
  "assets/brand/savor-icon-192.png",
  "assets/brand/savor-icon-512.png",
  "assets/brand/savor-maskable-192.png",
  "assets/brand/savor-maskable-512.png",
  "dishes.webp",
  "prices.json",
  "icons/calendar-days.svg",
  "icons/camera.svg",
  "icons/chart-line.svg",
  "icons/chart-no-axes-combined.svg",
  "icons/check.svg",
  "icons/chevron-left.svg",
  "icons/chevron-right.svg",
  "icons/circle-user-round.svg",
  "icons/cooking-pot.svg",
  "icons/house.svg",
  "icons/layout-grid.svg",
  "icons/receipt-text.svg",
  "icons/refrigerator.svg",
  "icons/salad.svg",
  "icons/scan-line.svg",
  "icons/settings.svg",
  "icons/shopping-bag.svg",
  "icons/snowflake.svg",
  "icons/sparkles.svg",
  "icons/star.svg",
  "icons/timer.svg",
  "icons/trash-2.svg",
  "icons/wallet-cards.svg",
];
const OCR = [
  "ocr/tesseract.min.js",
  "ocr/worker.min.js",
  "ocr/tesseract-core-lstm.wasm.js",
  "ocr/rus.traineddata.gz",
];
const local = (path) => new URL(path, ROOT).href;
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(
        [...SHELL, ...OCR].map(
          (path) => new Request(local(path), { cache: "reload" }),
        ),
      );
      const release = await (await cache.match(local("version.json"))).json();
      if (CACHE !== "my-ration-titanium-" + release.build) {
        await caches.delete(CACHE);
        throw new Error("Release metadata and cache do not match");
      }
    })(),
  );
});
self.addEventListener("message", (event) => {
  if (event.data === "activate-update") event.waitUntil(self.skipWaiting());
  if (event.data === "savor-version" && event.ports[0]) {
    event.waitUntil(
      caches.open(CACHE).then(async (cache) => {
        const response = await cache.match(local("version.json"));
        event.ports[0].postMessage(response ? await response.json() : null);
      }),
    );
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
              (key) =>
                key !== CACHE &&
                (key.startsWith("my-ration-titanium-") || key === "ration7-v1"),
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || !request.url.startsWith(ROOT.href)) return;
  if (
    request.mode === "navigate" &&
    [ROOT.pathname, new URL("index.html", ROOT).pathname].includes(
      new URL(request.url).pathname,
    )
  ) {
    event.respondWith(
      caches.open(CACHE).then((cache) => cache.match(local("index.html"))),
    );
    return;
  }
  if (request.url === local("prices.json")) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        try {
          const response = await fetch(request, { cache: "no-cache" });
          if (response.ok) {
            await cache.put(request, response.clone());
            return response;
          }
        } catch {
          // Use the last catalog downloaded on this device.
        }
        return cache.match(request);
      }),
    );
    return;
  }
  if ([...SHELL, ...OCR].some((path) => local(path) === request.url)) {
    event.respondWith(
      caches
        .open(CACHE)
        .then(async (cache) => (await cache.match(request)) || fetch(request)),
    );
  }
});
