import test from "node:test";
import assert from "node:assert/strict";
import { weightCard } from "../weight-view.js";
import { dailyTipCard } from "../notes-view.js";
import { dec1 } from "../ui.js";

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
  assert.match(html, /1 weigh-in, 7-day average now 80 kg/);
  assert.match(html, /class="avg-end"/);
  assert.doesNotMatch(html, /class="avg-area"/);
});

test("the weight chart distinguishes measured points, average, goal and plan", async () => {
  const rows = [{ date: "2025-10-05", kg: 80 }, { date: "2025-10-12", kg: 78 }];
  const html = await card(rows, "lb", { goalKg: 76, targetDate: "2025-11-01" });
  assert.ok(html.includes(`2 weigh-ins, 7-day average now 172 lb, goal ${dec1(167.6)} lb`));
  assert.equal(html.match(/class="dot-kg"/g)?.length, 2);
  for (const mark of ["avg-line", "avg-area", "avg-end", "goal-line", "plan-line"]) {
    assert.ok(html.includes(`class="${mark}"`), mark);
  }
  assert.doesNotMatch(html, /NaN|undefined/);
});

test("daily field note keeps both actions and hides its decorative contour from AT", () => {
  const html = dailyTipCard("2025-10-05");
  assert.match(html, /class="contours"[^>]*aria-hidden="true"/);
  assert.match(html, /data-act="note-open-chapter"/);
  assert.match(html, /data-act="note-another"/);
});

test("a fractional weekly pace keeps its leading zero and a separate period label", async () => {
  const rows = [
    { date: "2025-10-01", kg: 80 },
    { date: "2025-10-22", kg: 78.8 },
    { date: "2025-10-29", kg: 78.4 },
  ];
  assert.match(await card(rows), /4-week pace<strong>−0\.5% \/ week<\/strong>/);
});
