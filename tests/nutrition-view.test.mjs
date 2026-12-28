// Render the real Nutrition tab with only its read-only IndexedDB calls stubbed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MEALS } from "../nutrition.js";
import { nutritionView } from "../nutrition-view.js";

function stubLog(t, entries) {
  const previous = globalThis.indexedDB;
  function request(result) {
    const req = { result };
    queueMicrotask(() => req.onsuccess());
    return req;
  }
  const store = {
    get: () => request(undefined), // No profile or exercise.
    index: () => ({ getAll: () => request(entries) }),
  };
  const db = { transaction: () => ({ objectStore: () => store }) };
  globalThis.indexedDB = { open: () => request(db) };
  t.after(() => {
    db.onclose?.();
    if (previous === undefined) delete globalThis.indexedDB;
    else globalThis.indexedDB = previous;
  });
}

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
