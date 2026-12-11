// sw.js: precache uses cache:"reload", food tables are runtime-cached on demand,
// and fetch falls back to cache after ~2.5s on stalled ("lie-fi") connections.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function loadSw({ fetchImpl, initialCache = {} }) {
  const listeners = {};
  const cacheStore = new Map(Object.entries(initialCache));
  const addedRequests = [];
  const cacheObj = {
    async addAll(reqs) { addedRequests.push(...reqs); },
    async put(req, res) { cacheStore.set(typeof req === "string" ? req : req.url, res); },
  };
  const caches = {
    async open() { return cacheObj; },
    async keys() { return []; },
    async delete() { return true; },
    async match(req) {
      const key = typeof req === "string" ? req : req.url;
      return cacheStore.get(key) ?? null;
    },
  };
  const timers = [];
  const fakeSetTimeout = (fn, ms) => {
    const entry = { fn, ms, cleared: false };
    timers.push(entry);
    return entry;
  };
  const fakeClearTimeout = (entry) => { if (entry) entry.cleared = true; };

  class SwRequest extends Request {
    constructor(input, init) {
      super(typeof input === "string" ? new URL(input, "https://example.test/").href : input, init);
    }
  }

  const sandbox = {
    self: {
      addEventListener(type, fn) { listeners[type] = fn; },
      skipWaiting: () => Promise.resolve(),
      clients: { claim: () => Promise.resolve() },
    },
    location: { origin: "https://example.test" },
    caches,
    fetch: fetchImpl,
    URL,
    Request: SwRequest,
    Response,
    Promise,
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
  };
  vm.runInNewContext(readFileSync(new URL("../sw.js", import.meta.url), "utf8"), sandbox);
  return { listeners, addedRequests, cacheStore, timers };
}

test("install precaches shell with cache:'reload' and leaves foods/*.json to on-demand runtime caching", async () => {
  const sw = loadSw({ fetchImpl: async () => new Response("ok", { status: 200 }) });
  let wait;
  sw.listeners.install({ waitUntil(p) { wait = p; } });
  await wait;
  assert.ok(sw.addedRequests.length > 0);
  for (const r of sw.addedRequests) {
    assert.ok(r instanceof Request);
    assert.equal(r.cache, "reload");
    assert.ok(!r.url.includes("foods/jp.json") && !r.url.includes("foods/us.json"));
  }
});

test("fetch falls back to cache after timeout on lie-fi when a cached copy exists", async () => {
  const cached = new Response("cached-body", { status: 200 });
  const sw = loadSw({
    fetchImpl: () => new Promise(() => {}), // hangs forever (lie-fi)
    initialCache: { "https://example.test/app.js": cached },
  });
  let responsePromise;
  sw.listeners.fetch({
    request: new Request("https://example.test/app.js"),
    waitUntil() {},
    respondWith(p) { responsePromise = p; },
  });
  const fallbackTimer = sw.timers.find((t) => t.ms === 2500);
  assert.ok(fallbackTimer, "schedules a 2.5s network timeout fallback");
  fallbackTimer.fn();
  const res = await responsePromise;
  assert.equal(await res.text(), "cached-body");
});

test("fetch runtime-caches foods/us.json on first load even if slower than 2.5s", async () => {
  let resolveFetch;
  const sw = loadSw({
    fetchImpl: () => new Promise((r) => { resolveFetch = r; }),
  });
  let responsePromise, waitPromise;
  sw.listeners.fetch({
    request: new Request("https://example.test/foods/us.json"),
    waitUntil(p) { waitPromise = p; },
    respondWith(p) { responsePromise = p; },
  });
  // Fire the 2.5s timeout: no cached copy exists yet, so it keeps waiting for network.
  const fallbackTimer = sw.timers.find((t) => t.ms === 2500);
  fallbackTimer.fn();
  await Promise.resolve();
  resolveFetch(new Response('{"foods":[]}', { status: 200 }));
  const res = await responsePromise;
  await waitPromise;
  assert.equal(await res.text(), '{"foods":[]}');
  assert.ok(sw.cacheStore.has("https://example.test/foods/us.json"), "cached on demand");
});
