// IndexedDB store: one database ("genki"), one object store per kind of data.
// Later phases add stores by bumping DB_VERSION (and SCHEMA in backup.js) and
// adding a step to UPGRADES; existing data is never dropped by an upgrade.
import { TOMBSTONES, tombstoneId, withTombstones } from "./merge.js";

export const DB_NAME = "genki";
export const DB_VERSION = 10;

// The keyPath of each store, so a backup can be checked before it replaces anything.
export const KEY_PATHS = { meta: "key", entries: "id", myFoods: "id", weighIns: "date", workouts: "id", nutritionWeeks: "weekStart", [TOMBSTONES]: "id", myMeals: "id", days: "date", fasts: "id", exercises: "id", bodyScans: "id" };

// UPGRADES[n] moves a database from version n to n+1.
const UPGRADES = [
  (db) => {
    // Key-value settings and small app facts: { key, value }.
    db.createObjectStore("meta", { keyPath: KEY_PATHS.meta });
  },
  (db) => {
    // Food log: one record per food eaten, found by its local day ("YYYY-MM-DD").
    db.createObjectStore("entries", { keyPath: KEY_PATHS.entries }).createIndex("date", "date");
    // Saved foods: name and nutrients per serving.
    db.createObjectStore("myFoods", { keyPath: KEY_PATHS.myFoods });
  },
  (db) => {
    // Weigh-ins: at most one per local day, keyed by that day ("YYYY-MM-DD").
    db.createObjectStore("weighIns", { keyPath: KEY_PATHS.weighIns });
  },
  (db) => {
    // Finished workout sessions: { id, date (ISO time), day, sets: [{ exId, w (lb), reps, rir }], minutes } (set fields added in version 9).
    db.createObjectStore("workouts", { keyPath: KEY_PATHS.workouts });
  },
  (db) => {
    // Imported weekly nutrition averages (read-only history), keyed by the week's first day:
    // { weekStart, weekEnd, kcal, protein, carbs, fat, fiber, carbPct, fatPct, proteinPct, at }.
    db.createObjectStore("nutritionWeeks", { keyPath: KEY_PATHS.nutritionWeeks });
  },
  (db) => {
    // Tombstones, so sync carries deletions: { id: "<store>:<key as JSON>", store, key, at (ISO time deleted) }.
    // Existing records need no change: until their next edit, merge.js reads their own time.
    db.createObjectStore(TOMBSTONES, { keyPath: KEY_PATHS[TOMBSTONES] });
  },
  (db) => {
    // My meals: several foods saved as one item and logged together:
    // { id, name, items: [{ name, source, ref, amount, unit, base }], uses, lastUsed, createdAt }.
    db.createObjectStore("myMeals", { keyPath: KEY_PATHS.myMeals });
  },
  (db) => {
    // Day trackers. Days: one record per local day, { date, water (glasses),
    // exerciseKcal, steps, exerciseSource? }. Fasts: { id, start, end (ISO, null
    // while running), goalHours }. New stores only: no existing record changes.
    db.createObjectStore("days", { keyPath: KEY_PATHS.days });
    db.createObjectStore("fasts", { keyPath: KEY_PATHS.fasts });
  },
  (db) => {
    // The owner's own exercises, from an imported workout history: { id: "x-<slug>", name }.
    // Sets name them by id like library exercises. Version 9 also lets a set carry
    // rep notation (fractional reps, hard, extra, one side, drop, bodyweight):
    // added optional fields, so existing sessions need no change.
    db.createObjectStore("exercises", { keyPath: KEY_PATHS.exercises });
  },
  (db) => {
    // Body scans (InBody-style printouts): { id: "scan-<date>[T<time>]", date, time,
    // unit, weightKg, smmKg, fatKg, leanKg, pbf, vfa, bmr, ecwTbw, at }. Kept apart
    // from weighIns: a scan's weight is clothed. A new store only.
    db.createObjectStore("bodyScans", { keyPath: KEY_PATHS.bodyScans });
  },
];

let dbPromise;

export function openDB() {
  if (dbPromise) return dbPromise;
  const p = new Promise((resolve, reject) => {
    if (!("indexedDB" in globalThis)) { reject(new Error("This browser has no IndexedDB.")); return; }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      for (let v = e.oldVersion; v < DB_VERSION; v++) UPGRADES[v](db, req.transaction);
    };
    req.onsuccess = () => {
      const db = req.result;
      // Another tab opened a newer version: close so its upgrade can run.
      db.onversionchange = () => { db.close(); if (dbPromise === p) dbPromise = undefined; };
      // iOS Safari can close an idle IDB handle on its own: drop the cached promise so the next call reopens it.
      db.onclose = () => { if (dbPromise === p) dbPromise = undefined; };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("genki is open in another tab with an older version. Close it and reload."));
  });
  dbPromise = p;
  p.catch(() => { if (dbPromise === p) dbPromise = undefined; });
  return p;
}

const done = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  // tx.error is still null when a request error bubbles here; onabort follows with it set.
  tx.onerror = (e) => reject(tx.error ?? e.target?.error ?? new Error("Transaction failed"));
  tx.onabort = () => reject(tx.error || new Error("Transaction aborted"));
});

const result = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

export async function storeNames() {
  const db = await openDB();
  return [...db.objectStoreNames];
}

export async function get(store, key) {
  const db = await openDB();
  return result(db.transaction(store).objectStore(store).get(key));
}

export async function getAll(store) {
  const db = await openDB();
  return result(db.transaction(store).objectStore(store).getAll());
}

// Every record whose `index` equals `value`, e.g. getByIndex("entries", "date", "2026-01-02").
export async function getByIndex(store, index, value) {
  const db = await openDB();
  return result(db.transaction(store).objectStore(store).index(index).getAll(value));
}

// Every record whose `index` falls in [lower, upper] inclusive.
export async function getByIndexRange(store, index, lower, upper) {
  const db = await openDB();
  const range = typeof IDBKeyRange !== "undefined" ? IDBKeyRange.bound(lower, upper) : undefined;
  return result(db.transaction(store).objectStore(store).index(index).getAll(range));
}

// Check availability without pulling a month of diary rows into each render.
export async function hasByIndexRange(store, index, lower, upper) {
  const db = await openDB();
  const range = IDBKeyRange.bound(lower, upper);
  return (await result(db.transaction(store).objectStore(store).index(index).getKey(range))) !== undefined;
}

// Read several stores (and optional index ranges) in one readonly transaction.
export async function readBatch(stores, indexRanges = {}) {
  const db = await openDB();
  const names = [...new Set([...stores, ...Object.keys(indexRanges)])];
  const tx = db.transaction(names);
  const out = {};
  const tasks = stores.map(async (n) => { out[n] = await result(tx.objectStore(n).getAll()); });
  for (const [n, { index, lower, upper }] of Object.entries(indexRanges)) {
    const range = typeof IDBKeyRange !== "undefined" ? IDBKeyRange.bound(lower, upper) : undefined;
    tasks.push((async () => { out[n] = await result(tx.objectStore(n).index(index).getAll(range)); })());
  }
  await Promise.all(tasks);
  return out;
}

// Every write and tombstone gets a strictly increasing ISO timestamp in this
// session so an immediate Undo after a delete (even within the same ms) always
// stamps a newer editedAt than the delete tombstone and survives sync merge.
let lastStampMs = 0;
function nextStamp() {
  const now = Date.now();
  lastStampMs = Math.max(now, lastStampMs + 1);
  return new Date(lastStampMs).toISOString();
}

// Every write stamps editedAt (ISO time) on the record: sync's merge keeps the newer edit.
const stamped = (record, at) => ({ ...record, editedAt: at });

// This local-only marker changes in the same transaction as a shared-phone
// erase. An old tab or a late sync must not repopulate the new owner's log.
// Existing installations have no marker until the first erase.
const ERA = "localEraseId";
let tabEra;
const stale = () => new Error("This phone's account or data changed. Reload genki before continuing.");
const localOnly = (store, key) => store === "meta" && key === ERA;

export async function pinLocalData() {
  if (tabEra === undefined) tabEra = await getMeta(ERA, null);
}

async function writeStores(names, era, write) {
  const db = await openDB();
  const stores = new Set(names);
  if (era !== undefined) stores.add("meta");
  const tx = db.transaction([...stores], "readwrite");
  const finished = done(tx);
  let failure;
  const abort = (err) => { failure = err; tx.abort(); };
  const run = (actual) => {
    try {
      if (actual !== era) throw stale();
      write(tx, abort);
    } catch (err) {
      // A synchronous put() failure would otherwise commit an earlier clear().
      abort(err);
    }
  };
  if (era === undefined) run();
  else {
    const req = tx.objectStore("meta").get(ERA);
    req.onsuccess = () => run(req.result?.value ?? null);
  }
  try { await finished; } catch (err) { throw failure || err; }
  if (failure) throw failure;
}

function removeRecord(tx, store, key, at) {
  if (localOnly(store, key)) throw new Error("Reserved device setting.");
  tx.objectStore(store).delete(key);
  tx.objectStore(TOMBSTONES).put({ id: tombstoneId(store, key), store, key, at });
}

// A date/time edit can change a record's key. Save the replacement and
// tombstone the old key together, only if the original is still current.
export function put(store, record, previous, confirmed) {
  if (!previous) return putBatch({ [store]: [record] }, confirmed);
  return changeRecord(store, previous, record, confirmed);
}

// A null previous record means the key must still be vacant (e.g. Undo).
export function changeRecord(store, previous, record, confirmed) {
  const key = (previous ?? record)[KEY_PATHS[store]];
  return writeConfirmed([store, TOMBSTONES], tabEra, confirmed, (tx, abort) => {
    const os = tx.objectStore(store);
    const req = os.get(key);
    req.onsuccess = () => {
      try {
        if (JSON.stringify(req.result ?? null) !== JSON.stringify(previous)) throw new Error("This record changed. Reopen it before saving.");
        if (!record) return removeRecord(tx, store, key, nextStamp());
        if (localOnly(store, record.key)) throw new Error("Reserved device setting.");
        const at = nextStamp();
        os.put(stamped(record, at));
        if (record[KEY_PATHS[store]] !== key) removeRecord(tx, store, key, at);
      } catch (err) { abort(err); }
    };
  });
}

// A repeat is additive. Recheck just the destination day as part of the
// write, in the same index order as getByIndex. Edits on other days are OK.
export async function addDiaryEntries(date, expected, entries) {
  if (entries.some(e => e.date !== date)) throw new Error("Check the destination date.");
  let added = [];
  await writeStores(["entries"], tabEra, (tx, abort) => {
    const os = tx.objectStore("entries");
    const req = os.index("date").getAll(date);
    req.onsuccess = () => {
      try {
        if (JSON.stringify(req.result) !== JSON.stringify(expected)) {
          throw new Error("This day changed. Reopen Repeat food to check the latest entries.");
        }
        const at = nextStamp();
        added = entries.map(e => stamped(e, at));
        for (const entry of added) os.add(entry);
      } catch (err) { abort(err); }
    };
  });
  return added;
}

// Undo only unchanged copies. Never discard a subsequent edit, even if a
// different tab or sync changed an item before the Undo button was tapped.
export async function undoDiaryEntries(added) {
  let removed = 0;
  await writeStores(["entries", TOMBSTONES], tabEra, (tx, abort) => {
    const os = tx.objectStore("entries");
    const at = nextStamp();
    for (const entry of added) {
      const req = os.get(entry.id);
      req.onsuccess = () => {
        try {
          if (JSON.stringify(entry) !== JSON.stringify(req.result)) return;
          removeRecord(tx, "entries", entry.id, at);
          removed++;
        } catch (err) { abort(err); }
      };
    }
  });
  return removed;
}

export function putMany(store, records) {
  return putBatch({ [store]: records });
}

// Commit all parts of one save together. For imports, check the same
// snapshots used to build the preview so a newer local edit always survives.
export function putBatch(groups, confirmed) {
  const names = Object.keys(groups).filter(name => groups[name].length);
  if (!names.length) return Promise.resolve();
  const write = tx => {
    const at = nextStamp();
    for (const store of names) {
      const os = tx.objectStore(store);
      for (const r of groups[store]) {
        if (localOnly(store, r.key)) throw new Error("Reserved device setting.");
        os.put(stamped(r, at));
      }
    }
  };
  return writeConfirmed(names, tabEra, confirmed, write);
}

// Delete records and leave a tombstone for each, so a sync removes them from
// genki-data (and other devices) instead of bringing them back.
export function delMany(store, keys) {
  return writeStores([store, TOMBSTONES], tabEra, (tx) => {
    const at = nextStamp();
    for (const key of keys) removeRecord(tx, store, key, at);
  });
}

export const del = (store, key) => delMany(store, [key]);

// Apply sync's merge result (merge.js diffStores) in one transaction, without
// stamping or tombstoning (the merged records and tombstones carry their own).
// A record that changed on this device since the dump the merge started from
// is left alone: the next sync carries that edit. Returns how many records
// (not counting tombstones) changed. For a file import, require the whole
// confirmed snapshot so a skipped edit cannot inherit a deletion marker.
export async function applyChanges(changes, era = tabEra, confirmed) {
  if (!changes.length) return { applied: 0, skipped: 0 };
  let applied = 0, skipped = 0;
  await writeConfirmed(changes.map(c => c.store), era, confirmed, (tx, abort) => {
    for (const c of changes) {
      if (localOnly(c.store, c.key)) continue;
      const os = tx.objectStore(c.store);
      const apply = () => {
        if (c.after) os.put(c.after); else os.delete(c.key);
        if (c.store !== TOMBSTONES) applied++;
      };
      if (confirmed) { apply(); continue; }
      const req = os.get(c.key);
      req.onsuccess = () => {
        if (JSON.stringify(req.result ?? null) !== JSON.stringify(c.before ?? null)) { skipped++; return; }
        try { apply(); } catch (err) { abort(err); }
      };
    }
  });
  return { applied, skipped };
}

export async function getMeta(key, fallback) {
  const row = await get("meta", key);
  return row ? row.value : fallback;
}

export function setMeta(key, value) {
  return put("meta", { key, value });
}

// Exclude the device marker from backups, exports and both sync transports.
// Read it in the same transaction as the records being sent.
export async function dumpAll(era = tabEra) {
  const db = await openDB();
  const names = [...db.objectStoreNames];
  const tx = db.transaction(names);
  const out = {};
  await Promise.all(names.map(async (n) => { out[n] = await result(tx.objectStore(n).getAll()); }));
  const current = out.meta.find(r => r.key === ERA)?.value ?? null;
  if (era !== undefined && era !== current) throw stale();
  out.meta = out.meta.filter(r => r.key !== ERA);
  return out;
}

// Another tab can write while a confirmation is open. Compare the affected
// stores in IndexedDB key order in the same transaction as the change.
function writeConfirmed(names, era, confirmed, write) {
  if (!confirmed) return writeStores(names, era, write);
  const checks = Object.keys(confirmed);
  return writeStores([...names, ...checks], era, (tx, abort) => {
    let pending = checks.length;
    if (!pending) return write(tx, abort);
    for (const name of checks) {
      const req = tx.objectStore(name).getAll();
      req.onsuccess = () => {
        try {
          const portable = rows => name === "meta" ? rows.filter(r => r.key !== ERA) : rows;
          if (JSON.stringify(portable(req.result)) !== JSON.stringify(portable(confirmed[name]))) {
            throw new Error("This phone's data changed. Check the new edits before trying again.");
          }
          if (!--pending) write(tx, abort);
        } catch (err) { abort(err); }
      };
    }
  });
}

// Replace only the named stores, resetting tombstones to the file's own.
// Restoring a backup cannot import or remove this phone's erase marker.
export async function replaceAll(fileStores, era = tabEra, confirmed) {
  if (era === undefined) era = await getMeta(ERA, null);
  const stores = withTombstones(fileStores);
  await writeConfirmed(Object.keys(stores), era, confirmed ?? await dumpAll(era), (tx) => {
    for (const [n, rows] of Object.entries(stores)) {
      const os = tx.objectStore(n);
      os.clear();
      for (const r of rows) if (!localOnly(n, r.key)) os.put(r);
      if (n === "meta" && era !== null) os.put({ key: ERA, value: era });
    }
  });
}

export async function eraseLog(era, confirmed) {
  const names = await storeNames();
  const next = globalThis.crypto?.randomUUID?.() ?? nextStamp() + "-" + Math.random();
  await writeConfirmed(names, era, confirmed, (tx) => {
    for (const store of names) tx.objectStore(store).clear();
    const meta = tx.objectStore("meta");
    meta.put({ key: ERA, value: next });
    meta.put(stamped({ key: "createdAt", value: new Date().toISOString() }, nextStamp()));
  });
  // A reload will bind the UI to the empty log. Older callbacks stay pinned.
  return next;
}

// ---------- device-only store ----------
// A second, separate database for things that belong to this device and must
// never travel: the sync token and sync state. It is not part of dumpAll() or
// replaceAll(), so it never lands in a backup, an export, a synced file, and a
// restore or import never overwrites it.

export const DEVICE_DB = "genki-device";
let devicePromise;

function openDevice() {
  if (devicePromise) return devicePromise;
  const p = new Promise((resolve, reject) => {
    if (!("indexedDB" in globalThis)) { reject(new Error("This browser has no IndexedDB.")); return; }
    const req = indexedDB.open(DEVICE_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv", { keyPath: "key" });
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); if (devicePromise === p) devicePromise = undefined; };
      db.onclose = () => { if (devicePromise === p) devicePromise = undefined; };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
  devicePromise = p;
  p.catch(() => { if (devicePromise === p) devicePromise = undefined; });
  return p;
}

export async function getDevice(key, fallback) {
  const db = await openDevice();
  const row = await result(db.transaction("kv").objectStore("kv").get(key));
  return row ? row.value : fallback;
}

export async function setDevice(key, value) {
  const db = await openDevice();
  const tx = db.transaction("kv", "readwrite");
  tx.objectStore("kv").put({ key, value });
  return done(tx);
}

export async function delDevice(key) {
  const db = await openDevice();
  const tx = db.transaction("kv", "readwrite");
  tx.objectStore("kv").delete(key);
  return done(tx);
}

// A sync can span several requests. Pin its login, link and erase marker.
// Compare in the same kv transaction as any metadata change. A stale callback
// cannot restore sync credentials, write an error for a new login or sign it out.
const identityKeys = ["accountSession", "accountOwner", "syncToken"];
function readIdentity(os, ready) {
  const values = {};
  let pending = identityKeys.length;
  for (const key of identityKeys) {
    const req = os.get(key);
    req.onsuccess = () => {
      values[key] = req.result ? req.result.value : null;
      if (!--pending) ready(values);
    };
  }
}
const userId = s => s?.user?.id ?? null;
const validString = s => typeof s === "string" && s.trim().length > 0;
function validateIdentity({ accountSession, accountOwner, syncToken }) {
  if ((accountSession !== null && !validString(userId(accountSession)))
    || (accountOwner !== null && !validString(accountOwner))
    || (syncToken !== null && !validString(syncToken))) throw stale();
}

export async function syncGuard() {
  const db = await openDevice();
  const era = await getMeta(ERA, null);
  if (tabEra !== undefined && era !== tabEra) throw stale();
  const tx = db.transaction("kv");
  const ready = done(tx);
  let identity;
  readIdentity(tx.objectStore("kv"), v => { identity = v; });
  await ready;
  validateIdentity(identity);
  const guard = {
    era,
    get session() { return identity.accountSession; },
    get owner() { return identity.accountOwner; },
    get token() { return identity.syncToken; },
    async check() { await compare(); },
    async write(patch, refreshToken) { await compare(patch, refreshToken); },
    async fetch(...args) { await compare(); return globalThis.fetch(...args); },
  };
  async function compare(patch, refreshToken) {
    if (await getMeta(ERA, null) !== guard.era) throw stale();
    const handle = await openDevice();
    const tx = handle.transaction("kv", patch ? "readwrite" : "readonly");
    const complete = done(tx);
    const os = tx.objectStore("kv");
    let next;
    readIdentity(os, current => {
      if (current.accountOwner !== guard.owner || current.syncToken !== guard.token
        || userId(current.accountSession) !== userId(guard.session)
        || (current.accountSession !== null && !validString(userId(current.accountSession)))
        || (refreshToken !== undefined && refreshToken !== current.accountSession?.refreshToken)) return;
      for (const [key, value] of Object.entries(patch ?? {})) {
        if (value === null) os.delete(key);
        else os.put({ key, value });
      }
      next = current;
      for (const key of identityKeys) if (patch && Object.hasOwn(patch, key)) next[key] = patch[key];
    });
    await complete;
    if (!next) throw stale();
    identity = next;
  }
  return guard;
}
