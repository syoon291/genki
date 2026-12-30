// genki app shell: four tabs (Today / Nutrition / Workouts / Progress) plus Field Guide notes
// (Today: Daily tip at top, Weight graph under it, trackers & workout, and boxed Macros at the bottom;
// Progress: the week views from progress-view.js) rendered into <main id="view">,
// and the Data & backup sheet (JSON export/import, Account, and Sync).
// The tab is kept in the URL hash so a reload stays where you were.
import * as db from "./db.js";
import { buildBackup, backupFileName, parseBackup } from "./backup.js";
import { recordCount, mergeStores, diffStores } from "./merge.js";
import { esc, initPanel, focusKey, restoreFocus } from "./ui.js";
import { syncSection, handleSyncAct, handleSyncSubmit, setSyncHooks, clearSyncNote, autoSync, syncErrorNotice, hideSyncNotice } from "./sync-view.js";
import { nutritionView, todayTiles, handleViewClick, setRerender, rollNutritionDay } from "./nutrition-view.js";
import { weightCard, initWeightChart, handleWeightClick, setWeightRerender, weightImportRows } from "./weight-view.js";
import { detectMfpFile, parseMfpNutrition, parseMfpWeights, parseMfpExercise, planMfpImport, mfpConfirmText, planIsEmpty } from "./mfp.js";
import { dayKey } from "./nutrition.js";
import { progressView, handleProgressClick, setProgressRerender } from "./progress-view.js";
import { handleScanClick, setScanRerender } from "./scans-view.js";
import { dayTrackersCard, handleTrackerClick, setTrackerRerender } from "./trackers-view.js";
import { workoutsView, todayWorkoutCard, handleLiftClick, handleLiftInput, handleLiftSubmit, setLiftRerender, initRestTimer, showPlans, showLog, rollWorkoutDay, workoutHeading } from "./workouts-view.js";
import { notesView, dailyTipCard, rememberTip, handleNotesClick, handleNotesInput, setNotesRerender, afterNotesRender } from "./notes-view.js";
import { initContrast, setContrast, contrastSection } from "./contrast.js";
import { accountsOn, accountSection, handleAccountAct, handleAccountSubmit, setAccountHooks, clearAccountNote, accountAutoSync, accountErrorNotice, hideAccountNotice, acceptSignInLink, isSignInHash } from "./account-view.js";

const TABS = ["today", "nutrition", "workouts", "progress", "notes"];
const $ = (sel, root = document) => root.querySelector(sel);
const view = $("#view");
const dialog = $("#data-dialog");
const sheet = $("#data-sheet");
const fileInput = $("#import-file");

let storeError = null;
let localDay = dayKey();

// ---------- tabs ----------

function currentTab() {
  const t = location.hash.slice(1);
  return TABS.includes(t) ? t : "today";
}

function greeting(d = new Date()) {
  const h = d.getHours();
  if (h < 5) return "Late night";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

// Load every store the Today tab needs in one readonly IDB transaction so its
// cards share a single snapshot instead of repeating ~45 separate transactions.
async function loadTodayData() {
  const today = dayKey();
  const batch = await db.readBatch(
    ["meta", "weighIns", "workouts", "days", "exercises"],
    { entries: { index: "date", lower: today, upper: today } },
  );
  const meta = new Map(batch.meta.map((r) => [r.key, r.value]));
  const getMeta = (k, fallback = null) => (meta.has(k) ? meta.get(k) : fallback);
  return {
    today,
    meta,
    getMeta,
    todayEntries: batch.entries,
    weighIns: batch.weighIns,
    workouts: batch.workouts,
    days: batch.days,
    exercises: batch.exercises,
  };
}

const RENDER = {
  today: async () => {
    const head = `
    <h2>${greeting()}</h2>
    <p class="sub">${esc(new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }))}</p>`;
    if (storeError) return `${head}\n    <a class="btn ghost log-link" data-act="n-goto-today" href="#nutrition">Log food</a>`;
    const [accountNotice, syncNotice, data] = await Promise.all([accountErrorNotice(), syncErrorNotice(), loadTodayData()]);
    const [weight, trackers, workout, tiles] = await Promise.all([
      weightCard(data),
      dayTrackersCard(data),
      todayWorkoutCard(data),
      todayTiles(data),
    ]);
    const tip = dailyTipCard(data.today);
    return `${head}
    ${accountNotice}
    ${syncNotice}
    ${tip}
    ${weight}
    ${trackers}
    ${workout}
    <h3>Macros</h3>
    <section class="card macros-box" aria-label="Today's macros">
      ${tiles}
      <a class="btn ghost log-link" data-act="n-goto-today" href="#nutrition">Log food</a>
    </section>`;
  },
  nutrition: () => (storeError ? `<h2>Nutrition</h2>` : nutritionView()),
  workouts: () => (storeError ? `<h2>Workouts</h2>` : workoutsView()),
  progress: () => (storeError ? `<h2>Progress</h2>` : progressView()),
  notes: () => notesView(),
};

// Views read IndexedDB, so rendering is async; a newer render wins over a slower older one.
let renderSeq = 0;
let lastRenderedTab = null;
async function render() {
  const seq = ++renderSeq;
  const tab = currentTab();
  const switchedTab = lastRenderedTab !== null && lastRenderedTab !== tab;
  document.title = `${tab[0].toUpperCase()}${tab.slice(1)} · genki`;
  for (const b of document.querySelectorAll(".tabs button")) {
    const on = b.dataset.tab === tab;
    b.classList.toggle("on", on);
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  }
  const notesBtn = $("#notes-btn");
  if (notesBtn) {
    const onNotes = tab === "notes";
    notesBtn.classList.toggle("on", onNotes);
    if (onNotes) notesBtn.setAttribute("aria-current", "page"); else notesBtn.removeAttribute("aria-current");
  }
  const banner = storeError ? `<div class="card warn-card" role="alert"><strong>Storage is unavailable.</strong> <span class="small">${esc(storeError)} Nothing you enter will be saved.</span></div>` : "";
  let html;
  try { html = await RENDER[tab](); }
  catch (e) {
    const name = `${tab[0].toUpperCase()}${tab.slice(1)}`;
    html = `<div class="card warn-card" role="alert"><strong>The ${esc(name)} screen could not load.</strong> <span class="small">${esc(e.message)}</span>
      <p><button type="button" class="btn" data-act="render-retry">Try again</button></p></div>`;
  }
  if (seq !== renderSeq) return;
  const commit = () => {
    if (seq !== renderSeq) return; // a view transition may defer this callback
    // Keep focus on the same control across the re-render (a day arrow, a toggle).
    const active = view.contains(document.activeElement) ? focusKey(document.activeElement) : null;
    view.innerHTML = banner + html;
    const again = active && view.querySelector(active);
    if (again && !again.disabled) again.focus({ preventScroll: true });
    else if (active) view.focus({ preventScroll: true });
    restoreFocus(view);
    if (tab === "notes") afterNotesRender();
  };
  const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  if (switchedTab && typeof document.startViewTransition === "function" && !reducedMotion) {
    const vt = document.startViewTransition(commit);
    vt.ready.catch(() => {});
    vt.finished.catch(() => {});
  } else {
    commit();
  }
  lastRenderedTab = tab;
}

setRerender(() => render());
setWeightRerender(() => render());
setLiftRerender(() => render());
initContrast();
setProgressRerender(() => render());
setScanRerender(() => render());
setTrackerRerender(() => render());
setNotesRerender(() => render());
initPanel();
initRestTimer();
initWeightChart(view);
// A fast Add can replace the button beneath a second tap with a new row's
// Drop or Edit control. Ignore that tap at the same point. Keyboard clicks
// have no click count and remain available immediately.
let lastSetTap = null;
function repeatedSetTap(e) {
  return e.detail > 0 && lastSetTap && e.timeStamp - lastSetTap.time < 350 &&
    Math.hypot(e.clientX - lastSetTap.x, e.clientY - lastSetTap.y) < 14;
}
view.addEventListener("mousedown", (e) => {
  if (repeatedSetTap(e)) e.preventDefault(); // keep focus on the next reps field
});
view.addEventListener("click", (e) => {
  if (repeatedSetTap(e)) { e.preventDefault(); return; }
  lastSetTap = e.detail > 0 && e.target.closest(".lift-add")
    ? { x: e.clientX, y: e.clientY, time: e.timeStamp } : null;
  const el = e.target.closest("[data-act]");
  if (!el || !view.contains(el)) return;
  const act = el.dataset.act;
  if (act === "account-notice-open") { openSheet("account").catch((err) => alert(`That did not work: ${err.message}`)); return; }
  if (act === "account-notice-hide") {
    hideAccountNotice().then(() => render(), (err) => alert(`That did not work: ${err.message}`));
    return;
  }
  if (act === "render-retry") { render(); return; }
  if (act === "sync-notice-open") { openSheet("sync").catch((err) => alert(`That did not work: ${err.message}`)); return; }
  if (act === "sync-notice-hide") {
    hideSyncNotice().then(() => render(), (err) => alert(`That did not work: ${err.message}`));
    return;
  }
  const handler = act.startsWith("lift-") ? handleLiftClick : act.startsWith("w-") ? handleWeightClick : act.startsWith("p-") ? handleProgressClick : act.startsWith("bs-") ? handleScanClick : act.startsWith("t-") ? handleTrackerClick : act.startsWith("note-") ? handleNotesClick : handleViewClick;
  handler(act, el).catch((err) => alert(`That did not work: ${err.message}`));
});
view.addEventListener("toggle", (e) => {
  if (e.target.matches(".tip-reading")) rememberTip(e.target.open);
}, true);
// Typing in the workout set rows, picking from its selects, or searching Field Guide notes.
for (const type of ["input", "change"]) view.addEventListener(type, (e) => {
  if (handleNotesInput(e)) return;
  handleLiftInput(e).catch((err) => alert(`That did not work: ${err.message}`));
});
// The workout day log's entry rows (Add, or Enter in the reps box).
view.addEventListener("submit", (e) => {
  if (!e.target.matches("[data-lift-form]")) return;
  e.preventDefault();
  handleLiftSubmit(e.target).catch((err) => alert(`That did not work: ${err.message}`));
});

document.querySelector(".tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-tab]");
  if (!b) return;
  if (b.dataset.tab === "workouts") showLog(); // the tab opens on the day log
  if (location.hash !== `#${b.dataset.tab}`) location.hash = b.dataset.tab;
  else render();
  window.scrollTo(0, 0);
});
window.addEventListener("hashchange", () => {
  window.scrollTo(0, 0);
  render();
  view.focus({ preventScroll: true });
});

// Enlarged labels can turn the tab bar into two rows. Reserve its actual
// height for the last field, undo and the rest timer.
if (typeof ResizeObserver !== "undefined") {
  new ResizeObserver(([entry]) => {
    const height = entry.borderBoxSize?.[0]?.blockSize ?? entry.target.offsetHeight;
    document.documentElement.style.setProperty("--tabs-h", Math.ceil(height) + "px");
  }).observe($(".tabs"));
}

// A focused field can be inside the layout viewport but hidden behind the
// floating tabs or the keyboard. Only move it when its edge is obscured.
function revealField() {
  const field = document.activeElement;
  if (!view.contains(field) || !field.matches("input, select, textarea")) return;
  const { top, bottom } = field.getBoundingClientRect();
  const viewport = window.visualViewport;
  const first = Math.max(viewport?.offsetTop || 0, $(".top").getBoundingClientRect().bottom);
  const last = Math.min(viewport ? viewport.offsetTop + viewport.height : window.innerHeight,
    $(".tabs").getBoundingClientRect().top, ...[...document.querySelectorAll("body > :is(.rest-timer, .undo-bar):not([hidden])")].map(el => el.getBoundingClientRect().top));
  if (top < first + 8 || bottom > last - 8) {
    window.scrollBy(0, (top + bottom - first - last) / 2);
  }
}
view.addEventListener("focusin", () => requestAnimationFrame(revealField));
window.visualViewport?.addEventListener("resize", revealField);

// iOS may suspend a tab overnight. Recheck local time on resume as well as
// at midnight. Never switch the destination of a sheet already being edited.
let midnightTimer;
function refreshDate() {
  clearTimeout(midnightTimer);
  if (document.hidden) return;
  const now = new Date();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  midnightTimer = setTimeout(refreshDate, tomorrow - now + 50);
  const today = dayKey(now);
  if (today === localDay || document.querySelector("dialog[open]")) return;
  const previous = localDay;
  localDay = today;
  rollNutritionDay(previous, today);
  const refreshWorkout = rollWorkoutDay(previous, today);
  const tab = currentTab();
  if (tab === "notes") return;
  if (tab === "workouts" && !refreshWorkout) {
    // Keep unfinished set fields and their keyboard intact. Only the date
    // controls change when that workout is now on a previous day.
    const heading = view.querySelector(".lift-log .title-row");
    if (heading) heading.outerHTML = workoutHeading();
    return;
  }
  render();
}

// ---------- data & backup ----------

function fmtDate(iso) {
  if (!iso) return "never";
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

async function renderSheet(message = "", tone = "") {
  let total = 0, lastExport = null, lastImport = null;
  try {
    total = recordCount(await db.dumpAll());
    lastExport = await db.getMeta("lastExportAt", null);
    lastImport = await db.getMeta("lastImportAt", null);
  } catch (e) {
    message = message || `Storage is unavailable: ${e.message}`;
    tone = "bad";
  }
  sheet.innerHTML = `
    <div class="sheet-head">
      <h2 id="data-title">Data &amp; backup</h2>
      <button type="button" class="icon-btn" data-act="close" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </div>
    <p class="sub">Everything genki stores stays in this browser on this device unless you ${accountsOn() ? "sign in to your account or " : ""}turn on Sync below. Export a backup file to keep a copy or move to another device.</p>
    <dl class="facts">
      <div><dt>Records stored</dt><dd>${total}</dd></div>
      <div><dt>Last export</dt><dd>${esc(fmtDate(lastExport))}</dd></div>
      <div><dt>Last import</dt><dd>${esc(fmtDate(lastImport))}</dd></div>
    </dl>
    <div class="stack">
      <button type="button" class="btn" data-act="export">Export backup (JSON)</button>
      <button type="button" class="btn ghost" data-act="import">Import backup…</button>
    </div>
    <p class="hint">Import merges the backup with this device. Newer edits win. Deletions in the backup can remove older records here.</p>
    <div class="stack">
      <button type="button" class="btn ghost" data-act="mfp">Import MyFitnessPal…</button>
      <button type="button" class="btn ghost" data-act="lift-plans">Workout plans &amp; programs</button>
    </div>
    <p class="hint">Pick the CSV files from a MyFitnessPal export (Nutrition-Summary, Measurement-Summary, Exercise-Summary). Each day's meals go into the food log, meals you had more than once become my foods, weights fill days with no weigh-in, and exercise calories and steps fill days with no exercise logged. Nothing already here is replaced.</p>
    <p class="msg ${tone}" role="status">${esc(message)}</p>
    ${await accountSection()}
    ${contrastSection()}
    ${await syncSection()}`;
}

async function doExport() {
  const now = new Date();
  const backup = buildBackup(await db.dumpAll(), now);
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: backupFileName(now) });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  await db.setMeta("lastExportAt", now.toISOString());
  await renderSheet("Backup downloaded.", "good");
}

async function doImport(file) {
  const parsed = parseBackup(await file.text(), await db.storeNames(), db.KEY_PATHS);
  if (!parsed.ok) { await renderSheet(parsed.error, "bad"); return; }
  const total = recordCount(parsed.backup.stores);
  const when = parsed.backup.exportedAt ? ` from ${fmtDate(parsed.backup.exportedAt)}` : "";
  const deletions = parsed.backup.stores.deleted?.length ?? 0;
  const warning = deletions ? ` The backup includes ${deletions} ${deletions === 1 ? "deletion" : "deletions"} that can remove older records on this device.` : "";
  const local = await db.dumpAll();
  if (!confirm(`Merge the backup${when} (${total} records) into the data on this device? Newer edits win.${warning}`)) {
    await renderSheet("Import cancelled. Nothing changed.");
    return;
  }
  // Owner decision: an import merges, never replaces (the same merge as sync).
  const merged = mergeStores(local, parsed.backup.stores, db.KEY_PATHS);
  const { applied } = await db.applyChanges(diffStores(local, merged, db.KEY_PATHS), undefined, local);
  // The data has changed by now: a failure to stamp the time must not report "Nothing changed".
  try { await db.setMeta("lastImportAt", new Date().toISOString()); } catch {}
  const result = applied ? `Import changed ${applied} ${applied === 1 ? "record" : "records"}.` : "No changes to your log.";
  await renderSheet(result, "good");
  render();
}

// ---------- MyFitnessPal import ----------

let mfpInput;
function pickMfp() {
  if (!mfpInput) {
    mfpInput = Object.assign(document.createElement("input"), { type: "file", accept: ".csv,text/csv,text/plain", multiple: true, hidden: true });
    document.body.append(mfpInput);
    mfpInput.addEventListener("change", async () => {
      const files = [...mfpInput.files];
      mfpInput.value = "";
      if (!files.length) return;
      try { await importMfp(files); }
      catch (err) { await renderSheet(`MyFitnessPal import failed: ${err.message}`, "bad"); }
    });
  }
  mfpInput.click();
}

async function importMfp(files) {
  const meals = [], weights = [], exercise = [], ignored = [];
  let skipped = 0, unit = "lb";
  for (const file of files) {
    const text = await file.text();
    const kind = detectMfpFile(text);
    if (kind === "nutrition") { const r = parseMfpNutrition(text); meals.push(...r.rows); skipped += r.skipped.length; }
    else if (kind === "measurement") { const r = parseMfpWeights(text); weights.push(...r.rows); skipped += r.skipped.length; unit = r.unit; }
    else if (kind === "exercise") { const r = parseMfpExercise(text); exercise.push(...r.rows); skipped += r.skipped.length; }
    else ignored.push(`${file.name} is not a MyFitnessPal export file and is left out.`);
  }
  const local = await db.readBatch(["entries", "myFoods", "weighIns", "days", "meta"]);
  const plan = planMfpImport({ meals, weights, exercise, ...local, today: dayKey() });
  const found = meals.length || weights.length || exercise.length;
  if (planIsEmpty(plan)) {
    const why = found ? "Everything in those files is already here." : "No meals, weights or exercise found in those files.";
    await renderSheet(`${why} Nothing changed.${ignored.length ? ` ${ignored.join(" ")}` : ""}`, found ? "" : "bad");
    return;
  }
  if (!confirm(mfpConfirmText(plan, { ignored, skipped, unit }))) { await renderSheet("Import cancelled. Nothing changed."); return; }
  const entriesOut = [...plan.entries, ...plan.fillEntries], foodsOut = [...plan.myFoods, ...plan.fillFoods];
  await db.putBatch({ entries: entriesOut, myFoods: foodsOut, days: plan.days, ...weightImportRows(local, plan.weighIns) }, local);
  const done = [
    plan.entries.length ? `${plan.entries.length} ${plan.entries.length === 1 ? "meal" : "meals"}` : "",
    plan.myFoods.length ? `${plan.myFoods.length} ${plan.myFoods.length === 1 ? "my food" : "my foods"}` : "",
    plan.weighIns.length ? `${plan.weighIns.length} ${plan.weighIns.length === 1 ? "weigh-in" : "weigh-ins"}` : "",
    plan.days.length ? `exercise on ${plan.days.length} ${plan.days.length === 1 ? "day" : "days"}` : "",
  ].filter(Boolean);
  const filled = plan.fillEntries.length + plan.fillFoods.length;
  const fillNote = filled ? `Filled in fiber, sugar and sodium on ${filled} ${filled === 1 ? "record" : "records"} imported before.` : "";
  await renderSheet(`${done.length ? `Imported ${done.join(", ")} from MyFitnessPal.` : ""}${done.length && fillNote ? " " : ""}${fillNote}${plan.myFoods.length ? " Rename the new my foods in Nutrition > My foods." : ""}`, "good");
  render();
}

// A sync result redraws the sheet when it is open, and the tab (the Today notice).
setSyncHooks({
  rerender: () => {
    render();
    return dialog.open ? renderSheet().catch((e) => console.warn("genki: could not redraw the sheet", e)) : undefined;
  },
  restored: () => render(),
});
setAccountHooks({
  rerender: () => {
    render();
    return dialog.open ? renderSheet().catch((e) => console.warn("genki: could not redraw the sheet", e)) : undefined;
  },
  restored: () => render(),
  // Drop all cached drafts, open dialogs and Undo callbacks after a shared-phone erase.
  erased: () => location.reload(),
});

// The Data & backup sheet; from a Today notice it opens at that section ("sync", "account").
async function openSheet(section = "", { keepNotes = false } = {}) {
  if (!keepNotes) { clearSyncNote(); clearAccountNote(); }
  await renderSheet();
  if (!dialog.open) dialog.showModal();
  if (section) sheet.querySelector(`#${section}-title`)?.scrollIntoView({ block: "start" });
}
$("#data-btn").addEventListener("click", () => openSheet());
$("#notes-btn")?.addEventListener("click", () => {
  const next = currentTab() === "notes" ? "today" : "notes";
  if (location.hash !== `#${next}`) location.hash = next;
  else render();
  window.scrollTo(0, 0);
});

sheet.addEventListener("click", async (e) => {
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "close") dialog.close();
  if (act === "export") {
    try { await doExport(); } catch (err) { await renderSheet(`Export failed: ${err.message}`, "bad"); }
  }
  if (act === "import") fileInput.click();
  if (act === "mfp") pickMfp();
  if (act === "lift-plans") {
    // Plans are optional and kept off the Workouts tab's front: they live here and behind its bottom row.
    dialog.close();
    showPlans();
    if (location.hash !== "#workouts") location.hash = "workouts"; else render();
    window.scrollTo(0, 0);
    return;
  }
  if (act === "contrast") {
    const v = e.target.closest("[data-act]").dataset.v;
    setContrast(v);
    await renderSheet();
    sheet.querySelector(`[data-act="contrast"][data-v="${v}"]`)?.focus();
  }
  if (act && !handleAccountAct(act)) handleSyncAct(act);
});
sheet.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!handleAccountSubmit(e.target)) handleSyncSubmit(e.target);
});

// Tap on the backdrop closes the sheet.
dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });

fileInput.addEventListener("change", async () => {
  const file = fileInput.files[0];
  fileInput.value = "";
  if (!file) return;
  try { await doImport(file); } catch (err) { await renderSheet(`Import failed: ${err.message}. Nothing changed.`, "bad"); }
});

// ---------- start ----------

// The email sign-in link lands here with the tokens in the URL hash: take
// them out of the address bar (and history) before anything else runs.
const signInHash = isSignInHash(location.hash) ? location.hash : "";
if (signInHash) history.replaceState(null, "", `${location.pathname}${location.search}#today`);

try {
  await db.openDB();
  await db.pinLocalData();
  if (!(await db.getMeta("createdAt", null))) await db.setMeta("createdAt", new Date().toISOString());
} catch (e) {
  storeError = e.message;
}
render();
refreshDate();
document.addEventListener("visibilitychange", refreshDate);
window.addEventListener("pageshow", refreshDate);
window.addEventListener("focus", refreshDate);
document.addEventListener("close", refreshDate, true);
// Serialize startup syncs so GitHub autoSync and Supabase accountAutoSync never
// race into db.applyChanges().
if (!storeError) {
  (async () => {
    if (signInHash) {
      try { if (await acceptSignInLink(signInHash)) await openSheet("account", { keepNotes: true }); }
      catch (e) { console.warn("genki: sign-in link failed", e); }
    }
    try { await autoSync(); } catch (e) { console.warn("genki: auto-sync failed", e); }
    if (!signInHash) {
      try { await accountAutoSync(); } catch (e) { console.warn("genki: account auto-sync failed", e); }
    }
  })();
}

if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
