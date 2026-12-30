// db.js: IDB handle recovery after browser-initiated onclose (iOS Safari),
// and batched readonly transactions via readBatch / getByIndexRange.
import { test } from "node:test";
import assert from "node:assert/strict";
import { openDB, getDevice, setDevice, readBatch, getByIndexRange, addDiaryEntries, undoDiaryEntries, put, changeRecord, putBatch, applyChanges, DB_NAME, DEVICE_DB, KEY_PATHS } from "../db.js";
import { diffStores, mergeStores, tombstoneId } from "../merge.js";
import { generatePlan, localDayKey, shiftDayKey, logRecord, newDraft } from "../workouts.js";
import { handleViewClick, nutritionView, showNutritionDay } from "../nutrition-view.js";
import { handleLiftClick, handleLiftInput, handleLiftSubmit, showLog, workoutsView, workoutHeading, rollWorkoutDay } from "../workouts-view.js";
import { targets } from "../nutrition.js";
import { progressView, handleProgressClick } from "../progress-view.js";
import { weightImportRows } from "../weight-view.js";

function installMockIDB({ failStore } = {}) {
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
      workouts: [],
      bodyScans: [],
      days: [],
      exercises: [],
      deleted: [],
    },
    [DEVICE_DB]: {
      kv: [{ key: "k1", value: "v1" }],
    },
  };

  function makeReq(valFn) {
    const req = {};
    queueMicrotask(() => { req.result = structuredClone(valFn()); req.onsuccess?.({ target: req }); });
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
        const snapshot = mode === "readwrite" && structuredClone(data[name]);
        const tx = {
          oncomplete: null,
          onerror: null,
          onabort: null,
          abort() {
            tx.aborted = true;
            Object.assign(data[name], snapshot);
            queueMicrotask(() => tx.onabort?.());
          },
          objectStore(storeName) {
            const rows = data[name][storeName] || [];
            const kp = KEY_PATHS[storeName] ?? "key";
            return {
              get(k) { return makeReq(() => rows.find(r => r[kp] === k)); },
              getAll() { return makeReq(() => [...rows]); },
              add(rec) {
                if (rows.some(r => r[kp] === rec[kp])) throw new Error("Duplicate key");
                this.put(structuredClone(rec));
              },
              put(rec) {
                if (failStore === storeName) throw new Error("Synthetic quota failure");
                const i = rows.findIndex(r => r[kp] === rec[kp]);
                if (i >= 0) rows[i] = rec; else rows.push(rec);
              },
              delete(k) {
                const i = rows.findIndex(r => r[kp] === k);
                if (i >= 0) rows.splice(i, 1);
              },
              index(idx) {
                return {
                  getKey(range) {
                    return makeReq(() => rows.find(r => r[idx] >= range.lower && r[idx] <= range.upper)?.[kp]);
                  },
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
        setImmediate(() => { if (!tx.aborted) tx.oncomplete?.(); });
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
    stores: data[DB_NAME],
    restore() {
      for (const h of opens) h.onclose?.();
      if (prevIDB === undefined) delete globalThis.indexedDB; else globalThis.indexedDB = prevIDB;
      if (prevRange === undefined) delete globalThis.IDBKeyRange; else globalThis.IDBKeyRange = prevRange;
    },
  };
}

test("a moved weigh-in and its old date's tombstone commit together or roll back", async () => {
  for (const failStore of ["weighIns", "deleted", undefined]) {
    const mock = installMockIDB({ failStore });
    try {
      const [old] = mock.stores.weighIns;
      const next = { ...old, date: "2026-03-04" };
      const save = put("weighIns", next, old);
      if (failStore) {
        await assert.rejects(save, /quota/);
        assert.deepEqual(mock.stores.weighIns, [old]);
        assert.deepEqual(mock.stores.deleted, []);
      } else {
        await save;
        assert.deepEqual(mock.stores.weighIns.map(w => w.date), [next.date]);
        assert.deepEqual(mock.stores.deleted.map(t => t.key), [old.date]);
      }
      assert.equal(mock.transactions.length, 1);
    } finally { mock.restore(); }
  }
});

test("a newer edit cancels a stale date move and an entire import preview", async () => {
  const mock = installMockIDB();
  try {
    const initial = await readBatch(["entries", "weighIns"]);
    const [old] = initial.weighIns;
    const newer = { ...old, kg: 71 };
    mock.stores.weighIns[0] = newer;
    const next = { ...old, date: "2026-03-04" };
    await assert.rejects(put("weighIns", next, old), /changed/);
    await assert.rejects(changeRecord("weighIns", old, null), /changed/);
    await assert.rejects(changeRecord("weighIns", null, old), /changed/);
    await assert.rejects(putBatch({ entries: [{ id: "new" }], weighIns: [old] }, initial), /changed/);
    assert.deepEqual(mock.stores.weighIns, [newer]);
    assert.deepEqual(mock.stores.deleted, []);
    assert.deepEqual(mock.stores.entries, initial.entries);
  } finally { mock.restore(); }
});

test("a concurrent edit cancels the backup's deletion marker as well as the deletion", async () => {
  const mock = installMockIDB();
  try {
    const local = await readBatch(["entries", "deleted"]);
    const deletion = { store: "entries", key: "e1", id: tombstoneId("entries", "e1"), at: "2026-04-01" };
    const merged = mergeStores(local, { deleted: [deletion] }, KEY_PATHS);
    const edit = { id: "e1", kcal: 400, editedAt: "2026-03-27" };
    mock.stores.entries[0] = edit;
    await assert.rejects(applyChanges(diffStores(local, merged, KEY_PATHS), undefined, local), /changed/);
    assert.deepEqual(mock.stores.entries[0], edit);
    assert.deepEqual(mock.stores.deleted, []);
    const preview = await readBatch(["entries", "deleted"]);
    const accepted = mergeStores(preview, { deleted: [deletion] }, KEY_PATHS);
    await applyChanges(diffStores(preview, accepted, KEY_PATHS), undefined, preview);
    assert.deepEqual(await readBatch(["entries", "deleted"]), accepted);
  } finally { mock.restore(); }
});

test("a failed second store leaves no partial import", async () => {
  const mock = installMockIDB({ failStore: "weighIns" });
  try {
    const initial = await readBatch(["entries", "weighIns"]);
    const groups = { entries: [{ id: "new" }], weighIns: [{ date: "2026-03-06", kg: 71 }] };
    await assert.rejects(putBatch(groups, initial), /quota/);
    assert.deepEqual(await readBatch(["entries", "weighIns"]), initial);
  } finally { mock.restore(); }
});

test("a weight import counts a replacement once and rolls it back if the profile fails", async () => {
  const mock = installMockIDB({ failStore: "meta" });
  try {
    const local = await readBatch(["weighIns", "meta"]);
    const rows = weightImportRows(local, [{ date: "2026-03-05", kg: 71 }, { date: "2026-03-06", kg: 73 }]);
    assert.equal(rows.meta[0].value.weightKg, 72);
    await assert.rejects(putBatch(rows, local), /quota/);
    assert.deepEqual(await readBatch(["weighIns", "meta"]), local);
  } finally { mock.restore(); }
});

test("a failed workout finish keeps a retryable draft without saving a duplicate session", async () => {
  const mock = installMockIDB({ failStore: "meta" });
  try {
    const draft = { day: "A", dayIdx: 0, started: Date.now(),
      entries: [{ exId: "bench", sets: [{ w: "20", reps: "6", rir: "2" }] }] };
    mock.stores.meta.push({ key: "liftPlan", value: { schedule: ["A", "B"] } }, { key: "liftDraft", value: draft });
    const finish = () => handleLiftClick("lift-finish", { closest: () => null });
    for (let attempt = 0; attempt < 2; attempt++) {
      await assert.rejects(finish(), /quota/);
      assert.deepEqual(mock.stores.workouts, []);
      assert.deepEqual(mock.stores.meta.find(r => r.key === "liftDraft").value, draft);
    }
  } finally { mock.restore(); }
});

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

test("a stale day edit, delete or Undo cannot overwrite another tab's workout", async () => {
  const mock = installMockIDB();
  try {
    const old = { id: "day", sets: [{ reps: 4 }] };
    const newer = { id: "day", sets: [{ reps: 5 }] };
    mock.stores.workouts.push(newer);
    await assert.rejects(changeRecord("workouts", old, null), /changed/);
    await assert.rejects(changeRecord("workouts", old, old), /changed/);
    await assert.rejects(changeRecord("workouts", null, old), /changed/);
    assert.deepEqual(mock.stores.workouts, [newer]);
    assert.deepEqual(mock.stores.deleted, []);
    await changeRecord("workouts", newer, null);
    await changeRecord("workouts", null, newer);
    assert.deepEqual(mock.stores.workouts[0].sets, newer.sets);
    assert.ok(mock.stores.workouts[0].editedAt > mock.stores.deleted[0].at);
  } finally { mock.restore(); }
});

test("a scan move cannot replace a destination edited during confirmation", async () => {
  const mock = installMockIDB();
  try {
    const old = { id: "original" };
    mock.stores.bodyScans.push(old, { id: "target" });
    const preview = await readBatch(["bodyScans"]);
    const newer = { id: "target", weightKg: 71 };
    mock.stores.bodyScans[1] = newer;
    await assert.rejects(put("bodyScans", { id: "target" }, old, preview), /changed/);
    assert.deepEqual(mock.stores.bodyScans, [old, newer]);
    assert.deepEqual(mock.stores.deleted, []);
  } finally { mock.restore(); }
});

test("the idle log follows a new day before the workout state has loaded", () => {
  const today = localDayKey();
  const previous = shiftDayKey(today, -1);
  showLog(previous);
  assert.equal(rollWorkoutDay(previous, today), true);
  assert.match(workoutHeading(), /data-act="lift-today" disabled/);
  showLog(shiftDayKey(previous, -1));
  rollWorkoutDay(previous, today);
  assert.doesNotMatch(workoutHeading(), /data-act="lift-today" disabled/);
  showLog(today);
});

test("a late set keeps the bodyweight flag, load, unfinished reps and original day", async () => {
  const mock = installMockIDB();
  const today = localDayKey();
  const yesterday = shiftDayKey(today, -1);
  try {
    const set = { exId: "pullup", bw: true, w: 12, reps: 5 };
    mock.stores.workouts.push(logRecord(yesterday, [set]));
    showLog(yesterday);
    const html = await workoutsView();
    assert.match(html, /aria-expanded="false"/);
    assert.doesNotMatch(html, /aria-expanded="null"/);
    assert.match(html, /name="bw" checked/);
    assert.match(html, /name="w"[^>]*value="12"/);
    const form = { dataset: { liftForm: "pullup" }, elements: { w: { value: "12" }, reps: { value: "3x" }, bw: { checked: false } } };
    await handleLiftInput({ type: "input", target: { closest: () => form } });
    assert.equal(rollWorkoutDay(yesterday, today), false);
    const after = await workoutsView();
    assert.doesNotMatch(after, /data-act="lift-today" disabled|name="bw" checked/);
    assert.match(after, /name="reps"[^>]*value="3x"/);
    assert.deepEqual(mock.stores.workouts[0].sets, [set]);
  } finally { showLog(today); mock.restore(); }
});

test("old workout and diary controls cannot act on a newly selected day", async () => {
  const mock = installMockIDB();
  const today = localDayKey(), yesterday = shiftDayKey(today, -1);
  try {
    showLog(yesterday);
    assert.ok((await workoutsView()).includes(`data-log-day="${yesterday}"`));
    mock.stores.entries = [];
    showNutritionDay(yesterday);
    assert.ok((await nutritionView()).includes(`data-diary-day="${yesterday}"`));
    showLog(today);
    showNutritionDay(today);
    const old = { dataset: { logDay: yesterday, diaryDay: yesterday } };
    const form = { dataset: { liftForm: "bench", ex: "bench" }, elements: { w: { value: "30" }, reps: { value: "6" } },
      closest: selector => selector === "[data-lift-form]" ? form : old };
    const reads = mock.transactions.length;
    await handleLiftInput({ type: "input", target: form });
    await handleLiftSubmit(form);
    await handleLiftClick("lift-same", form);
    await handleViewClick("n-add", form);
    assert.equal(mock.transactions.length, reads);
    assert.deepEqual(mock.stores.workouts, []);
    assert.equal(rollWorkoutDay(yesterday, today), true);
  } finally { showLog(today); showNutritionDay(today); mock.restore(); }
});

test("removing an exercise only deletes the sets seen at confirmation", async () => {
  const mock = installMockIDB();
  const saved = globalThis.confirm;
  try {
    const set = { exId: "bench", w: 30, reps: 5 };
    const day = logRecord(localDayKey(), [set]);
    mock.stores.meta.push({ key: "liftlogImport", value: "2026-01-01" });
    mock.stores.workouts.push(day);
    await workoutsView();
    const form = { dataset: { liftForm: "bench" }, elements: { w: { value: "32" }, reps: { value: "2x" } } };
    await handleLiftInput({ type: "input", target: { closest: () => form } });
    globalThis.confirm = () => {
      mock.stores.workouts[0] = { ...day, sets: [set, { ...set, reps: 6 }] };
      return true;
    };
    await assert.rejects(handleLiftClick("lift-remove-ex", { dataset: { ex: "bench" }, closest: () => null }), /changed/);
    assert.equal(mock.stores.workouts[0].sets.length, 2);
    assert.deepEqual(mock.stores.deleted, []);
    assert.match(await workoutsView(), /name="reps"[^>]*value="2x"/);
  } finally {
    showLog(shiftDayKey(localDayKey(), -1));
    showLog(localDayKey());
    if (saved === undefined) delete globalThis.confirm; else globalThis.confirm = saved;
    mock.restore();
  }
});

test("exercise clear and meal Undo preserve newer activity and food records", async () => {
  const mock = installMockIDB();
  try {
    const day = { date: "2026-02-02", water: 2, steps: 20 };
    const updated = { ...day, steps: 30 };
    mock.stores.days.push(updated);
    await assert.rejects(changeRecord("days", day, { ...day, steps: null }), /changed/);
    await assert.rejects(changeRecord("entries", null, { id: "e1", kcal: 100 }), /changed/);
    assert.deepEqual(mock.stores.days, [updated]);
    assert.equal(mock.stores.entries[0].kcal, 300);
  } finally { mock.restore(); }
});

function mockLiftPage(t) {
  const globals = { confirm: () => true, window: { scrollTo() {} }, location: { hash: "#workouts" }, document: { getElementById: () => null } };
  for (const [key, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    t.after(() => { if (old) Object.defineProperty(globalThis, key, old); else delete globalThis[key]; });
    globalThis[key] = value;
  }
}
const liftAction = act => handleLiftClick(act, { dataset: { day: "0" }, closest: () => null });
const typeReps = value => handleLiftInput({ type: "input", target: {
  value, dataset: { f: "reps" }, closest: selector => selector === "[data-lift-form]" ? null : { dataset: { entry: "0", set: "0" } },
  removeAttribute() {},
} });

test("a stale switch or start cannot clear the session started in another tab", async t => {
  mockLiftPage(t);
  const mock = installMockIDB();
  try {
    const plan = generatePlan({ days: 4 });
    mock.stores.meta.push({ key: "liftlogImport", value: "dismissed" }, { key: "liftPlan", value: plan }, { key: "liftDraft", value: null });
    showLog();
    await workoutsView();
    const draft = newDraft(plan, 0, []);
    draft.entries[0].sets[0].reps = "9";
    await put("meta", { key: "liftDraft", value: draft });
    const saved = structuredClone(mock.stores.meta);
    for (const act of ["lift-use-plan", "lift-start"]) {
      await assert.rejects(liftAction(act), /changed/i);
      assert.deepEqual(mock.stores.meta, saved);
    }
  } finally { mock.restore(); }
});

test("a stale session cannot overwrite another tab through typing, switch, discard or finish", async t => {
  mockLiftPage(t);
  const mock = installMockIDB();
  try {
    const plan = generatePlan({ days: 4 });
    const draft = newDraft(plan, 0, []);
    draft.entries[0].sets[0].reps = "4";
    mock.stores.meta.push({ key: "liftlogImport", value: "dismissed" }, { key: "liftPlan", value: plan }, { key: "liftDraft", value: draft });
    showLog();
    await workoutsView();
    const other = structuredClone(draft);
    other.entries[0].sets[0].reps = "9";
    await put("meta", { key: "liftDraft", value: other });
    const saved = structuredClone(mock.stores.meta);
    for (const act of ["lift-use-plan", "lift-finish", "lift-discard", "lift-start", "type"]) {
      await assert.rejects(act === "type" ? typeReps("7") : liftAction(act), /changed/i);
      assert.deepEqual(mock.stores.meta, saved);
      assert.deepEqual(mock.stores.workouts, []);
    }
  } finally { mock.restore(); }
});

test("rapid keystrokes in one tab save in order without a false conflict", async () => {
  const mock = installMockIDB();
  try {
    const plan = generatePlan();
    mock.stores.meta.push({ key: "liftlogImport", value: "dismissed" }, { key: "liftPlan", value: plan }, { key: "liftDraft", value: newDraft(plan, 0, []) });
    showLog();
    await workoutsView();
    await Promise.all([typeReps("1"), typeReps("12"), typeReps("12.5")]);
    assert.equal(mock.stores.meta.find(r => r.key === "liftDraft").value.entries[0].sets[0].reps, "12.5");
  } finally { mock.restore(); }
});

test("finishing immediately after typing saves the last set and advances the rotation", async t => {
  mockLiftPage(t);
  const mock = installMockIDB();
  try {
    mock.stores.meta.push({ key: "liftlogImport", value: "dismissed" }, { key: "liftPlan", value: generatePlan() });
    showLog();
    await workoutsView();
    await liftAction("lift-start");
    await Promise.all([typeReps("1"), typeReps("12"), liftAction("lift-finish")]);
    assert.equal(mock.stores.workouts.length, 1);
    assert.equal(mock.stores.workouts[0].sets[0].reps, 12);
    assert.equal(mock.stores.meta.find(r => r.key === "liftDraft").value, null);
    assert.equal(mock.stores.meta.find(r => r.key === "liftNext").value, 1);
  } finally { mock.restore(); showLog(); }
});

test("a plan switch clears the displayed draft only after confirmation", async t => {
  mockLiftPage(t);
  const mock = installMockIDB();
  try {
    const plan = generatePlan({ days: 4 });
    const draft = newDraft(plan, 0, []);
    draft.entries[0].sets[0].reps = "5";
    mock.stores.meta.push({ key: "liftlogImport", value: "dismissed" }, { key: "liftPlan", value: plan }, { key: "liftDraft", value: draft });
    showLog();
    await workoutsView();
    const answers = [false, true];
    globalThis.confirm = () => answers.shift();
    await liftAction("lift-use-plan");
    assert.deepEqual(mock.stores.meta.find(r => r.key === "liftDraft").value, draft);
    await liftAction("lift-use-plan");
    assert.equal(answers.length, 0);
    assert.equal(mock.stores.meta.find(r => r.key === "liftDraft").value, null);
    assert.equal(mock.stores.meta.find(r => r.key === "liftPlan").value.days, 3);
  } finally { mock.restore(); showLog(); }
});

test("repeat food commits only the reviewed day, then undo keeps newer edits", async () => {
  const mock = installMockIDB();
  try {
    const date = "2026-03-05";
    const before = mock.stores.entries.filter(r => r.date === date);
    const copies = [{ id: "copy1", date }, { id: "copy2", date }];
    await assert.rejects(addDiaryEntries(date, [], copies), /changed/);
    await assert.rejects(addDiaryEntries(date, before, [{ id: "wrong", date: "2026-03-06" }]), /date/);
    await assert.rejects(addDiaryEntries(date, before, [copies[0], { id: "e1", date }]));
    assert.equal(mock.stores.entries.length, 3, "no partial additions or overwrites");
    const added = await addDiaryEntries(date, before, copies);
    assert.equal(added.length, 2);
    assert.ok(added[0].editedAt);
    assert.equal(added[0].editedAt, added[1].editedAt);
    await assert.rejects(addDiaryEntries(date, before, [{ id: "copy3", date }]), /changed/);
    await put("entries", { ...added[1], amount: 2 });
    assert.equal(await undoDiaryEntries(added), 1);
    assert.equal(mock.stores.entries.find(r => r.id === "copy2").amount, 2);
    assert.equal(mock.stores.entries.length, 4);
    assert.deepEqual(mock.stores.deleted.map(t => t.key), ["copy1"]);
    assert.ok(mock.stores.deleted[0].at > added[0].editedAt);
    assert.equal(await undoDiaryEntries(added), 0);
  } finally { mock.restore(); }
});

test("repeat undo rolls back removals if the sync tombstone cannot be stored", async () => {
  const mock = installMockIDB({ failStore: "deleted" });
  try {
    const date = "2026-03-06";
    const added = await addDiaryEntries(date, [], [{ id: "copy", date }]);
    await assert.rejects(undoDiaryEntries(added), /quota/);
    assert.deepEqual(mock.stores.entries.at(-1), added[0]);
    assert.equal(mock.stores.deleted.length, 0);
  } finally { mock.restore(); }
});

test("Progress uses one record snapshot and preserves zero activity on a food-free week", async () => {
  const mock = installMockIDB();
  try {
    const date = localDayKey();
    mock.stores.entries = [];
    mock.stores.weighIns = [{ date, kg: 50 }];
    mock.stores.days = [{ date, steps: 0, exerciseKcal: null }];
    const html = await progressView();
    assert.match(html, /week-compare/);
    assert.match(html, /110\.2/);
    assert.ok(html.includes(`data-act="p-day" data-date="${date}"`));
    assert.match(html, /0 steps/);
    assert.match(html, /Steps[\s\S]+?<strong>0<\/strong>/);
    assert.doesNotMatch(html, /No meals logged this week|Nothing logged this week|No weigh-ins yet/);
    assert.match(html, /data-act="p-export"[^>]+disabled/);
    const batch = mock.transactions.filter((t) => t.stores.includes("entries"));
    assert.equal(batch.length, 1);
    assert.ok(batch[0].stores.includes("weighIns") && batch[0].stores.includes("days") && batch[0].stores.includes("workouts"));
    mock.stores.meta.push({ key: "weightViewUnit", value: "kg" });
    assert.match(await progressView(), /50\.0/);
  } finally {
    mock.restore();
  }
});

test("Progress uses displayed targets for bars, averages and individual days", async () => {
  const mock = installMockIDB();
  try {
    const profile = { sex: "female", birthYear: new Date().getFullYear() - 32, heightCm: 160,
      weightKg: 60, activity: "light", deficit: 250, proteinPerKg: 1.8, macroMode: "g", carbG: 200, fatG: 0 };
    mock.stores.meta[0].value = profile;
    mock.stores.weighIns = [];
    const goal = targets(profile);
    const entry = { id: "one", date: localDayKey(), meal: "lunch", name: "Sample", source: "quick", amount: 1, unit: "serving",
      base: { kcal: goal.kcal + 0.4, protein: goal.protein + 0.4, carbs: 20, fat: 2 } };
    mock.stores.entries = [entry];
    const mode = (name) => handleProgressClick("p-mode", { dataset: { mode: name } });
    let html = await progressView();
    assert.match(html, /At target/);
    assert.doesNotMatch(html, /class="kcal-bar over"|bar protein over/);
    assert.match(html, /bar fat over/);
    assert.match(html, / \/ 0g/);
    await mode("calories");
    html = await progressView();
    assert.equal(html.match(/At target/g)?.length, 2);
    assert.doesNotMatch(html, />0 (over|under)|class="kcal-bar over"/);
    entry.base.kcal += 0.2;
    html = await progressView();
    assert.match(html, /class="kcal-bar over"/);
    assert.match(html, /1 over/);
    entry.base.kcal = goal.kcal - 0.6;
    assert.match(await progressView(), /1 under/);
    entry.amount = 500;
    assert.ok((await progressView()).match(/class="grid"/g).length <= 5);
  } finally {
    await handleProgressClick("p-mode", { dataset: { mode: "overview" } });
    mock.restore();
  }
});
