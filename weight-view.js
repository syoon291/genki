// Weight on the Today tab: the card (7-day average, weekly change, progress to
// the goal, the chart) and its sheets (log a weigh-in, history, CSV import).
// The maths lives in weight.js. Every weigh-in change also moves the profile's
// weight to the latest 7-day average, so the daily targets follow the trend.
import * as db from "./db.js";
import { dayKey, shiftDay, kgToLb } from "./nutrition.js";
import { AVG_DAYS, summary, fourWeekRatePct, trend, sortWeighIns, averageEnding, weightAxis, daysBetween, weightProblem, validDate, parseWeighInCsv, round1, weighInMessage } from "./weight.js";
import { esc, dec1, announce, openPanel, swapPanel, closePanel, panelEl, closeBtn, backBtn, offerUndo } from "./ui.js";

let rerender = () => {};
export function setWeightRerender(fn) { rerender = fn; }

// The chart's range; resets on reload.
const RANGES = [
  { id: "1m", label: "1 month", days: 30 },
  { id: "3m", label: "3 months", days: 91 },
  { id: "all", label: "All time", days: null },
];
let range = null;

const WEIGHT_VIEW_META = "weightViewUnit";
const normalizeViewUnit = (u) => (u === "kg" ? "kg" : "lb");
const toView = (kg, unit) => (unit === "lb" ? kgToLb(kg) : kg);
const lb = (kg) => `${dec1(kgToLb(kg))} lb`;
const kgText = (kg) => `${dec1(kg)} kg`;
const viewVal = (kg, unit) => `${dec1(toView(kg, unit))} ${unit}`;
const otherVal = (kg, unit) => (unit === "lb" ? kgText(kg) : lb(kg));
const signed = (n) => `${n >= 0.05 ? "+" : n <= -0.05 ? "−" : "±"}${Math.abs(n).toFixed(1)}`;

function fmtDay(key, opts = { month: "short", day: "numeric" }) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, opts);
}

function profileChanges(meta, weighIns) {
  const profile = meta.find(r => r.key === "profile")?.value;
  if (!profile || !weighIns.length) return [];
  const { avg } = summary(weighIns);
  if (avg === null) return [];
  const kg = round1(avg);
  if (kg === profile.weightKg) return [];
  return [{ key: "profile", value: { ...profile, weightKg: kg, updatedAt: new Date().toISOString() } }];
}

async function syncProfileWeight() {
  const local = await db.readBatch(["meta", "weighIns"]);
  await db.putBatch({ meta: profileChanges(local.meta, local.weighIns) }, local);
}

// Include the derived profile weight in the same transaction as either CSV
// import. A replacement date contributes once to the seven-day average.
export function weightImportRows(local, weighIns) {
  if (!weighIns.length) return {};
  const byDate = new Map([...local.weighIns, ...weighIns].map(w => [w.date, w]));
  return { weighIns, meta: profileChanges(local.meta, [...byDate.values()]) };
}

// ---------- the card ----------

export async function weightCard(data = null) {
  const [list, profile, rawUnit] = data
    ? [data.weighIns, data.getMeta("profile", null), data.getMeta(WEIGHT_VIEW_META, "lb")]
    : await Promise.all([db.getAll("weighIns"), db.getMeta("profile", null), db.getMeta(WEIGHT_VIEW_META, "lb")]);
  const unit = normalizeViewUnit(rawUnit);
  if (!list.length) {
    return `<h3>Weight</h3>
    <div class="card weight-start">
      <svg class="scale-face" viewBox="0 0 68 68" aria-hidden="true">
        <rect x="3" y="3" width="62" height="62" rx="16" fill="var(--accent-soft)" stroke="none"/>
        <path d="M13 22Q34 9 55 22L48 36Q34 29 20 36Z" fill="var(--surface)"/>
        <path d="M34 16v4m-11-2 2 4m20-4-2 4m-9 10 5-9M21 48v6m26-6v6"/>
      </svg>
      <p><strong>Start your weight trend</strong></p>
      <p class="muted small">Log in kg${unit === "lb" ? ", view in lb" : ""}. Your 7-day average smooths out daily changes.</p>
      <div class="foot-actions tight">
        <button type="button" class="btn" data-act="w-log">Log weight</button>
        <button type="button" class="btn ghost" data-act="w-import">Import CSV</button>
      </div>
    </div>`;
  }
  const goal = profile?.goalKg ?? null;
  const s = summary(list, goal);
  const points = trend(list, { coverage: true });
  const latest = points.at(-1);
  const activeRange = range ?? (daysBetween(points[0].date, latest.date) < 60 ? "1m" : "3m");
  const rate = fourWeekRatePct(list);
  const towardGoal = (d) => (goal !== null && s.start !== null ? Math.sign(d) === Math.sign(goal - s.start) : d < 0);
  const weekDiff = s.weekChange === null ? null : toView(s.weekChange, unit);
  const rateText = rate ? `<span class="hint weight-rate">${rate.weeks}-week pace<strong>${signed(rate.pctPerWeek)}% / week</strong></span>` : "";
  const change = weekDiff === null
    ? `<span class="hint">No prior week to compare</span>`
    : `<span class="sum-left${Math.abs(s.weekChange) >= 0.05 && towardGoal(s.weekChange) ? " good-text" : ""}">${signed(weekDiff)} ${unit}</span><span class="hint"> vs prior 7 days</span>${rateText}`;

  let progress = "";
  if (s.progress) {
    const p = s.progress;
    progress = `<div class="progress">
      <div class="sum-row small"><span>${p.reached ? "<strong class=\"good-text\">Goal reached</strong>" : `<strong>${viewVal(Math.max(0, p.lost), unit)}</strong> ${goal < s.start ? "lost" : "gained"}`}</span><span class="muted">${p.reached ? `goal ${viewVal(goal, unit)}` : `${viewVal(p.toGo, unit)} to ${viewVal(goal, unit)}`}</span></div>
      <div class="bar goal" aria-hidden="true"><span style="width:${(p.pct * 100).toFixed(1)}%"></span></div>
      <p class="hint">From ${viewVal(s.start, unit)}, your first week's average${profile?.targetDate ? `; target date ${esc(fmtDay(profile.targetDate, { year: "numeric", month: "short", day: "numeric" }))}` : ""}.</p>
    </div>`;
  }

  return `<div class="weight-head-row">
    <h3>Weight</h3>
    <button type="button" class="btn weight-log" data-act="w-log"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14"/></svg>Log weight</button>
    <div class="unit-seg" role="group" aria-label="Weight display unit">
      <button type="button" data-act="w-unit" data-unit="lb" aria-pressed="${unit === "lb"}">lb</button>
      <button type="button" data-act="w-unit" data-unit="kg" aria-pressed="${unit === "kg"}">kg</button>
    </div>
  </div>
  <div class="card weight">
    <div class="sum-row weight-readout">
      <div><span class="stat-label">7-day average</span><span class="sum-big">${dec1(toView(s.avg, unit))}</span><span class="weight-unit"> ${unit}</span><span class="hint">${otherVal(s.avg, unit)} · ${latest.days} of 7 days</span></div>
      <div class="right">${change}</div>
    </div>
    ${chart(points, s, profile, unit, activeRange)}
    <div class="range" role="group" aria-label="Chart range">
      ${RANGES.map((r) => `<button type="button" data-act="w-range" data-range="${r.id}" aria-pressed="${r.id === activeRange}">${r.label}</button>`).join("")}
    </div>
    ${progress}
    <div class="weight-tools">
      <button type="button" class="link-btn" data-act="w-history">History</button>
      <button type="button" class="link-btn" data-act="n-profile">${s.progress ? "Profile &amp; targets" : "Set a goal"}</button>
    </div>
  </div>`;
}

// ---------- chart ----------

const W = 340, H = 170, PAD = { l: 39, r: 10, t: 13, b: 24 };

function chart(points, s, profile, unit, activeRange) {
  const last = points.at(-1).date;
  const r = RANGES.find((x) => x.id === activeRange);
  const goalKg = profile?.goalKg ?? null;
  const goal = goalKg !== null ? toView(goalKg, unit) : null;
  const targetDate = profile?.targetDate && validDate(profile.targetDate) ? profile.targetDate : null;
  let from = r.days ? shiftDay(last, -(r.days - 1)) : points[0].date;
  let to = last;
  // "All" runs to the target date, so the plan line shows where it ends.
  if (!r.days && targetDate && targetDate > to) to = targetDate;
  if (from === to) from = shiftDay(to, -6);
  const shown = points.filter(p => p.date >= from && p.date <= to)
    .map(p => ({ date: p.date, v: toView(p.kg, unit), avg: toView(p.avg, unit), days: p.days }));

  // The plan: a straight line from the first week's average to the goal on the target date.
  const plan = goal !== null && targetDate && s.start !== null && targetDate > points[0].date
    ? { a: { date: points[0].date, v: toView(s.start, unit) }, b: { date: targetDate, v: goal } } : null;

  const vals = shown.flatMap((p) => [p.v, p.avg]);
  if (goal !== null) vals.push(goal);
  const axis = weightAxis(vals.length ? vals : [toView(s.avg, unit)]);
  const span = Math.max(1, daysBetween(from, to));
  const x = (d) => PAD.l + (daysBetween(from, d) / span) * (W - PAD.l - PAD.r);
  const y = (v) => PAD.t + (1 - (v - axis.min) / (axis.max - axis.min)) * (H - PAD.t - PAD.b);
  const f = (n) => n.toFixed(1);

  const grid = axis.ticks.map((t) => `<line class="grid" x1="${PAD.l}" x2="${W - PAD.r}" y1="${f(y(t))}" y2="${f(y(t))}"/><text class="tick" x="${PAD.l - 6}" y="${f(y(t) + 4)}" text-anchor="end">${dec1(t)}</text>`).join("");
  const dateFormat = { month: "short", day: "numeric", year: from.slice(0, 4) === to.slice(0, 4) ? undefined : "numeric" };
  const xLabels = [from, to].map((d, i) => `<text class="tick" x="${f(i ? W - PAD.r : PAD.l)}" y="${H - 6}" text-anchor="${i ? "end" : "start"}">${esc(fmtDay(d, dateFormat))}</text>`).join("");
  const goalLine = goal !== null
    ? `<line class="goal-line" x1="${PAD.l}" x2="${W - PAD.r}" y1="${f(y(goal))}" y2="${f(y(goal))}"/>` : "";
  const planLine = plan ? `<line class="plan-line" x1="${f(x(plan.a.date))}" y1="${f(y(plan.a.v))}" x2="${f(x(plan.b.date))}" y2="${f(y(plan.b.v))}"/>` : "";
  const dots = shown.map((p) => `<circle class="dot-kg" cx="${f(x(p.date))}" cy="${f(y(p.v))}" r="${shown.length > 45 ? 1.7 : 2.6}" data-date="${esc(p.date)}" data-v="${p.v}" data-avg="${p.avg}" data-days="${p.days}"/>`).join("");
  // Leave a break after an entire week without a reading. A continuous
  // line or filled area across that gap implies a trend we never saw.
  const runs = [];
  for (const point of shown) {
    if (!runs.length || daysBetween(runs.at(-1).at(-1).date, point.date) > AVG_DAYS) runs.push([]);
    runs.at(-1).push(point);
  }
  const segments = runs.filter(run => run.length > 1).map(run => {
    const line = run.map(p => `${f(x(p.date))},${f(y(p.avg))}`).join(" ");
    const base = `${f(x(run.at(-1).date))},${H - PAD.b} ${f(x(run[0].date))},${H - PAD.b}`;
    return { line, base };
  });
  const fill = segments.map(({ line, base }) => `<polygon class="avg-area" fill="url(#w-shade)" stroke="none" points="${line} ${base}"/>`).join("");
  const avgPath = segments.map(({ line }) => `<polyline class="avg-line" points="${line}"/>`).join("");
  const endX = f(x(last)), endY = f(y(toView(s.avg, unit)));
  const latest = shown.at(-1);
  const reading = pointReading(latest, unit);
  const label = `Weight from ${fmtDay(from, dateFormat)} to ${fmtDay(to, dateFormat)}: ${shown.length} weigh-in${shown.length === 1 ? "" : "s"}, latest 7-day average ${viewVal(s.avg, unit)}${goalKg !== null ? `, goal ${viewVal(goalKg, unit)}` : ""}.`;
  return `<figure class="chart weight-chart" data-unit="${unit}">
    <div class="weight-plot">
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
      <defs>
        <clipPath id="w-plot"><rect x="${PAD.l}" y="${PAD.t}" width="${W - PAD.l - PAD.r}" height="${H - PAD.t - PAD.b}"/></clipPath>
        <linearGradient id="w-shade" x1="0" x2="0" y1="0" y2="1">
          <stop stop-color="var(--accent)" stop-opacity=".2"/><stop offset="1" stop-color="var(--accent)" stop-opacity=".01"/>
        </linearGradient>
      </defs>
      ${grid}${xLabels}
      <g clip-path="url(#w-plot)">${fill}${planLine}${goalLine}</g>
      ${dots}${avgPath}
      <circle class="avg-end" cx="${endX}" cy="${endY}" r="4"/>
      <g class="reading-marker" visibility="hidden">
        <line y1="${PAD.t}" y2="${H - PAD.b}"/><circle r="5"/>
      </g>
    </svg>
    ${shown.length > 1 ? `<input class="reading-slider" type="range" data-act="w-inspect" min="0" max="${shown.length - 1}" value="${shown.length - 1}" aria-label="Inspect weigh-ins" aria-valuetext="${esc(reading.text)}">` : ""}
    </div>
    <figcaption class="legend"><span class="key avg">7-day average (${unit})</span><span class="key kg">Weigh-ins</span>${goal !== null ? `<span class="key goal">Goal ${dec1(goal)}</span>` : ""}${plan ? `<span class="key plan">Plan</span>` : ""}</figcaption>
    <div class="reading-row">
      ${shown.length > 1 ? pointArrow(-1) : ""}
      <button class="reading-detail" type="button" data-act="w-edit-point" data-date="${esc(last)}" aria-label="Edit ${esc(reading.text)}">${reading.html}</button>
      ${shown.length > 1 ? pointArrow(1) : ""}
    </div>
  </figure>`;
}

function pointReading(p, unit) {
  const date = fmtDay(p.date, { year: "numeric", month: "short", day: "numeric" });
  const value = `${dec1(p.v)} ${unit}`;
  const detail = `7-day avg ${dec1(p.avg)} ${unit} · ${p.days} of 7 days`;
  return {
    text: `${date}, ${value}, ${detail}`,
    html: `<span>${esc(date)} · <strong>${value}</strong></span><span class="hint"><span>7-day avg ${dec1(p.avg)} ${unit}</span> <span>${p.days} of 7 days</span></span>`,
  };
}

function pointArrow(step) {
  return `<button type="button" class="icon-btn" data-act="w-step" data-step="${step}" aria-label="${step < 0 ? "Previous" : "Next"} weigh-in" aria-disabled="${step > 0}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${step < 0 ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"}"/></svg></button>`;
}

function selectReading(figure, index, dots = figure.querySelectorAll(".dot-kg")) {
  const dot = dots[index];
  if (!dot) return;
  const { date, v, avg, days } = dot.dataset;
  const reading = pointReading({ date, v: Number(v), avg: Number(avg), days: Number(days) }, figure.dataset.unit);
  const slider = figure.querySelector(".reading-slider");
  slider.value = index;
  slider.setAttribute("aria-valuetext", reading.text);
  const marker = figure.querySelector(".reading-marker");
  marker.setAttribute("visibility", "visible");
  marker.setAttribute("transform", `translate(${dot.getAttribute("cx")} 0)`);
  marker.querySelector("circle").setAttribute("cy", dot.getAttribute("cy"));
  const detail = figure.querySelector(".reading-detail");
  detail.dataset.date = date;
  detail.setAttribute("aria-label", `Edit ${reading.text}`);
  detail.innerHTML = reading.html;
  for (const arrow of figure.querySelectorAll("[data-step]")) {
    arrow.setAttribute("aria-disabled", String(!dots[index + Number(arrow.dataset.step)]));
  }
  return reading.text;
}

// A native range steps through observations for keyboard and assistive input.
// A finger uses the nearest real x coordinate, even with gaps or a future goal.
export function initWeightChart(view) {
  let drag = null;
  view.addEventListener("input", e => {
    if (e.target.matches(".reading-slider")) selectReading(e.target.closest("figure"), Number(e.target.value));
  });
  const inspect = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const { bounds, dots, figure } = drag;
    const x = (e.clientX - bounds.left) * W / bounds.width;
    let lo = 0, hi = dots.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (dots[mid].cx.baseVal.value < x) lo = mid + 1;
      else hi = mid;
    }
    if (lo && x - dots[lo - 1].cx.baseVal.value < dots[lo].cx.baseVal.value - x) lo--;
    if (drag.index === lo) return;
    drag.index = lo;
    selectReading(figure, lo, dots);
  };
  view.addEventListener("pointerdown", e => {
    const plot = e.target.closest(".weight-plot");
    if (!plot || !plot.querySelector(".reading-slider") || e.button !== 0 || !e.isPrimary) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, bounds: plot.getBoundingClientRect(), dots: plot.querySelectorAll(".dot-kg"), figure: plot.closest("figure") };
    plot.setPointerCapture(e.pointerId);
  });
  view.addEventListener("pointermove", e => {
    if (drag?.id !== e.pointerId) return;
    // A swipe up the page should leave the selected date untouched.
    if (drag.index === undefined) {
      const dx = Math.abs(e.clientX - drag.x), dy = Math.abs(e.clientY - drag.y);
      if (Math.max(dx, dy) < 5) return;
      if (dy > dx) { drag = null; return; }
    }
    inspect(e);
  });
  view.addEventListener("pointerup", inspect);
  view.addEventListener("lostpointercapture", e => {
    if (drag?.id === e.pointerId) drag = null;
  });
}

// ---------- clicks from the card ----------

export async function handleWeightClick(act, el) {
  if (act === "w-edit-point") await openLog(el.dataset.date);
  else if (act === "w-step") {
    const figure = el.closest("figure");
    const index = Number(figure.querySelector(".reading-slider").value) + Number(el.dataset.step);
    const text = selectReading(figure, index);
    if (text) announce(text);
  }
  else if (act === "w-range") { range = el.dataset.range; rerender(); }
  else if (act === "w-unit") { await db.setMeta(WEIGHT_VIEW_META, normalizeViewUnit(el.dataset.unit)); rerender(); }
  else if (act === "w-log") await openLog();
  else if (act === "w-history") await openHistory();
  else if (act === "w-import") pickCsv();
}

// ---------- log / edit a weigh-in ----------

async function openLog(date = dayKey(), { fromHistory = false } = {}) {
  const today = dayKey();
  const existing = await db.get("weighIns", date);
  const html = `
    <div class="sheet-head">${fromHistory ? backBtn() : ""}<h2 id="panel-title" class="grow">${existing ? "Edit weigh-in" : "Log weight"}</h2>${closeBtn}</div>
    <form class="form" id="weigh-form" novalidate>
      <div class="grid2 weigh-fields">
        <label class="field"><span>Day</span><input name="date" type="date" max="${today}" value="${esc(date)}" required></label>
        <label class="field"><span>Weight (kg)</span><input name="kg" type="number" inputmode="decimal" step="0.1" min="30" max="300" value="${existing ? esc(existing.kg) : ""}" autofocus><small class="hint" id="weigh-lb">${existing ? lb(existing.kg) : ""}</small></label>
      </div>
      <p class="hint">For a consistent trend, weigh at the same time each day. Saving replaces any reading on the selected day.</p>
      <button class="btn" type="submit">Save</button>
      ${existing ? `<button class="btn danger" type="button" data-act="delete">Delete this weigh-in</button>` : ""}
      <p class="msg bad" role="status" id="weigh-msg"></p>
    </form>`;
  const handlers = {
    click: async (act) => {
      if (act === "back") await openHistory();
      if (act === "delete" && existing) {
        if (!confirm(`Delete the weigh-in on ${fmtDay(existing.date, { weekday: "short", month: "short", day: "numeric" })} (${dec1(existing.kg)} kg)?`)) return;
        await db.changeRecord("weighIns", existing, null);
        await syncProfileWeight();
        rerender();
        if (fromHistory) await openHistory(); else closePanel();
        offerUndo(`Deleted weigh-in on ${fmtDay(existing.date)}.`, async () => {
          await db.changeRecord("weighIns", null, existing);
          await syncProfileWeight();
          rerender();
          const dlg = document.querySelector("#panel-dialog");
          if (dlg?.open && dlg.querySelector("#panel-title")?.textContent === "Weigh-ins") await openHistory();
          announce(weighInMessage(`Restored weigh-in on ${fmtDay(existing.date)}.`, summary(await db.getAll("weighIns")).avg));
        });
      }
    },
    input: (e) => {
      if (e.target.name === "kg") {
        const kg = Number(e.target.value);
        panelEl().querySelector("#weigh-lb").textContent = kg > 0 ? lb(kg) : "";
      }
    },
    submit: async (form) => {
      const fd = new FormData(form);
      const d = String(fd.get("date") ?? "");
      const raw = String(fd.get("kg") ?? "").trim();
      const kg = raw === "" ? NaN : Number(raw);
      const msg = panelEl().querySelector("#weigh-msg");
      if (!validDate(d) || d > today) { msg.textContent = "Pick a day up to today."; return; }
      const problem = weightProblem(kg);
      if (problem) { msg.textContent = problem; return; }
      await db.put("weighIns", { date: d, kg: round1(kg), at: new Date().toISOString() }, existing);
      await syncProfileWeight();
      rerender();
      if (fromHistory) await openHistory(); else closePanel();
      announce(weighInMessage(`Weigh-in saved: ${round1(kg)} kg on ${fmtDay(d)}.`, summary(await db.getAll("weighIns")).avg));
    },
  };
  if (document.querySelector("#panel-dialog").open) swapPanel(html, handlers); else openPanel(html, handlers);
}

// ---------- history ----------

async function openHistory(message = "", tone = "") {
  const [list, rawUnit] = await Promise.all([db.getAll("weighIns"), db.getMeta(WEIGHT_VIEW_META, "lb")]);
  const unit = normalizeViewUnit(rawUnit);
  const sorted = sortWeighIns(list);
  const rows = [...sorted].reverse().map((w) => {
    const avg = averageEnding(sorted, w.date);
    return `<li><button type="button" class="entry" data-act="edit" data-date="${esc(w.date)}">
      <span class="entry-name">${esc(fmtDay(w.date, { weekday: "short", year: "numeric", month: "short", day: "numeric" }))}<span class="hint">7-day avg ${viewVal(avg, unit)}</span></span>
      <span class="entry-num">${viewVal(w.kg, unit)}<span class="hint">${otherVal(w.kg, unit)}</span></span>
    </button></li>`;
  }).join("");
  const html = `
    <div class="sheet-head"><h2 id="panel-title">Weigh-ins</h2>${closeBtn}</div>
    <p class="sub">${sorted.length ? `${sorted.length} ${sorted.length === 1 ? "day" : "days"}, newest first. Tap one to change or delete it.` : "None yet."}</p>
    <div class="foot-actions tight">
      <button type="button" class="btn" data-act="new">Log weight</button>
      <button type="button" class="btn ghost" data-act="import">Import CSV</button>
    </div>
    <p class="hint">CSV: one <code>date,weight_kg</code> row per line, dates as YYYY-MM-DD, for example <code>2026-01-05,80.4</code>. Days already logged are replaced.</p>
    <p class="msg ${tone}" role="status">${esc(message)}</p>
    ${rows ? `<ul class="entries">${rows}</ul>` : ""}`;
  const handlers = {
    click: async (act, el) => {
      if (act === "edit") await openLog(el.dataset.date, { fromHistory: true });
      if (act === "new") await openLog(dayKey(), { fromHistory: true });
      if (act === "import") pickCsv();
    },
  };
  if (document.querySelector("#panel-dialog").open) swapPanel(html, handlers); else openPanel(html, handlers);
}

// ---------- CSV import ----------

let csvInput;
function pickCsv() {
  if (!csvInput) {
    csvInput = Object.assign(document.createElement("input"), { type: "file", accept: ".csv,text/csv,text/plain", hidden: true });
    document.body.append(csvInput);
    csvInput.addEventListener("change", async () => {
      const file = csvInput.files[0];
      csvInput.value = "";
      if (!file) return;
      try { await importCsv(await file.text()); }
      catch (err) { await openHistory(`Import failed: ${err.message}. Nothing changed.`, "bad"); }
    });
  }
  csvInput.click();
}

async function importCsv(text) {
  const { rows, skipped } = parseWeighInCsv(text);
  const today = dayKey();
  const future = rows.filter((r) => r.date > today);
  const usable = rows.filter((r) => r.date <= today);
  const skipNote = [...skipped.map((s) => `line ${s.line}: ${s.reason}`), ...future.map((r) => `${r.date}: a day in the future`)];
  if (!usable.length) {
    await openHistory(`No weigh-ins found in that file.${skipNote.length ? ` Skipped ${skipNote.slice(0, 3).join("; ")}${skipNote.length > 3 ? "; …" : ""}.` : ""}`, "bad");
    return;
  }
  const local = await db.readBatch(["weighIns", "meta"]);
  const have = new Set(local.weighIns.map(w => w.date));
  const replacing = usable.filter((r) => have.has(r.date)).length;
  const lines = [
    `Add ${usable.length} weigh-ins from ${usable[0].date} to ${usable[usable.length - 1].date}?`,
    replacing ? `${replacing} of those days already have one, which the file replaces.` : "",
    skipNote.length ? `${skipNote.length} ${skipNote.length === 1 ? "line is" : "lines are"} skipped (${skipNote.slice(0, 3).join("; ")}${skipNote.length > 3 ? "; …" : ""}).` : "",
  ].filter(Boolean);
  if (!confirm(lines.join("\n\n"))) { await openHistory("Import cancelled. Nothing changed."); return; }
  const at = new Date().toISOString();
  await db.putBatch(weightImportRows(local, usable.map(r => ({ ...r, at }))), local);
  rerender();
  await openHistory(`Imported ${usable.length} weigh-ins${skipNote.length ? `, skipped ${skipNote.length} ${skipNote.length === 1 ? "line" : "lines"}` : ""}.`, "good");
}
