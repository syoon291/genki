// account-view.js & sync-view.js: offline guards, sign-out final sync + GitHub PAT
// erasure on shared-phone erase, and multi-tab refresh-token rotation guard.
import { test } from "node:test";
import assert from "node:assert/strict";
import { foodEntry } from "./fixtures.mjs";
import * as db from "../db.js";
import { accountAutoSync, accountSection, handleAccountAct, setAccountHooks } from "../account-view.js";
import { autoSync, handleSyncAct, setSyncHooks } from "../sync-view.js";
import { buildBackup } from "../backup.js";

const { DB_NAME, DEVICE_DB, KEY_PATHS } = db;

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
                put(rec) { deviceMap.set(rec.key, rec.value); },
                delete(k) { deviceMap.delete(k); },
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
              },
              delete(k) {
                mainStores[storeName] = mainStores[storeName].filter((r) => r[kp] !== k);
              },
            };
          },
        };
        // IndexedDB completes after the request handlers, including reads they enqueue.
        tx.abort = () => { tx.aborted = true; queueMicrotask(() => tx.onabort?.()); };
        setImmediate(() => { if (!tx.aborted) tx.oncomplete?.(); });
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

const testSession = (id) => ({
  user: { id, email: id + "@example.com" }, expiresAt: Date.now() + 3600e3,
  accessToken: "access-" + id, refreshToken: "refresh-" + id,
});

// A manual action redraws once when it starts and once more after it settles.
function runAction(act) {
  const account = act.startsWith("account-");
  return new Promise(resolve => {
    let renders = 0;
    (account ? setAccountHooks : setSyncHooks)({
      rerender: () => { if (++renders === 2) resolve(); }, restored: () => {},
    });
    assert.equal((account ? handleAccountAct : handleSyncAct)(act), true);
  });
}

test("first sync asks before sending even a profile, workout draft or deletion alone", async () => {
  for (const stores of [
    { meta: [{ key: "profile", value: { goalKg: 72 } }] },
    { meta: [{ key: "liftDraft", value: { entries: [] } }] },
    { deleted: [{ id: 'entries:"gone"', store: "entries", key: "gone", at: "2026-01-01" }] },
  ]) {
    let requests = 0;
    const env = installMockEnv({
      device: { accountSession: testSession("new") }, stores, confirms: [false],
      fetchImpl: async () => jsonRes(200, ++requests === 1 ? [] : 1),
    });
    try {
      await runAction("account-sync");
      assert.match(env.confirmCalls[0] ?? "", /new@example\.com/);
      assert.equal(requests, 0);
      assert.equal(env.deviceMap.has("accountOwner"), false);
    } finally { env.restore(); }
  }
});

test("a first upload retry keeps the original consented records", async () => {
  const sizes = [];
  const session = testSession("first");
  const env = installMockEnv({
    device: { accountSession: session }, stores: { entries: [{ id: "original" }] },
    fetchImpl: async (url, init) => {
      if (url.includes("/auth/v1/token")) return jsonRes(200, { user: session.user, access_token: "new", refresh_token: "next", expires_in: 3600 });
      if (url.includes("/records")) return jsonRes(200, []);
      sizes.push(JSON.parse(init.body).rows.length);
      if (sizes.length === 1) {
        env.mainStores.entries.push({ id: "later" });
        return jsonRes(401, {});
      }
      return jsonRes(200, 1);
    },
  });
  try {
    await runAction("account-sync");
    assert.deepEqual(sizes, [1, 1]);
    assert.equal(env.mainStores.entries.length, 2);
  } finally { env.restore(); }
});

test("a failed second upload leaves the log linked to the first account", async () => {
  const owners = [];
  const env = installMockEnv({
    device: { accountSession: testSession("first") },
    stores: { entries: Array.from({ length: 501 }, (_, i) => ({ id: String(i) })) },
    fetchImpl: async url => {
      if (new URL(url).pathname === "/rest/v1/records") return jsonRes(200, []);
      owners.push(env.deviceMap.get("accountOwner"));
      return owners.length === 1 ? jsonRes(200, 500) : jsonRes(503, {});
    },
  });
  try {
    await runAction("account-sync");
    assert.deepEqual(owners, ["first", "first"]);
    assert.equal(env.deviceMap.has("accountLastSyncedAt"), false);
    env.deviceMap.set("accountSession", testSession("second"));
    await runAction("account-sync");
    assert.equal(owners.length, 2);
    assert.equal(env.deviceMap.get("accountOwner"), "first");
  } finally { env.restore(); }
});

test("sign-out warns of unsynced changes if the server accepted fewer rows than sent", async () => {
  const env = installMockEnv({
    device: { accountSession: testSession("first"), accountOwner: "first" },
    stores: { entries: [{ id: "unsynced" }] }, confirms: [true, false],
    fetchImpl: async url => {
      const path = new URL(url).pathname;
      if (path === "/rest/v1/records") return jsonRes(200, []);
      if (path === "/rest/v1/rpc/push") return jsonRes(200, 0);
      return jsonRes(204);
    },
  });
  try {
    await runAction("account-signout");
    assert.match(env.confirmCalls[1], /unsynced edits would be lost/);
    assert.equal(env.deviceMap.has("accountLastSyncedAt"), false);
    assert.deepEqual(env.mainStores.entries, [{ id: "unsynced" }]);
  } finally { env.restore(); }
});

test("restore cancels without writing when another tab saves during confirmation", async () => {
  const env = installMockEnv({
    device: { syncToken: "synthetic" },
    fetchImpl: async (_url, init) => init.headers.Accept.includes("object")
      ? jsonRes(200, { sha: "old" })
      : jsonRes(200, buildBackup({ entries: [foodEntry("backup")] })),
  });
  try {
    globalThis.confirm = () => { env.mainStores.entries.push({ id: "new-edit" }); return true; };
    await runAction("sync-restore");
    assert.deepEqual(env.mainStores.entries, [{ id: "new-edit" }]);
    assert.equal(env.deviceMap.has("syncSha"), false);
    assert.equal(await db.getMeta("lastImportAt", null), null);
  } finally { env.restore(); }
});

function switchUser(env) {
  env.deviceMap.clear();
  env.deviceMap.set("accountSession", testSession("second"));
  env.deviceMap.set("accountOwner", "second");
  env.mainStores.entries = [{ id: "second-only" }];
  env.mainStores.meta = [{ key: "localEraseId", value: "after-erase" }];
}

test("a late private-repository response cannot restore erased data or its sync markers", async () => {
  let puts = 0;
  const env = installMockEnv({
    device: { syncToken: "synthetic", syncSha: "previous" },
    stores: { entries: [{ id: "first-only" }] },
    fetchImpl: async (_url, init) => {
      if (init.method === "PUT") {
        puts++;
        switchUser(env);
        return jsonRes(200, { content: { sha: "late" } });
      }
      if (init.headers.Accept.includes("object")) return jsonRes(200, { sha: "previous" });
      if (init.headers.Accept.includes("raw")) return jsonRes(200, buildBackup({ entries: [foodEntry("old-remote")] }));
      return jsonRes(200, { private: true });
    },
  });
  setSyncHooks({ rerender: () => {}, restored: () => {} });
  try {
    env.setOnline(true);
    await autoSync();
    assert.equal(puts, 1);
    assert.deepEqual(env.mainStores.entries, [{ id: "second-only" }]);
    assert.deepEqual([...env.deviceMap.keys()].sort(), ["accountOwner", "accountSession"]);
  } finally { env.restore(); }
});

test("an account switch between pulls and uploads stops the next request and leaves no error on the new login", async () => {
  const calls = [];
  const env = installMockEnv({
    device: { accountSession: testSession("first"), accountOwner: "first" },
    stores: { entries: [{ id: "first-only" }] },
    fetchImpl: async (url) => {
      calls.push(new URL(url).pathname);
      if (calls.length === 1) { switchUser(env); return jsonRes(200, []); }
      return jsonRes(200, 1);
    },
  });
  setAccountHooks({ rerender: () => {}, restored: () => {} });
  try {
    env.setOnline(true);
    await accountAutoSync();
    assert.deepEqual(calls, ["/rest/v1/records"]);
    assert.deepEqual([...env.deviceMap.keys()].sort(), ["accountOwner", "accountSession"]);
    assert.deepEqual(env.mainStores.entries, [{ id: "second-only" }]);
  } finally { env.restore(); }
});

test("an old sign-out cannot sign out the next person after the final pull", async () => {
  const calls = [];
  const env = installMockEnv({
    device: { accountSession: testSession("first"), accountOwner: "first" },
    confirms: [true, false],
    fetchImpl: async (url) => {
      calls.push(new URL(url).pathname);
      if (calls.length === 1) { switchUser(env); return jsonRes(200, []); }
      return jsonRes(204);
    },
  });
  let finish, renders = 0;
  const done = new Promise((resolve) => { finish = resolve; });
  setAccountHooks({ rerender: () => { if (++renders >= 2) finish(); }, restored: () => {} });
  try {
    env.setOnline(true);
    handleAccountAct("account-signout");
    await done;
    assert.deepEqual(calls, ["/rest/v1/records"]);
    assert.equal(env.deviceMap.get("accountSession")?.user.id, "second");
    assert.deepEqual(env.mainStores.entries, [{ id: "second-only" }]);
  } finally { env.restore(); }
});

test("erase blocks a stale merge, restore and metadata change and keeps its marker local", async () => {
  const env = installMockEnv({ stores: { entries: [{ id: "before" }] } });
  try {
    const previous = await db.syncGuard();
    const marker = await db.eraseLog(previous.era, await db.dumpAll(previous.era));
    env.mainStores.entries = [{ id: "kept" }];
    const changes = [{ store: "entries", key: "late", before: null, after: { id: "late" } }];
    await assert.rejects(db.applyChanges(changes, previous.era), /Reload genki/);
    await assert.rejects(db.replaceAll({ entries: [] }, previous.era), /Reload genki/);
    await assert.rejects(db.dumpAll(previous.era), /Reload genki/);
    await assert.rejects(previous.write({ syncSha: "old" }), /Reload genki/);
    assert.equal(env.deviceMap.has("syncSha"), false);
    assert.deepEqual(env.mainStores.entries, [{ id: "kept" }]);
    const current = await db.syncGuard();
    assert.equal(current.era, marker);
    const imported = [{ key: "localEraseId", value: "from-file" }, { key: "profile", value: "kept" }];
    await db.replaceAll({ meta: imported }, current.era);
    await assert.rejects(db.setMeta("localEraseId", "other"), /Reserved/);
    await assert.rejects(db.del("meta", "localEraseId"), /Reserved/);
    assert.equal(await db.getMeta("localEraseId"), marker);
    assert.deepEqual((await db.dumpAll(current.era)).meta, [imported[1]]);
  } finally { env.restore(); }
});

test("a refresh response for a different person cannot replace the session or start a pull", async () => {
  const first = { ...testSession("first"), expiresAt: 0 };
  const paths = [];
  const env = installMockEnv({
    device: { accountSession: first, accountOwner: "first" },
    fetchImpl: async (url) => {
      paths.push(new URL(url).pathname);
      return jsonRes(200, { user: { id: "second" }, access_token: "new", refresh_token: "rotated" });
    },
  });
  setAccountHooks({ rerender: () => {}, restored: () => {} });
  try {
    env.setOnline(true);
    await accountAutoSync();
    assert.deepEqual(paths, ["/auth/v1/token"]);
    assert.deepEqual(env.deviceMap.get("accountSession"), first);
    assert.match(env.deviceMap.get("accountSyncError"), /Sign in again/);
  } finally { env.restore(); }
});

test("a login change after the first 500 rows stops the second upload and its status write", async () => {
  const batches = [];
  const env = installMockEnv({
    device: { accountSession: testSession("first"), accountOwner: "first" },
    stores: { entries: Array.from({ length: 501 }, (_, i) => ({ id: String(i) })) },
    fetchImpl: async (url, init) => {
      if (new URL(url).pathname === "/rest/v1/records") return jsonRes(200, []);
      batches.push(JSON.parse(init.body).rows.length);
      env.deviceMap.set("accountSession", testSession("second"));
      return jsonRes(200, 500);
    },
  });
  setAccountHooks({ rerender: () => {}, restored: () => {} });
  try {
    env.setOnline(true);
    await accountAutoSync();
    assert.deepEqual(batches, [500]);
    assert.equal(env.deviceMap.get("accountSession").user.id, "second");
    assert.equal(env.deviceMap.has("accountSyncError"), false);
    assert.equal(env.deviceMap.has("accountLastSyncedAt"), false);
  } finally { env.restore(); }
});

test("device changes and malformed identities fail closed without writing sync status", async () => {
  const env = installMockEnv({ device: { accountOwner: "first", syncToken: "previous" } });
  try {
    const guard = await db.syncGuard();
    env.deviceMap.set("syncToken", "new");
    await assert.rejects(guard.write({ lastSyncError: "late" }), /Reload genki/);
    env.deviceMap.set("syncToken", "previous");
    env.deviceMap.set("accountOwner", "second");
    await assert.rejects(guard.write({ accountOwner: null }), /Reload genki/);
    assert.equal(env.deviceMap.get("accountOwner"), "second");
    assert.equal(env.deviceMap.has("lastSyncError"), false);
    for (const [key, value] of [["accountOwner", ""], ["accountSession", {}], ["syncToken", false]]) {
      env.deviceMap.clear();
      env.deviceMap.set(key, value);
      await assert.rejects(db.syncGuard(), /Reload genki/);
    }
  } finally { env.restore(); }
});

test("sign-out warns when another tab added an unsynced entry during logout", async () => {
  const env = installMockEnv({
    device: { accountSession: testSession("first"), accountOwner: "first" },
    confirms: [true, false],
    fetchImpl: async (url) => {
      if (new URL(url).pathname === "/rest/v1/records") return jsonRes(200, []);
      env.mainStores.entries.push({ id: "during-logout" });
      return jsonRes(204);
    },
  });
  let finish, renders = 0;
  const done = new Promise((resolve) => { finish = resolve; });
  setAccountHooks({ rerender: () => { if (++renders >= 2) finish(); }, restored: () => {} });
  try {
    env.setOnline(true);
    handleAccountAct("account-signout");
    await done;
    assert.match(env.confirmCalls[1], /changes.+would be lost/i);
    assert.deepEqual(env.mainStores.entries, [{ id: "during-logout" }]);
  } finally { env.restore(); }
});

test("an edit after erase confirmation cancels the clear and preserves ownership", async () => {
  const env = installMockEnv({
    device: { accountSession: testSession("first"), accountOwner: "first" },
    fetchImpl: async (url) => new URL(url).pathname === "/rest/v1/records" ? jsonRes(200, []) : jsonRes(204),
  });
  let finish, renders = 0, confirms = 0;
  const done = new Promise((resolve) => { finish = resolve; });
  setAccountHooks({ rerender: () => { if (++renders >= 2) finish(); }, restored: () => {} });
  try {
    env.setOnline(true);
    globalThis.confirm = () => {
      if (++confirms === 2) env.mainStores.entries.push({ id: "concurrent" });
      return true;
    };
    handleAccountAct("account-signout");
    await done;
    assert.equal(confirms, 2);
    assert.deepEqual(env.mainStores.entries, [{ id: "concurrent" }]);
    assert.equal(env.deviceMap.get("accountOwner"), "first");
    assert.equal(env.deviceMap.has("accountSession"), false);
  } finally { env.restore(); }
});

test("a malformed account workout stops sign-out sync before it can replace the phone's good copy", async () => {
  const local = { id: "session", day: "Day A", date: "2026-01-01T00:00:00Z", sets: [{ exId: "bench", w: 20, reps: 8 }] };
  const later = "2026-02-01T00:00:00Z";
  const row = { store: "workouts", key: '"session"', data: { ...local, editedAt: later }, edited_at: later, deleted: false };
  for (const change of [{ data: { ...row.data, sets: undefined } }, { key: '"another"' }, { data: null },
    { deleted: "false" }, { deleted: true, data: { store: "workouts", key: "another", at: later } }]) {
    const paths = [];
    const env = installMockEnv({
      device: { accountSession: testSession("first"), accountOwner: "first" },
      stores: { workouts: [local] }, confirms: [true, false],
      fetchImpl: async url => {
        const path = new URL(url).pathname;
        paths.push(path);
        if (path === "/rest/v1/records") return jsonRes(200, [{ ...row, ...change }]);
        if (path === "/rest/v1/rpc/push") return jsonRes(200, 1);
        return jsonRes(204);
      },
    });
    try {
      await runAction("account-signout");
      assert.deepEqual(env.mainStores.workouts, [local]);
      assert.deepEqual(paths, ["/rest/v1/records", "/auth/v1/logout"]);
      assert.match(env.confirmCalls[1], /unsynced edits would be lost/i);
      assert.doesNotMatch(env.confirmCalls[1], /keeps its copy/i);
      assert.equal(env.deviceMap.has("accountLastSyncedAt"), false);
    } finally { env.restore(); }
  }
});

test("a different account cannot promise an up-to-date copy of the previous owner's log", async () => {
  const env = installMockEnv({
    device: { accountSession: testSession("second"), accountOwner: "first" },
    stores: { entries: [{ id: "unconfirmed" }] }, confirms: [false],
  });
  try {
    const section = await accountSection();
    await runAction("account-erase");
    for (const warning of [section, env.confirmCalls[0]]) {
      assert.doesNotMatch(warning, /keeps its (own )?copy/i);
      assert.match(warning, /unsynced/i);
    }
    assert.deepEqual(env.mainStores.entries, [{ id: "unconfirmed" }]);
  } finally { env.restore(); }
});

test("a corrupt cloud backup leaves workout history intact before restore confirmation", async () => {
  const session = { id: "day", day: "Day A", date: "2026-01-01T00:00:00Z", sets: [{ exId: "bench", w: 20, reps: 7 }] };
  const damaged = { ...session, sets: undefined, editedAt: "2026-01-02T00:00:00Z" };
  const env = installMockEnv({
    device: { syncToken: "synthetic" },
    stores: { workouts: [session] },
    fetchImpl: async (_url, init) => init.headers.Accept.includes("object")
      ? jsonRes(200, { sha: "old" })
      : jsonRes(200, buildBackup({ workouts: [damaged] })),
  });
  try {
    await runAction("sync-restore");
    assert.deepEqual(env.mainStores.workouts, [session]);
    assert.equal(env.confirmCalls.length, 0);
    assert.equal(env.deviceMap.has("syncSha"), false);
  } finally { env.restore(); }
});
