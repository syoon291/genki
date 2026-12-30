import test from "node:test";
import assert from "node:assert/strict";
import { dayTrackersCard } from "../trackers-view.js";
import { weightCard } from "../weight-view.js";
import { dailyTipCard, rememberTip } from "../notes-view.js";
import { dec1, initPanel, openDatePicker, periodHeading } from "../ui.js";

const card = (weighIns, unit = "kg", profile = null) => weightCard({
  weighIns,
  getMeta: key => key === "profile" ? profile : unit,
});

test("a new log shows real starting actions, not a made-up chart", async () => {
  const html = await card([], "lb");
  assert.match(html, /data-act="w-log"/);
  assert.match(html, /data-act="w-import"/);
  assert.match(html, /kg.+lb/);
  assert.doesNotMatch(html, /role="img"/);
});

test("a lone measurement has a readable value but no invented trend", async () => {
  const html = await card([{ date: "2025-10-05", kg: 80 }]);
  assert.match(html, /1 weigh-in, latest 7-day average 80 kg/);
  assert.match(html, /class="avg-end"/);
  assert.doesNotMatch(html, /class="avg-area"/);
});

test("the weight chart distinguishes measured points, average, goal and plan", async () => {
  const rows = [{ date: "2025-10-05", kg: 80 }, { date: "2025-10-12", kg: 78 }];
  const html = await card(rows, "lb", { goalKg: 76, targetDate: "2025-11-01" });
  assert.ok(html.includes(`2 weigh-ins, latest 7-day average 172 lb, goal ${dec1(167.6)} lb`));
  assert.equal(html.match(/class="dot-kg"/g)?.length, 2);
  for (const mark of ["avg-line", "avg-area", "avg-end", "goal-line", "plan-line"]) {
    assert.ok(html.includes(`class="${mark}"`), mark);
  }
  assert.doesNotMatch(html, /NaN|undefined/);
});

test("the point reader spans real measurements, breaks long gaps and opens the chosen date", async () => {
  const rows = [{ date: "2025-10-01", kg: 80 }, { date: "2025-10-28", kg: 77 }, { date: "2025-10-29", kg: 79 }];
  const html = await card(rows);
  assert.equal(html.match(/class="avg-line"/g)?.length, 1);
  assert.doesNotMatch(await card(rows.slice(0, 2)), /class="avg-line"|class="avg-area"/);
  assert.match(html, /data-act="w-inspect"[^>]*max="2"[^>]*value="2"/);
  assert.match(html, /data-act="w-edit-point" data-date="2025-10-29"/);
  assert.match(html, /aria-valuetext="[^"]*79 kg[^"]*78 kg[^"]*2 of 7 days/);
  assert.doesNotMatch(await card(rows.slice(0, 1)), /data-act="w-inspect"/);
  assert.ok(html.indexOf('data-act="w-log"') < html.indexOf('class="chart'));
  const pounds = await card(rows, "lb");
  assert.ok(pounds.includes(`${dec1(174.2)} lb`));
  assert.ok(pounds.includes(`${dec1(172)} lb`));
  assert.equal(rows[2].kg, 79);
});

test("daily field note keeps both actions and hides its decorative contour from AT", () => {
  const html = dailyTipCard("2025-10-05");
  assert.match(html, /class="contours"[^>]*aria-hidden="true"/);
  assert.match(html, /data-act="note-open-chapter"/);
  assert.match(html, /data-act="note-another"/);
});

test("the full tip is reachable in place, stays open during updates and resets tomorrow", () => {
  const day = "2025-12-31";
  assert.match(dailyTipCard(day), /<details class="tip-reading">\s*<summary>[\s\S]+?<\/summary>\s*<p class="note-daily-body">.+?<\/p>/);
  rememberTip(true);
  assert.match(dailyTipCard(day), /class="tip-reading" open/);
  assert.doesNotMatch(dailyTipCard("2026-01-01"), /class="tip-reading" open/);
});

test("day and week headings show the actual period and keep the home shortcut distinct", () => {
  const day = periodHeading("Meals & snacks", "n", "2026-01-01", "2026-01-01");
  assert.match(day, /Meals &amp; snacks/);
  assert.match(day, /data-act="n-date" aria-label="Choose day, showing /);
  assert.match(day, /data-act="n-today" disabled/);
  assert.match(day, /data-act="n-next"[^>]*disabled/);
  const week = periodHeading("Progress", "p", "2025-12-29", "2026-01-05", "2026-01-04");
  assert.match(week, /class="period-date">[^<]*2025[^<]* – /);
  assert.match(week, /data-act="p-date" aria-label="Choose week, showing /);
  assert.match(week, /data-act="p-now"\s+aria-label="Go to this week"/);
  assert.doesNotMatch(week, /disabled/);
  const current = periodHeading("Progress", "p", "2026-12-28", "2027-01-01", "2027-01-03");
  assert.match(current, /class="period-date">[^<]*2026[^<]* – [^<]*2027/);
  assert.match(current, /data-act="p-now" disabled/);
  assert.match(current, /data-act="p-next"[^>]*disabled/);
  const last = periodHeading("Progress", "p", "2026-12-21", "2027-01-01", "2026-12-27");
  assert.match(last, /class="period-date">[^<]*2026/);
  const workout = periodHeading("Workouts", "lift", "2025-11-20", "2026-01-01");
  assert.match(workout, /data-act="lift-prev"/);
  assert.match(workout, /data-act="lift-date"/);
  assert.match(workout, /aria-label="Go to today"/);
  assert.doesNotMatch(workout, /undefined|Invalid Date/);
});

test("date jumps wait for a deferred midnight rollover and reject years that break day keys", async (t) => {
  const original = globalThis.document;
  t.after(() => {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  });
  const listeners = {};
  const panel = { querySelector: () => null, addEventListener: (type, fn) => { listeners[type] = fn; } };
  const dialog = Object.assign(new EventTarget(), {
    showModal() { this.open = true; },
    close() { this.open = false; },
  });
  globalThis.document = {
    getElementById: () => null,
    querySelector: (sel) => sel === "#panel" ? panel : dialog,
  };
  const actions = [];
  dialog.addEventListener("close", () => actions.push("rollover"));
  initPanel();
  openDatePicker("2026-01-01", "2026-01-01", value => actions.push(value));
  assert.match(panel.innerHTML, /min="1900-01-01"/);
  const submit = (value) => {
    const date = { value, checkValidity: () => true, focus() {} };
    const target = { elements: { date }, querySelector: () => ({}) };
    listeners.submit({ preventDefault() {}, target });
  };
  submit("0099-01-01");
  assert.ok(dialog.open);
  submit("2026-01-01");
  assert.equal(dialog.open, false);
  assert.deepEqual(actions, []);
  dialog.dispatchEvent(new Event("close"));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(actions, ["rollover", "2026-01-01"]);
  for (const end of [null, "1900-01-07"]) {
    const html = periodHeading("Log", "n", "1900-01-01", "2026-01-01", end);
    assert.match(html, /data-act="n-prev"[^>]*disabled/);
  }
});

test("a blank activity is different from an explicit zero and does not invent a net", async () => {
  const today = "2026-01-12";
  const view = (row) => dayTrackersCard({ today, days: [{ date: today, ...row }], todayEntries: [] });
  assert.match(await view({}), /Not logged/);
  const zero = await view({ exerciseKcal: 0 });
  assert.match(zero, /class="sum-big">0</);
  assert.doesNotMatch(zero, /Not logged|Net /);
  assert.match(await view({ steps: 25 }), /25<\/span>\s*<span class="muted"> steps/);
});

test("a fractional weekly pace keeps its leading zero and a separate period label", async () => {
  const rows = [
    { date: "2025-10-01", kg: 80 },
    { date: "2025-10-22", kg: 78.8 },
    { date: "2025-10-29", kg: 78.4 },
  ];
  assert.match(await card(rows), /4-week pace<strong>−0\.5% \/ week<\/strong>/);
});
