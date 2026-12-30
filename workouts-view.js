// The Workouts tab. It opens on the day log (free-form, like the food log): a
// day at a time with ‹ › navigation, a card per exercise with its sets, "+ Add
// exercise" (most used first, or a new name), and earlier days in one line each.
// Behind quiet rows at the bottom: Progress & records (strength trend, PRs, sets
// per muscle, weekly volume, consistency, history), Units, export & import, and
// Plans & programs (ported from Liftlog: Train a plan day with the rest timer,
// and the plan builder with its volume check). Also the Today tab's workout
// card. The maths lives in workouts.js.
//
// State: sessions in the `workouts` store (a day log is one record per day, id
// "d-YYYY-MM-DD"), the owner's own exercises in `exercises`; the plan, the
// rotation position, the session in progress, the unit and the plan form in `meta`.
import * as db from "./db.js";
import * as L from "./workouts.js";
import { esc, periodHeading, openDatePicker, int, announce, openPanel, swapPanel, closePanel, panelEl, closeBtn, singleFlight, offerUndo } from "./ui.js";

let rerender = () => {};
export function setLiftRerender(fn) { rerender = fn; }

const META = { plan: "liftPlan", next: "liftNext", draft: "liftDraft", unit: "liftUnit", form: "liftForm", focus: "liftFocus", liftlog: "liftlogImport" };
const DEFAULT_FORM = { goal: "hypertrophy", days: 3, equip: "gym", level: "intermediate" };
const DAY = L.DAY;

let S = null;          // state as of the last render
let sub = "log";       // "log" | "progress" | "settings" | "train" | "plan"; resets on reload
let day = L.localDayKey(); // the day the log shows (YYYY-MM-DD, local); resets to today on reload
const pending = {};    // day -> exercise ids on screen with no set (just added, or last set deleted); not stored, dropped on leaving the day
const logInputs = new Map(); // unsaved fields for this day only, across card redraws
const adding = new Set(); // "day|exId" of cards whose Add is still writing: a second tap or Enter is dropped
let earlierShown = 10; // how many earlier days the log lists
let lastSaved = null;  // summary card after finishing a session
let note = null;       // { text, tone } for the Plan tab's status line, shown once
let openDrop = null;   // { day, i } of the set whose indented drop-set drawer is open

async function load(data = null) {
  const [plan, next, draft, form, focus, liftlog, sessions, exercises] = data
    ? [
      data.getMeta(META.plan, null), data.getMeta(META.next, 0), data.getMeta(META.draft, null),
      data.getMeta(META.form, null), data.getMeta(META.focus, null), data.getMeta(META.liftlog, null), data.workouts, data.exercises,
    ]
    : await Promise.all([
      db.getMeta(META.plan, null), db.getMeta(META.next, 0), db.getMeta(META.draft, null),
      db.getMeta(META.form, null), db.getMeta(META.focus, null), db.getMeta(META.liftlog, null), db.getAll("workouts"), db.getAll("exercises"),
    ]);
  const names = Object.fromEntries(exercises.map((e) => [e.id, e.name]));
  S = { plan, next, draft, savedDraft: JSON.stringify(draft), unit: "lb", form: { ...DEFAULT_FORM, ...(form || {}) }, focus, liftlog, sessions, names };
  return S;
}

// ---------- formats ----------
const u = () => S.unit;
const disp = (lb) => lb;
const fmtW = (lb, ex) => L.fmtWeight(lb, S.unit, ex);
const fmtBig = (lb) => { const v = disp(lb); return v >= 1e6 ? (v / 1e6).toFixed(1) + "M" : v >= 1e4 ? Math.round(v / 1e3) + "k" : int(v); };
const date = (d) => new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const dur = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const exName = (id) => L.exLabel(id, S.names);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

function toggles(act, value, opts, label, extra = "") {
  return `<div class="range" role="group" aria-label="${esc(label)}" style="grid-template-columns:repeat(${opts.length},1fr)">${opts.map(([v, l]) => `<button type="button" data-act="${act}" data-val="${esc(v)}" ${extra} aria-pressed="${String(v) === String(value)}">${esc(l)}</button>`).join("")}</div>`;
}

// ---------- the tab ----------

const SUBS = ["log", "progress", "settings", "train", "plan"];
const TITLES = { progress: "Progress & records", settings: "Export & import", train: "Plans & programs", plan: "Plans & programs" };

export async function workoutsView() {
  await load();
  if (!SUBS.includes(sub)) sub = "log";
  let html;
  if (sub === "log") html = viewLog();
  else {
    const body = { progress: viewProgress, settings: viewSettings, train: viewTrain, plan: viewPlan }[sub]();
    html = `<div class="lift">
      <button type="button" class="link-btn lift-back" data-act="lift-sub" data-val="log"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Workout log</button>
      <h2>${TITLES[sub]}</h2>
      ${sub === "train" || sub === "plan" ? toggles("lift-sub", sub, [["train", "Train"], ["plan", "Plan"]], "Plans and programs") : ""}
      ${liftlogOffer()}
      ${body}
    </div>`;
  }
  note = null;
  return html;
}

// Opens the tab on Plans & programs (the Data & backup sheet's link).
export function showPlans() { sub = S?.plan ? "train" : "plan"; }
// The Workouts tab button: back to the day log.
export function showLog(date = null) { sub = "log"; if (date) goDay(date); }

// ---------- the day log ----------

// Show another day. Empty cards (no sets) belong to the day they were on screen
// for, so leaving it drops them.
function goDay(key) {
  if (key !== day) { delete pending[day]; logInputs.clear(); openDrop = null; }
  day = key;
}

// A suspended app should open on the new day unless this is an older
// date or there is work on screen that still belongs to the prior date.
export function rollWorkoutDay(previous, today) {
  const logged = new Set(S && logRec()?.sets.map((s) => s.exId));
  const staged = pending[day]?.some((id) => !logged.has(id));
  const editing = staged || logInputs.size || openDrop || adding.size;
  if (day === previous && !editing) goDay(today);
  return sub === "log" && !editing;
}

function dayTitle(key) {
  const today = L.localDayKey();
  if (key === today) return "Today";
  if (key === L.shiftDayKey(today, -1)) return "Yesterday";
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "short", month: "short", day: "numeric", year: key.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
  });
}

const logRec = () => S.sessions.find((s) => s.id === L.logId(day)) || null;
const shownW = (lb) => L.fmtLoad(lb, S.unit);
// Load + reps without the drop suffix (rows render a Drop pill badge).
function setLoadText(x) {
  const reps = L.formatReps({ ...x, drop: false });
  if (x.bw) return `BW${x.w ? ` + ${shownW(x.w)} ${u()}` : ""} × ${reps}`;
  return x.w > 0 ? `${shownW(x.w)} ${u()} × ${reps}` : `${reps} reps`;
}
// One set for a label/summary: "135 lb × 8", "BW × 10", "12 reps" (no weight).
function setText(x) {
  return `${setLoadText(x)}${x.drop ? " (drop)" : ""}`;
}

export function workoutHeading() {
  return periodHeading("Workouts", "lift", day, L.localDayKey());
}

function viewLog() {
  const today = L.localDayKey();
  if (day > today) goDay(today);
  const rec = logRec();
  const sets = rec ? rec.sets : [];
  const others = S.sessions.filter((s) => s.id !== L.logId(day) && L.sessionDay(s) === day && s.sets.length);
  const order = L.logCardOrder(sets, pending[day]);
  const allSets = [...sets, ...others.flatMap((s) => s.sets)];
  const nEx = new Set(allSets.map((x) => x.exId)).size;
  const vol = allSets.reduce((a, x) => a + L.setLoad(x), 0);
  const summary = allSets.length ? `<div class="card lift-sum">
      <div><span class="stat-label">Sets</span><span class="sum-big">${allSets.length}</span></div>
      <div><span class="stat-label">Exercises</span><span class="sum-big">${nEx}</span></div>
      <div><span class="stat-label">Moved · ${u()}</span><span class="sum-big">${fmtBig(vol)}</span></div>
    </div>` : "";
  const earlier = L.groupDays(S.sessions).filter((d) => d.key < day);
  const past = earlier.length ? `<button type="button" class="link-btn lift-past" data-act="lift-past">Use a past workout</button>` : "";
  return `<div class="lift lift-log" data-log-day="${esc(day)}">
    ${workoutHeading()}
    ${liftlogOffer()}
    ${S.draft ? `<div class="card lift-draft"><div class="sum-row"><span><strong>${esc(S.draft.day)}</strong> <span class="hint">plan session in progress</span></span><button type="button" class="link-btn" data-act="lift-sub" data-val="train">Continue</button></div></div>` : ""}
    ${summary}
    ${order.map((id) => logCard(id, sets, earlier)).join("")}
    ${others.map(otherCard).join("")}
    ${!allSets.length && !order.length ? `<section class="card lift-empty">
      <svg viewBox="0 0 108 54" aria-hidden="true">
        <path d="M5 27h98" stroke-width="5"/>
        <g fill="var(--surface)" stroke-width="2.5">
          <rect x="12" y="12" width="11" height="30" rx="4"/><rect x="85" y="12" width="11" height="30" rx="4"/>
          <rect x="23" y="6" width="14" height="42" rx="5" fill="var(--accent-soft)"/><rect x="71" y="6" width="14" height="42" rx="5" fill="var(--accent-soft)"/>
        </g>
      </svg>
      <h3>${day === today ? "Start today’s workout" : "No sets logged"}</h3>
      <p class="small muted">Choose an exercise, then enter your reps and weight. For three sets of ten, type <strong>3x10</strong>.</p>
      <button type="button" class="btn" data-act="lift-pick">+ Add exercise</button>
      ${past}
    </section>` : `<button type="button" class="add-btn lift-add-ex" data-act="lift-pick">+ Add exercise</button>${past}`}
    ${earlier.length ? `<h3>Earlier</h3>
    <ul class="entries lift-days">${earlier.slice(0, earlierShown).map((d) => `<li><button type="button" class="entry" data-act="lift-day" data-day="${esc(d.key)}">
      <span class="entry-name"><strong>${esc(dayTitle(d.key))}</strong><span class="hint">${esc(L.daySummary(d, S.names))}</span></span>
    </button></li>`).join("")}</ul>
    ${earlier.length > earlierShown ? `<button type="button" class="link-btn" data-act="lift-more-days">Show more days</button>` : ""}` : ""}
    <ul class="entries lift-more">
      ${moreRow("progress", "Progress & records", "Strength trend, PRs, weekly volume, history")}
      ${moreRow("settings", "Export & import", `Weights in ${u()} · CSV, Liftlog, workout history`)}
      ${moreRow("plans", "Plans & programs", S.plan ? `Your plan: ${S.plan.split}` : "Plan generator, Train, volume check")}
    </ul>
  </div>`;
}

function moreRow(val, label, hint) {
  return `<li><button type="button" class="entry" data-act="lift-sub" data-val="${val}">
    <span class="entry-name"><span>${esc(label)}</span><span class="hint">${esc(hint)}</span></span>
    <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
  </button></li>`;
}

// One exercise of the day log: its sets (tap one to change or delete it),
// indented drop sets + dropdown drawer beneath each set group, the entry row
// (weight, reps or "3x10 @ 135") and "Add set" (same as the last working set).
function logCard(exId, daySets, earlier) {
  const name = exName(exId);
  const mine = daySets.map((x, i) => ({ x, i })).filter((r) => r.x.exId === exId);
  const work = mine.filter((r) => !r.x.drop);
  const previous = L.previousWork(earlier, exId, work.length);
  const lastWork = work.at(-1)?.x;
  const lastSet = lastWork || previous?.reference;
  const values = logInputs.get(exId);
  const wVal = values?.w ?? (lastSet?.w > 0 ? shownW(lastSet.w) : "");
  const bw = values?.bw ?? lastSet?.bw;
  const recent = previous ? `<button type="button" class="lift-recent" data-act="lift-history-sets" data-ex="${esc(exId)}" aria-label="${esc(name)} set history. ${esc(dayTitle(previous.key))}, ${esc(setText(previous.reference))}">
    <span>${esc(dayTitle(previous.key))}</span>
    <strong>${esc(setText(previous.reference))}</strong>
    <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
  </button>` : "";
  const fid = `lift-f-${esc(exId)}`;
  let workNum = 0;
  const rows = mine.map((r, k) => {
    const isDrop = !!r.x.drop;
    if (!isDrop) workNum++;
    const canDrop = !mine[k + 1]?.x.drop;
    const isOpen = canDrop && openDrop?.day === day && openDrop.i === r.i;
    const lead = isDrop
      ? `<span class="lift-drop-elbow" aria-hidden="true">↳</span>`
      : `<span class="n">${workNum}</span>`;
    const tag = isDrop ? `<span class="lift-tag drop">Drop</span>` : "";
    const dropBtn = canDrop
      ? `<button type="button" class="lift-drop-trig${isOpen ? " open" : ""}" data-act="lift-drop-toggle" data-i="${r.i}" aria-expanded="${isOpen}" aria-label="${isOpen ? "Close drop set drawer" : `Add drop set after set ${workNum}`}"><span>Drop</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>`
      : "";
    const drawer = isOpen ? `<li class="lift-drop-drawer">
      <form class="lift-drop-form" data-lift-form="${esc(exId)}" data-lift-drop="${r.i}" novalidate>
        <span class="lift-drop-elbow" aria-hidden="true">↳</span>
        <label class="lift-in"><span>Drop ${u()}</span><input name="w" inputmode="decimal" autocomplete="off" value="${esc(L.dropWeight(r.x.w, S.unit))}" placeholder="—" aria-label="${esc(name)} drop set weight (${u()})"></label>
        <label class="lift-in reps"><span>Reps</span><input name="reps" inputmode="text" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" placeholder="6" aria-label="${esc(name)} drop set reps"></label>
        <button type="submit" class="btn lift-add">Add</button>
      </form>
    </li>` : "";
    return `<li class="lift-set-item${isDrop ? " is-drop" : ""}">
      <div class="lift-set-row">
        <button type="button" class="lift-log-set" data-act="lift-set-edit" data-i="${r.i}" aria-label="${isDrop ? "Drop set" : `Set ${workNum}`}: ${esc(setText(r.x))}. Change or delete">
          ${lead}<span class="lift-set-main">${esc(setLoadText(r.x))}</span>${tag}
        </button>
        ${dropBtn}
      </div>
    </li>${drawer}`;
  }).join("");
  return `<section class="card lift-ex lift-log-ex" data-ex="${esc(exId)}">
    <h3 class="lift-ex-name" tabindex="-1">${esc(name)}</h3>
    ${recent}
    ${mine.length ? `<ol class="lift-log-sets">${rows}</ol>` : ""}
    <form class="lift-entry" data-lift-form="${esc(exId)}" novalidate>
      <label class="lift-in"><span>${u()}</span><input name="w" inputmode="decimal" autocomplete="off" value="${esc(wVal)}" placeholder="—" aria-label="${esc(name)} weight (${u()})"></label>
      <label class="lift-in reps"><span>Reps</span><input name="reps" inputmode="text" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" value="${esc(values?.reps ?? "")}" placeholder="${lastSet ? esc(L.recallSet(lastSet).reps) : "10"} or 3x10" aria-label="${esc(name)} reps" aria-describedby="${fid}"></label>
      <button type="submit" class="btn lift-add" aria-label="Add set for ${esc(name)}">Add</button>
      ${values?.showBW || lastSet?.bw ? `<label class="check lift-bw"><input type="checkbox" name="bw"${bw ? " checked" : ""}> Bodyweight + added ${u()}</label>` : ""}
    </form>
    <p class="hint lift-notation" id="${fid}">Try 8, 7.4H or 3x10 @ 135.</p>
    <div class="lift-row">
      ${lastWork ? `<button type="button" class="link-btn" data-act="lift-same" data-ex="${esc(exId)}">+ Add set (${esc(setText(lastWork))})</button>` : "<span></span>"}
      <button type="button" class="link-btn muted" data-act="lift-remove-ex" data-ex="${esc(exId)}">Remove</button>
    </div>
  </section>`;
}

// A plan, Liftlog or history session on the shown day: read-only here (delete it
// under Progress & records > History).
function otherCard(s) {
  const label = s.source === "history" ? "imported history" : s.source === "liftlog" ? "from Liftlog" : "plan session";
  return `<div class="card lift-other">
    <p><strong>${esc(s.day)}</strong> <span class="hint">${label}</span></p>
    <ul class="lift-list">${L.exerciseOrder(s.sets).map((id) => `<li><strong>${esc(exName(id))}</strong>: ${s.sets.filter((x) => x.exId === id).map((x) => esc(L.fmtSet(x, u(), L.BY_ID[id]))).join(", ")}</li>`).join("")}</ul>
  </div>`;
}

// Liftlog on the website kept its data in this browser (same origin on GitHub
// Pages). Offer it once while there is something new to bring over.
function liftlogData() {
  try { return L.fromLiftlog(localStorage.getItem(L.LIFTLOG_KEY)); } catch { return null; }
}
function liftlogOffer() {
  if (S.liftlog) return ""; // dismissed, or already brought over
  const d = liftlogData();
  if (!d) return "";
  const fresh = L.newSessions(S.sessions, d.sessions);
  if (!fresh.length && (S.plan || !d.plan)) return "";
  return `<div class="card lift-offer">
    <p><strong>Bring over your Liftlog history?</strong></p>
    <p class="muted small">This browser has Liftlog data from the website: ${plural(fresh.length, "session")}${d.plan && !S.plan ? " and your plan" : ""}. Liftlog itself stays as it is.</p>
    <div class="foot-actions tight">
      <button type="button" class="btn" data-act="lift-liftlog">Bring it over</button>
      <button type="button" class="btn ghost" data-act="lift-liftlog-no">Not now</button>
    </div>
  </div>`;
}

// Adds sessions genki does not have yet; takes the plan, unit and rotation only
// when genki has no plan of its own. Returns a message.
async function importLiftlog(d) {
  const local = await db.readBatch(["workouts", "meta"]);
  const fresh = L.newSessions(local.workouts, d.sessions);
  const tookPlan = !local.meta.find(r => r.key === META.plan)?.value && d.plan;
  const meta = [{ key: META.liftlog, value: new Date().toISOString() }];
  if (tookPlan) {
    meta.push({ key: META.plan, value: d.plan }, { key: META.next, value: d.next }, { key: META.unit, value: d.unit });
    if (d.form) meta.push({ key: META.form, value: { ...DEFAULT_FORM, ...d.form } });
  }
  await db.putBatch({ workouts: fresh, meta }, local);
  return `Brought over ${plural(fresh.length, "session")}${tookPlan ? " and your plan" : ""}.`;
}

// A workout history file: adds the sessions genki does not have yet (by id, so
// importing the same file twice adds nothing) and the exercises they use.
async function importHistory(d, storedUnit, local) {
  const fresh = L.historyInPounds(L.newSessions(local.workouts, d.sessions), storedUnit);
  const names = Object.fromEntries(local.exercises.map(e => [e.id, e.name]));
  const used = new Set(fresh.flatMap((s) => s.sets.map((x) => x.exId)));
  const exercises = d.exercises.filter((e) => used.has(e.id) && names[e.id] !== e.name);
  // An owner exercise already here under another name takes the file's name (so
  // a re-run after merging names takes effect); the message says so.
  const renamed = L.renamedText(exercises, names);
  await db.putBatch({ exercises, workouts: fresh }, local);
  const sets = fresh.reduce((a, s) => a + s.sets.length, 0);
  const had = d.sessions.length - fresh.length;
  let text = `Added ${plural(fresh.length, "session")} (${plural(sets, "set")})${had ? `; ${plural(had, "session")} ${had === 1 ? "was" : "were"} already here` : ""}.`;
  if (renamed) text += ` ${renamed}`;
  return text;
}

// The file's old display preference says nothing about the stored numbers.
// Only a new, weighted set needs a choice. Closing the sheet leaves data alone.
async function reviewHistory(d) {
  const local = await db.readBatch(["workouts", "exercises"]);
  const sample = !d.storedUnit && L.newSessions(local.workouts, d.sessions)
    .flatMap(s => s.sets).find(set => set.w > 0);
  const save = async unit => {
    note = { text: await importHistory(d, unit, local), tone: "good" };
    rerender();
  };
  if (!sample) return save(d.storedUnit || "lb");
  const pounds = L.fmtLoad(L.toLb(sample.w, "kg"), "lb");
  openPanel(`<div class="sheet-head"><h2 id="panel-title">Check weight units</h2>${closeBtn}</div>
    <p>This older file lists ${sample.w} for the first weight without saying which unit it uses. Which looks right?</p>
    <div class="foot-actions">
      <button type="button" class="btn ghost" data-act="lb">${sample.w} lb</button>
      <button type="button" class="btn ghost" data-act="kg">${sample.w} kg (${pounds} lb)</button>
    </div>
    <p class="hint">This choice applies to all new sets. Close to cancel without importing.</p>`, {
    click: async unit => {
      if (!L.UNITS.includes(unit)) return;
      closePanel();
      await save(unit);
    },
  });
}

// Reps text that is typed but does not read as rep notation.
const repsBad = (v) => v !== "" && v != null && !L.parseReps(v);

// ---------- Train ----------

function viewTrain() {
  if (!S.plan) return `<div class="card empty"><p><strong>No plan yet.</strong></p><p class="muted small">Pick a goal and how many days a week; the split, exercises, sets and rest times follow.</p><button type="button" class="btn" data-act="lift-sub" data-val="plan">Build a plan</button></div>`;
  const saved = lastSaved ? savedCard(lastSaved) : "";
  if (!S.draft) {
    return saved + `<h3>Start a session</h3>
      <p class="hint">Next in your rotation is marked. Pick any day if you are switching things around.</p>
      <ul class="entries">${S.plan.schedule.map((d, i) => `<li><button type="button" class="entry${i === S.next ? " lift-next" : ""}" data-act="lift-start" data-day="${i}">
        <span class="entry-name"><strong>${esc(d.name)}</strong><span class="hint">${plural(d.slots.length, "exercise")} · about ${Math.round(L.estMinutes(d))} min</span></span>
        ${i === S.next ? `<span class="lift-pill">Next up</span>` : `<span class="muted small">Start</span>`}
      </button></li>`).join("")}</ul>`;
  }
  const d = S.draft;
  if (!d) return; // already finished (double tap)
  const done = d.entries.reduce((a, e) => a + e.sets.filter((x) => x.done).length, 0);
  const total = d.entries.reduce((a, e) => a + e.sets.length, 0);
  return `<div class="card lift-head">
      <div class="sum-row"><strong class="lift-day">${esc(d.day)}</strong><span class="hint">Started ${esc(new Date(d.started).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }))} · ${done}/${total} sets</span></div>
      <div class="bar" aria-hidden="true"><span style="width:${total ? (done / total) * 100 : 0}%"></span></div>
    </div>
    ${d.entries.map(entryCard).join("")}
    <div class="lift-actions">
      <button type="button" class="btn" data-act="lift-finish">Finish and save</button>
      <button type="button" class="btn ghost" data-act="lift-discard">Discard</button>
    </div>`;
}

function entryCard(e, ei) {
  const ex = L.BY_ID[e.exId] || { name: e.exId, p: "", inc: 0 };
  const slot = e.slot;
  const h = L.history(S.sessions, e.exId);
  const last = h[h.length - 1];
  const sug = L.suggest(e.exId, slot, S.sessions);
  const alts = ex.p ? L.candidates(ex.p, S.plan.equip) : [];
  return `<div class="card lift-ex" data-entry="${ei}">
    <div class="lift-ex-head">
      <div><strong class="lift-ex-name">${esc(ex.name)}</strong><span class="hint">${esc(slot.sets)} × ${esc(slot.lo)}–${esc(slot.hi)} reps · ${esc(slot.rir)} in reserve · rest ${dur(slot.rest)}</span></div>
      ${alts.length > 1 ? `<label class="lift-swap"><span class="visually-hidden">Swap exercise</span><select data-swap="${ei}">${alts.map((a) => `<option value="${a.id}" ${a.id === e.exId ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label>` : ""}
    </div>
    <div class="lift-tip">
      ${last ? `<span><strong>Last (${esc(date(last.date))}):</strong> ${last.sets.map((x) => esc(L.fmtSet(x, u(), ex))).join(", ")}</span>` : ""}
      <span><strong>Try:</strong> ${sug.w != null && ex.inc ? `${fmtW(sug.w, ex)} ${u()} × ${esc(sug.reps)}` : `${esc(sug.reps)} reps`}. ${esc(sug.why)}</span>
    </div>
    <div class="lift-sets">
      <div class="lift-set head" aria-hidden="true"><span>Set</span><span>${ex.inc ? u() : `+${u()}`}</span><span>Reps</span><span>RIR</span><span></span></div>
      ${(() => { let wn = 0; return e.sets.map((x, si) => { const drop = !!x.drop; if (!drop) wn++; return `<div class="lift-set${x.done ? " done" : ""}${drop ? " is-drop" : ""}" data-set="${si}">
        ${drop ? `<span class="lift-drop-elbow" aria-hidden="true">↳</span>` : `<span class="n">${wn}</span>`}
        <input inputmode="decimal" aria-label="${drop ? "Drop set" : `Set ${wn}`} weight (${u()})" data-f="w" value="${esc(x.w)}" placeholder="${sug.w != null ? (drop ? L.dropWeight(sug.w, S.unit) : fmtW(sug.w, ex)) : "0"}">
        <input inputmode="text" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="${drop ? "Drop set" : `Set ${wn}`} reps" aria-describedby="lift-notation-${ei}" data-f="reps" value="${esc(x.reps)}" placeholder="${esc(sug.reps)}"${repsBad(x.reps) ? ' aria-invalid="true"' : ""}>
        <input inputmode="numeric" aria-label="${drop ? "Drop set" : `Set ${wn}`} reps in reserve" data-f="rir" value="${esc(x.rir)}" placeholder="${slot.rir}">
        <button type="button" class="lift-check" data-act="lift-done" aria-label="${drop ? "Drop set" : `Set ${wn}`} done" aria-pressed="${!!x.done}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>
      </div>`; }).join(""); })()}
    </div>
    <p class="hint lift-notation" id="lift-notation-${ei}">Reps: 7.4 is 7 and 0.4 of the next · H hard (7.4H) · +1 extra · R or L one side (10R:7L each side) · d before a drop set (d6).</p>
    <div class="lift-row">
      <span class="lift-row-left">
        <button type="button" class="link-btn" data-act="lift-add-set">+ Add set</button>
        <button type="button" class="link-btn" data-act="lift-add-drop">+ Drop set</button>
      </span>
      ${e.sets.length > 1 ? `<button type="button" class="link-btn muted" data-act="lift-remove-set">Remove last set</button>` : ""}
    </div>
  </div>`;
}

function savedCard({ session, prs }) {
  return `<div class="card lift-saved">
    <p><strong>Saved.</strong> ${esc(session.day)}, ${esc(date(session.date))}.</p>
    <div class="lift-kpis">
      <div><b>${session.sets.length}</b><span>sets</span></div>
      <div><b>${fmtBig(L.sessionVolume(session))}</b><span>${u()} moved</span></div>
      <div><b>${session.minutes}</b><span>minutes</span></div>
      <div><b>${prs.length}</b><span>new PR${prs.length === 1 ? "" : "s"}</span></div>
    </div>
    ${prs.length ? `<ul class="lift-list">${prs.map((p) => `<li><strong>${esc(exName(p.exId))}</strong>: estimated 1RM ${fmtW(p.prev)} → <strong class="good-text">${fmtW(p.best)} ${u()}</strong></li>`).join("")}</ul>` : ""}
    <button type="button" class="link-btn" data-act="lift-sub" data-val="progress">See your progress</button>
  </div>`;
}

// ---------- Progress ----------

function viewProgress() {
  const ss = S.sessions;
  if (!ss.length) return `<div class="card empty"><p><strong>Nothing to chart yet.</strong></p><p class="muted small">Finish a session and your records, strength trend and weekly volume show up here.</p></div>`;
  const now = Date.now();
  const in28 = ss.filter((s) => now - new Date(s.date) < 28 * DAY);
  const vol = (from, to) => ss.filter((s) => { const t = new Date(s.date).getTime(); return t >= from && t < to; }).reduce((a, s) => a + L.sessionVolume(s), 0);
  const thisW = vol(now - 7 * DAY, now + 1), lastW = vol(now - 14 * DAY, now - 7 * DAY);
  const delta = lastW ? Math.round(((thisW - lastW) / lastW) * 100) : null;
  const prs = L.records(ss);
  const pr28 = prs.filter((p) => now - new Date(p.date) < 28 * DAY);
  // Weighted exercises: library ones that add load, and the owner's own ones logged with a weight.
  const weighted = new Set(ss.flatMap((s) => s.sets.filter((x) => x.w > 0 && !x.bw).map((x) => x.exId)));
  const count = {};
  for (const s of ss) for (const id of new Set(s.sets.map((x) => x.exId))) count[id] = (count[id] || 0) + 1;
  const exIds = Object.keys(count)
    .filter((id) => (L.BY_ID[id] ? L.BY_ID[id].inc : weighted.has(id)))
    .sort((a, b) => ((L.BY_ID[b]?.c || 0) - (L.BY_ID[a]?.c || 0)) || (count[b] - count[a]));
  const focus = exIds.includes(S.focus) ? S.focus : exIds[0];
  return `
    <div class="card lift-kpis">
      <div><b>${in28.length}</b><span>sessions, last 28 days</span></div>
      <div><b>${(in28.length / 4).toFixed(1)}</b><span>a week${S.plan ? ` (plan: ${esc(S.plan.days)})` : ""}</span></div>
      <div><b>${fmtBig(thisW)}</b><span>${u()} moved, last 7 days${delta != null ? ` <em class="${delta >= 0 ? "good-text" : "warn-text"}">${delta >= 0 ? "▲" : "▼"} ${Math.abs(delta)}%</em>` : ""}</span></div>
      <div><b>${pr28.length}</b><span>PRs, last 28 days</span></div>
    </div>

    <h3>Strength trend</h3>
    <div class="card">
      <p class="hint lift-note">Best estimated one-rep max per session, with a straight-line trend.</p>
      ${exIds.length ? `<label class="field"><span>Exercise</span><select data-focus>${exIds.map((id) => `<option value="${esc(id)}" ${id === focus ? "selected" : ""}>${esc(exName(id))}</option>`).join("")}</select></label>${trendChart(focus)}` : `<p class="muted small">Log a weighted exercise to see a trend.</p>`}
    </div>

    <h3>Recent PRs</h3>
    <div class="card">
      ${prs.length ? `<ul class="lift-list">${prs.slice(0, 8).map((p) => `<li><span class="hint">${esc(date(p.date))}</span> <strong>${esc(exName(p.exId))}</strong>: ${fmtW(p.prev)} → <strong>${fmtW(p.best)} ${u()}</strong> <span class="hint">(+${(((p.best - p.prev) / p.prev) * 100).toFixed(1)}%)</span></li>`).join("")}</ul>` : `<p class="muted small">PRs show up from your second session of an exercise.</p>`}
    </div>

    <h3>Sets per muscle, last 7 days</h3>
    <div class="card">
      <p class="hint lift-note">A set counts 1 for each muscle it mainly trains and ½ for each that assists.</p>
      ${muscleChart(L.loggedSets(ss, now - 7 * DAY, now + 1), S.plan ? L.plannedSets(S.plan) : null)}
    </div>

    <h3>Weekly volume</h3>
    <div class="card">
      <p class="hint lift-note">Load moved (weight × reps) per week, last 12 weeks.</p>
      ${tonnageChart(L.weeklyTonnage(ss, 12, now))}
    </div>

    <h3>Consistency</h3>
    <div class="card">
      <p class="hint lift-note">Each square is a day over the last 16 weeks. Darker means more sets.</p>
      ${heatmap(ss, now)}
    </div>

    <h3>History</h3>
    <ul class="entries">${[...ss].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 20).map((s) => `<li class="lift-hist">
      <span class="entry-name"><strong>${esc(s.day)}</strong><span class="hint">${esc(date(s.date))} · ${s.sets.length} sets · ${fmtBig(L.sessionVolume(s))} ${u()}</span></span>
      <button type="button" class="link-btn muted" data-act="lift-delete" data-id="${esc(s.id)}" aria-label="Delete ${esc(s.day)} on ${esc(date(s.date))}">Delete</button></li>`).join("")}</ul>

    <details class="card lift-method">
      <summary><strong>How the numbers work</strong></summary>
      <ul>
        <li><strong>Progression</strong> is double progression: stay at a weight until every set reaches the top of the rep range, then add the smallest jump. If most sets miss the bottom of the range, drop about 10%.</li>
        <li><strong>Estimated 1RM</strong> uses the Epley formula, weight × (1 + reps ÷ 30), counting reps in reserve as reps you could have done, capped at 15.</li>
        <li><strong>Trend</strong> is a least-squares line through the estimated 1RMs; R² says how steady the progress is.</li>
        <li><strong>Volume</strong>: research suggests muscle growth rises with weekly sets, with about 10-20 hard sets per muscle doing well (shaded). It is a guide, not a rule.</li>
      </ul>
    </details>`;
}

// ---------- charts (inline SVG, 340 wide like the weight chart) ----------
const CW = 340;

function muscleChart(vals, ticks) {
  const rowH = 22, L0 = 76, R = 30, max = Math.max(24, ...Object.values(vals), ...(ticks ? Object.values(ticks) : [0]));
  const H = L.MUSCLES.length * rowH + 20;
  const x = (v) => L0 + (v / max) * (CW - L0 - R);
  const f = (n) => n.toFixed(1);
  const rows = L.MUSCLES.map((m, i) => {
    const y = 4 + i * rowH, v = vals[m] || 0, t = ticks ? ticks[m] : null;
    return `<text class="tick lift-label" x="${L0 - 8}" y="${y + 13}" text-anchor="end">${m}</text>
      <rect class="${v >= 10 && v <= 20 ? "lift-in" : "lift-out"}" x="${L0}" y="${y + 3}" width="${f(Math.max(0, x(v) - L0))}" height="12" rx="3"/>
      ${t ? `<line class="lift-target" x1="${f(x(t))}" x2="${f(x(t))}" y1="${y}" y2="${y + 18}"/>` : ""}
      <text class="tick" x="${f(x(v) + 5)}" y="${y + 13}">${+v.toFixed(1)}</text>`;
  }).join("");
  const axis = [0, 5, 10, 15, 20].filter((v) => v <= max).map((v) => `<text class="tick" x="${f(x(v))}" y="${H - 3}" text-anchor="middle">${v}</text>`).join("");
  const label = `Sets per muscle: ${L.MUSCLES.map((m) => `${m} ${+(vals[m] || 0).toFixed(1)}`).join(", ")}.`;
  return `<figure class="chart"><svg viewBox="0 0 ${CW} ${H}" role="img" aria-label="${esc(label)}">
      <rect class="lift-band" x="${f(x(10))}" y="2" width="${f(x(20) - x(10))}" height="${H - 20}"/>
      ${rows}${axis}</svg>
    <figcaption class="legend"><span class="key lift-k-in">In the 10–20 range</span><span class="key lift-k-out">Outside it</span>${ticks ? `<span class="key lift-k-target">Plan target</span>` : ""}</figcaption></figure>`;
}

function trendChart(id) {
  const pts = L.history(S.sessions, id);
  const name = exName(id);
  if (pts.length < 2) return `<p class="muted small">Two sessions of ${esc(name)} are needed for a trend.</p>`;
  const H = 170, Lm = 34, R = 10, T = 10, B = 22;
  const t0 = new Date(pts[0].date).getTime(), t1 = new Date(pts[pts.length - 1].date).getTime();
  const vals = pts.map((p) => disp(p.best));
  const lo = Math.min(...vals) * 0.95, hi = Math.max(...vals) * 1.04;
  const x = (t) => Lm + ((t - t0) / Math.max(1, t1 - t0)) * (CW - Lm - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
  const f = (n) => n.toFixed(1);
  const fit = L.slopePerWeek(pts);
  const line = pts.map((p) => `${f(x(new Date(p.date).getTime()))},${f(y(disp(p.best)))}`).join(" ");
  const at = (t) => disp(fit.intercept + fit.slope * (t / (7 * DAY)));
  const fitLine = fit ? `<line class="goal-line" x1="${f(x(t0))}" y1="${f(y(at(t0)))}" x2="${f(x(t1))}" y2="${f(y(at(t1)))}"/>` : "";
  const ticks = [0, 0.5, 1].map((k) => lo + k * (hi - lo));
  const best = pts.reduce((a, p) => (p.best > a.best ? p : a), pts[0]);
  const latest = pts[pts.length - 1];
  return `<figure class="chart"><svg viewBox="0 0 ${CW} ${H}" role="img" aria-label="${esc(`Estimated one-rep max for ${name}: ${pts.length} sessions from ${date(t0)} to ${date(t1)}, latest ${fmtW(latest.best)} ${u()}, best ${fmtW(best.best)} ${u()}.`)}">
      ${ticks.map((v) => `<line class="grid" x1="${Lm}" x2="${CW - R}" y1="${f(y(v))}" y2="${f(y(v))}"/><text class="tick" x="${Lm - 6}" y="${f(y(v) + 4)}" text-anchor="end">${Math.round(v)}</text>`).join("")}
      <text class="tick" x="${Lm}" y="${H - 6}">${esc(date(t0))}</text>
      <text class="tick" x="${CW - R}" y="${H - 6}" text-anchor="end">${esc(date(t1))}</text>
      ${fitLine}
      <polyline class="avg-line" points="${line}"/>
      ${pts.map((p) => `<circle class="lift-pt" cx="${f(x(new Date(p.date).getTime()))}" cy="${f(y(disp(p.best)))}" r="3"/>`).join("")}
    </svg>
    <figcaption class="legend"><span class="key avg">Estimated 1RM</span>${fit ? `<span class="key lift-k-fit">Trend</span>` : ""}</figcaption></figure>
    <div class="lift-kpis small">
      <div><b>${fmtW(latest.best)} ${u()}</b><span>latest</span></div>
      <div><b>${fmtW(best.best)} ${u()}</b><span>best, ${esc(date(best.date))}</span></div>
      <div><b>${fit ? `${fit.slope >= 0 ? "+" : "−"}${Math.abs(disp(fit.slope)).toFixed(2)}` : "–"}</b><span>${fit ? `${u()} a week, R² ${fit.r2.toFixed(2)}` : "trend needs 3 sessions"}</span></div>
    </div>`;
}

function tonnageChart(weeks) {
  const H = 160, Lm = 34, R = 6, T = 8, B = 20;
  const top = Math.max(1, ...weeks.map((w) => disp(w.kg)));
  const max = top * 1.1;
  const bw = (CW - Lm - R) / weeks.length;
  const y = (v) => T + (1 - v / max) * (H - T - B);
  const f = (n) => n.toFixed(1);
  const short = (v) => (v >= 1e4 ? Math.round(v / 1e3) + "k" : int(v));
  const label = `Weekly volume, last ${weeks.length} weeks: ${weeks.map((w) => `${date(w.from)} ${int(disp(w.kg))} ${u()}`).join(", ")}.`;
  return `<figure class="chart"><svg viewBox="0 0 ${CW} ${H}" role="img" aria-label="${esc(label)}">
      ${[0, 0.5, 1].map((k) => `<line class="grid" x1="${Lm}" x2="${CW - R}" y1="${f(y(k * top))}" y2="${f(y(k * top))}"/><text class="tick" x="${Lm - 6}" y="${f(y(k * top) + 4)}" text-anchor="end">${short(k * top)}</text>`).join("")}
      ${weeks.map((w, i) => { const v = disp(w.kg); return `<rect class="${i === weeks.length - 1 ? "lift-in" : "lift-out"}" x="${f(Lm + i * bw + 2)}" y="${f(y(v))}" width="${f(bw - 4)}" height="${f(Math.max(0, H - B - y(v)))}" rx="3"/>${i % 3 === 2 || i === weeks.length - 1 ? `<text class="tick" x="${f(Lm + i * bw + bw / 2)}" y="${H - 5}" text-anchor="middle">${esc(date(w.from))}</text>` : ""}`; }).join("")}
    </svg></figure>`;
}

function heatmap(ss, now) {
  const byDay = {};
  for (const s of ss) { const d = new Date(s.date); d.setHours(0, 0, 0, 0); byDay[d.getTime()] = (byDay[d.getTime()] || 0) + s.sets.length; }
  const max = Math.max(1, ...Object.values(byDay));
  const start = L.weekStart(now) - 15 * 7 * DAY;
  const c = 16, g = 3;
  let cells = "", days = 0;
  for (let w = 0; w < 16; w++) for (let d = 0; d < 7; d++) {
    const day = new Date(start); day.setDate(day.getDate() + w * 7 + d); day.setHours(0, 0, 0, 0);
    const t = day.getTime();
    if (t > now) continue;
    const v = byDay[t] || 0;
    if (v) days++;
    cells += `<rect class="${v ? "lift-in" : "lift-rest"}" x="${16 + w * (c + g)}" y="${d * (c + g)}" width="${c}" height="${c}" rx="3"${v ? ` opacity="${(0.35 + 0.65 * (v / max)).toFixed(2)}"` : ""}/>`;
  }
  const labels = ["M", "", "W", "", "F", "", ""].map((l, d) => (l ? `<text class="tick" x="0" y="${d * (c + g) + 12}">${l}</text>` : "")).join("");
  return `<figure class="chart"><svg viewBox="0 0 ${16 + 16 * (c + g)} ${7 * (c + g)}" role="img" aria-label="Training days over the last 16 weeks: ${days} days with sets.">${labels}${cells}</svg></figure>`;
}

// ---------- Plan ----------

function viewPlan() {
  const f = S.form;
  const same = S.plan && ["goal", "days", "equip", "level"].every((k) => String(S.plan[k]) === String(f[k]));
  const shown = same ? S.plan : L.generatePlan(f);
  const planned = L.plannedSets(shown);
  const under = L.MUSCLES.filter((m) => planned[m] < 10 && m !== "core");
  const over = L.MUSCLES.filter((m) => planned[m] > 20);
  return `
    <div class="card form lift-form">
      <p class="muted small">Pick your goal and schedule. The split, exercises, sets, rep ranges and rest times follow from it.</p>
      <div class="field"><span>Goal</span>${toggles("lift-form", f.goal, [["strength", "Strength"], ["hypertrophy", "Muscle"], ["general", "General"]], "Goal", 'data-k="goal"')}</div>
      <div class="field"><span>Days a week</span>${toggles("lift-form", f.days, [[2, "2"], [3, "3"], [4, "4"], [5, "5"], [6, "6"]], "Days a week", 'data-k="days"')}</div>
      <div class="field"><span>Equipment</span>${toggles("lift-form", f.equip, [["gym", "Full gym"], ["db", "Dumbbells"], ["bw", "Bodyweight"]], "Equipment", 'data-k="equip"')}</div>
      <div class="field"><span>Experience</span>${toggles("lift-form", f.level, [["beginner", "Beginner"], ["intermediate", "Intermediate"], ["advanced", "Advanced"]], "Experience", 'data-k="level"')}</div>
      ${same ? `<p class="good-text lift-current"><strong>This is your current plan.</strong></p>` : `<button type="button" class="btn" data-act="lift-use-plan">${S.plan ? "Switch to this plan" : "Use this plan"}</button>${S.plan ? `<p class="hint">Your logged sessions are kept.</p>` : ""}`}
    </div>

    <h3>${esc(shown.split)}</h3>
    ${shown.schedule.map((d, i) => `<div class="card lift-plan-day">
      <strong>${i + 1}. ${esc(d.name)}</strong>
      <ol>${d.slots.map((s) => `<li><span>${esc(exName(s.exId))}${s.main ? ` <span class="lift-pill">main</span>` : ""}</span><span class="hint">${esc(s.sets)} × ${esc(s.lo)}–${esc(s.hi)} · ${esc(s.rir)} in reserve · rest ${dur(s.rest)}</span></li>`).join("")}</ol>
    </div>`).join("")}

    <h3>Volume check</h3>
    <div class="card">
      <p class="hint lift-note">Planned hard sets per muscle a week. Roughly 10-20 a week (shaded) suits growth.</p>
      ${muscleChart(planned, null)}
      <p class="small lift-note">${!under.length && !over.length ? "Every muscle lands in the 10-20 range." : `${under.length ? `Under 10 sets: <strong>${under.join(", ")}</strong>. Fine for maintenance; add a set or two where you want growth. ` : ""}${over.length ? `Over 20 sets: <strong>${over.join(", ")}</strong>. Watch recovery.` : ""}`}</p>
    </div>

    <p class="hint">CSV export and imports: Workout log › Export &amp; import.</p>`;
}

// ---------- Export & import ----------

function viewSettings() {
  const n = S.sessions.length;
  return `<div class="card form">
      <p class="hint">Workout weights are stored and shown in pounds (lb).</p>
      <div class="foot-actions tight">
        <button type="button" class="btn ghost" data-act="lift-csv" ${n ? "" : "disabled"}>Export CSV</button>
        <button type="button" class="btn ghost" data-act="lift-liftlog-file">Import Liftlog file</button>
        <button type="button" class="btn ghost" data-act="lift-history-file">Import workout history</button>
      </div>
      <p class="hint">${plural(n, "session")} logged. The CSV has one row per set; workouts are also in the full backup (top right). A Liftlog backup file or a workout history file (made from your old log on your computer) adds the sessions genki does not have yet.</p>
      <p class="msg ${note ? note.tone : ""}" id="lift-msg" role="status">${note ? esc(note.text) : ""}</p>
      <input type="file" id="lift-file" accept="application/json,.json" hidden>
      <input type="file" id="lift-history" accept="application/json,.json" hidden>
    </div>`;
}

// ---------- Today card ----------

// Today's workouts in one line and a way to the log. A plan session in progress
// keeps its Continue card; with a plan, its next day is a small link, never the
// main action (owner decision 2026-12-01: free-form logging first, plans optional).
export async function todayWorkoutCard(data = null) {
  await load(data);
  if (S.draft) {
    const d = S.draft;
    const done = d.entries.reduce((a, e) => a + e.sets.filter((x) => x.done).length, 0);
    const total = d.entries.reduce((a, e) => a + e.sets.length, 0);
    return `<h3>Workout in progress</h3><div class="card lift-today">
      <div class="sum-row"><strong class="lift-day">${esc(d.day)}</strong><span class="hint">${done}/${total} sets</span></div>
      <a class="btn" href="#workouts" data-act="lift-goto-train">Continue</a></div>`;
  }
  const today = L.groupDays(S.sessions).find((d) => d.key === L.localDayKey());
  let next = "";
  if (S.plan) {
    const i = S.next < S.plan.schedule.length ? S.next : 0;
    next = `<button type="button" class="link-btn" data-act="lift-start" data-day="${i}">Start ${esc(S.plan.schedule[i].name)} from your plan</button>`;
  }
  return `<h3>Workouts</h3><div class="card lift-today">
    <p class="lift-today-line">${today ? esc(L.daySummary(today, S.names)) : "Nothing logged today yet."}</p>
    <a class="btn ghost" href="#workouts" data-act="lift-goto-log">${today ? "Open today's log" : "Log a workout"}</a>
    ${next}</div>`;
}

// ---------- rest timer (fixed bar above the tabs, outside the view) ----------
let timer = null;
const tEl = () => document.getElementById("rest-timer");
function startTimer(sec) {
  stopTimer();
  timer = { end: Date.now() + sec * 1000, total: sec, id: setInterval(tick, 250) };
  tEl().hidden = false;
  tick();
}
function tick() {
  if (!timer) return;
  const left = Math.max(0, (timer.end - Date.now()) / 1000);
  document.getElementById("rest-left").textContent = dur(Math.ceil(left));
  document.getElementById("rest-fill").style.width = `${(100 * left) / timer.total}%`;
  if (left <= 0) { navigator.vibrate?.([200, 100, 200]); stopTimer(); }
}
function stopTimer() { if (timer) clearInterval(timer.id); timer = null; if (tEl()) tEl().hidden = true; }
export function initRestTimer() {
  tEl().addEventListener("click", (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "rest-add" && timer) { timer.end += 30_000; timer.total += 30; tick(); }
    if (act === "rest-skip") stopTimer();
  });
}

// ---------- events ----------

// A confirmation only covers the session the person saw. Compare that exact
// draft on destructive actions. For autosave, compare the last successful
// write from this view and queue snapshots so rapid typing stays in order.
function saveSession(state, draft, { previous, meta = [], workouts = [] } = {}) {
  const value = structuredClone(draft);
  const expected = JSON.stringify(previous);
  return queue(async () => {
    const local = await db.readBatch(["meta"]);
    const get = key => local.meta.find(r => r.key === key)?.value ?? null;
    if (JSON.stringify(get(META.draft)) !== (expected ?? state.savedDraft)
      || JSON.stringify(get(META.plan)) !== JSON.stringify(state.plan)
      || (get(META.next) ?? 0) !== state.next) {
      throw new Error("Your plan or session changed. Reopen Workouts to review the latest sets.");
    }
    await db.putBatch({ workouts, meta: [...meta, { key: META.draft, value }] }, local);
    if (value) state.savedDraft = JSON.stringify(value);
  });
}
const saveDraft = () => saveSession(S, S.draft);
const toTop = () => window.scrollTo(0, 0);

async function start(i) {
  if (!S) await load();
  if (S.draft && !confirm(`Drop the ${S.draft.day} session in progress and start a new one?`)) return;
  const state = S;
  const draft = L.newDraft(state.plan, i, state.sessions, state.unit);
  await saveSession(state, draft, { previous: state.draft });
  state.draft = draft;
  lastSaved = null;
  sub = "train";
  if (location.hash !== "#workouts") location.hash = "workouts"; else rerender();
  toTop();
}

async function finish() {
  const d = S.draft;
  if (!d) return; // already finished (double tap)
  const sets = L.collectSets(d, S.unit);
  if (!sets.length) { alert("No sets with reps yet. Log at least one set, or discard the session."); return; }
  const session = { id: `w-${Date.now().toString(36)}`, date: new Date().toISOString(), day: d.day, sets, minutes: Math.round((Date.now() - d.started) / 60000) };
  const prs = L.newRecords(S.sessions, session);
  const state = S;
  state.draft = null; // before any await: ignore a second tap or late keystroke
  try {
    await saveSession(state, null, {
      previous: d, workouts: [session],
      meta: [{ key: META.next, value: (d.dayIdx + 1) % state.plan.schedule.length }],
    });
  } catch (err) {
    if (!state.draft) state.draft = d;
    throw err;
  }
  lastSaved = { session, prs };
  stopTimer();
  rerender();
  announce(L.sessionSavedMessage(session, prs));
  toTop();
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function msg(text, tone = "") {
  const m = document.getElementById("lift-msg");
  if (m) { m.textContent = text; m.className = `msg ${tone}`; }
}

// ---------- day log writes ----------
// Every change to a day goes through saveDay: one put of the day's record, or a
// delete (leaving its tombstone) once its last set is gone, so sync merges it
// like any record. Changes run one after another, each reading the stored record
// fresh, so a quick second tap builds on the first.
let chain = Promise.resolve();
function queue(fn) { const p = chain.then(fn); chain = p.catch(() => {}); return p; }

async function saveDay(key, sets, existing, fallback) {
  const next = sets.length ? L.logRecord(key, sets, existing ?? fallback) : null;
  if (next || existing) await db.changeRecord("workouts", existing ?? null, next);
}

const daySetCount = async (key) => (await db.getAll("workouts")).filter((s) => L.sessionDay(s) === key).reduce((a, s) => a + s.sets.length, 0);

function focusEntry(exId) {
  const el = document.querySelector(`.lift-entry[data-lift-form="${CSS.escape(exId)}"] input[name="reps"]`);
  if (el) el.focus();
}

// Wait for the dialog's own focus restoration before focusing the entry row.
function afterClose(fn) {
  document.getElementById("panel-dialog").addEventListener("close", () => setTimeout(fn, 0), { once: true });
}
const focusOnClose = (exId) => afterClose(() => focusEntry(exId));

// Adds sets to `exId` on the shown day and says so. One add per card at a time:
// a double tap on Add (or Enter pressed twice) while the first is still saving
// is dropped, the same guard the sheets' Add buttons use (singleFlight).
function addSets(exId, make, opts = {}) {
  const key = day;
  return singleFlight(adding, `${key}|${exId}`, () => writeSets(key, exId, make, opts)) || Promise.resolve();
}

async function writeSets(key, exId, make, { insertAfter = null, submitted = null } = {}) {
  const res = await queue(async () => {
    const rec = await db.get("workouts", L.logId(key));
    const sets = rec ? [...rec.sets] : [];
    const added = make(sets);
    if (!added.length) return null;
    const next = insertAfter != null && sets[insertAfter]?.exId === exId
      ? L.insertDropSets(sets, insertAfter, added)
      : [...sets, ...added];
    await saveDay(key, next, rec);
    return added;
  });
  if (!res) return;
  if (key === day && insertAfter != null) openDrop = null;
  if (submitted && logInputs.get(exId) === submitted) logInputs.delete(exId);
  await rerender();
  if (key === day) focusEntry(exId);
  announce(L.logAddedMessage({ name: exName(exId), added: res.length, set: res[0], unit: S.unit, total: await daySetCount(key) }));
}

// The old log can still receive events while the new date loads.
function staleLog(el) {
  const rendered = el.closest("[data-log-day]")?.dataset.logDay;
  return rendered != null && rendered !== day;
}

// The entry row's Add (or Enter): one set, or several from "3x10 @ 135", or an indented drop set.
export async function handleLiftSubmit(form) {
  if (!S) await load();
  if (staleLog(form)) return;
  const exId = form.dataset.liftForm;
  if (adding.has(`${day}|${exId}`)) return; // still saving the last Add: do not flag or re-read the box
  const reps = form.elements.reps, w = form.elements.w;
  const entry = L.parseSetEntry(reps.value);
  if (!entry) {
    reps.setAttribute("aria-invalid", "true");
    reps.focus();
    announce("Enter reps, like 8 or 3x10.");
    return;
  }
  const isDrop = form.dataset.liftDrop != null;
  const afterIdx = isDrop ? +form.dataset.liftDrop : null;
  const submitted = isDrop ? null : logInputs.get(exId);
  const weight = w.value, unit = S.unit;
  if (form.elements.bw?.checked) entry.set.bw = true;
  await addSets(exId, (sets) => L.entrySets(exId, entry, weight, unit, isDrop || sets.some((x) => x.exId === exId)),
    { insertAfter: afterIdx, submitted });
}

// Open an earlier set in the entry row. Only Add submits a new set.
function openSetHistory(exId) {
  const dates = L.groupDays(S.sessions).filter((d) => d.key < day && d.exIds.includes(exId)).slice(0, 5);
  const choices = [];
  const groups = dates.map((d) => {
    const items = L.exerciseSets(d, exId).map((x) => {
      const i = choices.push(x) - 1;
      return `<li><button type="button" class="entry" data-act="use-set" data-i="${i}" aria-label="Use ${esc(setText(x))} from ${esc(dayTitle(d.key))}">
        <span class="entry-name">${esc(setText(x))}</span><span class="lift-use">Use</span>
      </button></li>`;
    }).join("");
    return `<h3>${esc(dayTitle(d.key))}</h3><ul class="entries">${items}</ul>`;
  }).join("");
  openPanel(`<div class="sheet-head"><h2 id="panel-title">${esc(exName(exId))}</h2>${closeBtn}</div>
    <p class="small muted"><strong>Use</strong> fills the weight and reps. Tap <strong>Add</strong> when you finish the set.</p>
    ${groups}`, {
    click: async (act, el) => {
      if (act !== "use-set") return;
      const fields = L.recallSet(choices[+el.dataset.i], S.unit);
      logInputs.set(exId, { ...fields, showBW: fields.bw });
      await rerender();
      focusOnClose(exId);
      closePanel();
    },
  });
}

// A previous workout can supply a list, never completed sets. Only the
// exercises selected here that are missing on this date become blank cards.
function openPastWorkout() {
  const earlier = L.groupDays(S.sessions).filter((d) => d.key < day);
  if (!earlier.length) return;
  const present = L.logCardOrder(S.sessions.filter((s) => L.sessionDay(s) === day).flatMap((s) => s.sets), pending[day]);
  const label = dayTitle(day);
  const options = earlier.map((d, i) => `<option value="${i}">${esc(dayTitle(d.key))} · ${plural(d.exIds.length, "exercise")}</option>`).join("");
  const fields = (i) => L.workoutChoices(earlier[i], present).map(({ id, count, present: exists }) =>
    `<li><label class="entry check">
      <input type="checkbox" name="exercise" value="${esc(id)}" ${exists ? "disabled" : "checked"}>
      <span class="entry-name">${esc(exName(id))}<span class="hint">${exists ? "Already on this day" : plural(count, "set") + " in that workout"}</span></span>
    </label></li>`).join("");
  const selected = (form) => [...form.querySelectorAll("input:checked:enabled")].map((el) => el.value);
  const update = (form) => {
    const n = selected(form).length;
    const btn = form.querySelector(".btn");
    btn.disabled = !n;
    btn.textContent = n ? `Add ${plural(n, "exercise")}` : form.querySelector("input:enabled") ? "Choose exercises" : "All exercises already added";
  };
  openPanel(`<div class="sheet-head"><h2 id="panel-title">Use a past workout</h2>${closeBtn}</div>
    <form class="form" id="past-workout">
      <label class="field"><span>Workout date</span><select name="source">${options}</select></label>
      <p class="small muted"><strong>${esc(label)}</strong> · Log each set as you finish. Changing dates or reloading clears empty cards.</p>
      <ul class="entries">${fields(0)}</ul>
      <div class="repeat-submit"><button class="btn" type="submit"></button></div>
    </form>`, {
    input: ({ target }) => {
      const form = target.form;
      if (!form) return;
      if (target.name === "source") form.querySelector("ul").innerHTML = fields(Number(target.value));
      update(form);
    },
    submit: async (form) => {
      const ids = selected(form);
      if (!ids.length) return;
      pending[day] = [...new Set([...(pending[day] || []), ...ids])];
      await rerender();
      afterClose(() => {
        const title = document.querySelector(`.lift-log-ex[data-ex="${CSS.escape(ids[0])}"] h3`);
        title?.focus({ preventScroll: true });
        title?.scrollIntoView({ block: "start" });
        announce(`${plural(ids.length, "exercise")} added to ${label}. No sets logged yet for these exercises.`);
      });
      closePanel();
    },
  });
  update(panelEl().querySelector("#past-workout"));
}

// The add-exercise sheet: most used first, a search, and "Add '<name>'" for a new one.
function openPicker() {
  const list = (q) => {
    const clean = L.cleanExerciseName(q);
    const known = clean && L.findExercise(clean, S.names);
    const items = L.pickerList(S.sessions, S.names, q).slice(0, 80);
    const fresh = clean && !known ? `<li><button type="button" class="result lift-new" data-act="new"><span class="entry-name"><strong>Add “${esc(clean)}”</strong><span class="hint">A new exercise of your own</span></span></button></li>` : "";
    const rows = items.map((e) => `<li><button type="button" class="result" data-act="pick" data-id="${esc(e.id)}"><span class="entry-name">${esc(e.name)}</span>${e.n ? `<span class="hint">${plural(e.n, "time")}</span>` : ""}</button></li>`).join("");
    return fresh + rows || `<li class="lift-none hint">No match.</li>`;
  };
  const choose = async (id) => {
    (pending[day] ||= []).includes(id) || pending[day].push(id);
    await rerender();
    focusOnClose(id);
    closePanel();
  };
  const pickNew = async () => {
    const name = L.cleanExerciseName(panelEl().querySelector("#lift-q").value);
    if (!name) return;
    let id = L.findExercise(name, S.names);
    if (!id) {
      id = L.ownerExerciseId(name, S.names);
      // Same id scheme as an imported history's exercises ("x-<slug>"), written like any record.
      await db.put("exercises", { id, name });
      S.names[id] = name;
    }
    await choose(id);
  };
  openPanel(`<div class="sheet-head"><h2 id="panel-title">Add exercise</h2>${closeBtn}</div>
    <form class="lift-pick-form" novalidate>
      <input type="search" class="search" id="lift-q" placeholder="Find or add an exercise" aria-label="Search exercises, or type a new name" autocomplete="off" enterkeyhint="go" autofocus>
    </form>
    ${S.sessions.length ? `<p class="hint">Your most used exercises first.</p>` : ""}
    <ul class="entries lift-pick" id="lift-pick">${list("")}</ul>`, {
    input: (e) => { if (e.target.id === "lift-q") panelEl().querySelector("#lift-pick").innerHTML = list(e.target.value); },
    click: async (act, el) => {
      if (act === "pick") await choose(el.dataset.id);
      else if (act === "new") await pickNew();
    },
    // Enter picks the typed name: the exercise with that name, else a new one, else the first match.
    submit: async () => {
      const q = panelEl().querySelector("#lift-q").value;
      if (!L.cleanExerciseName(q)) return;
      const known = L.findExercise(q, S.names);
      if (known) return choose(known);
      const first = L.pickerList(S.sessions, S.names, q)[0];
      return first ? choose(first.id) : pickNew();
    },
  });
}

// Change or delete one set of the shown day's log.
function openSetEdit(i) {
  const key = day;
  const rec = logRec();
  const x = rec?.sets[i];
  if (!x) return;
  const name = exName(x.exId);
  openPanel(`<div class="sheet-head"><h2 id="panel-title">${esc(name)}</h2>${closeBtn}</div>
    <form class="form lift-edit" novalidate>
      <div class="grid2">
        <label class="field"><span>Weight (${u()})</span><input name="w" inputmode="decimal" autocomplete="off" value="${x.w > 0 ? esc(shownW(x.w)) : ""}"></label>
        <label class="field"><span>Reps</span><input name="reps" inputmode="text" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" value="${esc(L.formatReps(x))}"></label>
      </div>
      <p class="hint">Reps in rep notation: 8, 7.4H (hard), 10R:7L, d6 (drop set).</p>
      <p class="msg" id="lift-edit-msg" role="status"></p>
      <button type="submit" class="btn">Save</button>
      <button type="button" class="btn danger" data-act="del">Delete set</button>
    </form>`, {
    click: async (act) => {
      if (act !== "del") return;
      let snap = null;
      const emptied = await queue(async () => {
        const prevSets = rec.sets.map((s) => ({ ...s }));
        const afterSets = L.removeSetAt(rec.sets, i);
        snap = { prevSets, afterSets, removedSet: { ...rec.sets[i] }, index: i };
        await saveDay(key, afterSets, rec);
        openDrop = null;
        // Its last set: the card stays on screen, empty, like a just-added exercise.
        const gone = L.emptiedBy(rec.sets, i);
        if (gone) (pending[key] ||= []).includes(gone) || pending[key].push(gone);
        return gone;
      });
      await rerender();
      // The sheet's own close handler returns focus on a timer (to a set button, which
      // the re-render may have moved); queue ours behind it so the reps box wins.
      if (emptied) focusOnClose(emptied);
      closePanel();
      offerUndo(`Deleted ${name} set.`, async () => {
        await queue(async () => {
          const cur = await db.get("workouts", L.logId(key));
          const next = L.restoreRemovedSet(cur?.sets || [], snap);
          await saveDay(key, next, cur, rec);
          if (emptied && pending[key]) pending[key] = pending[key].filter((id) => id !== emptied);
        });
        await rerender();
        announce(`Restored ${name} set. ${plural(await daySetCount(key), "set")} on this day.`);
      });
    },
    submit: async (form) => {
      const p = L.parseReps(form.elements.reps.value);
      if (!p) { panelEl().querySelector("#lift-edit-msg").textContent = "Reps need a number, in rep notation (8, 7.4H, 10R:7L)."; panelEl().querySelector("#lift-edit-msg").className = "msg bad"; form.elements.reps.focus(); return; }
      await queue(async () => {
        const first = rec.sets.findIndex((y) => y.exId === x.exId) === i;
        const [next] = L.entrySets(x.exId, { count: 1, set: p, w: null, unit: null }, form.elements.w.value, S.unit, !first);
        if (x.bw) next.bw = true;
        if (x.note) next.note = x.note;
        const sets = [...rec.sets];
        sets[i] = next;
        await saveDay(key, sets, rec);
      });
      await rerender();
      closePanel();
      announce(`${name}: set saved.`);
    },
  });
}

export async function handleLiftClick(act, el) {
  if (!S) await load();
  if (staleLog(el)) return;
  const entryEl = el.closest("[data-entry]");
  const e = entryEl && S.draft ? S.draft.entries[+entryEl.dataset.entry] : null;
  switch (act) {
    case "lift-sub": if (el.dataset.val === "plans") showPlans(); else sub = el.dataset.val; rerender(); toTop(); break;
    case "lift-goto-train": sub = "train"; break; // the link changes the hash, which renders
    case "lift-goto-log": sub = "log"; goDay(L.localDayKey()); break;
    case "lift-date": openDatePicker(day, L.localDayKey(), (date) => { goDay(date); return rerender(); }); break;
    case "lift-prev": goDay(L.shiftDayKey(day, -1)); rerender(); break;
    case "lift-next": if (day < L.localDayKey()) { goDay(L.shiftDayKey(day, 1)); rerender(); } break;
    case "lift-today": goDay(L.localDayKey()); rerender(); break;
    case "lift-day": goDay(el.dataset.day); rerender(); toTop(); break;
    case "lift-more-days": earlierShown += 20; rerender(); break;
    case "lift-pick": openPicker(); break;
    case "lift-past": openPastWorkout(); break;
    case "lift-history-sets": openSetHistory(el.dataset.ex); break;
    case "lift-set-edit": openSetEdit(+el.dataset.i); break;
    case "lift-drop-toggle": {
      const idx = +el.dataset.i;
      const closing = openDrop && openDrop.day === day && openDrop.i === idx;
      openDrop = closing ? null : { day, i: idx };
      await rerender();
      if (!closing) {
        const form = document.querySelector(`[data-lift-drop="${idx}"]`);
        const target = form?.elements.w?.value ? form.elements.reps : form?.elements.w;
        target?.focus();
      }
      break;
    }
    case "lift-same": {
      const exId = el.dataset.ex;
      await addSets(exId, (sets) => {
        const mine = sets.filter((x) => x.exId === exId);
        const last = [...mine].reverse().find((x) => !x.drop) || mine[mine.length - 1];
        if (!last) return [];
        const copy = { ...last };
        delete copy.drop;
        return [copy];
      });
      break;
    }
    case "lift-remove-ex": {
      const exId = el.dataset.ex, key = day;
      const rec = logRec();
      const removedSets = (rec?.sets || []).filter((x) => x.exId === exId);
      const n = removedSets.length;
      if (n && !confirm(`Remove ${exName(exId)} and its ${plural(n, "set")} from this day?`)) break;
      let snap = null;
      if (n) await queue(async () => {
        const prevSets = rec.sets.map((s) => ({ ...s }));
        const afterSets = rec.sets.filter((x) => x.exId !== exId);
        snap = { prevSets, afterSets, removedSets };
        await saveDay(key, afterSets, rec);
      });
      if (day === key) {
        logInputs.delete(exId);
        if (pending[key]) pending[key] = pending[key].filter((id) => id !== exId);
        if (n) openDrop = null; // Removing sets invalidates drawer indices.
      }
      await rerender();
      if (snap) {
        const label = exName(exId);
        offerUndo(`Removed ${label} (${plural(snap.removedSets.length, "set")}).`, async () => {
          await queue(async () => {
            const cur = await db.get("workouts", L.logId(key));
            const next = L.restoreRemovedExercise(cur?.sets || [], snap);
            await saveDay(key, next, cur, rec);
          });
          await rerender();
          announce(`Restored ${label}. ${plural(await daySetCount(key), "set")} on this day.`);
        });
      }
      break;
    }
    case "lift-form": {
      const k = el.dataset.k, v = el.dataset.val;
      await db.setMeta(META.form, { ...S.form, [k]: k === "days" ? +v : v });
      rerender(); break;
    }
    case "lift-use-plan":
      if (S.draft && !confirm(`Switching plans drops the ${S.draft.day} session in progress. Switch?`)) break;
      await saveSession(S, null, { previous: S.draft, meta: [
        { key: META.plan, value: L.generatePlan(S.form) },
        { key: META.next, value: 0 },
      ] });
      sub = "train"; rerender(); toTop(); break;
    case "lift-unit": {
      const to = el.dataset.val;
      if (!L.UNITS.includes(to)) break;
      if (S.draft && to !== S.unit) {
        // Weights in the session in progress are typed text: re-express them in the new unit.
        for (const e of S.draft.entries) for (const x of e.sets) {
          const v = parseFloat(x.w);
          if (Number.isFinite(v) && v > 0) x.w = String(+(L.toKg(v, S.unit) * (to === "lb" ? L.LB_PER_KG : 1)).toFixed(1)); // 0.1 steps: a kg/lb toggle never drifts
        }
        await saveSession(S, S.draft, { meta: [{ key: META.unit, value: to }] });
      } else await db.setMeta(META.unit, to);
      rerender(); break;
    }
    case "lift-start": await start(+el.dataset.day); break;
    case "lift-done": {
      const si = +el.closest("[data-set]").dataset.set, x = e.sets[si];
      if (!x.done && repsBad(x.reps)) { el.closest("[data-set]").querySelector('[data-f="reps"]').focus(); break; }
      if (!x.done && !L.parseReps(x.reps)) {
        // Tapping done on an empty row logs the suggested numbers shown as placeholders.
        // A weighted exercise with no suggestion yet (first time) needs a typed weight.
        const row = el.closest("[data-set]");
        const ex = L.BY_ID[e.exId];
        if (x.w === "" && ex?.inc && !(parseFloat(row.querySelector('[data-f="w"]').placeholder) > 0)) { row.querySelector('[data-f="w"]').focus(); break; }
        x.reps = row.querySelector('[data-f="reps"]').placeholder;
        if (x.w === "") x.w = row.querySelector('[data-f="w"]').placeholder;
      }
      x.done = !x.done;
      await saveDraft();
      rerender();
      if (x.done) startTimer(e.slot.rest);
      announce(L.setMessage({ name: exName(e.exId), n: si + 1, of: e.sets.length, done: x.done, w: x.w, reps: x.reps, unit: S.unit, rest: x.done ? e.slot.rest : 0 }));
      break;
    }
    case "lift-add-set": { const prev = [...e.sets].reverse().find((x) => !x.drop) || e.sets[e.sets.length - 1]; e.sets.push({ w: prev ? prev.w : "", reps: "", rir: "", done: false }); await saveDraft(); rerender(); break; }
    case "lift-add-drop": {
      const prev = e.sets[e.sets.length - 1];
      const base = prev ? parseFloat(prev.w) : 0;
      const dw = Number.isFinite(base) && base > 0 ? L.dropWeight(base, S.unit) : "";
      e.sets.push({ w: dw, reps: "", rir: "", done: false, drop: true });
      await saveDraft(); rerender(); break;
    }
    case "lift-remove-set": {
      const gone = e.sets.pop(), n = e.sets.length + 1, ei = +entryEl.dataset.entry, started = S.draft.started;
      await saveDraft();
      rerender();
      // A re-render reloads the draft, so find the exercise again by its place.
      offerUndo(`Removed set ${n} of ${exName(e.exId)}.`, async () => {
        if (!S) await load();
        const cur = S.draft?.started === started ? S.draft.entries[ei] : null;
        if (!cur || cur.exId !== e.exId || cur.sets.length !== n - 1) return;
        cur.sets.push(gone);
        await saveDraft();
        rerender();
      });
      break;
    }
    case "lift-finish": await finish(); break;
    case "lift-discard":
      if (S.draft && confirm("Discard this session? Nothing from it is saved.")) {
        const state = S;
        await saveSession(state, null, { previous: state.draft });
        state.draft = null;
        stopTimer(); rerender();
      }
      break;
    case "lift-delete": {
      const s = S.sessions.find((x) => x.id === el.dataset.id);
      if (s && confirm(`Delete ${s.day} on ${date(s.date)}?`)) {
        await queue(() => db.changeRecord("workouts", s, null));
        await rerender();
        offerUndo(`Deleted ${s.day} on ${date(s.date)}.`, async () => {
          await queue(() => db.changeRecord("workouts", null, s));
          await rerender();
          announce(`Restored ${s.day} on ${date(s.date)}.`);
        });
      }
      break;
    }
    case "lift-csv": download(`genki-workouts-${new Date().toISOString().slice(0, 10)}.csv`, L.toCSV(S.sessions, S.unit, S.names), "text/csv"); break;
    case "lift-liftlog": { const d = liftlogData(); if (d) { await importLiftlog(d); rerender(); } break; }
    case "lift-liftlog-no": await db.setMeta(META.liftlog, "dismissed"); rerender(); break;
    case "lift-liftlog-file": document.getElementById("lift-file")?.click(); break;
    case "lift-history-file": document.getElementById("lift-history")?.click(); break;
  }
}

// Typing in a set row saves the draft without re-rendering (focus stays put).
export async function handleLiftInput(ev) {
  const t = ev.target;
  if (!S || staleLog(t)) return;
  const logForm = t.closest("[data-lift-form]");
  if (logForm) {
    if (ev.type !== "input") return;
    if (t.name === "w") { const clean = L.cleanSetInput("w", t.value); if (clean !== t.value) t.value = clean; }
    if (t.name === "reps" && (t.value.trim() === "" || L.parseSetEntry(t.value))) t.removeAttribute("aria-invalid");
    if (logForm.dataset.liftDrop == null) {
      const { w, reps, bw } = logForm.elements;
      logInputs.set(logForm.dataset.liftForm, { w: w.value, reps: reps.value, bw: !!bw?.checked, showBW: !!bw });
    }
    return;
  }
  if (t.dataset.f && S.draft && ev.type === "input") {
    const e = S.draft.entries[+t.closest("[data-entry]").dataset.entry];
    const clean = L.cleanSetInput(t.dataset.f, t.value);
    if (clean !== t.value) t.value = clean;
    e.sets[+t.closest("[data-set]").dataset.set][t.dataset.f] = clean;
    if (t.dataset.f === "reps") { if (repsBad(clean)) t.setAttribute("aria-invalid", "true"); else t.removeAttribute("aria-invalid"); }
    await saveDraft();
    return;
  }
  if (ev.type !== "change") return;
  if (t.dataset.swap != null && S.draft) {
    const e = S.draft.entries[+t.dataset.swap];
    e.exId = t.value;
    const w = L.prefill(e.exId, e.slot, S.sessions, S.unit);
    const dw = w ? L.dropWeight(parseFloat(w), S.unit) : "";
    for (const x of e.sets) if (!x.done) x.w = x.drop ? dw : w;
    await saveDraft();
    rerender();
  } else if (t.hasAttribute("data-focus")) {
    await db.setMeta(META.focus, t.value);
    rerender();
  } else if (t.id === "lift-file" && t.files[0]) {
    const file = t.files[0];
    t.value = "";
    const d = L.fromLiftlog(await file.text());
    if (!d) { msg("That file is not a Liftlog backup.", "bad"); return; }
    note = { text: await importLiftlog(d), tone: "good" };
    rerender();
  } else if (t.id === "lift-history" && t.files[0]) {
    const file = t.files[0];
    t.value = "";
    const d = L.fromHistoryFile(await file.text());
    if (!d) { msg("That file is not a genki workout history file.", "bad"); return; }
    if (!d.sessions.length) { msg("That file has no sessions with sets in it.", "bad"); return; }
    await reviewHistory(d);
  }
}
