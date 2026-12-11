// account-view.js & sync-view.js: offline guards, sign-out final sync + GitHub PAT
// erasure on shared-phone erase, and multi-tab refresh-token rotation guard.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DB_NAME, DEVICE_DB, KEY_PATHS } from "../db.js";
import { accountAutoSync, handleAccountAct, setAccountHooks } from "../account-view.js";
import { autoSync } from "../sync-view.js";

function installMockEnv({ device = {}, stores = {}, fetchImpl, confirms = [] } = {}) {
  const prevIDB = globalThis.indexedDB;
  const prevFetch = globalThis.fetch;
  const prevConfirm = globalThis.confirm;
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, "navigator");

  const deviceMap = new Map(Object.entries(device));
  const mainStores = Object.fromEntries(Object.keys(KEY_PATHS).map((n) => [n, [...(stores[n] || [])]]));
  let idbOpens = 0;

  function makeReq(valFn) {
    const req = {};
    queueMicrotask(() => { req.result = valFn(); req.onsuccess?.({ target: req }); });
    return req;
  }

  function makeHandle(name) {
    const handle = {
      name,
      objectStoreNames: name === DEVICE_DB ? ["kv"] : Object.keys(mainStores),
      onversionchange: null,
      onclose: null,
      close() {},
      transaction() {
        const tx = {
          oncomplete: null,
          onerror: null,
          onabort: null,
          objectStore(storeName) {
            if (name === DEVICE_DB) {
              return {
                get(k) { return makeReq(() => (deviceMap.has(k) ? { key: k, value: deviceMap.get(k) } : undefined)); },
                put(rec) { deviceMap.set(rec.key, rec.value); queueMicrotask(() => tx.oncomplete?.()); },
                delete(k) { deviceMap.delete(k); queueMicrotask(() => tx.oncomplete?.()); },
              };
            }
            const kp = KEY_PATHS[storeName];
            return {
              get(k) { return makeReq(() => mainStores[storeName].find((r) => r[kp] === k)); },
              getAll() { return makeReq(() => [...mainStores[storeName]]); },
              clear() { mainStores[storeName] = []; },
              put(rec) {
                const list = mainStores[storeName];
                const i = list.findIndex((r) => r[kp] === rec[kp]);
                if (i >= 0) list[i] = rec; else list.push(rec);
                queueMicrotask(() => tx.oncomplete?.());
              },
              delete(k) {
                mainStores[storeName] = mainStores[storeName].filter((r) => r[kp] !== k);
                queueMicrotask(() => tx.oncomplete?.());
              },
            };
          },
        };
        if (name === DB_NAME) queueMicrotask(() => tx.oncomplete?.());
        return tx;
      },
    };
    return handle;
  }

  const handles = [];
  globalThis.indexedDB = {
    open(name) {
      idbOpens++;
      const req = {};
      queueMicrotask(() => {
        const h = makeHandle(name);
        handles.push(h);
        req.result = h;
        req.onsuccess?.({ target: req });
      });
      return req;
    },
  };
  if (fetchImpl) globalThis.fetch = fetchImpl;
  const confirmCalls = [];
  globalThis.confirm = (msg) => {
    confirmCalls.push(msg);
    return confirms.length ? confirms.shift() : true;
  };

  return {
    deviceMap,
    mainStores,
    confirmCalls,
    get idbOpens() { return idbOpens; },
    setOnline(val) {
      Object.defineProperty(globalThis, "navigator", { value: { onLine: val }, configurable: true, writable: true });
    },
    restore() {
      // Close handles so db.js drops cached promises between tests.
      for (const h of handles) h.onclose?.();
      if (prevIDB === undefined) delete globalThis.indexedDB; else globalThis.indexedDB = prevIDB;
      if (prevFetch === undefined) delete globalThis.fetch; else globalThis.fetch = prevFetch;
      if (prevConfirm === undefined) delete globalThis.confirm; else globalThis.confirm = prevConfirm;
      if (prevNavDesc) Object.defineProperty(globalThis, "navigator", prevNavDesc);
      else delete globalThis.navigator;
    },
  };
}

const jsonRes = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => (body === undefined ? "" : JSON.stringify(body)),
  json: async () => body,
});

test("accountAutoSync and sync-view autoSync skip immediately when navigator.onLine is false", async () => {
  let fetched = false;
  const env = installMockEnv({ fetchImpl: async () => { fetched = true; return jsonRes(200, []); } });
  try {
    env.setOnline(false);
    await accountAutoSync();
    await autoSync();
    assert.equal(fetched, false);
    assert.equal(env.idbOpens, 0);
  } finally {
    env.restore();
  }
});

test("sign-out runs final sync first and eraseLocal clears GitHub PAT and sync keys", async () => {
  const calls = [];
  const session = { accessToken: "acc-1", refreshToken: "ref-1", expiresAt: Date.now() + 3600e3, user: { id: "u-1", email: "user@example.com" } };
  const env = installMockEnv({
    device: {
      accountSession: session,
      accountOwner: "u-1",
      accountLastSyncedAt: "2026-01-01T00:00:00.000Z",
      syncToken: "github_pat_FAKE0000000000000000000000",
      syncSha: "sha1",
      lastSyncedAt: "2026-01-01T00:00:00.000Z",
      lastSyncError: "old error",
      syncNoticeHidden: true,
    },
    stores: {
      entries: [{ id: "e1", date: "2026-03-01", kcal: 200, editedAt: "2026-03-01T12:00:00.000Z" }],
    },
    confirms: [true, true],
    fetchImpl: async (url, init) => {
      const path = new URL(url).pathname;
      calls.push({ path, method: init.method || "GET" });
      if (path === "/rest/v1/records") return jsonRes(200, []);
      if (path === "/rest/v1/rpc/push") return jsonRes(200, 1);
      if (path === "/auth/v1/logout") return jsonRes(204);
      return jsonRes(404, {});
    },
  });
  let done;
  const finished = new Promise((r) => { done = r; });
  let renders = 0;
  setAccountHooks({ rerender: () => { if (++renders >= 2) done(); }, restored: () => {} });
  try {
    env.setOnline(true);
    assert.equal(handleAccountAct("account-signout"), true);
    await finished;
    // Final sync (pull + push) happened BEFORE logout.
    const paths = calls.map((c) => c.path);
    assert.ok(paths.indexOf("/rest/v1/records") >= 0);
    assert.ok(paths.indexOf("/rest/v1/rpc/push") > paths.indexOf("/rest/v1/records"));
    assert.ok(paths.indexOf("/auth/v1/logout") > paths.indexOf("/rest/v1/rpc/push"));
    // Both account keys and GitHub sync keys are wiped on erase.
    for (const k of ["accountSession", "accountOwner", "accountLastSyncedAt", "accountSyncError", "accountNoticeHidden", "syncToken", "syncSha", "lastSyncedAt", "lastSyncError", "syncNoticeHidden"]) {
      assert.equal(env.deviceMap.has(k), false, `expected ${k} to be deleted`);
    }
    assert.deepEqual(env.mainStores.entries, []);
  } finally {
    env.restore();
  }
});

test("multi-tab refresh-token rotation guard adopts newer session stored by another tab", async () => {
  const oldSession = { accessToken: "old-a", refreshToken: "old-r", expiresAt: Date.now() - 1000, user: { id: "u-1", email: "user@example.com" } };
  const rotatedSession = { accessToken: "new-a", refreshToken: "new-r", expiresAt: Date.now() + 3600e3, user: { id: "u-1", email: "user@example.com" } };
  const authHeaders = [];
  const env = installMockEnv({
    device: {
      accountSession: oldSession,
      accountOwner: "u-1",
      accountLastSyncedAt: "2020-01-01T00:00:00.000Z",
    },
    fetchImpl: async (url, init) => {
      const path = new URL(url).pathname;
      if (path === "/auth/v1/token") {
        // Simulate another tab rotating the refresh token while our refresh was in flight.
        env.deviceMap.set("accountSession", rotatedSession);
        return jsonRes(400, { error_code: "refresh_token_not_found", msg: "Already used" });
      }
      if (path === "/rest/v1/records") {
        authHeaders.push(init.headers.Authorization);
        return jsonRes(200, []);
      }
      return jsonRes(200, 0);
    },
  });
  setAccountHooks({ rerender: () => {}, restored: () => {} });
  try {
    env.setOnline(true);
    await accountAutoSync(new Date("2026-03-02T12:00:00.000Z"));
    // Must keep the rotated session and use its access token rather than signing out.
    assert.deepEqual(env.deviceMap.get("accountSession"), rotatedSession);
    assert.deepEqual(authHeaders, ["Bearer new-a"]);
    assert.equal(env.deviceMap.has("accountSyncError"), false);
  } finally {
    env.restore();
  }
});
