// Render the real Nutrition tab with only its read-only IndexedDB calls stubbed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MEALS, targets, dayKey, shiftDay } from "../nutrition.js";
import { nutritionView, todayTiles, showNutritionDay, rollNutritionDay } from "../nutrition-view.js";

function stubLog(t, entries, profile = null, activity = null) {
  const previous = globalThis.indexedDB;
  const oldRange = globalThis.IDBKeyRange;
  globalThis.IDBKeyRange = { bound: (lower, upper) => ({ lower, upper }) };
  function request(result) {
    const req = { result };
    queueMicrotask(() => req.onsuccess());
    return req;
  }
  const store = {
    get: (key) => request(key === "profile" ? { value: profile } : activity),
    index: () => ({ getAll: () => request(entries), getKey: () => request(undefined) }),
  };
  const db = { transaction: () => ({ objectStore: () => store }) };
  globalThis.indexedDB = { open: () => request(db) };
  t.after(() => {
    db.onclose?.();
    if (oldRange === undefined) delete globalThis.IDBKeyRange; else globalThis.IDBKeyRange = oldRange;
    if (previous === undefined) delete globalThis.indexedDB;
    else globalThis.indexedDB = previous;
  });
}

test("midnight advances the current diary, preserving a day selected from history", async (t) => {
  stubLog(t, []);
  const now = dayKey();
  const previous = shiftDay(now, -1);
  t.after(() => showNutritionDay(now));
  showNutritionDay(previous);
  rollNutritionDay(previous, now);
  assert.match(await nutritionView(), /data-act="n-today" disabled/);
  showNutritionDay(shiftDay(previous, -3));
  rollNutritionDay(previous, now);
  assert.doesNotMatch(await nutritionView(), /data-act="n-today" disabled/);
});

test("Save as meal keeps its visible label and names each populated meal", async (t) => {
  const entries = [];
  stubLog(t, entries);
  assert.doesNotMatch(await nutritionView(), /data-act="n-savemeal"/);

  for (const { id, label } of MEALS) {
    entries.push({
      id, meal: id, name: "Test food", source: "quick", amount: 1, unit: "serving",
      base: { kcal: 100, protein: 5, fat: 2, carbs: 15 },
    });
    const html = await nutritionView();
    const buttons = html.match(/<button\b[^>]*data-act="n-savemeal"[^>]*>[^<]*<\/button>/g) ?? [];
    assert.equal(buttons.length, entries.length, "only populated meals have a save button");
    const button = buttons.find((b) => b.includes(`data-meal="${id}"`));
    assert.ok(button, label);
    assert.match(button, />Save as meal<\/button>$/);
    assert.ok(button.includes(`aria-label="Save as meal (${label})"`), button);
  }
});

const profile = { sex: "female", birthYear: new Date().getFullYear() - 32, heightCm: 160,
  weightKg: 60, activity: "light", deficit: 250, proteinPerKg: 1.8, macroMode: "g", carbG: 200, fatG: 0 };
const example = (kcal) => ({
  id: "food", meal: "lunch", name: "Sample", source: "quick", amount: 1, unit: "serving",
  base: { kcal, protein: 10, fat: 2, carbs: 20, fiber: 4 },
});

test("an empty diary shows no invented consumption, progress or negative net", async (t) => {
  stubLog(t, [], null, { steps: 0, exerciseKcal: 180 });
  const html = await nutritionView();
  assert.match(html, /No food logged/);
  assert.match(html, /Exercise 180 kcal/);
  assert.doesNotMatch(html, /Net |energy-ring|0g left/);
  const tiles = await todayTiles({ todayEntries: [], getMeta: () => null });
  assert.equal(tiles.match(/data-act="n-profile"/g)?.length, 1);
  assert.doesNotMatch(tiles, /0g|0 kcal|eaten today/);
});

test("the profile-free diary reports a logged zero and one path to set targets", async (t) => {
  const entry = example(0);
  stubLog(t, [entry], null, { exerciseKcal: 180 });
  const html = await nutritionView();
  assert.match(html, /Net <strong>-180<\/strong>/);
  assert.doesNotMatch(html, /No food logged|energy-ring/);
  assert.match(html, /class="sum-big">0</);
  assert.match(html, /Fiber 4 g/);
  assert.equal(html.match(/data-act="n-profile"/g)?.length, 1);
});

test("diary and Today agree at rounding boundaries including zero gram targets", async (t) => {
  const entry = example(targets(profile).kcal + 0.4);
  stubLog(t, [entry], profile);
  const data = { todayEntries: [entry], getMeta: () => profile };
  let html = await nutritionView();
  assert.match(html, /energy-ring/);
  assert.match(html, /At target/);
  assert.match(html, /2g over/);
  assert.match(html, /98g left/);
  assert.doesNotMatch(html + await todayTiles(data), /0 over|NaN|Infinity/);
  entry.base.kcal += 2;
  html = await nutritionView();
  assert.match(html, /2 kcal over/);
  assert.match(await todayTiles(data), /over · target/);
});
