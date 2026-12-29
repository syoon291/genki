// Regression coverage for food search ranking, race-free destructive-action Undo,
// and 320px/390px mobile layout invariants. Made-up fixtures only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fromTableRow, fromMyFood, searchFoods } from "../foods.js";
import { openDB, put, del, KEY_PATHS, DB_NAME } from "../db.js";
import { mergeStores, editedMs, TOMBSTONES, tombstoneId } from "../merge.js";
import { offerUndo, initPanel, openPanel } from "../ui.js";
import * as L from "../workouts.js";

// ---------- 1. Food search ranking (synthetic + real bundled tables) ----------

const loadTable = (src) => JSON.parse(readFileSync(new URL(`../foods/${src}.json`, import.meta.url), "utf8")).foods.map((r) => fromTableRow(r, src));

test("food search ranks everyday plain foods first across the bundled tables", () => {
  const jp = loadTable("jp");
  const us = loadTable("us");
  const top = (q) => searchFoods(q, [jp, us], 5);

  assert.equal(top("egg")[0].name, "Egg, whole, raw, fresh");
  assert.match(top("rice")[0].name, /^Rice, (white|paddy|short)/i);
  assert.doesNotMatch(top("rice")[0].name, /\b(bran|crackers|flour|oil)\b/i);
  assert.match(top("chicken breast")[0].name, /^Chicken,.*breast/i);
  assert.doesNotMatch(top("chicken breast")[0].name, /\b(nuggets|breaded)\b/i);
  assert.match(top("banana")[0].name, /^Bananas, raw$/i);
  assert.match(top("yogurt")[0].name, /^Yogurt, plain/i);
  assert.match(top("greek yogurt")[0].name, /^Yogurt, Greek, plain/i);
  assert.match(top("broccoli")[0].name, /^Broccoli, raw$/i);
  assert.match(top("spinach")[0].name, /^Spinach, raw$/i);
  assert.match(top("avocado")[0].name, /^Avocados, raw/i);
  assert.match(top("oats")[0].name, /oats.*raw/i);
  assert.equal(top("natto")[0].name, "Natto");
  assert.equal(top("miso")[0].name, "Miso");
});

test("food search still puts odd/processed forms first when explicitly queried", () => {
  const jp = loadTable("jp");
  const us = loadTable("us");
  assert.match(searchFoods("dried egg", [jp, us], 5)[0].name, /\bdried\b/i);
  assert.match(searchFoods("rice flour", [jp, us], 5)[0].name, /\bflour\b/i);
  assert.match(searchFoods("olive oil", [jp, us], 5)[0].name, /\bolive oil\b/i);
});

test("food search strictly orders my foods > previously logged table foods > other table foods", () => {
  const my = [fromMyFood({ id: "m1", name: "Rice bowl", kcal: 420, protein: 25 })];
  const table = [
    fromTableRow(["u1", "Rice, white, cooked", 130, 2.4, 0.2, 28.6], "us"),
    fromTableRow(["u2", "Rice, brown, medium-grain, cooked", 112, 2.3, 0.8, 23.5], "us"),
  ];
  const plain = searchFoods("rice", [my, table], 10);
  assert.deepEqual(plain.map((f) => f.id), ["m1", "u1", "u2"]);

  const withLogged = searchFoods("rice", [my, table], 10, new Set(["us:u2"]));
  assert.deepEqual(withLogged.map((f) => f.id), ["m1", "u2", "u1"]);
});

// ---------- 2. Monotonic IDB timestamps: same-ms delete + Undo beats tombstone ----------

function installStatefulMockIDB() {
  const prevIDB = globalThis.indexedDB;
  const stores = {
    entries: [],
    weighIns: [],
    workouts: [],
    [TOMBSTONES]: [],
  };
  const keyOf = (store, rec) => rec[KEY_PATHS[store]];

  function makeReq(val) {
    const req = {};
    queueMicrotask(() => { req.result = val; req.onsuccess?.({ target: req }); });
    return req;
  }

  function makeHandle() {
    let closed = false;
    return {
      name: DB_NAME,
      objectStoreNames: Object.keys(stores),
      onversionchange: null,
      onclose: null,
      close() { closed = true; },
      transaction() {
        if (closed) throw new Error("closed");
        const tx = {
          oncomplete: null,
          onerror: null,
          onabort: null,
          objectStore(storeName) {
            const rows = stores[storeName];
            return {
              get(k) { return makeReq(rows.find((r) => keyOf(storeName, r) === k)); },
              getAll() { return makeReq([...rows]); },
              put(rec) {
                const k = keyOf(storeName, rec);
                const idx = rows.findIndex((r) => keyOf(storeName, r) === k);
                if (idx >= 0) rows[idx] = rec; else rows.push(rec);
              },
              delete(k) {
                const idx = rows.findIndex((r) => keyOf(storeName, r) === k);
                if (idx >= 0) rows.splice(idx, 1);
              },
            };
          },
        };
        queueMicrotask(() => tx.oncomplete?.());
        return tx;
      },
    };
  }

  let latestHandle = null;
  globalThis.indexedDB = {
    open() {
      const req = {};
      queueMicrotask(() => {
        latestHandle = makeHandle();
        req.result = latestHandle;
        req.onsuccess?.({ target: req });
      });
      return req;
    },
  };

  return {
    stores,
    restore() {
      latestHandle?.close();
      latestHandle?.onclose?.();
      if (prevIDB === undefined) delete globalThis.indexedDB; else globalThis.indexedDB = prevIDB;
    },
  };
}

test("same-millisecond delete followed by Undo put produces strictly newer editedAt and survives sync merge", async () => {
  const mock = installStatefulMockIDB();
  const realNow = Date.now;
  try {
    // Drop any cached IDB handle from prior tests before using our mock.
    try { const h = await openDB(); h.close(); h.onclose?.(); } catch {}
    const fixed = Date.parse("2026-06-15T12:00:00.000Z");
    Date.now = () => fixed;

    const entry = { id: "e-undo-1", date: "2026-06-15", meal: "lunch", name: "Sample food", amount: 1, unit: "serving", base: { kcal: 300, protein: 25, fat: 8, carbs: 30 }, createdAt: "2026-06-15T11:00:00.000Z" };
    await put("entries", entry);
    await del("entries", entry.id);
    assert.equal(mock.stores.entries.length, 0);
    assert.equal(mock.stores[TOMBSTONES].length, 1);

    // Undo immediately within the exact same Date.now() millisecond.
    await put("entries", entry);
    assert.equal(mock.stores.entries.length, 1);

    const restored = mock.stores.entries[0];
    const tomb = mock.stores[TOMBSTONES].find((t) => t.id === tombstoneId("entries", entry.id));
    assert.ok(editedMs(restored) > Date.parse(tomb.at), `expected restored editedAt (${restored.editedAt}) > tombstone (${tomb.at})`);

    // Sync merge against a remote carrying the tombstone must KEEP the restored entry.
    const merged = mergeStores(
      { entries: mock.stores.entries, [TOMBSTONES]: mock.stores[TOMBSTONES] },
      { entries: [], [TOMBSTONES]: mock.stores[TOMBSTONES] },
      KEY_PATHS,
    );
    assert.deepEqual(merged.entries.map((r) => r.id), ["e-undo-1"]);
  } finally {
    Date.now = realNow;
    mock.restore();
  }
});

// ---------- 3. offerUndo race & modal dialog top-layer handoff ----------

test("offerUndo ignores double invocation and moves bar between modal dialog and body", async () => {
  const prevDoc = globalThis.document;
  const bodyChildren = [];
  const dialogChildren = [];
  const dialogListeners = {};
  const panelListeners = {};

  const makeContainer = (list) => ({
    append(node) {
      if (node.parentNode && node.parentNode._list) {
        const idx = node.parentNode._list.indexOf(node);
        if (idx >= 0) node.parentNode._list.splice(idx, 1);
      }
      node.parentNode = this;
      list.push(node);
    },
    contains(node) { return list.includes(node); },
    _list: list,
  });

  const body = makeContainer(bodyChildren);
  const dialogEl = {
    ...makeContainer(dialogChildren),
    open: true,
    showModal() { this.open = true; },
    close() { this.open = false; dialogListeners.close?.(); },
    addEventListener(t, fn) { dialogListeners[t] = fn; },
  };
  const panelEl = {
    innerHTML: "",
    contains: () => true,
    querySelector: () => null,
    addEventListener(t, fn) { panelListeners[t] = fn; },
  };
  const btn = { onclick: null };
  const span = { textContent: "" };
  const bar = { id: "undo-bar", hidden: true, parentNode: null, querySelector: (sel) => (sel === "button" ? btn : span) };

  globalThis.document = {
    body,
    activeElement: null,
    getElementById: (id) => (id === "undo-bar" ? bar : null),
    querySelector: (sel) => (sel === "#panel-dialog" ? dialogEl : sel === "#panel" ? panelEl : null),
  };

  try {
    initPanel();
    openPanel("<p>History</p>", {});

    let runs = 0;
    let release;
    offerUndo("Deleted weigh-in.", () => new Promise((r) => { runs++; release = r; }), 5000);

    // While #panel-dialog is open, #undo-bar mounts inside the dialog (top layer).
    assert.equal(bar.parentNode, dialogEl);
    assert.equal(bar.hidden, false);

    // Closing the dialog while Undo is still active moves #undo-bar back to document.body.
    dialogEl.close();
    assert.equal(bar.parentNode, body);
    assert.equal(bar.hidden, false);

    // Grabbing onclick and invoking twice only executes the undo callback once.
    const handler = btn.onclick;
    const p1 = handler();
    const p2 = handler();
    assert.equal(runs, 1);
    assert.equal(bar.hidden, true);
    assert.equal(btn.onclick, null);
    release();
    await Promise.all([p1, p2]);
    assert.equal(runs, 1);
  } finally {
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
  }
});

// ---------- 4. Workout set & exercise Undo without clobbering concurrent edits ----------

test("restoreRemovedSet reverses drop-set promotion when no edits intervened", () => {
  const prevSets = [
    { exId: "bench", w: 135, reps: 8, rir: null },
    { exId: "bench", w: 110, reps: 10, rir: null, drop: true },
    { exId: "bb-row", w: 115, reps: 10, rir: null },
  ];
  const afterSets = L.removeSetAt(prevSets, 0);
  // Deleting the leading set promoted the drop set to a normal set.
  assert.equal(afterSets[0].drop, undefined);

  const restored = L.restoreRemovedSet(afterSets, { prevSets, afterSets, removedSet: prevSets[0], index: 0 });
  assert.deepEqual(restored, prevSets);
});

test("restoreRemovedSet preserves sets logged during the Undo window", () => {
  const prevSets = [
    { exId: "bench", w: 135, reps: 8, rir: null },
    { exId: "bb-row", w: 115, reps: 10, rir: null },
  ];
  const afterSets = L.removeSetAt(prevSets, 0);
  const addedDuringUndo = { exId: "back-squat", w: 225, reps: 5, rir: null };
  const curSets = [...afterSets, addedDuringUndo];

  const restored = L.restoreRemovedSet(curSets, { prevSets, afterSets, removedSet: prevSets[0], index: 0 });
  assert.equal(restored.length, 3);
  assert.deepEqual(restored.map((s) => s.exId), ["bench", "bb-row", "back-squat"]);
});

test("restoreRemovedSet restores drop-set classification when undoing a leading-set deletion after an unrelated addition", () => {
  const prevSets = [
    { exId: "bench", w: 135, reps: 8, rir: null },
    { exId: "bench", w: 105, reps: 10, rir: null, drop: true },
  ];
  const afterSets = L.removeSetAt(prevSets, 0);
  assert.equal(afterSets[0].drop, undefined);

  // User adds an unrelated set during the Undo window, then taps Undo.
  const added = { exId: "bb-row", w: 120, reps: 10, rir: null };
  const curSets = [...afterSets, added];
  const restored = L.restoreRemovedSet(curSets, { prevSets, afterSets, removedSet: prevSets[0], index: 0 });
  assert.deepEqual(restored, [
    { exId: "bench", w: 135, reps: 8, rir: null },
    { exId: "bench", w: 105, reps: 10, rir: null, drop: true },
    { exId: "bb-row", w: 120, reps: 10, rir: null },
  ]);

  // Also preserves drop classification if an earlier unrelated set was deleted before Undo.
  const prev2 = [
    { exId: "bb-row", w: 120, reps: 10, rir: null },
    { exId: "bench", w: 135, reps: 8, rir: null },
    { exId: "bench", w: 105, reps: 10, rir: null, drop: true },
  ];
  const after2 = L.removeSetAt(prev2, 1);
  const cur2 = after2.slice(1); // earlier bb-row removed
  const restored2 = L.restoreRemovedSet(cur2, { prevSets: prev2, afterSets: after2, removedSet: prev2[1], index: 1 });
  assert.deepEqual(restored2, [
    { exId: "bench", w: 135, reps: 8, rir: null },
    { exId: "bench", w: 105, reps: 10, rir: null, drop: true },
  ]);
});

test("restoreRemovedSet handles a deleted drop set cleanly even if its parent set was later deleted", () => {
  const prevSets = [
    { exId: "bench", w: 135, reps: 8, rir: null },
    { exId: "bench", w: 110, reps: 10, rir: null, drop: true },
  ];
  const afterSets = L.removeSetAt(prevSets, 1);
  // Parent set was also deleted before Undo was tapped.
  const restored = L.restoreRemovedSet([], { prevSets, afterSets, removedSet: prevSets[1], index: 1 });
  assert.equal(restored.length, 1);
  assert.equal(restored[0].exId, "bench");
  assert.equal(restored[0].drop, undefined, "cannot restore an orphaned leading drop set");
});

test("restoreRemovedExercise restores exact order when unchanged and merges when concurrent sets exist", () => {
  const prevSets = [
    { exId: "bench", w: 135, reps: 8, rir: null },
    { exId: "bb-row", w: 115, reps: 10, rir: null },
    { exId: "bench", w: 135, reps: 8, rir: null },
  ];
  const removedSets = prevSets.filter((s) => s.exId === "bench");
  const afterSets = prevSets.filter((s) => s.exId !== "bench");

  // Unchanged: exact interleaved positions return.
  assert.deepEqual(
    L.restoreRemovedExercise(afterSets, { prevSets, afterSets, removedSets }),
    prevSets,
  );

  // Concurrent addition: new set stays intact and removed sets are merged back.
  const added = { exId: "ohp", w: 95, reps: 8, rir: null };
  const merged = L.restoreRemovedExercise([...afterSets, added], { prevSets, afterSets, removedSets });
  assert.deepEqual(merged.map((s) => s.exId), ["bb-row", "ohp", "bench", "bench"]);
});

// ---------- 5. Mobile 320px/390px layout & Today order regression guards ----------

test("mobile layout guards prevent 320px chart clipping, contour scrollbox overflow, and misaligned grid2 fields", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const progressJs = readFileSync(new URL("../progress-view.js", import.meta.url), "utf8");
  const appJs = readFileSync(new URL("../app.js", import.meta.url), "utf8");

  // Progress > Macros splitChart leaves enough left padding for "100%" at 12px.
  const splitPad = progressJs.match(/function splitChart[\s\S]*?P\s*=\s*\{\s*l:\s*(\d+)/);
  assert.ok(splitPad && Number(splitPad[1]) >= 38, "splitChart left padding must fit 100% tick");

  // Daily tip card clips decorative contours cleanly without right overflow.
  assert.match(css, /\.note-daily\s*\{[^}]*overflow:\s*clip/);
  assert.doesNotMatch(css, /\.contours\s*\{[^}]*right:\s*-/);

  // Multi-column form inputs never stretch unevenly when hints or wrapped labels differ.
  assert.match(css, /\.form\s+\.grid2\s*\{[^}]*align-items:\s*start/);
  assert.match(css, /\.field\s*\{[^}]*align-content:\s*start/);

  // Owner-locked Today tab order stays intact: tip -> weight -> trackers -> workout -> macros-box.
  const todayBlock = appJs.match(/today:\s*async\s*\(\)\s*=>\s*\{[\s\S]*?^\s*\},/m)?.[0] ?? "";
  const idxTip = todayBlock.indexOf("${tip}");
  const idxWeight = todayBlock.indexOf("${weight}");
  const idxTrackers = todayBlock.indexOf("${trackers}");
  const idxWorkout = todayBlock.indexOf("${workout}");
  const idxMacros = todayBlock.indexOf("macros-box");
  assert.ok(idxTip > 0 && idxTip < idxWeight && idxWeight < idxTrackers && idxTrackers < idxWorkout && idxWorkout < idxMacros, "Today tab section order is locked");
});
