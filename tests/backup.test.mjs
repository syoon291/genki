import { test } from "node:test";
import assert from "node:assert/strict";
import { foodEntry } from "./fixtures.mjs";
import { buildBackup, backupFileName, parseBackup, countRecords, APP_ID, SCHEMA } from "../backup.js";
import { generatePlan, newDraft } from "../workouts.js";
import { KEY_PATHS } from "../db.js";

const STORES = ["meta"];
const now = new Date("2026-01-02T03:04:05.000Z");
const sample = { meta: [{ key: "createdAt", value: "2026-01-01T00:00:00.000Z" }, { key: "units", value: "metric" }] };

test("buildBackup wraps a dump with app id, schema and time", () => {
  const b = buildBackup(sample, now);
  assert.equal(b.app, APP_ID);
  assert.equal(b.schema, SCHEMA);
  assert.equal(b.exportedAt, "2026-01-02T03:04:05.000Z");
  assert.deepEqual(b.stores, sample);
});

test("backupFileName is dated", () => {
  assert.equal(backupFileName(now), "genki-backup-2026-01-02.json");
});

test("an exported backup parses back to the same data", () => {
  const r = parseBackup(JSON.stringify(buildBackup(sample, now)), STORES);
  assert.equal(r.ok, true);
  assert.deepEqual(r.backup.stores, sample);
});

test("an empty store list is a valid backup", () => {
  const r = parseBackup(JSON.stringify(buildBackup({ meta: [] }, now)), STORES);
  assert.equal(r.ok, true);
});

const bad = (obj) => parseBackup(typeof obj === "string" ? obj : JSON.stringify(obj), STORES);

test("rejects text that is not JSON", () => {
  assert.match(bad("{nope").error, /not valid JSON/);
});

test("rejects JSON that is not a genki backup", () => {
  for (const v of [null, [], 3, "x", { app: "other", schema: 1, stores: {} }, { schema: 1, stores: {} }]) {
    assert.equal(bad(v).ok, false, JSON.stringify(v));
  }
});

test("rejects a missing or bad schema version", () => {
  assert.match(bad({ app: APP_ID, stores: {} }).error, /schema/);
  assert.match(bad({ app: APP_ID, schema: 0, stores: {} }).error, /schema/);
  assert.match(bad({ app: APP_ID, schema: "1", stores: {} }).error, /schema/);
});

test("rejects a backup from a newer app version", () => {
  assert.match(bad({ app: APP_ID, schema: SCHEMA + 1, stores: {} }).error, /newer version/);
});

test("rejects missing or malformed stores", () => {
  assert.equal(bad({ app: APP_ID, schema: 1 }).ok, false);
  assert.equal(bad({ app: APP_ID, schema: 1, stores: [] }).ok, false);
  assert.match(bad({ app: APP_ID, schema: 1, stores: {} }).error, /no data/);
  assert.match(bad({ app: APP_ID, schema: 1, stores: { mystery: [] } }).error, /unknown section "mystery"/);
  assert.match(bad({ app: APP_ID, schema: 1, stores: { meta: {} } }).error, /not a list/);
  assert.match(bad({ app: APP_ID, schema: 1, stores: { meta: [1] } }).error, /bad record/);
  assert.match(bad({ app: APP_ID, schema: 1, stores: { meta: [null] } }).error, /bad record/);
});

test("rejects records without a valid key before anything is replaced", () => {
  const keyed = (records) => parseBackup(JSON.stringify({ app: APP_ID, schema: 1, stores: { meta: records } }), ["meta"], { meta: "key" });
  for (const r of [{}, { key: null }, { key: {} }, { key: "" }, { key: true }]) assert.match(keyed([r]).error, /without a valid "key"/);
  assert.equal(keyed([{ key: "createdAt", value: "x" }, { key: 7, value: "x" }]).ok, true);
});

test("countRecords counts per store", () => {
  assert.deepEqual(countRecords({ meta: [{}, {}], foods: [] }), { meta: 2, foods: 0 });
});

test("a backup with duplicate keys cannot silently overwrite records on restore", () => {
  const parse = ids => parseBackup(JSON.stringify(buildBackup({ entries: ids.map(id => foodEntry(id)) })), ["entries"], { entries: "id" });
  assert.match(parse(["same", "same"]).error ?? "", /duplicate/i);
  assert.equal(parse([1, "1"]).ok, true, "IndexedDB distinguishes numeric and string keys");
});

test("a malformed deletion cannot remove a different record during import", () => {
  const parse = row => parseBackup(JSON.stringify(buildBackup({ deleted: [row] })), ["deleted", "entries"], { deleted: "id", entries: "id" });
  const deletion = { id: 'entries:"one"', store: "entries", key: "one", at: now.toISOString() };
  assert.equal(parse(deletion).ok, true);
  for (const change of [{ key: "other" }, { store: "other" }, { at: null }]) {
    assert.match(parse({ ...deletion, ...change }).error ?? "", /deletion/);
  }
});

test("day trackers travel in a backup: days keyed by date, fasts by id (made-up values)", () => {
  const stores = {
    days: [{ date: "2026-03-01", water: 6, exerciseKcal: 250, steps: 7000 }],
    fasts: [{ id: "f1", start: "2026-03-01T20:00:00.000Z", end: null, goalHours: 16 }],
  };
  const keys = { days: "date", fasts: "id" };
  const r = parseBackup(JSON.stringify(buildBackup(stores, now)), ["days", "fasts"], keys);
  assert.equal(r.ok, true);
  assert.deepEqual(r.backup.stores, stores);
  const bad = parseBackup(JSON.stringify(buildBackup({ days: [{ water: 2 }] }, now)), ["days"], keys);
  assert.equal(bad.ok, false);
});

test("a newer broken workout cannot replace a usable session or crash Today", () => {
  const parse = workout => parseBackup(JSON.stringify(buildBackup({ workouts: [workout] })), ["workouts"], { workouts: "id" });
  const set = { exId: "bench", w: 20, reps: 7.4, rir: null };
  const session = { id: "day", day: "Day A", date: now.toISOString(), sets: [set] };
  assert.deepEqual(parse(session).backup.stores.workouts, [session]);
  for (const change of [{ sets: undefined }, { sets: {} }, { sets: [] }, { sets: [null] },
    { sets: [{ ...set, reps: "bad" }] }, { sets: [{ ...set, exId: null }] }, { date: "unknown" }]) {
    const parsed = parse({ ...session, editedAt: "2026-12-29T00:00:00Z", ...change });
    assert.match(parsed.error ?? "", /workout/i);
  }
});

test("plan backups keep typed draft text and reject broken nested set data", () => {
  const plan = generatePlan();
  const draft = newDraft(plan, 0, []);
  draft.entries[0].sets[0].reps = "7+";
  const parse = (key, value) => parseBackup(JSON.stringify(buildBackup({ meta: [{ key, value }] })), ["meta"], { meta: "key" });
  for (const [key, value] of [["liftPlan", plan], ["liftDraft", draft], ["liftDraft", null], ["liftNext", 0]]) {
    assert.equal(parse(key, value).ok, true, key);
  }
  for (const [key, value] of [["liftPlan", { schedule: [] }], ["liftPlan", { schedule: [{ slots: [null] }] }],
    ["liftDraft", { ...draft, entries: [{ ...draft.entries[0], sets: null }] }], ["liftNext", -1]]) {
    assert.equal(parse(key, value).ok, false, key);
  }
});

test("a key alone cannot replace a log, measurement, meal or exercise", () => {
  for (const name of ["entries", "weighIns", "bodyScans", "nutritionWeeks", "days", "fasts", "exercises", "myFoods", "myMeals", "meta"]) {
    const record = { [KEY_PATHS[name]]: "2026-01-01", editedAt: now.toISOString() };
    const parse = row => parseBackup(JSON.stringify(buildBackup({ [name]: [row] })), Object.keys(KEY_PATHS), KEY_PATHS);
    assert.equal(parse(record).ok, false, name);
  }
});

test("imports accept older log rows without optional fields and reject impossible dates", () => {
  const date = "2026-01-01";
  const { name, source, ref, amount, unit, base } = foodEntry("sample");
  const item = { name, source, ref, amount, unit, base };
  const stores = {
    entries: [{ id: "entry", date, meal: "lunch", ...item }],
    weighIns: [{ date, kg: 65 }],
    bodyScans: [{ id: "scan", date, weightKg: 65 }],
    nutritionWeeks: [{ weekStart: date, weekEnd: "2026-01-07", kcal: 2000 }],
    exercises: [{ id: "x-pull", name: "Pull" }],
    myFoods: [{ id: "food", name, serving: unit, ...base }],
    myMeals: [{ id: "meal", name, items: [item] }],
  };
  const parse = () => parseBackup(JSON.stringify(buildBackup(stores)), Object.keys(KEY_PATHS), KEY_PATHS);
  assert.deepEqual(parse().backup.stores, stores);
  stores.weighIns[0].date = "2026-02-29";
  assert.equal(parse().ok, false);
});
