// The free-form day log: most-used ordering, day grouping and summaries, the
// "3x10 @ 135" entry, owner exercise ids. Every lift here is made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as L from "../workouts.js";

const noon = (key) => L.dayNoon(key);
const sess = (id, key, sets, extra = {}) => ({ id, date: noon(key), day: "Day", sets, ...extra });
const set = (exId, w = 50, reps = 8) => ({ exId, w, reps, rir: null });

test("pickerList puts the most used exercises first, recent use breaking ties", () => {
  const sessions = [
    sess("a", "2026-03-01", [set("bench"), set("bench"), set("bb-row")]),
    sess("b", "2026-03-03", [set("bench"), set("x-cable-y-raise")]),
    sess("c", "2026-03-05", [set("back-squat")], { source: "history" }),
    sess("d", "2026-03-06", [set("bb-row")]),
  ];
  const names = { "x-cable-y-raise": "Cable Y raise" };
  const list = L.pickerList(sessions, names);
  // bench: 2 sessions; bb-row: 2 sessions but used later, so it wins the tie.
  assert.deepEqual(list.slice(0, 4).map((e) => e.id), ["bb-row", "bench", "back-squat", "x-cable-y-raise"]);
  assert.equal(list[0].n, 2);
  // Unused library exercises follow, by name; every library exercise is there.
  assert.equal(list[4].n, 0);
  assert.ok(list.length >= L.EX.length + 1);
  assert.ok(list.slice(4, 10).every((e, i, a) => i === 0 || a[i - 1].name.localeCompare(e.name) <= 0));
});

test("pickerList searches by word starts in any order, owner names too", () => {
  const names = { "x-cable-y-raise": "Cable Y raise" };
  assert.deepEqual(L.pickerList([], names, "dumb cur").map((e) => e.name), ["Dumbbell curl"]);
  assert.deepEqual(L.pickerList([], names, "cable y").map((e) => e.id), ["x-cable-y-raise"]);
  assert.deepEqual(L.pickerList([], names, "zzz"), []);
});

test("parseSetEntry reads one set in rep notation or several as 3x10 @ 135", () => {
  assert.deepEqual(L.parseSetEntry("3x10 @ 135"), { count: 3, set: { reps: 10 }, w: 135, unit: null });
  assert.deepEqual(L.parseSetEntry("5×5@100 lb"), { count: 5, set: { reps: 5 }, w: 100, unit: "lb" });
  assert.deepEqual(L.parseSetEntry("8 @ 62,5kg"), { count: 1, set: { reps: 8 }, w: 62.5, unit: "kg" });
  assert.deepEqual(L.parseSetEntry("7.4H"), { count: 1, set: { reps: 7.4, hard: true }, w: null, unit: null });
  assert.deepEqual(L.parseSetEntry("2x10R:7L"), { count: 2, set: { reps: 7, repsL: 7, repsR: 10 }, w: null, unit: null });
  assert.deepEqual(L.parseSetEntry("３x１０"), { count: 3, set: { reps: 10 }, w: null, unit: null });
  for (const bad of ["", "x10", "3x", "30x10", "0x10", "10 @", "10 @ heavy", "8-10", "10 @ 5 @ 6", "ten"]) assert.equal(L.parseSetEntry(bad), null, bad);
});

test("entrySets stores sets in lb, converting explicit kg entries", () => {
  const e = L.parseSetEntry("3x10 @ 135");
  const lb = L.entrySets("bench", e, "", "lb");
  assert.equal(lb.length, 3);
  assert.deepEqual(lb[0], { exId: "bench", w: 135, reps: 10, rir: null });
  // The weight box is used when the entry has no @; kg written in the entry converts to lb.
  assert.equal(L.entrySets("bench", L.parseSetEntry("8"), "135", "lb")[0].w, 135);
  assert.equal(L.entrySets("bench", L.parseSetEntry("8 @ 60kg"), "999", "lb")[0].w, +(60 * L.LB_PER_KG).toFixed(2));
  // No weight: 0 (bodyweight work). Hard: 0 in reserve.
  assert.deepEqual(L.entrySets("push-up", L.parseSetEntry("12H"), "", "lb")[0], { exId: "push-up", w: 0, reps: 12, rir: 0, hard: true });
  // A drop set needs a set of the exercise before it.
  assert.equal(L.entrySets("bench", L.parseSetEntry("d6"), "95", "lb", false)[0].drop, undefined);
  assert.equal(L.entrySets("bench", L.parseSetEntry("d6"), "95", "lb", true)[0].drop, true);
  assert.deepEqual(L.entrySets("bench", L.parseSetEntry("2xd6"), "95", "lb", false).map((x) => !!x.drop), [false, true]);
});

test("a day log is a normal session record, one per local day", () => {
  const rec = L.logRecord("2026-03-04", [set("bench")]);
  assert.equal(rec.id, "d-2026-03-04");
  assert.equal(rec.source, "log");
  assert.equal(rec.day, "Workout");
  assert.equal(new Date(rec.date).getHours(), 12);
  assert.equal(L.sessionDay(rec), "2026-03-04");
  assert.equal(L.logRecord("2026-03-04", [], { day: "Push" }).day, "Push");
  // Logged this morning: dated now, not later today, still on its day.
  const morning = new Date(2026, 2, 4, 8, 30).getTime();
  const early = L.logRecord("2026-03-04", [set("bench")], null, morning);
  assert.equal(new Date(early.date).getTime(), morning);
  assert.equal(L.sessionDay(early), "2026-03-04");
  // It feeds the maths like a plan session.
  assert.equal(L.history([rec], "bench").length, 1);
  assert.equal(L.sessionVolume(rec), 400);
  assert.equal(L.shiftDayKey("2026-03-01", -1), "2026-02-28");
  assert.equal(L.shiftDayKey("2026-12-31", 1), "2027-01-01");
});

test("groupDays puts every session on its day, newest first, and daySummary writes one line", () => {
  const sessions = [
    L.logRecord("2026-03-04", [set("bench"), set("bench"), set("back-squat"), set("bb-row"), set("x-cable-y-raise")]),
    sess("w-1", "2026-03-04", [set("ohp")]),
    sess("h-1", "2026-03-01", [set("bench")], { source: "history" }),
    L.logRecord("2026-03-02", []),
  ];
  const days = L.groupDays(sessions);
  assert.deepEqual(days.map((d) => d.key), ["2026-03-04", "2026-03-01"]);
  assert.equal(days[0].sets, 6);
  assert.equal(L.daySummary(days[0], { "x-cable-y-raise": "Cable Y raise" }), "Bench press, Back squat, Barbell row +2 more · 6 sets");
  assert.equal(L.daySummary(days[1]), "Bench press · 1 set");
});

test("ownerExerciseId uses the history import's x-<slug> ids, never sharing one", () => {
  assert.equal(L.ownerExerciseId("  Cable   Y raise "), "x-cable-y-raise");
  // The same name gets its id back; another name with the same slug gets a counter.
  assert.equal(L.ownerExerciseId("Cable Y raise", { "x-cable-y-raise": "Cable Y raise" }), "x-cable-y-raise");
  assert.equal(L.ownerExerciseId("Cable Y-raise", { "x-cable-y-raise": "Cable Y raise" }), "x-cable-y-raise-2");
  // Names a slug cannot spell get a hash of the whole name.
  const a = L.ownerExerciseId("벤치"), b = L.ownerExerciseId("스쿼트");
  assert.match(a, /^x-ex-[0-9a-z]{7}$/);
  assert.notEqual(a, b);
  assert.equal(L.findExercise("bench PRESS"), "bench");
  assert.equal(L.findExercise("cable y raise", { "x-cable-y-raise": "Cable Y raise" }), "x-cable-y-raise");
  assert.equal(L.findExercise("Zercher squat"), null);
});

test("logAddedMessage says what was added and the day's sets", () => {
  const [x] = L.entrySets("bench", L.parseSetEntry("10"), "135", "lb");
  assert.equal(L.logAddedMessage({ name: "Bench press", added: 3, set: x, unit: "lb", total: 6 }), "Bench press: 3 sets added, 135 lb × 10 reps. 6 sets on this day.");
  assert.equal(L.logAddedMessage({ name: "Push-up", added: 1, set: { reps: 12 }, unit: "lb", total: 1 }), "Push-up: 1 set added, 12 reps. 1 set on this day.");
});

test("logCardOrder keeps cards with no sets after the logged ones, once each", () => {
  const sets = [set("bench"), set("bb-row"), set("bench")];
  assert.deepEqual(L.logCardOrder(sets), ["bench", "bb-row"]);
  assert.deepEqual(L.logCardOrder(sets, ["x-cable-y-raise", "bench"]), ["bench", "bb-row", "x-cable-y-raise"]);
  assert.deepEqual(L.logCardOrder([], ["back-squat"]), ["back-squat"]);
});

test("emptiedBy names the exercise only when its last set is deleted", () => {
  const sets = [set("bench"), set("bb-row"), set("bench")];
  assert.equal(L.emptiedBy(sets, 0), null);
  assert.equal(L.emptiedBy(sets, 2), null);
  assert.equal(L.emptiedBy(sets, 1), "bb-row");
  assert.equal(L.emptiedBy([set("bench")], 0), "bench");
  assert.equal(L.emptiedBy(sets, 5), null);
});

test("insertDropSets puts drop sets under their set, after existing drop sets", () => {
  const s = (exId, w, more = {}) => ({ exId, w, reps: 8, rir: null, ...more });
  const weights = (sets) => sets.map((x) => `${x.exId}${x.w}${x.drop ? "d" : ""}`);
  const sets = [s("bench", 135), s("row", 115), s("bench", 145)];
  const one = L.insertDropSets(sets, 0, [s("bench", 110)]);
  assert.deepEqual(weights(one), ["bench135", "bench110d", "row115", "bench145"]);
  assert.deepEqual(weights(L.insertDropSets(one, 0, [s("bench", 85), s("bench", 65)])), ["bench135", "bench110d", "bench85d", "bench65d", "row115", "bench145"]);
  // Interleaved exercise between parent and an earlier drop set still keeps drops grouped.
  assert.deepEqual(weights(L.insertDropSets([s("bench", 135), s("row", 115), s("bench", 110, { drop: true })], 0, [s("bench", 85)])), ["bench135", "row115", "bench110d", "bench85d"]);
  assert.equal(sets.length, 3);
});

test("removeSetAt promotes an orphaned first drop set to a normal set", () => {
  const sets = [{ exId: "row", w: 115, reps: 8 }, { exId: "bench", w: 135, reps: 8 }, { exId: "bench", w: 110, reps: 8, drop: true }, { exId: "bench", w: 85, reps: 8, drop: true }];
  assert.deepEqual(L.removeSetAt(sets, 1).map((x) => !!x.drop), [false, false, true]);
  assert.deepEqual(L.removeSetAt(sets, 2).map((x) => !!x.drop), [false, false, true]);
  assert.equal(sets[2].drop, true);
  assert.equal(L.removeSetAt(sets, 9).length, 4);
});

test("dropWeight starts about 20% lighter in lb, snapped to sensible plate steps", () => {
  assert.equal(L.dropWeight(245), "195");
  assert.equal(L.dropWeight(135), "110");
  assert.equal(L.dropWeight(20), "15");
  assert.equal(L.dropWeight(10), "7.5");
  assert.equal(L.dropWeight(2.5), "");
  assert.equal(L.dropWeight(0), "");
});

test("collectSets saves a + Drop set row as a drop set, never as the first set", () => {
  const row = (reps, more = {}) => ({ w: "95", reps, rir: "", done: true, ...more });
  const draft = (sets) => ({ entries: [{ exId: "bench", slot: { rir: 2 }, sets }] });
  assert.deepEqual(L.collectSets(draft([row("8"), row("6", { drop: true })])).map((x) => !!x.drop), [false, true]);
  assert.deepEqual(L.collectSets(draft([row(""), row("6", { drop: true })])).map((x) => !!x.drop), [false]);
});

test("previous work uses the matching working set and never suggests a final drop", () => {
  const sets = [set("bench", 55, 10), set("bb-row"), set("bench", 60, 8), { ...set("bench", 35, 4), drop: true }];
  const days = L.groupDays([sess("a", "2026-02-01", sets), sess("b", "2026-02-02", [set("squat")])]);
  assert.equal(L.previousWork(days, "bench", 0).reference, sets[0]);
  assert.equal(L.previousWork(days, "bench", 1).reference, sets[2]);
  assert.equal(L.previousWork(days, "bench", 8).reference, sets[2]);
  assert.equal(L.previousWork(days, "bench").key, "2026-02-01");
  assert.equal(L.previousWork(days, "other"), null);
  assert.equal(L.previousWork(L.groupDays([sess("c", "2026-02-03", [sets[3]])]), "bench"), null);
});

test("using an earlier set fills editable values without transferring effort, notes or drops", () => {
  const sample = { ...set("bench", 24.2), hard: true, drop: true, rir: 0, note: "Example", repsR: 9, repsL: 7 };
  const fields = L.recallSet(sample);
  assert.deepEqual(fields, { w: "24.2", reps: "9R:7L", bw: false });
  assert.equal(L.parseSetEntry(fields.reps).set.repsL, 7);
  assert.deepEqual(L.recallSet({ ...set("pullup", 0, 12), bw: true }), { w: "", reps: "12", bw: true });
  assert.equal(sample.drop, true);
});

test("past workout choices keep first-use order across sessions and protect existing cards", () => {
  const a = sess("a", "2026-03-01", [set("bench"), set("bb-row"), set("bench")]);
  const b = sess("b", "2026-03-01", [set("bb-row"), set("x-example"), { ...set("x-example"), drop: true }]);
  const [d] = L.groupDays([a, b]);
  const before = JSON.stringify(d);
  assert.deepEqual(L.workoutChoices(d, ["bb-row", "back-squat"]), [
    { id: "bench", count: 2, present: false },
    { id: "bb-row", count: 2, present: true },
    { id: "x-example", count: 2, present: false },
  ]);
  assert.equal(JSON.stringify(d), before);
  assert.equal(L.workoutChoices(d, d.exIds).every((o) => o.present), true);
  assert.deepEqual(L.workoutChoices({ sessions: [], exIds: [] }), []);
});
