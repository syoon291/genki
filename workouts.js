// Workout maths, ported from Liftlog (the website's workout planner): the
// exercise library, the plan generator, double progression, estimated 1RM,
// volume per muscle, records and the CSV export. Pure functions only (no DOM,
// no IndexedDB), so they run under `node --test` as well as in the browser.
// Weights are stored in lb (pounds).

export const MUSCLES = ["chest", "back", "shoulders", "biceps", "triceps", "quads", "hamstrings", "glutes", "calves", "core"];

// p = movement pattern, eq = equipment it needs, pri/sec = primary and secondary muscles,
// c = compound, inc = smallest sensible load jump in lb (0 = progress with reps instead).
export const EX = [
  { id: "back-squat", name: "Back squat", p: "squat", eq: ["gym"], pri: ["quads", "glutes"], sec: ["core"], c: 1, inc: 5 },
  { id: "front-squat", name: "Front squat", p: "squat", eq: ["gym"], pri: ["quads"], sec: ["glutes", "core"], c: 1, inc: 5 },
  { id: "goblet-squat", name: "Goblet squat", p: "squat", eq: ["db"], pri: ["quads", "glutes"], sec: ["core"], c: 1, inc: 5 },
  { id: "bw-squat", name: "Tempo bodyweight squat", p: "squat", eq: ["bw"], pri: ["quads", "glutes"], sec: [], c: 1, inc: 0 },

  { id: "deadlift", name: "Deadlift", p: "hinge", eq: ["gym"], pri: ["hamstrings", "glutes"], sec: ["back", "core"], c: 1, inc: 10 },
  { id: "rdl", name: "Romanian deadlift", p: "hinge", eq: ["gym"], pri: ["hamstrings", "glutes"], sec: ["back"], c: 1, inc: 5 },
  { id: "db-rdl", name: "Dumbbell Romanian deadlift", p: "hinge", eq: ["db"], pri: ["hamstrings", "glutes"], sec: ["back"], c: 1, inc: 5 },
  { id: "hip-thrust", name: "Hip thrust", p: "hinge", eq: ["gym", "db"], pri: ["glutes"], sec: ["hamstrings"], c: 1, inc: 5 },
  { id: "sl-rdl", name: "Single-leg RDL", p: "hinge", eq: ["bw"], pri: ["hamstrings", "glutes"], sec: ["core"], c: 1, inc: 0 },
  { id: "sl-bridge", name: "Single-leg glute bridge", p: "hinge", eq: ["bw"], pri: ["glutes"], sec: ["hamstrings"], c: 0, inc: 0 },

  { id: "bss", name: "Bulgarian split squat", p: "lunge", eq: ["db", "bw"], pri: ["quads", "glutes"], sec: [], c: 1, inc: 5 },
  { id: "walking-lunge", name: "Walking lunge", p: "lunge", eq: ["db", "bw"], pri: ["quads", "glutes"], sec: ["hamstrings"], c: 1, inc: 5 },

  { id: "leg-press", name: "Leg press", p: "quad", eq: ["gym"], pri: ["quads"], sec: ["glutes"], c: 1, inc: 10 },
  { id: "leg-ext", name: "Leg extension", p: "quad", eq: ["gym"], pri: ["quads"], sec: [], c: 0, inc: 5 },
  { id: "step-up", name: "Step-up", p: "quad", eq: ["db", "bw"], pri: ["quads"], sec: ["glutes"], c: 1, inc: 5 },

  { id: "leg-curl", name: "Seated leg curl", p: "ham", eq: ["gym"], pri: ["hamstrings"], sec: [], c: 0, inc: 5 },
  { id: "nordic", name: "Assisted Nordic curl", p: "ham", eq: ["bw"], pri: ["hamstrings"], sec: [], c: 0, inc: 0 },
  { id: "slide-curl", name: "Sliding leg curl", p: "ham", eq: ["bw"], pri: ["hamstrings"], sec: ["glutes"], c: 0, inc: 0 },

  { id: "bench", name: "Bench press", p: "hpush", eq: ["gym"], pri: ["chest"], sec: ["triceps", "shoulders"], c: 1, inc: 5 },
  { id: "incline-db", name: "Incline dumbbell press", p: "hpush", eq: ["db"], pri: ["chest"], sec: ["shoulders", "triceps"], c: 1, inc: 5 },
  { id: "db-bench", name: "Dumbbell bench press", p: "hpush", eq: ["db"], pri: ["chest"], sec: ["triceps", "shoulders"], c: 1, inc: 5 },
  { id: "push-up", name: "Push-up", p: "hpush", eq: ["bw"], pri: ["chest"], sec: ["triceps", "shoulders"], c: 1, inc: 0 },
  { id: "deficit-push-up", name: "Deficit push-up", p: "hpush", eq: ["bw"], pri: ["chest"], sec: ["triceps", "shoulders"], c: 1, inc: 0 },

  { id: "ohp", name: "Overhead press", p: "vpush", eq: ["gym"], pri: ["shoulders"], sec: ["triceps", "core"], c: 1, inc: 5 },
  { id: "db-shoulder", name: "Seated dumbbell shoulder press", p: "vpush", eq: ["db"], pri: ["shoulders"], sec: ["triceps"], c: 1, inc: 5 },
  { id: "pike", name: "Pike push-up", p: "vpush", eq: ["bw"], pri: ["shoulders"], sec: ["triceps"], c: 1, inc: 0 },

  { id: "bb-row", name: "Barbell row", p: "hpull", eq: ["gym"], pri: ["back"], sec: ["biceps"], c: 1, inc: 5 },
  { id: "cable-row", name: "Seated cable row", p: "hpull", eq: ["gym"], pri: ["back"], sec: ["biceps"], c: 1, inc: 5 },
  { id: "db-row", name: "One-arm dumbbell row", p: "hpull", eq: ["db"], pri: ["back"], sec: ["biceps"], c: 1, inc: 5 },
  { id: "inverted-row", name: "Inverted row", p: "hpull", eq: ["bw"], pri: ["back"], sec: ["biceps"], c: 1, inc: 0 },

  { id: "pulldown", name: "Lat pulldown", p: "vpull", eq: ["gym"], pri: ["back"], sec: ["biceps"], c: 1, inc: 5 },
  { id: "pull-up", name: "Pull-up", p: "vpull", eq: ["gym", "bw"], pri: ["back"], sec: ["biceps"], c: 1, inc: 0 },
  { id: "db-pullover", name: "Dumbbell pullover", p: "vpull", eq: ["db"], pri: ["back"], sec: ["chest"], c: 0, inc: 5 },

  { id: "cable-fly", name: "Cable fly", p: "fly", eq: ["gym"], pri: ["chest"], sec: [], c: 0, inc: 5 },
  { id: "db-fly", name: "Dumbbell fly", p: "fly", eq: ["db"], pri: ["chest"], sec: [], c: 0, inc: 2.5 },
  { id: "slow-push-up", name: "Slow-eccentric push-up", p: "fly", eq: ["bw"], pri: ["chest"], sec: ["triceps"], c: 0, inc: 0 },

  { id: "lateral", name: "Dumbbell lateral raise", p: "lateral", eq: ["db"], pri: ["shoulders"], sec: [], c: 0, inc: 2.5 },
  { id: "cable-lateral", name: "Cable lateral raise", p: "lateral", eq: ["gym"], pri: ["shoulders"], sec: [], c: 0, inc: 2.5 },
  { id: "y-raise", name: "Prone Y-raise", p: "lateral", eq: ["bw"], pri: ["shoulders"], sec: ["back"], c: 0, inc: 0 },

  { id: "ez-curl", name: "EZ-bar curl", p: "biceps", eq: ["gym"], pri: ["biceps"], sec: [], c: 0, inc: 5 },
  { id: "db-curl", name: "Dumbbell curl", p: "biceps", eq: ["db"], pri: ["biceps"], sec: [], c: 0, inc: 2.5 },
  { id: "chin-up", name: "Chin-up", p: "biceps", eq: ["bw"], pri: ["biceps", "back"], sec: [], c: 1, inc: 0 },

  { id: "pushdown", name: "Cable pushdown", p: "triceps", eq: ["gym"], pri: ["triceps"], sec: [], c: 0, inc: 5 },
  { id: "oh-ext", name: "Overhead dumbbell extension", p: "triceps", eq: ["db"], pri: ["triceps"], sec: [], c: 0, inc: 2.5 },
  { id: "bench-dip", name: "Bench dip", p: "triceps", eq: ["bw"], pri: ["triceps"], sec: ["chest"], c: 0, inc: 0 },

  { id: "calf-raise", name: "Standing calf raise", p: "calves", eq: ["gym", "db"], pri: ["calves"], sec: [], c: 0, inc: 5 },
  { id: "sl-calf", name: "Single-leg calf raise", p: "calves", eq: ["bw"], pri: ["calves"], sec: [], c: 0, inc: 0 },

  { id: "cable-crunch", name: "Cable crunch", p: "core", eq: ["gym"], pri: ["core"], sec: [], c: 0, inc: 5 },
  { id: "knee-raise", name: "Hanging knee raise", p: "core", eq: ["gym", "bw"], pri: ["core"], sec: [], c: 0, inc: 0 },
  { id: "dead-bug", name: "Dead bug", p: "core", eq: ["bw"], pri: ["core"], sec: [], c: 0, inc: 0 },
];
export const BY_ID = Object.fromEntries(EX.map((e) => [e.id, e]));

// An exercise's name: the library's, else one of the owner's own exercises
// (the `exercises` store, brought in with an imported history: { id: name }).
export const exLabel = (id, names = {}) => BY_ID[id]?.name ?? names[id] ?? id;

// A gym has dumbbells and a floor; a dumbbell setup has a floor.
const ALLOWED = { gym: ["gym", "db", "bw"], db: ["db", "bw"], bw: ["bw"] };

export function candidates(pattern, equip) {
  const allowed = ALLOWED[equip] || ALLOWED.gym;
  // Prefer exercises that use the best equipment available, then fall back.
  return EX.filter((e) => e.p === pattern && e.eq.some((q) => allowed.includes(q)))
    .sort((a, b) => rank(a) - rank(b));
  function rank(e) { return Math.min(...e.eq.map((q) => { const i = allowed.indexOf(q); return i < 0 ? 9 : i; })); }
}

// Day templates: [pattern, variant offset, main lift?]
const T = {
  fbA: ["Full body A", [["squat", 0, 1], ["hpush", 0, 1], ["hpull", 0, 1], ["ham", 0], ["lateral", 0], ["biceps", 0], ["core", 0]]],
  fbB: ["Full body B", [["hinge", 0, 1], ["vpush", 0, 1], ["vpull", 0, 1], ["lunge", 0], ["fly", 0], ["triceps", 0], ["calves", 0]]],
  fbC: ["Full body C", [["squat", 1, 1], ["hpush", 1, 1], ["vpull", 1], ["hinge", 1], ["lateral", 0], ["biceps", 0], ["triceps", 0]]],
  upA: ["Upper A", [["hpush", 0, 1], ["hpull", 0, 1], ["vpush", 0], ["vpull", 0], ["fly", 0], ["lateral", 0], ["triceps", 0]]],
  loA: ["Lower A", [["squat", 0, 1], ["hinge", 1], ["quad", 0], ["ham", 0], ["calves", 0], ["core", 0]]],
  upB: ["Upper B", [["vpush", 0, 1], ["vpull", 0, 1], ["hpush", 1], ["hpull", 1], ["fly", 0], ["biceps", 0], ["triceps", 0]]],
  loB: ["Lower B", [["hinge", 0, 1], ["lunge", 0], ["quad", 1], ["ham", 0], ["calves", 0], ["core", 1]]],
  push: ["Push", [["hpush", 0, 1], ["vpush", 0], ["hpush", 1], ["fly", 0], ["lateral", 0], ["triceps", 0]]],
  pull: ["Pull", [["vpull", 0, 1], ["hpull", 0], ["hpull", 1], ["lateral", 1], ["biceps", 0], ["core", 0]]],
  legs: ["Legs", [["squat", 0, 1], ["hinge", 1], ["lunge", 0], ["quad", 1], ["ham", 0], ["calves", 0]]],
};
export const SPLITS = {
  2: { name: "Full body, twice a week", days: ["fbA", "fbB"] },
  3: { name: "Full body, three times a week", days: ["fbA", "fbB", "fbC"] },
  4: { name: "Upper / lower", days: ["upA", "loA", "upB", "loB"] },
  5: { name: "Push / pull / legs + upper / lower", days: ["push", "pull", "legs", "upA", "loA"] },
  6: { name: "Push / pull / legs, twice", days: ["push", "pull", "legs", "push", "pull", "legs"] },
};

// Prescriptions by goal: main lifts and accessories.
export const SCHEME = {
  strength: { main: { sets: 4, lo: 3, hi: 5, rir: 2, rest: 180 }, acc: { sets: 3, lo: 6, hi: 10, rir: 2, rest: 90 } },
  hypertrophy: { main: { sets: 3, lo: 6, hi: 10, rir: 2, rest: 120 }, acc: { sets: 3, lo: 10, hi: 15, rir: 1, rest: 75 } },
  general: { main: { sets: 3, lo: 8, hi: 12, rir: 3, rest: 90 }, acc: { sets: 2, lo: 10, hi: 15, rir: 2, rest: 60 } },
};

export function generatePlan({ goal = "hypertrophy", days = 4, equip = "gym", level = "intermediate" } = {}) {
  days = Math.min(6, Math.max(2, Math.round(days)));
  const split = SPLITS[days];
  const scheme = SCHEME[goal] || SCHEME.hypertrophy;
  const planDays = split.days.map((key, di) => {
    const [name, slots] = T[key];
    // The second pass of a repeated day (PPL x2) rotates exercise variants.
    const repeat = split.days.slice(0, di).filter((k) => k === key).length;
    const used = new Set();
    const out = [];
    for (const [p, v, main] of slots) {
      const list = candidates(p, equip).filter((e) => !used.has(e.id));
      if (!list.length) continue;
      const ex = list[(v + repeat) % list.length];
      used.add(ex.id);
      const s = { ...(main ? scheme.main : scheme.acc) };
      if (level === "beginner") s.sets = Math.max(2, s.sets - 1);
      if (level === "advanced" && !main) s.sets += 1;
      if (ex.inc === 0) { s.lo = Math.max(s.lo, 8); s.hi = Math.max(s.hi, 20); }
      out.push({ exId: ex.id, main: !!main, ...s });
    }
    return { name: repeat ? name + " (2)" : name, slots: out };
  });
  return { goal, days, equip, level, split: split.name, created: new Date().toISOString(), schedule: planDays };
}

// Fractional set counting: a set counts 1 for each primary muscle and 0.5 for each secondary.
function addSets(acc, exId, n) {
  const ex = BY_ID[exId];
  if (!ex) return acc;
  for (const m of ex.pri) acc[m] = (acc[m] || 0) + n;
  for (const m of ex.sec) acc[m] = (acc[m] || 0) + n * 0.5;
  return acc;
}
export function plannedSets(plan) {
  const acc = Object.fromEntries(MUSCLES.map((m) => [m, 0]));
  for (const d of plan.schedule) for (const s of d.slots) addSets(acc, s.exId, s.sets);
  return acc;
}
export function loggedSets(sessions, from, to) {
  const acc = Object.fromEntries(MUSCLES.map((m) => [m, 0]));
  for (const s of sessions) {
    const t = new Date(s.date).getTime();
    if (t < from || t >= to) continue;
    for (const set of s.sets) addSets(acc, set.exId, 1);
  }
  return acc;
}

// Estimated one-rep max, Epley formula, adjusted for reps in reserve:
// 100 kg x 8 with 2 left in the tank is treated like a 10-rep max.
export function e1rm(w, reps, rir) {
  const r = Math.min(15, (+reps || 0) + (+rir || 0));
  if (!w || !reps) return 0;
  return r <= 1 ? w : w * (1 + r / 30);
}

export const DAY = 864e5;
export function weekStart(d) {
  const x = new Date(d); x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); // Monday
  return x.getTime();
}

export function history(sessions, exId) {
  // Per session: best e1RM, top weight, and the sets, oldest first.
  return sessions
    .filter((s) => s.sets.some((x) => x.exId === exId))
    .sort((a, b) => new Date(a.date) - new Date(b.date))
    .map((s) => {
      const sets = s.sets.filter((x) => x.exId === exId);
      return { date: s.date, sets, best: Math.max(...sets.map((x) => e1rm(x.w, x.reps, x.rir))), top: Math.max(...sets.map((x) => x.w || 0)) };
    });
}

// Double progression: work up to the top of the rep range on every set, then add load.
export function suggest(exId, slot, sessions) {
  const ex = BY_ID[exId] || { inc: 0 };
  const h = history(sessions, exId);
  if (!h.length) return { w: null, reps: slot.hi, why: "First time: pick a weight you could lift for a few more reps than the target." };
  const last = h[h.length - 1];
  const w = last.top;
  const work = last.sets.filter((x) => (x.w || 0) === w);
  const below = work.filter((x) => x.reps < slot.lo).length;
  if (work.length && work.every((x) => x.reps >= slot.hi)) {
    if (!ex.inc) return { w, reps: slot.hi + 1, why: "Top of the range on every set: add a rep or slow the tempo." };
    return { w: w + ex.inc, reps: slot.lo, why: `Top of the range on every set last time: add ${ex.inc} lb.` };
  }
  if (below > work.length / 2 && ex.inc) return { w: round(w * 0.9, ex.inc), reps: slot.lo, why: "Missed the range on most sets: drop about 10% and build back." };
  const bestReps = Math.max(...work.map((x) => x.reps));
  // 7.4 last time: aim for 8 (a whole rep), not 8.4.
  return { w, reps: Math.min(slot.hi, Math.floor(bestReps) + 1), why: "Same weight: beat last time by a rep on at least one set." };
}
const round = (v, step) => step ? Math.max(step, Math.round(v / step) * step) : v;

// Least-squares slope of e1RM over time, in kg per week.
export function slopePerWeek(points) {
  if (points.length < 3) return null;
  const xs = points.map((p) => new Date(p.date).getTime() / (7 * DAY));
  const ys = points.map((p) => p.best);
  const mx = mean(xs), my = mean(ys);
  let num = 0, den = 0;
  for (let i = 0; i < xs.length; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  if (!den) return null;
  const slope = num / den;
  const ss = ys.reduce((a, y, i) => a + (y - (my + slope * (xs[i] - mx))) ** 2, 0);
  const st = ys.reduce((a, y) => a + (y - my) ** 2, 0);
  return { slope, r2: st ? 1 - ss / st : 0, intercept: my - slope * mx };
}
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

export function weeklyTonnage(sessions, weeks, now = Date.now()) {
  const end = weekStart(now) + 7 * DAY;
  const out = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const from = end - (i + 1) * 7 * DAY, to = from + 7 * DAY;
    let kg = 0, sets = 0, n = 0;
    for (const s of sessions) {
      const t = new Date(s.date).getTime();
      if (t < from || t >= to) continue;
      n++;
      for (const x of s.sets) { kg += setLoad(x); sets++; }
    }
    out.push({ from, kg, sets, sessions: n });
  }
  return out;
}

// Personal records: a session's best e1RM that beats every earlier session.
export function records(sessions) {
  const prs = [];
  const byEx = new Set(sessions.flatMap((s) => s.sets.map((x) => x.exId)));
  for (const id of byEx) {
    let best = 0;
    for (const p of history(sessions, id)) {
      if (p.best > best * 1.0001) { if (best > 0) prs.push({ exId: id, date: p.date, best: p.best, prev: best }); best = p.best; }
    }
  }
  return prs.sort((a, b) => new Date(b.date) - new Date(a.date));
}

export function toCSV(sessions, unit = "lb", names = {}) {
  const f = unit === "kg" ? 1 / LB_PER_KG : 1;
  const q = (v) => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  // Text a spreadsheet would run as a formula (=, +, -, @ first) is kept as text.
  const txt = (v) => /^[=+\-@\t\r]/.test(String(v)) ? `'${v}` : v;
  const rows = [["date", "session", "exercise", "pattern", "set", `weight_${unit}`, "reps", "rir", `e1rm_${unit}`, "primary_muscles", "notation"]];
  for (const s of [...sessions].sort((a, b) => new Date(a.date) - new Date(b.date))) {
    const count = {};
    for (const x of s.sets) {
      const ex = BY_ID[x.exId] || { name: exLabel(x.exId, names), p: "", pri: [] };
      count[x.exId] = (count[x.exId] || 0) + 1;
      rows.push([s.date.slice(0, 10), txt(s.day), txt(ex.name), ex.p, count[x.exId], +(x.w * f).toFixed(1), x.reps, x.rir ?? "", +(e1rm(x.w, x.reps, x.rir) * f).toFixed(1), ex.pri.join("|"), formatReps(x)]);
    }
  }
  return rows.map((r) => r.map(q).join(",")).join("\n") + "\n";
}


// ---------- genki additions ----------

export const LB_PER_KG = 2.20462;
export const UNITS = ["kg", "lb"];

// Stored lb -> the shown number in `unit`, rounded to a step a plate set can make:
// 2.5 lb for small-jump exercises (inc under 5 lb) and 5 lb otherwise, or 0.5 kg.
export function fmtWeight(lb, unit = "lb", ex = null) {
  if (lb == null || lb === "") return "";
  const v = unit === "kg" ? lb / LB_PER_KG : lb;
  const step = unit === "kg" ? 0.5 : (ex && ex.inc && ex.inc < 5 ? 2.5 : 5);
  return String(+(Math.round(v / step) * step).toFixed(1));
}
export const toLb = (v, unit = "lb") => (unit === "kg" ? v * LB_PER_KG : v);
export const toKg = (v, unit = "kg") => (unit === "lb" ? v / LB_PER_KG : v);

// Rough session length: each set's rest plus ~40 s under the bar, plus a warm-up.
export const estMinutes = (day) => day.slots.reduce((a, s) => a + (s.sets * (s.rest + 40)) / 60, 0) + 5;

// Load moved in a session: weight x reps over every set (lb).
// Extra reps (the "+1" of "7+1H") count as load moved, not toward the 1RM.
export const setLoad = (x) => (x.w || 0) * ((x.reps || 0) + (x.extra || 0));
export const sessionVolume = (session) => session.sets.reduce((a, x) => a + setLoad(x), 0);

// A new in-progress session for plan day `i`: one row per planned set, the
// weight pre-filled from the progression suggestion (as text in `unit`).
export function newDraft(plan, i, sessions, unit = "lb", now = Date.now()) {
  const day = plan.schedule[i];
  return {
    dayIdx: i, day: day.name, started: now,
    entries: day.slots.map((slot) => ({ exId: slot.exId, slot, sets: Array.from({ length: slot.sets }, () => ({ w: prefill(slot.exId, slot, sessions, unit), reps: "", rir: "", done: false })) })),
  };
}
export function prefill(exId, slot, sessions, unit = "lb") {
  const sug = suggest(exId, slot, sessions), ex = BY_ID[exId];
  return sug.w != null && ex && ex.inc ? fmtWeight(sug.w, unit, ex) : "";
}

// The sets worth saving from a draft: rows whose reps parse (rep notation,
// below) to more than 0. Weights are stored in lb (2 decimals); a blank RIR
// takes the slot's target, or 0 on a set marked hard. A drop set needs a set before it.
export function collectSets(draft, unit = "lb") {
  const sets = [];
  for (const e of draft.entries) {
    let first = true;
    for (const x of e.sets) {
      const p = parseReps(x.reps);
      if (!p) continue;
      const w = parseFloat(x.w);
      const rir = x.rir === "" || x.rir == null ? (p.hard ? 0 : e.slot.rir) : parseInt(x.rir, 10);
      const { reps, ...flags } = p;
      if (x.drop) flags.drop = true;
      if (first) delete flags.drop;
      first = false;
      sets.push({ exId: e.exId, w: Number.isFinite(w) && w > 0 ? +toLb(w, unit).toFixed(2) : 0, reps, rir: Number.isFinite(rir) ? rir : null, ...flags });
    }
  }
  return sets;
}

// Records `session` set, given every session saved before it.
export function newRecords(before, session) {
  const seen = new Set(records(before).map((p) => p.exId + p.date));
  return records([...before, session]).filter((p) => p.date === session.date && !seen.has(p.exId + p.date));
}

// ---------- Liftlog migration ----------
// Liftlog kept one JSON object in localStorage ("liftlog.v1", the same origin as
// genki on GitHub Pages) and wrote the same object as its backup file.
export const LIFTLOG_KEY = "liftlog.v1";

const validSet = (x) => x && typeof x === "object" && typeof x.exId === "string" && Number.isFinite(+x.reps) && +x.reps > 0;
const validSession = (s) => s && typeof s === "object" && typeof s.id === "string" && s.id && !Number.isNaN(new Date(s.date).getTime()) && Array.isArray(s.sets);

// A plan from outside, rebuilt field by field: the view prints its numbers and
// names into the page, so nothing unchecked may pass through.
const num = (v, lo, hi, dflt) => (Number.isFinite(+v) && v !== null && v !== "" ? Math.min(hi, Math.max(lo, Math.round(+v))) : dflt);
const oneOf = (v, list, dflt) => (list.includes(v) ? v : dflt);
function cleanPlan(p) {
  if (!p || typeof p !== "object" || !Array.isArray(p.schedule) || !p.schedule.length) return null;
  if (!p.schedule.every((day) => day && typeof day === "object" && Array.isArray(day.slots))) return null;
  const schedule = p.schedule.map((day) => ({
    name: String(day.name ?? "Day"),
    slots: day.slots.filter((s) => s && typeof s.exId === "string").map((s) => ({ exId: s.exId, main: !!s.main, sets: num(s.sets, 1, 20, 3), lo: num(s.lo, 1, 100, 8), hi: num(s.hi, 1, 100, 12), rir: num(s.rir, 0, 10, 2), rest: num(s.rest, 0, 3600, 90) })),
  }));
  return {
    goal: oneOf(p.goal, Object.keys(SCHEME), "hypertrophy"), days: num(p.days, 2, 6, Math.min(6, Math.max(2, schedule.length))),
    equip: oneOf(p.equip, Object.keys(ALLOWED), "gym"), level: oneOf(p.level, ["beginner", "intermediate", "advanced"], "intermediate"),
    split: String(p.split ?? ""), created: typeof p.created === "string" ? p.created : new Date().toISOString(), schedule,
  };
}

// Liftlog state -> { plan|null, next, unit, form|null, sessions } or null if it is not Liftlog data.
export function fromLiftlog(raw) {
  let d = raw;
  if (typeof raw === "string") { try { d = JSON.parse(raw); } catch { return null; } }
  if (!d || typeof d !== "object" || d.v !== 1 || !Array.isArray(d.sessions)) return null;
  const sessions = d.sessions.filter(validSession).map((s) => ({
    id: s.id, date: new Date(s.date).toISOString(), day: String(s.day ?? "Session"),
    // Liftlog v1 always persists kilograms. Its top-level unit is for display.
    sets: s.sets.filter(validSet).map((x) => ({
      exId: x.exId, w: storedPounds(+x.w, "kg"), reps: Math.round(+x.reps),
      rir: Number.isFinite(parseInt(x.rir, 10)) ? parseInt(x.rir, 10) : null,
    })),
    ...(Number.isFinite(+s.minutes) ? { minutes: +s.minutes } : {}),
    source: "liftlog",
  })).filter((s) => s.sets.length);
  const plan = cleanPlan(d.plan);
  const next = plan && Number.isInteger(d.next) && d.next >= 0 && d.next < plan.schedule.length ? d.next : 0;
  return { plan, next, unit: UNITS.includes(d.unit) ? d.unit : "kg", form: plan ? { goal: plan.goal, days: plan.days, equip: plan.equip, level: plan.level } : null, sessions };
}

// Sessions from `incoming` whose id is not already in `existing`.
export function newSessions(existing, incoming) {
  const ids = new Set(existing.map((s) => s.id));
  return incoming.filter((s) => !ids.has(s.id));
}

// What a screen reader hears when a set is ticked done or undone, and when a
// session is saved. w and reps are the typed text of the set row.
export function setMessage({ name, n, of, done, w, reps, unit, rest }) {
  if (!done) return `${name} set ${n} of ${of} marked not done.`;
  // Plain reps read as before ("40 kg × 8"); notation is spelled out ("7.4 reps, hard").
  const p = parseReps(reps);
  const plain = !p || Object.keys(p).length === 1;
  const load = parseFloat(w) > 0 ? `${w} ${unit} × ${plain ? reps : spokenReps(p)}` : plain ? `${reps} reps` : spokenReps(p);
  const r = rest > 0 ? ` Rest ${Math.floor(rest / 60)}:${String(rest % 60).padStart(2, "0")}.` : "";
  return `${name} set ${n} of ${of} done: ${load}.${r}`;
}

export function sessionSavedMessage(session, prs) {
  const sets = session.sets.length;
  return `Session saved: ${session.day}, ${sets} ${sets === 1 ? "set" : "sets"}, ${prs.length} new ${prs.length === 1 ? "PR" : "PRs"}.`;
}

// ---------- rep notation ----------
// How the owner writes a set's reps, read the same way in the app and in an
// imported history:
//   7.4     7 reps and 0.4 of the 8th (12.55: 12 and 0.55 of the 13th)
//   7.7H    H: a hard set, stopped near failure
//   7+1H    +1: extra reps after the set (assisted, cheat or rest-pause)
//   7R, 7L  one side only (RH, LH: right or left hand, the same thing)
//   10R:7L  each side logged on its own
//   d6      a drop set: lighter weight straight after the set before
// H always means hard except straight after R or L ("7RH" is the right hand;
// a hard right-hand set is "7HR" or "7RHH").
// parseReps(text) -> { reps, extra?, hard?, side?, repsL?, repsR?, drop?, note? }
// or null. Strict (the default) refuses any other text; { lenient: true } keeps
// words after the reps as the note (for old logs like "8 slow warm"), but never
// a second number ("3x10", "8-10", "12/10" are refused, not read as 3, 8, 12).
// Full-width digits and signs (a Japanese or Chinese keyboard) read as ASCII.
const n2 = (v) => +(+v).toFixed(2);

function oneSide(s) {
  const m = s.match(/^(\d+(?:\.\d*)?|\.\d+)/);
  if (!m) return null;
  const out = { reps: n2(m[1]) };
  let rest = s.slice(m[0].length);
  for (;;) {
    let t;
    if ((t = rest.match(/^\s*\+\s*(\d+(?:\.\d+)?)/))) out.extra = n2((out.extra || 0) + +t[1]);
    else if ((t = rest.match(/^\s*(right|left)\b/i))) out.side = t[1][0].toUpperCase();
    else if ((t = rest.match(/^\s*([rl])hh(?![a-z])/i))) { out.side = t[1].toUpperCase(); out.hard = true; }
    else if ((t = rest.match(/^\s*([rl])h(?![a-z])/i)) || (t = rest.match(/^\s*([rl])(?![a-z])/i))) out.side = t[1].toUpperCase();
    else if ((t = rest.match(/^\s*h(?=[^a-z]|$|[rl](?![a-z])|[rl]h(?![a-z]))/i))) out.hard = true;
    else break;
    rest = rest.slice(t[0].length);
  }
  out.rest = rest.trim();
  return out;
}

// What a set's box keeps as the owner types: "w" (weight), "reps" (rep notation) or a whole number (RIR).
// Full-width digits and signs from a Japanese or Chinese keyboard become ASCII first (NFKC), and a
// comma-decimal keyboard's "72,5" reads as 72.5 (weight keeps the first point only).
export function cleanSetInput(field, value) {
  const s = String(value ?? "").normalize("NFKC");
  if (field === "w") return s.replace(/,/g, ".").replace(/[^0-9.]/g, "").replace(/^([^.]*\.)(.*)$/, (_, a, b) => a + b.replace(/\./g, ""));
  if (field === "reps") return s.replace(/,/g, ".").replace(/[^0-9.+:dDhHlLrR ]/g, "");
  return s.replace(/[^0-9]/g, "");
}

// Leftover text that may be a note: it starts with a letter and is not "x10" (sets x reps).
const wordy = (rest) => /^\p{L}/u.test(rest) && !/^[x×]\s*\d/i.test(rest);

export function parseReps(text, { lenient = false } = {}) {
  let s = String(text ?? "").normalize("NFKC").replace(/,/g, ".").trim();
  if (!s) return null;
  const notes = [];
  let hard = false;
  s = s.replace(/\(([^)]*)\)/g, (_, inner) => { const t = inner.trim(); if (/^h$/i.test(t)) hard = true; else if (t) notes.push(t); return " "; }).trim();
  const dm = s.match(/^(?:drop|d)\s*(?=[\d.])/i);
  if (dm) s = s.slice(dm[0].length);
  const parts = s.split(/\s*:\s*/);
  let out;
  if (parts.length === 2) {
    const a = oneSide(parts[0]), b = oneSide(parts[1]);
    if (!a || !b) return null;
    if (a.rest && !wordy(a.rest)) return null;
    if (b.rest && !wordy(b.rest)) return null;
    if (a.rest) notes.push(a.rest);
    if (b.rest) notes.push(b.rest);
    // A side without a letter is the other one: "10L: 8H" is 8 on the right.
    const sa = a.side || (b.side === "L" ? "R" : "L"), sb = b.side || (sa === "L" ? "R" : "L");
    if (sa === sb) return null;
    const L = sa === "L" ? a : b, R = sa === "L" ? b : a;
    out = { reps: Math.min(L.reps, R.reps), repsL: L.reps, repsR: R.reps };
    const extra = (a.extra || 0) + (b.extra || 0);
    if (extra) out.extra = n2(extra);
    if (a.hard || b.hard) hard = true;
  } else if (parts.length === 1) {
    const a = oneSide(s);
    if (!a) return null;
    if (a.rest && !wordy(a.rest)) return null;
    if (a.rest) notes.push(a.rest);
    out = { reps: a.reps };
    if (a.extra) out.extra = a.extra;
    if (a.side) out.side = a.side;
    if (a.hard) hard = true;
  } else return null;
  if (!(out.reps > 0) || out.reps >= 1000) return null;
  if (notes.length && !lenient) return null;
  if (hard) out.hard = true;
  if (dm) out.drop = true;
  if (notes.length) out.note = notes.join("; ").slice(0, 200);
  return out;
}

// A set's reps written back in the notation (parseReps reads it again).
export function formatReps(x) {
  const h = x.hard ? "H" : "";
  const plus = x.extra ? `+${n2(x.extra)}` : "";
  const body = x.repsL != null && x.repsR != null
    ? `${n2(x.repsR)}${h}R:${n2(x.repsL)}${h}L${plus}`
    : `${n2(x.reps)}${plus}${h}${x.side || ""}`;
  return (x.drop ? "d" : "") + body;
}

// The same, as a screen reader should say it.
export function spokenReps(x) {
  const r = (v) => `${n2(v)} ${n2(v) === 1 ? "rep" : "reps"}`;
  const parts = [x.repsL != null && x.repsR != null ? `${r(x.repsR)} right, ${r(x.repsL)} left` : r(x.reps)];
  if (x.extra) parts.push(`plus ${n2(x.extra)} extra`);
  if (x.side) parts.push(x.side === "R" ? "right side" : "left side");
  if (x.hard) parts.push("hard");
  if (x.drop) parts.push("drop set");
  return parts.join(", ");
}

// A weight as logged, to 0.1 of the unit (stored in lb; 45 stays 45).
export function fmtLoad(lb, unit = "lb") {
  const v = unit === "kg" ? (lb || 0) / LB_PER_KG : lb || 0;
  return String(+v.toFixed(1));
}

// One logged set for a list: "45×7.4H", "BW×10", "BW+10×8", "d35×6".
export function fmtSet(x, unit = "lb", ex = null) {
  const reps = formatReps({ ...x, drop: false });
  const d = x.drop ? "d" : "";
  if (x.bw) return `${d}BW${x.w ? "+" + fmtLoad(x.w, unit) : ""}×${reps}`;
  if (!x.w && ex && !ex.inc) return d + reps;
  return `${d}${fmtLoad(x.w, unit)}×${reps}`;
}

// ---------- workout history import ----------
// The owner's older training log, turned into a genki file on the owner's own
// computer by scripts/workout-history.mjs (it never enters this repo) and
// picked in the app like the Liftlog file:
// { genki: "workout-history", v: 1, unit: "lb"|"kg",
//   exercises: [{ id: "x-<slug>", name }],
//   sessions: [{ id: "h-...", date: "YYYY-MM-DD", day, note?, sets: [set] }] }
// Every field is rebuilt and checked: the view prints names into the page.
export const HISTORY_KIND = "workout-history";
const okNum = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function cleanSet(x, known) {
  if (!x || typeof x !== "object" || typeof x.exId !== "string" || !known.has(x.exId)) return null;
  if (!okNum(x.reps, 0.01, 999.99)) return null;
  const out = { exId: x.exId, w: okNum(x.w, 0, 2000) ? +x.w.toFixed(3) : 0, reps: n2(x.reps), rir: Number.isInteger(x.rir) && x.rir >= 0 && x.rir <= 10 ? x.rir : null };
  if (okNum(x.extra, 0.01, 100)) out.extra = n2(x.extra);
  if (x.hard === true) out.hard = true;
  if (x.drop === true) out.drop = true;
  if (x.side === "L" || x.side === "R") out.side = x.side;
  if (okNum(x.repsL, 0, 999) && okNum(x.repsR, 0, 999)) { out.repsL = n2(x.repsL); out.repsR = n2(x.repsR); }
  if (x.bw === true) out.bw = true;
  const note = str(x.note, 200);
  if (note) out.note = note;
  return out;
}

// The import message's line for owner exercises that a file renames (names: id -> the name
// genki has now), or "" when none is renamed.
export function renamedText(exercises, names) {
  const r = exercises.filter((e) => names[e.id] != null && names[e.id] !== e.name);
  if (!r.length) return "";
  const shown = r.slice(0, 3).map((e) => `${names[e.id]} is now ${e.name}`).join("; ");
  return `Renamed ${r.length === 1 ? "1 exercise" : `${r.length} exercises`}: ${shown}${r.length > 3 ? `; and ${r.length - 3} more` : ""}.`;
}

function storedPounds(weight, unit) {
  const pounds = toLb(weight, unit);
  return Number.isFinite(pounds) && pounds > 0 ? +pounds.toFixed(2) : 0;
}

// Early v1 converters labelled files "lb" for display while writing kg.
// Other v1 converters wrote lb. Do not guess based on the size of a weight.
export function historyInPounds(sessions, storedUnit) {
  if (!UNITS.includes(storedUnit)) throw new Error("Choose the weight unit used in the history file.");
  if (storedUnit === "lb") return sessions;
  return sessions.map(s => ({ ...s, sets: s.sets.map(x => ({ ...x, w: storedPounds(x.w, "kg") })) }));
}

// File text -> { unit, storedUnit, exercises, sessions } or null when it is not a history file.
// A session's date becomes local noon that day, so it lands on the right day anywhere.
export function fromHistoryFile(raw) {
  let d = raw;
  if (typeof raw === "string") { try { d = JSON.parse(raw); } catch { return null; } }
  if (!d || typeof d !== "object" || d.genki !== HISTORY_KIND || d.v !== 1 || !Array.isArray(d.sessions) || !Array.isArray(d.exercises)) return null;
  const exercises = [];
  const known = new Set(Object.keys(BY_ID));
  for (const e of d.exercises) {
    if (!e || typeof e.id !== "string" || !/^x-[a-z0-9-]{1,60}$/.test(e.id) || known.has(e.id)) continue;
    const name = str(e.name, 80);
    if (!name) continue;
    exercises.push({ id: e.id, name });
    known.add(e.id);
  }
  const sessions = [], ids = new Set();
  for (const s of d.sessions) {
    if (!s || typeof s !== "object" || typeof s.id !== "string" || !/^h-[A-Za-z0-9-]{1,60}$/.test(s.id) || ids.has(s.id)) continue;
    const m = typeof s.date === "string" && s.date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m || +m[1] < 1900) continue;
    const day = new Date(+m[1], +m[2] - 1, +m[3], 12);
    if (day.getMonth() !== +m[2] - 1) continue;
    const sets = (Array.isArray(s.sets) ? s.sets : []).map((x) => cleanSet(x, known)).filter(Boolean);
    // A drop set continues the set before it of the same exercise.
    sets.forEach((x, i) => { if (x.drop && sets[i - 1]?.exId !== x.exId) delete x.drop; });
    if (!sets.length) continue;
    const note = str(s.note, 2000);
    ids.add(s.id);
    sessions.push({ id: s.id, date: day.toISOString(), day: str(s.day, 80) || "Session", sets, ...(note ? { note } : {}), source: "history" });
  }
  if ("storedUnit" in d && !UNITS.includes(d.storedUnit)) return null;
  return { unit: UNITS.includes(d.unit) ? d.unit : "kg", storedUnit: d.storedUnit ?? null, exercises, sessions };
}

// ---------- owner exercise ids ----------
// An owner exercise's id is "x-" plus a slug of its name. A name with letters the
// slug drops (Korean, Japanese, Cyrillic...) keeps the slug of its Latin part plus
// a hash of the whole name, so "벤치" and "스쿼트" never share x-exercise. The
// history converter (scripts/workout-history.mjs) and the app's "Add '<name>'"
// make ids the same way, so the same name gets the same id on both paths.
export const slugText = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "exercise";
// FNV-1a of the name, base 36: the same name always gets the same id.
const nameHash = (s) => { let h = 0x811c9dc5; for (const c of String(s).normalize("NFC")) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36).padStart(7, "0"); };
export const exerciseSlug = (name) => {
  const base = slugText(name);
  const lost = /[\p{L}\p{N}]/u.test(String(name).normalize("NFKD").replace(/[\p{M}a-z0-9]/giu, ""));
  return lost ? `${base === "exercise" ? "ex" : base.slice(0, 50).replace(/-$/, "")}-${nameHash(name)}` : base;
};

// A typed exercise name, tidied: spaces collapsed, at most 80 characters.
export const cleanExerciseName = (name) => String(name ?? "").normalize("NFC").replace(/\s+/g, " ").trim().slice(0, 80);

// The id for a new owner exercise called `name`, given the owner exercises genki
// has ({ id: name }). A slug already taken by another name gets a counter (-2,
// -3, ...), never a shared id; the same name gets its existing id back.
export function ownerExerciseId(name, names = {}) {
  name = cleanExerciseName(name);
  const base = `x-${exerciseSlug(name)}`;
  let id = base;
  for (let n = 2; names[id] != null && names[id] !== name; n++) id = `${base.slice(0, 62 - String(n).length - 1)}-${n}`;
  return id;
}

// An exercise already known under this name (library or owner, ignoring case and
// spacing), or null: "bench press" picks the library's Bench press.
export function findExercise(name, names = {}) {
  const key = cleanExerciseName(name).toLowerCase();
  if (!key) return null;
  const lib = EX.find((e) => e.name.toLowerCase() === key);
  if (lib) return lib.id;
  return Object.keys(names).find((id) => String(names[id]).toLowerCase() === key) ?? null;
}

// ---------- the day log (free-form workouts) ----------
// A free-form day is a normal `workouts` session record, one per local day, with
// the fixed id "d-YYYY-MM-DD", a local-noon date and source "log". Progress, PRs,
// estimated 1RM, the CSV and sync read it like any other session.
export const LOG_SOURCE = "log";
const pad2 = (n) => String(n).padStart(2, "0");
export const localDayKey = (d = Date.now()) => { const x = new Date(d); return `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())}`; };
export const logId = (key) => `d-${key}`;
export const dayNoon = (key) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d, 12).toISOString(); };
export function shiftDayKey(key, n) { const [y, m, d] = key.split("-").map(Number); return localDayKey(new Date(y, m - 1, d + n, 12)); }

// The local day a session belongs to: a day log's own key, else its date's day.
export const sessionDay = (s) => (typeof s.id === "string" && /^d-\d{4}-\d{2}-\d{2}$/.test(s.id) ? s.id.slice(2) : localDayKey(s.date));

// The day log record for `key` with these sets (an existing record keeps its name).
// Its date is local noon that day, or now when that is earlier (logging today
// before noon), so "last 7 days" windows that end now count today's sets.
export function logRecord(key, sets, existing = null, now = Date.now()) {
  const noon = dayNoon(key);
  return { id: logId(key), date: new Date(Math.min(new Date(noon).getTime(), now)).toISOString(), day: existing?.day || "Workout", sets, source: LOG_SOURCE };
}

// Exercise ids in the order they were first logged.
export const exerciseOrder = (sets) => [...new Set(sets.map((x) => x.exId))];

// The day log's cards: exercises in the order first logged, then the ones on
// screen with no set yet (just added, or whose last set was deleted), in the
// order they appeared.
export const logCardOrder = (sets, pending = []) => [...new Set([...exerciseOrder(sets), ...pending])];

// Deleting set `i` of a day's sets: the exercise whose card would be left with
// no sets (so it stays on screen, empty), or null when it keeps others.
export function emptiedBy(sets, i) {
  const x = sets[i];
  if (!x) return null;
  return sets.some((y, j) => j !== i && y.exId === x.exId) ? null : x.exId;
}

// A day's sets without set `i`. When that leaves a drop set as the exercise's
// first set, it becomes a normal set (a drop set needs a set before it).
export function removeSetAt(sets, i) {
  const gone = sets[i];
  const out = sets.filter((_, j) => j !== i);
  const first = gone ? out.findIndex((y) => y.exId === gone.exId) : -1;
  if (first >= 0 && out[first].drop) { const { drop, ...rest } = out[first]; out[first] = rest; }
  return out;
}

// Undo a single set deletion without clobbering sets added or edited since.
// If the day's sets still match `afterSets`, the exact pre-delete snapshot is
// restored (reversing any drop-set promotion); otherwise the deleted set is
// merged back into `curSets` cleanly.
export function restoreRemovedSet(curSets, { prevSets, afterSets, removedSet, index }) {
  if (JSON.stringify(curSets) === JSON.stringify(afterSets)) return prevSets.map((s) => ({ ...s }));
  const out = curSets.map((s) => ({ ...s }));
  const set = { ...removedSet };
  let at = Math.max(0, Math.min(index, out.length));
  if (!set.drop && Array.isArray(prevSets) && Array.isArray(afterSets)) {
    const promotedAfterIdx = afterSets.findIndex((s) => s.exId === set.exId);
    if (promotedAfterIdx >= 0) {
      const origIdx = promotedAfterIdx >= index ? promotedAfterIdx + 1 : promotedAfterIdx;
      if (prevSets[origIdx]?.drop && !afterSets[promotedAfterIdx]?.drop) {
        const curFirstIdx = out.findIndex((s) => s.exId === set.exId);
        if (
          curFirstIdx >= 0 &&
          !out[curFirstIdx].drop &&
          JSON.stringify(out[curFirstIdx]) === JSON.stringify(afterSets[promotedAfterIdx])
        ) {
          at = Math.min(at, curFirstIdx);
          out[curFirstIdx] = { ...out[curFirstIdx], drop: true };
        }
      }
    }
  }
  if (set.drop) {
    const hasEarlier = out.slice(0, at).some((s) => s.exId === set.exId);
    if (!hasEarlier) {
      let last = -1;
      for (let j = out.length - 1; j >= 0; j--) if (out[j].exId === set.exId) { last = j; break; }
      if (last >= 0) at = last + 1;
      else delete set.drop;
    }
  }
  return [...out.slice(0, at), set, ...out.slice(at)];
}

// Undo removing an exercise's sets from a day without clobbering concurrent edits.
export function restoreRemovedExercise(curSets, { prevSets, afterSets, removedSets }) {
  if (JSON.stringify(curSets) === JSON.stringify(afterSets)) return prevSets.map((s) => ({ ...s }));
  return [...curSets.map((s) => ({ ...s })), ...removedSets.map((s) => ({ ...s }))];
}

// A day's sets with `added` placed as drop sets of set `i`: after it and any drop
// sets it already has, even when another exercise's sets sit in between.
export function insertDropSets(sets, i, added) {
  let at = i + 1;
  for (let j = i + 1; j < sets.length; j++) {
    if (sets[j].exId !== sets[i].exId) continue;
    if (!sets[j].drop) break;
    at = j + 1;
  }
  return [...sets.slice(0, at), ...added.map((x) => ({ ...x, drop: true })), ...sets.slice(at)];
}

// The weight a drop set's box starts with, as text in `unit`: about 20% under the
// set before (stored in lb), snapped to a sensible plate step (2.5 lb for light
// loads <= 25 lb, 5 lb otherwise). "" when there is nothing to take off.
export function dropWeight(lb, unit = "lb") {
  const v = unit === "kg" ? (lb || 0) / LB_PER_KG : lb || 0;
  if (!(v > 0)) return "";
  const step = unit === "kg" ? 2.5 : (v <= 25 ? 2.5 : 5);
  let w = Math.round((v * 0.8) / step) * step;
  if (w >= v) w -= step;
  return w > 0 ? String(+w.toFixed(1)) : "";
}

// Sessions grouped by local day, newest first: { key, sessions, sets (count), exIds }.
export function groupDays(sessions) {
  const by = new Map();
  for (const s of sessions) {
    const key = sessionDay(s);
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(s);
  }
  return [...by.entries()].sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0)).map(([key, list]) => {
    list.sort((a, b) => new Date(a.date) - new Date(b.date));
    const all = list.flatMap((s) => s.sets);
    return { key, sessions: list, sets: all.length, exIds: exerciseOrder(all) };
  }).filter((d) => d.sets > 0);
}

export const exerciseSets = (d, exId) => d.sessions.flatMap((s) => s.sets.filter((x) => x.exId === exId));

// Only exercise ids can be staged. The original session's sets stay on its date.
export function workoutChoices(source, present = []) {
  const counts = new Map();
  for (const session of source.sessions) {
    for (const { exId } of session.sets) counts.set(exId, (counts.get(exId) ?? 0) + 1);
  }
  const existing = new Set(present);
  return source.exIds.map((id) => ({ id, count: counts.get(id), present: existing.has(id) }));
}

// Match the ordinal of the next working set. A lighter drop at the end of a
// workout must not become the starting weight next time.
export function previousWork(earlier, exId, completed = 0) {
  for (const d of earlier) {
    if (!d.exIds.includes(exId)) continue;
    const work = exerciseSets(d, exId).filter((x) => !x.drop);
    if (work.length) return { key: d.key, reference: work[Math.min(completed, work.length - 1)] };
  }
  return null;
}

// History can fill the form. Effort, notes and drop flags belong to that day.
export function recallSet(x, unit = "lb") {
  return {
    w: x.w > 0 ? fmtLoad(x.w, unit) : "",
    reps: formatReps({ ...x, hard: false, drop: false }),
    bw: !!x.bw,
  };
}

// A day in one line, like the food history: "Bench press, Back squat, Barbell row · 9 sets"
// (the first three exercises, then "+2 more").
export function daySummary(d, names = {}) {
  const shown = d.exIds.slice(0, 3).map((id) => exLabel(id, names));
  const more = d.exIds.length > 3 ? ` +${d.exIds.length - 3} more` : "";
  return `${shown.join(", ")}${more} · ${d.sets} ${d.sets === 1 ? "set" : "sets"}`;
}

// How often each exercise was trained: { id: { n (sessions it is in), last (ms) } }.
export function exerciseUsage(sessions) {
  const use = {};
  for (const s of sessions) {
    const t = new Date(s.date).getTime();
    for (const id of new Set(s.sets.map((x) => x.exId))) {
      const u = (use[id] ||= { n: 0, last: 0 });
      u.n++;
      if (t > u.last) u.last = t;
    }
  }
  return use;
}

// The add-exercise picker: every library and owner exercise, the most used first
// (sessions it is in, across plan, day log and imported history), then the most
// recently used, then by name. With a query, only names where every typed word
// starts a word of the name ("dumb cur" finds Dumbbell curl). -> [{ id, name, n }]
export function pickerList(sessions, names = {}, query = "") {
  const use = exerciseUsage(sessions);
  const all = new Map(EX.map((e) => [e.id, e.name]));
  for (const [id, name] of Object.entries(names)) if (!all.has(id)) all.set(id, name);
  // Exercises in sessions whose name was lost still show, under their id.
  for (const id of Object.keys(use)) if (!all.has(id)) all.set(id, exLabel(id, names));
  const words = cleanExerciseName(query).toLowerCase().split(" ").filter(Boolean);
  const hits = (name) => {
    if (!words.length) return true;
    const nw = name.toLowerCase().split(/[\s\-/(),]+/).filter(Boolean);
    return words.every((w) => nw.some((x) => x.startsWith(w)));
  };
  return [...all.entries()].filter(([, name]) => hits(name)).map(([id, name]) => ({ id, name, n: use[id]?.n || 0, last: use[id]?.last || 0 }))
    .sort((a, b) => b.n - a.n || b.last - a.last || a.name.localeCompare(b.name))
    .map(({ id, name, n }) => ({ id, name, n }));
}

// What the day log's entry box takes: rep notation for one set ("10", "7.4H",
// "10R:7L"), or several sets at once as "3x10" (3 sets of 10), with an optional
// weight after @ ("3x10 @ 135", "8 @ 60kg", "5x5@100 lb"). A weight's own unit
// (kg, lb, lbs) wins over the shown unit.
// -> { count, set: parseReps result, w: number|null, unit: "kg"|"lb"|null } or null.
export function parseSetEntry(text) {
  const s = String(text ?? "").normalize("NFKC").trim();
  if (!s) return null;
  const at = s.split("@");
  if (at.length > 2) return null;
  let w = null, unit = null;
  if (at.length === 2) {
    const m = at[1].trim().replace(/,/g, ".").match(/^(\d+(?:\.\d+)?|\.\d+)\s*(kg|kgs|lb|lbs)?$/i);
    if (!m) return null;
    w = +m[1];
    if (!(w >= 0 && w <= 2000)) return null;
    if (m[2]) unit = m[2].toLowerCase().startsWith("kg") ? "kg" : "lb";
  }
  let reps = at[0].trim(), count = 1;
  const xm = reps.match(/^(\d{1,2})\s*[x×*]\s*(?=\S)/i);
  if (xm) { count = +xm[1]; reps = reps.slice(xm[0].length); }
  if (count < 1 || count > 20) return null;
  const set = parseReps(reps);
  if (!set) return null;
  return { count, set, w, unit };
}

// The sets an entry adds to `exId`: `count` copies, the weight from the entry (or
// the weight box, typed in `unit`), stored in lb to 2 decimals. hard means 0 in
// reserve; RIR is otherwise not asked for (null). A drop set needs a set before it.
export function entrySets(exId, entry, weightText = "", unit = "lb", hasBefore = false) {
  let w = entry.w;
  let wUnit = entry.unit || unit;
  if (w == null) { w = parseFloat(cleanSetInput("w", weightText)); wUnit = unit; }
  const lb = Number.isFinite(w) && w > 0 ? +toLb(w, wUnit).toFixed(2) : 0;
  const { reps, ...flags } = entry.set;
  const out = [];
  for (let i = 0; i < entry.count; i++) {
    const f = { ...flags };
    if (!hasBefore && i === 0) delete f.drop;
    out.push({ exId, w: lb, reps, rir: f.hard ? 0 : null, ...f });
  }
  return out;
}

// What a screen reader hears after sets are added to the day log.
export function logAddedMessage({ name, added, set, unit, total }) {
  const load = set.w > 0 ? `${fmtLoad(set.w, unit)} ${unit} × ${spokenReps(set)}` : spokenReps(set);
  return `${name}: ${added === 1 ? "1 set" : `${added} sets`} added, ${load}. ${total} ${total === 1 ? "set" : "sets"} on this day.`;
}
