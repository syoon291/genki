// Exercise the real service worker with separate caches on a shared Pages origin.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const scope = "https://example.test/projects/genki/";
const urlFor = (req) => new URL(typeof req === "string" ? req : req.url, scope).href;
const offline = async () => { throw new TypeError("offline"); };

function loadSw(fetchImpl = offline, tableFetch = offline) {
  const listeners = {};
  const stores = new Map();
  const addedRequests = [];
  let installed, claimed = false;
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const entries = stores.get(name);
      return {
        // Record the install list. Tests seed only the responses still available offline.
        async addAll(reqs) {
          if (reqs.some(req => req.url.includes("foods/"))) {
            const batch = await Promise.all(reqs.map(tableFetch));
            reqs.forEach((req, i) => entries.set(urlFor(req), batch[i]));
            return;
          }
          installed = name;
          addedRequests.push(...reqs);
        },
        async put(req, res) { entries.set(urlFor(req), res); },
        async match(req, { ignoreSearch } = {}) {
          const key = (url) => ignoreSearch ? url.split("?")[0] : url;
          const wanted = key(urlFor(req));
          for (const [url, res] of entries) {
            if (key(url) === wanted) return res.clone();
          }
        },
      };
    },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); },
    // An unscoped lookup can hit another app's cache first.
    async match(req, options = {}) {
      for (const name of stores.keys()) {
        if (options.cacheName !== undefined && name !== options.cacheName) continue;
        const hit = await (await this.open(name)).match(req, options);
        if (hit) return hit;
      }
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
      super(typeof input === "string" ? urlFor(input) : input, init);
    }
  }

  const sandbox = {
    self: {
      registration: { scope },
      addEventListener(type, fn) { listeners[type] = fn; },
      skipWaiting: () => Promise.resolve(),
      clients: { async claim() { claimed = true; } },
    },
    location: new URL("sw.js", scope),
    caches,
    fetch: fetchImpl,
    URL,
    Request: SwRequest, AbortController,
    Response,
    Promise,
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
  };
  vm.runInNewContext(readFileSync(new URL("../sw.js", import.meta.url), "utf8"), sandbox);

  function lifecycle(type) {
    let wait;
    listeners[type]({ waitUntil(p) { wait = p; } });
    assert.ok(wait, type);
    return wait;
  }
  function fetchEvent(path, { method = "GET", navigate = false } = {}) {
    const request = new SwRequest(path, { method });
    // Node's Request constructor does not accept the browser-only "navigate" mode.
    if (navigate) Object.defineProperty(request, "mode", { value: "navigate" });
    let response, wait;
    listeners.fetch({
      request,
      waitUntil(p) { wait = p; },
      respondWith(p) { response = p; },
    });
    return { response, wait };
  }
  return {
    caches, addedRequests, timers, fetchEvent,
    async install() { await lifecycle("install"); return installed; },
    async activate() { await lifecycle("activate"); assert.ok(claimed); },
  };
}

test("both food lists are available on the first offline search after a fresh install", async () => {
  const sw = loadSw(offline, async (req) => {
    assert.equal(req.cache, "no-cache");
    assert.ok(req.url.startsWith(scope));
    return new Response(req.url);
  });
  await sw.install();
  await sw.activate();
  for (const path of ["foods/jp.json", "foods/us.json"]) {
    const { response, wait } = sw.fetchEvent(path);
    assert.equal(await (await response).text(), urlFor(path));
    await wait;
  }
});

test("a stuck optional cache cannot hold up the worker installation", async () => {
  const requests = [];
  const sw = loadSw(offline, req => {
    requests.push(req);
    return new Promise(() => {}); // Simulate a cache that ignores abort.
  });
  const installing = sw.install();
  await new Promise(resolve => setImmediate(resolve));
  const deadline = sw.timers.find(t => t.ms === 5000);
  assert.equal(requests.length, 2);
  assert.ok(deadline);
  deadline.fn();
  await installing;
  assert.ok(requests.every(req => req.signal.aborted));
  assert.ok(deadline.cleared);
  await sw.activate();
});

test("the required shell installs with reload even when food downloads fail", async () => {
  const sw = loadSw();
  const name = await sw.install();
  assert.match(name, /^genki-v[1-9]\d*$/);
  assert.ok(Number(name.slice("genki-v".length)) > 16, "replace the v16 shell with the new views and styles");
  assert.ok(sw.addedRequests.length > 0);
  for (const r of sw.addedRequests) {
    assert.ok(r instanceof Request);
    assert.equal(r.cache, "reload");
    assert.ok(r.url.startsWith(scope));
    assert.ok(!r.url.includes("foods/jp.json") && !r.url.includes("foods/us.json"));
  }
});

test("activation deletes only older numbered Genki caches and claims clients", async () => {
  const sw = loadSw();
  const current = await sw.install();
  const version = Number(current.slice("genki-v".length));
  const keep = [current, `genki-v${version + 1}`, "genki-v1000", "other-v1", "other-genki-v1",
    "genki", "genki-v", "genki-v1-assets", "genki-v01", "genki-v1.1", "Genki-v1"];
  for (const name of [...keep, "genki-v1", "genki-v9", `genki-v${version - 1}`]) await sw.caches.open(name);
  await sw.activate();
  assert.deepEqual(await sw.caches.keys(), keep);
});

test("sibling paths, other origins and non-GET requests bypass the worker", () => {
  const sw = loadSw(() => assert.fail("unexpected fetch"));
  for (const event of [
    sw.fetchEvent("../other/app.js"),
    sw.fetchEvent("../genki-extra/", { navigate: true }),
    sw.fetchEvent("/app.js"),
    sw.fetchEvent("https://elsewhere.test/projects/genki/app.js"),
    sw.fetchEvent("app.js", { method: "POST" }),
  ]) {
    assert.equal(event.response, undefined);
    assert.equal(event.wait, undefined);
  }
  assert.equal(sw.timers.length, 0);
});

test("offline reads use only this shell, including the navigation fallback", async () => {
  const sw = loadSw();
  const sibling = await sw.caches.open("other-v1");
  for (const path of ["app.js", "index.html", "other.js", "route"]) {
    await sibling.put(path, new Response("another app"));
  }
  const shell = await sw.caches.open(await sw.install());
  assert.equal((await sw.fetchEvent("route", { navigate: true }).response).type, "error");
  await shell.put("app.js", new Response("my script"));
  await shell.put("index.html", new Response("my shell"));
  assert.equal(await (await sw.fetchEvent("app.js?rev=2").response).text(), "my script");
  assert.equal(await (await sw.fetchEvent("route", { navigate: true }).response).text(), "my shell");
  await shell.put("route", new Response("saved page"));
  assert.equal(await (await sw.fetchEvent("route", { navigate: true }).response).text(), "saved page");
  assert.equal((await sw.fetchEvent("other.js").response).type, "error");
});

test("online requests prefer the network and only a 200 replaces a cached copy", async () => {
  const replies = [new Response("fresh"), new Response("unavailable", { status: 503 })];
  const sw = loadSw(async () => replies.shift());
  const shell = await sw.caches.open(await sw.install());
  await shell.put("app.js", new Response("stale"));
  const first = sw.fetchEvent("app.js");
  assert.equal(await (await first.response).text(), "fresh");
  await first.wait;
  const second = sw.fetchEvent("app.js");
  assert.equal((await second.response).status, 503);
  await second.wait;
  assert.equal(await (await shell.match("app.js")).text(), "fresh");
  assert.ok(sw.timers.every((t) => t.cleared));
});

test("a slow navigation with no current shell waits for the network past both timers", async () => {
  let resolveFetch;
  const sw = loadSw(() => new Promise((resolve) => { resolveFetch = resolve; }));
  const sibling = await sw.caches.open("other-v1");
  await sibling.put("index.html", new Response("another app"));
  const { response, wait } = sw.fetchEvent("route", { navigate: true });
  sw.timers.find((t) => t.ms === 2500).fn();
  await new Promise((resolve) => setImmediate(resolve));
  sw.timers.find((t) => t.ms === 10000).fn();
  await wait;
  resolveFetch(new Response("online page"));
  assert.equal(await (await response).text(), "online page");
});

test("fetch falls back to the current cache after 2.5s and refreshes it when the network recovers", async () => {
  let resolveFetch;
  const sw = loadSw((req, options) => {
    assert.equal(options.cache, "no-cache");
    return new Promise((resolve) => { resolveFetch = resolve; });
  });
  const sibling = await sw.caches.open("other-v1");
  await sibling.put("app.js", new Response("another app"));
  const shell = await sw.caches.open(await sw.install());
  await shell.put("app.js", new Response("cached-body"));
  const { response, wait } = sw.fetchEvent("app.js");
  const fallbackTimer = sw.timers.find((t) => t.ms === 2500);
  const waitTimer = sw.timers.find((t) => t.ms === 10000);
  assert.ok(fallbackTimer && waitTimer);
  fallbackTimer.fn();
  assert.equal(await (await response).text(), "cached-body");
  resolveFetch(new Response("updated"));
  await wait;
  assert.equal(await (await shell.match("app.js")).text(), "updated");
  assert.equal(await (await sibling.match("app.js")).text(), "another app");
  assert.ok(waitTimer.cleared);
});

test("fetch runtime-caches foods/us.json on first load even if slower than 2.5s", async () => {
  let resolveFetch;
  const sw = loadSw(() => new Promise((r) => { resolveFetch = r; }));
  const shell = await sw.caches.open(await sw.install());
  const { response, wait } = sw.fetchEvent("foods/us.json");
  // No cached copy exists yet, so it keeps waiting for the network.
  sw.timers.find((t) => t.ms === 2500).fn();
  await new Promise((resolve) => setImmediate(resolve));
  resolveFetch(new Response('{"foods":[]}'));
  const res = await response;
  await wait;
  assert.equal(await res.text(), '{"foods":[]}');
  assert.equal(await (await shell.match("foods/us.json")).text(), '{"foods":[]}');
});
