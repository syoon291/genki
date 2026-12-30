// The Progress tab: a week at a glance (Overview), then Calories, Macros,
// Nutrients and Weight views of the same week, with week navigation and a CSV
// export of the shown week. Day actions open the original log or editor.
// The view and week reset on reload. The maths lives in progress.js.
import * as db from "./db.js";
import { dayKey, shiftDay, weekDays, MEALS, byMeal, sumEntries, targets, profileProblems, kgToLb } from "./nutrition.js";
import { summary, round1 } from "./weight.js";
import { EXTRAS } from "./foods.js";
import { MACROS, hasRecord, weekSnapshot, weekTotals, weekAverages, macroSplit, topFoods, weekCsv, weekCsvName, weekMessage } from "./progress.js";
import { esc, periodHeading, openDatePicker, targetBar, int, dec1, announce, openPanel, panelEl, closeForNavigation, closeBtn } from "./ui.js";
import { scansCard, scanLine, scanUnit } from "./scans-view.js";
import { sessionDay, exLabel } from "./workouts.js";
import { handleTrackerClick } from "./trackers-view.js";
import { handleWeightClick } from "./weight-view.js";
import { showNutritionDay } from "./nutrition-view.js";
import { showLog } from "./workouts-view.js";

let rerender = () => {};
export function setProgressRerender(fn) { rerender = fn; }

const MODES = [
  { id: "overview", label: "Overview" },
  { id: "calories", label: "Calories" },
  { id: "macros", label: "Macros" },
  { id: "nutrients", label: "Nutrients" },
  { id: "weight", label: "Weight" },
];
let mode = "overview";
let weekAnnouncement = "";
let week = null; // the Monday of the shown week; null follows the current week
let topMacro = "carbs";

const monday = (key) => weekDays(key)[0];
const shownWeek = () => week ?? monday(dayKey());

function fmtDay(key, opts = { month: "short", day: "numeric" }) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, opts);
}
const weekday = (key, style = "short") => fmtDay(key, { weekday: style });

function weekLabel(start) {
  const now = monday(dayKey());
  if (start === now) return "This week";
  if (start === shiftDay(now, -7)) return "Last week";
  return `${fmtDay(start)} – ${fmtDay(shiftDay(start, 6))}`;
}

const signed = (n) => `${n >= 0.05 ? "+" : n <= -0.05 ? "−" : "±"}${Math.abs(n).toFixed(1)}`;

async function load() {
  const start = shownWeek();
  const days = weekDays(start);
  const [profile, batch, unit, rawWeightUnit] = await Promise.all([
    db.getMeta("profile", null),
    db.readBatch(["weighIns", "bodyScans", "days", "workouts"], {
      entries: { index: "date", lower: shiftDay(start, -7), upper: days[6] },
    }),
    scanUnit(),
    db.getMeta("weightViewUnit", "lb"),
  ]);
  const entries = batch.entries.filter((e) => days.includes(e.date));
  const t = profile && !profileProblems(profile).length ? targets(profile) : null;
  const snapshot = weekSnapshot(start, dayKey(), batch);
  const wk = snapshot.rows;
  const weightUnit = rawWeightUnit === "kg" ? "kg" : "lb";
  return {
    start, days, profile, t, entries, wk, avg: weekAverages(wk), snapshot,
    weighIns: batch.weighIns, scans: batch.bodyScans, scanUnit: unit, weightUnit,
  };
}

// ---------- the tab ----------

export async function progressView() {
  const d = await load();
  const today = dayKey();
  if (d.start === shownWeek()) weekAnnouncement = weekMessage(weekLabel(d.start), d.avg, d.wk);
  const body = { overview, calories, macros, nutrients, weight }[mode](d);
  const logged = d.avg?.days ?? 0;
  return `
    ${periodHeading("Progress", "p", d.start, today, shiftDay(d.start, 6))}
    <div class="range modes" role="group" aria-label="Show">
      ${MODES.map((m) => `<button type="button" data-act="p-mode" data-mode="${m.id}" aria-pressed="${m.id === mode}">${m.label}</button>`).join("")}
    </div>
    ${body}
    <div class="export">
      <button type="button" class="btn ghost" data-act="p-export" data-week="${d.start}" ${logged ? "" : "disabled"}>Export week (CSV)</button>
      <p class="hint">${logged ? `One row a day, ${esc(fmtDay(d.start))} to ${esc(fmtDay(shiftDay(d.start, 6)))}: kcal, protein, carbs, fat and fiber.` : "No food logged this week to export."}</p>
    </div>`;
}

const loggedLine = (avg) => (avg ? `over ${avg.days} logged ${avg.days === 1 ? "day" : "days"}` : "nothing logged this week");

// ---------- overview ----------

function shortRange(start, count) {
  const end = shiftDay(start, count - 1);
  if (start === end) return fmtDay(start);
  const crossesMonth = start.slice(0, 7) !== end.slice(0, 7);
  const opts = crossesMonth ? undefined : { day: "numeric" };
  return `${fmtDay(start).replaceAll(" ", "\u00a0")}–${crossesMonth ? "\u200b" : ""}${fmtDay(end, opts).replaceAll(" ", "\u00a0")}`;
}

function overview(d) {
  const { current, previous, elapsed } = d.snapshot;
  const u = d.weightUnit;
  const metrics = [
    ["kg", "Weight", u, (v) => kg1.format(toW(v, u))],
    ["kcal", "Calories", "kcal", int],
    ["protein", "Protein", "g", int],
    ["steps", "Steps", "", int],
    ["exerciseKcal", "Exercise", "kcal", int],
    ["sets", "Total sets", "", int],
  ].filter(([k]) => current[k] || previous[k]);
  const cell = (x, format) => x
    ? `<strong>${format(x.value)}</strong><span class="hint">${x.days} ${x.days === 1 ? "day" : "days"}</span>`
    : `<span class="muted" aria-label="Not logged">—</span>`;
  const span = elapsed > 1 ? `${weekday(d.start)}–${weekday(d.days[elapsed - 1])}` : weekday(d.start);
  const scans = d.scans.filter((s) => d.days.includes(s.date));
  const table = metrics.length ? `<div class="card week-compare">
    <table aria-label="Logged days and values compared with the same weekdays one week earlier">
      <thead><tr><th scope="col">${esc(span)}</th>
        <th scope="col">${esc(shortRange(d.start, elapsed))}</th>
        <th scope="col">${esc(shortRange(shiftDay(d.start, -7), elapsed))}</th>
      </tr></thead>
      <tbody>${metrics.map(([k, name, unit, format]) => `<tr>
        <th scope="row">${name}${unit ? ` <span class="hint">${unit}</span>` : ""}</th>
        <td>${cell(current[k], format)}</td><td>${cell(previous[k], format)}</td>
      </tr>`).join("")}</tbody>
    </table>
    <p class="hint">Daily averages use logged days only.${current.sets || previous.sets ? " Sets are totals." : ""} A dash means no record.</p>
  </div>` : "";
  return `${table ? `<h3>${elapsed < 7 ? "Week so far" : "Week comparison"}</h3>${table}` : ""}
    ${scanLine(scans, d.scanUnit)}
    ${reviewList(d)}
    ${d.avg ? `<h3>Calories</h3>${calorieCard(d)}` : ""}
    ${d.avg ? `<h3>Macros</h3>${macroAverages(d)}` : ""}`;
}

const count = (n, unit) => `${int(n)} ${unit}${n === 1 ? "" : "s"}`;
const arrow = `<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>`;

function reviewList(d) {
  const today = dayKey();
  const items = d.wk.slice(0, d.snapshot.elapsed).map((row) => {
    const date = row.date;
    const top = [
      row.kg !== null ? `${kg1.format(toW(row.kg, d.weightUnit))} ${d.weightUnit}` : "",
      row.n ? `${int(row.n.kcal)} kcal` : "",
    ].filter(Boolean);
    const details = [
      row.steps !== null ? count(row.steps, "step") : "",
      row.exerciseKcal !== null ? `${int(row.exerciseKcal)} kcal burned` : "",
      row.sets ? count(row.sets, "set") : "",
      row.scans ? count(row.scans, "scan") : "",
    ].filter(Boolean);
    return `<li><button type="button" class="entry review-day" data-act="p-day" data-date="${date}" aria-haspopup="dialog">
      <span class="review-date"${date === today ? ' aria-current="date"' : ""}><span>${esc(weekday(date))}</span>${esc(fmtDay(date, { day: "numeric" }))}</span>
      <span class="entry-name">${top.length ? `<strong>${esc(top.join(" · "))}</strong>` : ""}
        ${details.length ? `<span class="${top.length ? "hint" : ""}">${esc(details.join(" · "))}</span>` : ""}
        ${!hasRecord(row) ? `<span class="muted">No entries</span>` : ""}
      </span>${arrow}
    </button></li>`;
  }).join("");
  return `<h3>Review a day</h3><ul class="entries review-list">${items}</ul>`;
}

function dayActions(date, batch, unit, scanDisplayUnit) {
  const w = batch.weighIns.find((r) => r.date === date);
  const rec = batch.days.find((r) => r.date === date);
  const entries = batch.entries.filter((r) => r.date === date);
  const meals = byMeal(entries);
  const food = MEALS.filter((m) => meals[m.id].entries.length)
    .map((m) => `${m.label} ${int(meals[m.id].totals.kcal)} kcal`);
  const activity = [
    rec?.steps != null ? count(rec.steps, "step") : "",
    rec?.exerciseKcal != null ? `${int(rec.exerciseKcal)} kcal burned` : "",
  ].filter(Boolean);
  const sets = batch.workouts.filter((s) => sessionDay(s) === date).flatMap((s) => s.sets);
  const names = Object.fromEntries(batch.exercises.map((e) => [e.id, e.name]));
  const exercises = [...new Set(sets.map((x) => x.exId))].map((id) => exLabel(id, names));
  const action = (id, title, text) => `<li><button type="button" class="entry" data-act="${id}" data-date="${date}">
    <span class="entry-name"><strong>${esc(title)}</strong><span class="hint">${esc(text)}</span></span>${arrow}
  </button></li>`;
  const scans = batch.bodyScans.filter((s) => s.date === date);
  return `<ul class="entries review-actions">
    ${action("review-weight", w ? "Edit weigh-in" : "Log weight", w ? `${kg1.format(toW(w.kg, unit))} ${unit} · ${otherW(w.kg, unit)}` : "No weigh-in")}
    ${action("review-food", food.length ? `Nutrition · ${int(sumEntries(entries).kcal)} kcal` : "Log food", food.join(" · ") || "No meals logged")}
    ${action("review-exercise", activity.length ? "Edit exercise" : "Log exercise", activity.join(" · ") || "Steps or calories burned")}
    ${action("review-workout", sets.length ? `Workouts · ${count(sets.length, "set")}` : "Log a workout", exercises.join(", ") || "No sets logged")}
  </ul>${scanLine(scans, scanDisplayUnit)}`;
}

// A day opens with fresh local records. The log and edit flows own all writes.
async function openDay(date) {
  if (!weekDays(shownWeek()).includes(date) || date > dayKey()) return;
  const label = fmtDay(date, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  openPanel(`<div class="sheet-head"><h2 id="panel-title">${esc(label)}</h2>${closeBtn}</div>
    <div id="day-review"><p class="hint" role="status">Loading entries…</p></div>`, {
    click: async (act, el) => {
      if (act === "review-weight") await handleWeightClick("w-edit-point", el);
      if (act === "review-exercise") await handleTrackerClick("t-exercise", el);
      if (act === "review-food" || act === "review-workout") {
        await closeForNavigation();
        if (act === "review-food") showNutritionDay(date); else showLog(date);
        location.hash = act === "review-food" ? "nutrition" : "workouts";
      }
      if (act === "review-retry") await openDay(date);
    },
  });
  const target = panelEl().querySelector("#day-review");
  try {
    const [batch, rawUnit, scanDisplayUnit] = await Promise.all([
      db.readBatch(["weighIns", "days", "workouts", "exercises", "bodyScans"], {
        entries: { index: "date", lower: date, upper: date },
      }),
      db.getMeta("weightViewUnit", "lb"), scanUnit(),
    ]);
    target.innerHTML = dayActions(date, batch, rawUnit === "kg" ? "kg" : "lb", scanDisplayUnit);
  } catch (err) {
    console.warn("genki: day review failed", err);
    target.innerHTML = `<p role="alert">Couldn’t load this day.</p><button type="button" class="btn ghost" data-act="review-retry">Try again</button>`;
  }
}

function calorieBalance(value, target, summary = false) {
  if (!target) return "";
  const diff = Math.round(value) - target.kcal;
  const color = diff > 0 ? " over-text" : "";
  const direction = diff > 0 ? "over" : "under";
  if (diff === 0) return `<span class="hint">At target</span>`;
  const amount = int(Math.abs(diff));
  return summary
    ? `<span class="sum-left${color}">${amount}</span><span class="hint"> ${direction}</span>`
    : `<span class="hint${color}">${amount} ${direction}</span>`;
}

function calorieCard(d, { list = false } = {}) {
  const { avg, t } = d;
  const head = avg
    ? `<div class="sum-row">
        <div><span class="stat-label">Daily average</span><span class="sum-big">${int(avg.kcal)}</span>${t ? `<span class="muted"> / ${int(t.kcal)}</span>` : `<span class="muted"> kcal</span>`}</div>
        <div class="right">${calorieBalance(avg.kcal, t, true)}</div>
      </div>
      <p class="hint">${loggedLine(avg)}${t ? "" : ". Set up your profile in Nutrition for a target"}.</p>`
    : `<div class="week-start">
        <strong>No meals logged this week</strong>
        <p class="small muted">${esc(fmtDay(d.start))} – ${esc(fmtDay(d.days[6]))} · A bar appears for each day you log food.</p>
        <a href="#nutrition" data-act="p-diary" data-date="${d.days[d.snapshot.elapsed - 1]}">Open nutrition</a>
      </div>`;
  return `<div class="card prog">
    ${head}
    ${kcalChart(d)}
    ${list ? dayList(d) : ""}
  </div>`;
}

// Seven calorie bars, Monday first, with the target as a dashed line.
const CW = 340, CH = 150, CP = { l: 34, r: 6, t: 12, b: 22 };
function kcalChart(d) {
  const { wk, t } = d;
  const today = dayKey();
  const max = Math.max(t ? t.kcal * 1.15 : 0, ...wk.map((x) => (x.n ? x.n.kcal * 1.08 : 0)), 500);
  const step = [250, 500, 1000, 2000].find((s) => max / s <= 4) ?? Math.ceil(max / 4000) * 1000;
  const top = Math.ceil(max / step) * step;
  const ph = CH - CP.t - CP.b;
  const y = (v) => CP.t + (1 - v / top) * ph;
  const bw = (CW - CP.l - CP.r) / 7;
  const f = (n) => n.toFixed(1);
  const ticks = [];
  for (let v = 0; v <= top && ticks.length < 5; v += step) ticks.push(`<line class="grid" x1="${CP.l}" x2="${CW - CP.r}" y1="${f(y(v))}" y2="${f(y(v))}"/><text class="tick" x="${CP.l - 6}" y="${f(y(v) + 4)}" text-anchor="end">${v >= 1000 ? `${v / 1000}k` : v}</text>`);
  const bars = wk.map((x, i) => {
    const cx = CP.l + i * bw;
    const lbl = `<text class="tick${x.date === today ? " now" : ""}" x="${f(cx + bw / 2)}" y="${CH - 6}" text-anchor="middle">${esc(weekday(x.date))}</text>`;
    if (!x.n) return lbl;
    const over = t && Math.round(x.n.kcal) > t.kcal;
    return `<rect class="kcal-bar${over ? " over" : ""}" x="${f(cx + bw * 0.2)}" y="${f(y(x.n.kcal))}" width="${f(bw * 0.6)}" height="${f(Math.max(0, y(0) - y(x.n.kcal)))}" rx="6"/>${lbl}`;
  }).join("");
  const target = t ? `<line class="target-line" x1="${CP.l}" x2="${CW - CP.r}" y1="${f(y(t.kcal))}" y2="${f(y(t.kcal))}"/>` : "";
  const said = wk.map((x) => `${weekday(x.date, "long")} ${x.n ? `${int(x.n.kcal)}` : "not logged"}`).join(", ");
  const label = `Calories by day: ${said}${t ? `. Target ${int(t.kcal)} kcal` : ""}.`;
  return `<figure class="chart">
    <svg viewBox="0 0 ${CW} ${CH}" role="img" aria-label="${esc(label)}">${ticks.join("")}${bars}${target}</svg>
    <figcaption class="legend"><span class="key kcal">Calories eaten</span>${t ? `<span class="key target">Target ${int(t.kcal)}</span><span class="key over">Over target</span>` : ""}</figcaption>
  </figure>`;
}

function dayList(d) {
  const { wk, t } = d;
  const rows = wk.map((x) => {
    const right = x.n ? `${int(x.n.kcal)}${calorieBalance(x.n.kcal, t)}`
      : `<span class="hint">${x.date > dayKey() ? "Upcoming" : "Not logged"}</span>`;
    const body = `<span class="entry-name">${esc(weekday(x.date, "long"))}<span class="hint">${esc(fmtDay(x.date))}</span></span><span class="entry-num">${right}</span>`;
    return x.date <= dayKey()
      ? `<li><button type="button" class="day-row" data-act="p-day" data-date="${x.date}">${body}${arrow}</button></li>`
      : `<li class="day-row muted">${body}</li>`;
  }).join("");
  const total = wk.reduce((s, x) => s + (x.n?.kcal ?? 0), 0);
  return `<ul class="entries days-list">${rows}</ul>
    <p class="hint">Week total ${int(total)} kcal${t && d.avg ? `; the target for the ${d.avg.days} logged ${d.avg.days === 1 ? "day" : "days"} is ${int(t.kcal * d.avg.days)}` : ""}.</p>`;
}

// ---------- weight ----------

const kg1 = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const lb = (kg) => `${dec1(kgToLb(kg))} lb`;
const toW = (kg, u) => (u === "lb" ? kgToLb(kg) : kg);
const otherW = (kg, u) => (u === "lb" ? `${dec1(kg)} kg` : lb(kg));

function weightSummary(d) {
  const u = d.weightUnit || "lb";
  if (!d.weighIns.length) {
    return `<div class="card empty">
      <p><strong>No weigh-ins yet.</strong></p>
      <p class="muted small">Weigh in most mornings to see your start, current weight and change here.</p>
      <button type="button" class="btn" data-act="w-log">Log weight</button>
    </div>`;
  }
  const goal = d.profile?.goalKg ?? null;
  const s = summary(d.weighIns, goal);
  const changeKg = s.avg - s.start;
  const change = toW(changeKg, u);
  const toward = goal !== null && goal !== s.start ? Math.sign(changeKg) === Math.sign(goal - s.start) : changeKg < 0;
  return `<div class="card">
    <div class="trio">
      <div><span class="stat-label">Start</span><span class="trio-big">${dec1(toW(s.start, u))}</span><span class="hint">${u}</span></div>
      <div><span class="stat-label">Current</span><span class="trio-big">${dec1(toW(s.avg, u))}</span><span class="hint">${u}</span></div>
      <div><span class="stat-label">Change</span><span class="trio-big${Math.abs(changeKg) >= 0.05 && toward ? " good-text" : ""}">${signed(change)}</span><span class="hint">${u}</span></div>
    </div>
    <p class="hint">Start is your first week's average, current the last 7 days' (${esc(otherW(s.avg, u))})${goal !== null ? `; goal ${dec1(toW(goal, u))} ${u}` : ""}.</p>
  </div>`;
}

function weight(d) {
  const u = d.weightUnit || "lb";
  const { current, previous, elapsed } = d.snapshot;
  const inWeek = new Map(d.wk.filter((w) => w.kg !== null).map((w) => [w.date, w.kg]));
  const thisAvg = current.kg?.value ?? null;
  const prevAvg = previous.kg?.value ?? null;
  const rows = d.days.map((day) => {
    const value = inWeek.has(day)
      ? `${kg1.format(toW(inWeek.get(day), u))} ${u}<span class="hint">${esc(otherW(inWeek.get(day), u))}</span>`
      : `<span class="hint">${day > dayKey() ? "Upcoming" : "No weigh-in"}</span>`;
    const body = `<span class="entry-name">${esc(weekday(day, "long"))}<span class="hint">${esc(fmtDay(day))}</span></span>
      <span class="entry-num">${value}</span>`;
    return day <= dayKey()
      ? `<li><button type="button" class="day-row" data-act="w-edit-point" data-date="${day}">${body}${arrow}</button></li>`
      : `<li class="day-row muted">${body}</li>`;
  }).join("");
  const weekCard = `<div class="card prog">
    <div class="sum-row">
      <div><span class="stat-label">Week average</span>${thisAvg === null ? `<span class="muted small"> no weigh-ins</span>` : `<span class="sum-big">${kg1.format(toW(thisAvg, u))}</span><span class="muted"> ${u}</span><span class="hint"> · ${esc(otherW(thisAvg, u))}</span>`}</div>
      <div class="right">${thisAvg !== null && prevAvg !== null ? `<span class="sum-left">${signed(round1(toW(thisAvg - prevAvg, u)))} ${u}</span><span class="hint"> vs ${esc(shortRange(shiftDay(d.start, -7), elapsed))}</span>` : ""}</div>
    </div>
    ${current.kg ? `<p class="hint">${current.kg.days} of ${elapsed} days logged${previous.kg ? ` · ${previous.kg.days} of ${elapsed} the week before` : ""}.</p>` : ""}
    <ul class="entries days-list">${rows}</ul>
  </div>`;
  return `<div class="weight-head-row">
    <h3>Selected week</h3>
    <div class="unit-seg" role="group" aria-label="Weight display unit">
      <button type="button" data-act="w-unit" data-unit="lb" aria-pressed="${u === "lb"}">lb</button>
      <button type="button" data-act="w-unit" data-unit="kg" aria-pressed="${u === "kg"}">kg</button>
    </div>
  </div>${weekCard}<h3>Overall</h3>${weightSummary(d)}<h3>Body scans</h3>${scansCard(d.scans, d.weighIns, d.scanUnit)}`;
}

// ---------- macros ----------

function macroAverages(d) {
  const { avg, t } = d;
  if (!avg) return `<div class="card"><p class="muted small">Nothing logged this week.</p></div>`;
  const split = macroSplit(avg);
  const rows = MACROS.map((m) => {
    const target = m.id === "protein" ? t?.protein : t?.macros[m.id];
    return `<div class="macro-row">
      <div class="sum-row"><span class="stat-label">${m.label}</span><span class="small"><strong class="${m.id}-text">${int(avg[m.id])}g</strong>${target != null ? `<span class="muted"> / ${int(target)}g</span>` : ""}<span class="hint"> · ${split[m.id]} %</span></span></div>
      ${target != null ? targetBar(avg[m.id], target, m.id) : ""}
    </div>`;
  }).join("");
  return `<div class="card prog">
    <p class="hint">Daily average ${loggedLine(avg)}; the percent is each one's share of calories.</p>
    <div class="macro-rows flush">${rows}</div>
  </div>`;
}

function macros(d) {
  const { avg, t, wk } = d;
  if (!avg) return `<h3>Macros</h3><div class="card"><p class="muted small">Nothing logged this week.</p></div>`;
  const split = macroSplit(avg);
  const goal = t ? { carbs: t.macros.carbPct, fat: t.macros.fatPct, protein: t.macros.proteinPct } : null;
  const cell = (label, value) => `<td><span class="split-label" aria-hidden="true">${label}</span>${value}</td>`;
  const table = MACROS.map((m) => `<tr>
    <th scope="row"><span class="key ${m.id}">${m.label}</span></th>
    ${cell("Average", `${split[m.id]} %`)}
    ${cell("Target", goal ? `${goal[m.id]} %` : "–")}
    ${cell("A day", `${int(avg[m.id])} g`)}
  </tr>`).join("");
  const top = topFoods(d.entries, d.days, topMacro);
  const macroName = MACROS.find((m) => m.id === topMacro).label.toLowerCase();
  const foods = top.length
    ? `<ol class="entries top-foods">${top.map((it) => `<li class="day-row"><span class="entry-name">${esc(it.name)}${it.date ? ` <span class="hint">(${esc(fmtDay(it.date))})</span>` : ""}<span class="hint">${it.times === 1 ? "once" : `${it.times} times`} · ${it.pct} % of the week's ${macroName}</span></span><span class="entry-num"><span class="${topMacro}-text">${dec1(it.grams)} g</span></span></li>`).join("")}</ol>`
    : `<p class="muted small">No ${macroName} logged this week.</p>`;
  return `
    <h3>Daily split</h3>
    <div class="card prog">
      ${splitChart(wk)}
      <table class="split-table">
        <thead><tr><th scope="col">Macro</th><th scope="col">Average</th><th scope="col">Target</th><th scope="col">A day</th></tr></thead>
        <tbody>${table}</tbody>
      </table>
      <p class="hint">Share of calories, ${loggedLine(avg)}.${t ? "" : " Set up your profile in Nutrition for the target split."}</p>
    </div>
    <h3>Foods highest in</h3>
    <div class="card prog">
      <div class="range" role="group" aria-label="Foods highest in">
        ${MACROS.map((m) => `<button type="button" data-act="p-top" data-macro="${m.id}" aria-pressed="${m.id === topMacro}">${m.label}</button>`).join("")}
      </div>
      ${foods}
      <p class="hint">Each MyFitnessPal import is one meal's total, so it shows as one item with its day.</p>
    </div>`;
}

// Seven bars stacked from each macro's share of the day's calories.
function splitChart(wk) {
  const W = 340, H = 140, P = { l: 40, r: 6, t: 6, b: 22 };
  const ph = H - P.t - P.b, bw = (W - P.l - P.r) / 7;
  const f = (n) => n.toFixed(1);
  const today = dayKey();
  const grid = [0, 50, 100].map((v) => { const yy = P.t + (1 - v / 100) * ph; return `<line class="grid" x1="${P.l}" x2="${W - P.r}" y1="${f(yy)}" y2="${f(yy)}"/><text class="tick" x="${P.l - 6}" y="${f(yy + 4)}" text-anchor="end">${v}%</text>`; }).join("");
  const said = [];
  const bars = wk.map((x, i) => {
    const cx = P.l + i * bw;
    const lbl = `<text class="tick${x.date === today ? " now" : ""}" x="${f(cx + bw / 2)}" y="${H - 6}" text-anchor="middle">${esc(weekday(x.date, "narrow"))}</text>`;
    const s = x.n ? macroSplit(x.n) : null;
    if (!s || !(s.carbs + s.fat + s.protein)) { said.push(`${weekday(x.date, "long")} not logged`); return lbl; }
    said.push(`${weekday(x.date, "long")} ${s.carbs} % carbs, ${s.fat} % fat, ${s.protein} % protein`);
    let acc = 0;
    // Carbs at the bottom, then fat, then protein.
    const segs = MACROS.map((m) => {
      const h = (s[m.id] / 100) * ph;
      const yy = P.t + ph - acc - h;
      acc += h;
      return h > 0 ? `<rect class="seg-${m.id}" x="${f(cx + bw * 0.18)}" y="${f(yy)}" width="${f(bw * 0.64)}" height="${f(h)}"/>` : "";
    }).join("");
    return segs + lbl;
  }).join("");
  return `<figure class="chart">
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`Share of calories by day: ${said.join("; ")}.`)}">${grid}${bars}</svg>
    <figcaption class="legend">${MACROS.map((m) => `<span class="key ${m.id}">${m.label}</span>`).join("")}</figcaption>
  </figure>`;
}

// ---------- nutrients ----------

function nutrients(d) {
  const { avg, t } = d;
  if (!avg) return `<h3>Nutrients</h3><div class="card"><p class="muted small">Nothing logged this week.</p></div>`;
  const row = (label, value, unit, target, cls = "") => `<div class="macro-row">
      <div class="sum-row"><span class="stat-label">${label}</span><span class="small"><strong${cls ? ` class="${cls}-text"` : ""}>${int(value)}${unit}</strong>${target != null ? `<span class="muted"> / ${int(target)}${unit}</span>` : ""}</span></div>
      ${target != null ? targetBar(value, target, cls) : ""}
    </div>`;
  const main = [
    row("Calories", avg.kcal, " kcal", t?.kcal),
    row("Protein", avg.protein, "g", t?.protein, "protein"),
    row("Carbs", avg.carbs, "g", t?.macros.carbs, "carbs"),
    row("Fat", avg.fat, "g", t?.macros.fat, "fat"),
  ].join("");
  const extras = EXTRAS.map((x) => {
    const e = avg.extras[x.id];
    if (!e) return `<div class="sum-row small"><span class="stat-label">${x.label}</span><span class="hint">Not listed on this week's foods</span></div>`;
    const v = x.unit === "mg" ? int(e.avg) : dec1(e.avg);
    return `<div class="sum-row small"><span class="stat-label">${x.label}</span><span><strong>${v} ${x.unit}</strong><span class="hint"> · ${e.days} of ${avg.days} days</span></span></div>`;
  }).join("");
  return `
    <h3>Daily average</h3>
    <div class="card prog">
      <p class="hint">${loggedLine(avg)[0].toUpperCase()}${loggedLine(avg).slice(1)}.</p>
      <div class="macro-rows flush">${main}</div>
    </div>
    <h3>Other nutrients</h3>
    <div class="card prog">
      ${extras}
      <p class="hint">Counted only from foods that list them (my foods, recipes and MyFitnessPal imports where they have them; the bundled tables carry none), so the real amounts may be higher.</p>
    </div>`;
}

// ---------- calories ----------

function calories(d) {
  return `<h3>Calories</h3>${calorieCard(d, { list: true })}`;
}

// ---------- taps ----------

async function selectWeek(next) {
  const now = monday(dayKey());
  if (next > now) next = now;
  week = next === now ? null : next;
  await rerender();
  if (shownWeek() === next) announce(weekAnnouncement);
}

export async function handleProgressClick(act, el) {
  if (act === "p-date") { openDatePicker(shownWeek(), dayKey(), (date) => selectWeek(monday(date)), true); return; }
  if (act === "p-day") { await openDay(el.dataset.date); return; }
  if (act === "p-diary") { showNutritionDay(el.dataset.date); return; }
  if (act === "p-mode") { if (MODES.some((m) => m.id === el.dataset.mode)) mode = el.dataset.mode; rerender(); return; }
  if (act === "p-top") { if (MACROS.some((m) => m.id === el.dataset.macro)) topMacro = el.dataset.macro; rerender(); return; }
  if (act === "p-prev" || act === "p-next" || act === "p-now") {
    await selectWeek(act === "p-now" ? monday(dayKey()) : shiftDay(shownWeek(), act === "p-prev" ? -7 : 7));
    return;
  }
  if (act === "p-export") {
    const days = weekDays(el.dataset.week || shownWeek());
    const entries = (await Promise.all(days.map((x) => db.getByIndex("entries", "date", x)))).flat();
    const wk = weekTotals(entries, days[0]);
    const blob = new Blob([weekCsv(wk)], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement("a"), { href: url, download: weekCsvName(wk) });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    announce(`Week of ${fmtDay(days[0])} exported as CSV.`);
  }
}
