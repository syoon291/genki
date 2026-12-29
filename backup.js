// Backup format: build an export file from a store dump, and parse/validate
// one before it replaces anything. Pure functions (no DOM, no IndexedDB) so
// they run under `node --test` as well as in the browser.
import { TOMBSTONES, tombstoneId } from "./merge.js";

export const APP_ID = "genki";
// Bump with DB_VERSION in db.js whenever the stores change shape.
export const SCHEMA = 10;

// dump: { storeName: [records...] }
export function buildBackup(dump, now = new Date()) {
  return {
    app: APP_ID,
    schema: SCHEMA,
    exportedAt: now.toISOString(),
    stores: dump,
  };
}

export function backupFileName(now = new Date()) {
  const d = now.toISOString().slice(0, 10);
  return `genki-backup-${d}.json`;
}

// Returns { ok: true, backup } or { ok: false, error } with a message fit to show.
// knownStores: the store names this version of the app has.
// keyPaths: { storeName: keyPath } for stores with an inline key; every record must carry it.
export function parseBackup(text, knownStores, keyPaths = {}) {
  let data;
  try { data = JSON.parse(text); }
  catch { return { ok: false, error: "That file is not valid JSON." }; }
  if (!data || typeof data !== "object" || Array.isArray(data)) return { ok: false, error: "That file is not a genki backup." };
  if (data.app !== APP_ID) return { ok: false, error: "That file is not a genki backup." };
  if (!Number.isInteger(data.schema) || data.schema < 1) return { ok: false, error: "The backup has no valid schema version." };
  if (data.schema > SCHEMA) return { ok: false, error: "The backup comes from a newer version of genki. Update the app first." };
  const stores = data.stores;
  if (!stores || typeof stores !== "object" || Array.isArray(stores)) return { ok: false, error: "The backup has no data." };
  const entries = Object.entries(stores);
  if (!entries.length) return { ok: false, error: "The backup has no data." };
  const known = new Set(knownStores);
  for (const [name, records] of entries) {
    if (!known.has(name)) return { ok: false, error: `The backup has an unknown section "${name}".` };
    if (!Array.isArray(records)) return { ok: false, error: `The "${name}" section is not a list.` };
    if (records.some((r) => !r || typeof r !== "object" || Array.isArray(r))) return { ok: false, error: `The "${name}" section has a bad record.` };
    const kp = keyPaths[name];
    const seen = new Set();
    for (const r of records) {
      if (kp && !validKey(r[kp])) return { ok: false, error: `The "${name}" section has a record without a valid "${kp}".` };
      if (kp && seen.has(r[kp])) return { ok: false, error: `The "${name}" section has a duplicate "${kp}". Check the backup and try again.` };
      if (name === TOMBSTONES && (!known.has(r.store) || r.store === TOMBSTONES || !validKey(r.key)
        || r.id !== tombstoneId(r.store, r.key) || !(typeof r.at === "string" && Number.isFinite(Date.parse(r.at)) || Number.isFinite(r.at)))) {
        return { ok: false, error: "The backup has an invalid deletion. Check the backup and try again." };
      }
      if (!validRecord(name, r)) return { ok: false, error: `The "${name}" section has an incomplete or invalid record. Check the backup and try again.` };
      if (kp) seen.add(r[kp]);
    }
  }
  return { ok: true, backup: data };
}

// A key IndexedDB accepts, limited to what JSON can carry: a non-empty string or a finite number.
export function validKey(k) {
  return (typeof k === "string" && k !== "") || (typeof k === "number" && Number.isFinite(k));
}

// Check the fields the views read before an incoming record can win a merge.
// Keep old optional fields optional and preserve in-progress input verbatim.
const object = v => !!v && typeof v === "object" && !Array.isArray(v);
const text = v => typeof v === "string" && v.trim() !== "";
const timestamp = v => text(v) && Number.isFinite(Date.parse(v));
const day = v => text(v) && /^\d{4}-\d{2}-\d{2}$/.test(v) && timestamp(v) && new Date(v).toISOString().slice(0, 10) === v;
const list = (v, check) => Array.isArray(v) && v.length > 0 && v.every(check);
const exercise = id => text(id) && !Object.hasOwn(Object.prototype, id);
const slot = s => object(s) && exercise(s.exId) && Number.isInteger(s.sets) && s.sets > 0 && s.sets <= 20
  && [s.lo, s.hi, s.rir, s.rest].every(Number.isFinite);
const typed = v => typeof v === "string" || Number.isFinite(v);
const draftEntry = e => object(e) && exercise(e.exId) && slot(e.slot)
  && list(e.sets, x => object(x) && typed(x.w) && typed(x.reps) && (x.rir == null || typed(x.rir)));
const nutrition = n => object(n) && Number.isFinite(n.kcal) && Number.isFinite(n.protein);
const foodItem = i => object(i) && text(i.name) && Number.isFinite(i.amount) && nutrition(i.base);

export function validRecord(store, r) {
  if (!object(r)) return false;
  if (r.editedAt != null && !timestamp(r.editedAt) && !Number.isFinite(r.editedAt)) return false;
  switch (store) {
    case "workouts": return text(r.id) && timestamp(r.date) && typeof r.day === "string"
      && list(r.sets, x => object(x) && exercise(x.exId) && Number.isFinite(x.w) && x.w >= 0 && Number.isFinite(x.reps) && x.reps > 0);
    case "exercises": return exercise(r.id) && text(r.name);
    case "weighIns": return day(r.date) && Number.isFinite(r.kg) && r.kg > 0;
    case "bodyScans": return day(r.date) && Number.isFinite(r.weightKg) && r.weightKg > 0;
    case "nutritionWeeks": return day(r.weekStart) && day(r.weekEnd) && Number.isFinite(r.kcal);
    case "entries": return day(r.date) && text(r.meal) && foodItem(r);
    case "myMeals": return text(r.name) && list(r.items, foodItem);
    case "myFoods": return text(r.name) && nutrition(r) && (r.recipe == null || list(r.recipe.items, foodItem));
    case "days": return day(r.date) && ["water", "exerciseKcal", "steps"].some(k => Object.hasOwn(r, k))
      && [r.water, r.exerciseKcal, r.steps].every(v => v == null || Number.isFinite(v));
    case "fasts": return timestamp(r.start) && (r.end == null || timestamp(r.end));
    case "meta": {
      if (!Object.hasOwn(r, "value")) return false;
      const v = r.value;
      if (r.key === "liftPlan") return v === null || (object(v) && list(v.schedule,
        d => object(d) && typeof d.name === "string" && Array.isArray(d.slots) && d.slots.every(slot)));
      if (r.key === "liftDraft") return v === null || (object(v) && Number.isInteger(v.dayIdx) && v.dayIdx >= 0
        && typeof v.day === "string" && Number.isFinite(v.started) && list(v.entries, draftEntry));
      if (r.key === "liftNext") return Number.isInteger(v) && v >= 0;
      if (r.key === "liftForm") return object(v) && Number.isInteger(v.days) && v.days >= 2 && v.days <= 6;
      if (r.key === "profile") return v === null || (object(v) && Number.isFinite(v.weightKg));
      return r.key !== "localEraseId";
    }
    default: return true;
  }
}

// Record counts per store, for the confirm prompt and the data panel.
export function countRecords(stores) {
  return Object.fromEntries(Object.entries(stores).map(([k, v]) => [k, v.length]));
}
