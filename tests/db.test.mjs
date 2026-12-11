// db.js: IDB handle recovery after browser-initiated onclose (iOS Safari),
// and batched readonly transactions via readBatch / getByIndexRange.
import { test } from "node:test";
import assert from "node:assert/strict";
import { openDB, getDevice, setDevice, readBatch, getByIndexRange, DB_NAME, DEVICE_DB } from "../db.js";

function installMockIDB() {
  const prevIDB = globalThis.indexedDB;
  const prevRange = globalThis.IDBKeyRange;
  const opens = [];
  const transactions = [];
  const data = {
    [DB_NAME]: {
      meta: [{ key: "profile", value: { weightKg: 70 } }],
      entries: [
        { id: "e1", date: "2026-03-01", kcal: 300 },
        { id: "e2", date: "2026-03-05", kcal: 500 },
        { id: "e3", date: "2026-03-20", kcal: 400 },
      ],
      weighIns: [{ date: "2026-03-05", kg: 70 }],
    },
    [DEVICE_DB]: {
      kv: [{ key: "k1", value: "v1" }],
    },
  };

  function makeReq(valFn) {
    const req = {};
    queueMicrotask(() => { req.result = valFn(); req.onsuccess?.({ target: req }); });
    return req;
  }

  function makeHandle(name) {
    let closed = false;
    const handle = {
      name,
      objectStoreNames: Object.keys(data[name] || {}),
      onversionchange: null,
      onclose: null,
      close() { closed = true; },
      transaction(stores, mode = "readonly") {
        if (closed) throw new Error("InvalidStateError: database is closing");
        const list = Array.isArray(stores) ? stores : [stores];
        transactions.push({ db: name, stores: list, mode });
        const tx = {
          oncomplete: null,
          onerror: null,
          onabort: null,
          objectStore(storeName) {
            const rows = data[name][storeName] || [];
            return {
              get(k) { return makeReq(() => rows.find((r) => r.key === k || r.id === k)); },
              getAll() { return makeReq(() => [...rows]); },
              put(rec) {
                const i = rows.findIndex((r) => r.key === rec.key);
                if (i >= 0) rows[i] = rec; else rows.push(rec);
                queueMicrotask(() => tx.oncomplete?.());
              },
              index(idx) {
                return {
                  getAll(query) {
                    return makeReq(() => {
                      if (query && query._bound) {
                        return rows.filter((r) => r[idx] >= query.lower && r[idx] <= query.upper);
                      }
                      if (query !== undefined) return rows.filter((r) => r[idx] === query);
                      return [...rows];
                    });
                  },
                };
              },
            };
          },
        };
        return tx;
      },
    };
    return handle;
  }

  globalThis.IDBKeyRange = {
    bound: (lower, upper) => ({ _bound: true, lower, upper }),
  };
  globalThis.indexedDB = {
    open(name) {
      const req = {};
      queueMicrotask(() => {
        const handle = makeHandle(name);
        opens.push(handle);
        req.result = handle;
        req.onsuccess?.({ target: req });
      });
      return req;
    },
  };

  return {
    opens,
    transactions,
    restore() {
      if (prevIDB === undefined) delete globalThis.indexedDB; else globalThis.indexedDB = prevIDB;
      if (prevRange === undefined) delete globalThis.IDBKeyRange; else globalThis.IDBKeyRange = prevRange;
    },
  };
}

test("openDB recovers and reopens after browser-initiated db.onclose", async () => {
  const mock = installMockIDB();
  try {
    const first = await openDB();
    assert.equal(await openDB(), first, "cached promise is reused while open");
    assert.equal(typeof first.onclose, "function");
    // Simulate iOS Safari closing an idle handle.
    first.close();
    first.onclose();
    const second = await openDB();
    assert.notEqual(second, first, "reopens a fresh handle after onclose");
  } finally {
    mock.restore();
  }
});

test("device DB recovers and reopens after browser-initiated db.onclose", async () => {
  const mock = installMockIDB();
  try {
    assert.equal(await getDevice("k1"), "v1");
    const devHandle = mock.opens.find((h) => h.name === DEVICE_DB);
    assert.ok(devHandle);
    assert.equal(typeof devHandle.onclose, "function");
    devHandle.close();
    devHandle.onclose();
    await setDevice("k2", "v2");
    assert.equal(await getDevice("k2"), "v2");
    assert.equal(mock.opens.filter((h) => h.name === DEVICE_DB).length, 2);
  } finally {
    mock.restore();
  }
});

test("readBatch reads multiple stores and an index range in one readonly transaction", async () => {
  const mock = installMockIDB();
  try {
    // Ensure a clean handle for this test.
    const h = await openDB();
    h.close();
    h.onclose();
    mock.transactions.length = 0;

    const batch = await readBatch(["meta", "weighIns"], {
      entries: { index: "date", lower: "2026-03-01", upper: "2026-03-10" },
    });
    assert.equal(mock.transactions.length, 1);
    assert.deepEqual(mock.transactions[0].stores, ["meta", "weighIns", "entries"]);
    assert.equal(batch.meta.length, 1);
    assert.equal(batch.weighIns.length, 1);
    assert.deepEqual(batch.entries.map((e) => e.id), ["e1", "e2"]);

    const rangeOnly = await getByIndexRange("entries", "date", "2026-03-02", "2026-03-25");
    assert.deepEqual(rangeOnly.map((e) => e.id), ["e2", "e3"]);
  } finally {
    mock.restore();
  }
});
