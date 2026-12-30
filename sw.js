// The required shell installs first. Make food search available even when
// the first Add Food visit is offline, without making the shell depend on it.
const FOOD_TABLES = ["foods/jp.json", "foods/us.json"];
const CACHE_VERSION = 17;
const CACHE = `genki-v${CACHE_VERSION}`;
const NET_TIMEOUT_MS = 2500;
const SHELL = ["./", "index.html", "styles.css", "app.js", "db.js", "backup.js", "sync.js", "sync-view.js", "merge.js", "ui.js", "contrast.js", "nutrition.js", "foods.js", "nutrition-view.js", "weight.js", "weight-view.js", "mfp.js", "workouts.js", "workouts-view.js", "progress.js", "progress-view.js", "trackers.js", "trackers-view.js", "notes.js", "notes-view.js", "barcode.js", "openfoodfacts.js", "scan-view.js", "scans.js", "scans-view.js", "account.js", "account-view.js", "account-config.js", "manifest.webmanifest", "icons/icon.svg", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })));
    // Both tables are consumed together. Keep them outside the required batch
    // so a slow connection, HTTP error or quota failure never blocks install.
    const controller = new AbortController();
    let timer;
    try {
      const tables = FOOD_TABLES.map((u) => new Request(u, { cache: "no-cache", signal: controller.signal }));
      // Cache.addAll can keep waiting for disk or network IO after abort.
      await Promise.race([
        cache.addAll(tables),
        new Promise(resolve => { timer = setTimeout(() => { controller.abort(); resolve(); }, 5000); }),
      ]);
    } catch { /* Add Food retries and caches successful requests on demand. */ }
    finally { clearTimeout(timer); }
    await self.skipWaiting();
  })());
});

// CacheStorage is shared with other Pages apps on this origin.
function isOldGenkiCache(name) {
  const match = /^genki-v([1-9]\d*)$/.exec(name);
  return match && Number(match[1]) < CACHE_VERSION;
}

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter(isOldGenkiCache).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  // The registration scope includes the origin and the app's directory.
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.registration.scope)) return;
  const fromCache = async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request, { ignoreSearch: true });
    if (!hit && e.request.mode === "navigate") return cache.match("index.html");
    return hit;
  };
  let putDone = Promise.resolve();
  // no-cache: revalidate with the server, so Pages' max-age never serves stale code.
  const net = fetch(e.request, { cache: "no-cache" }).then((res) => {
    if (res.status === 200) {
      const copy = res.clone();
      putDone = caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
    }
    return res;
  });
  let waitTimer;
  e.waitUntil(Promise.race([
    net.then(() => putDone, () => {}).finally(() => clearTimeout(waitTimer)),
    new Promise((r) => { waitTimer = setTimeout(r, 10000); }),
  ]));
  e.respondWith(new Promise((resolve) => {
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(res);
    };
    const timer = setTimeout(() => {
      // After ~2.5s ("lie-fi"), serve a cached copy if one exists; otherwise keep waiting for the network.
      fromCache().then((hit) => { if (hit) finish(hit); }, () => {});
    }, NET_TIMEOUT_MS);
    net.then(finish, () => {
      fromCache().then((hit) => finish(hit || Response.error()), () => finish(Response.error()));
    });
  }));
});
