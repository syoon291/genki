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

test("entrySets makes the sets in kg, the entry's own unit winning", () => {
  const e = L.parseSetEntry("3x10 @ 135");
  const lb = L.entrySets("bench", e, "", "lb");
  assert.equal(lb.length, 3);
  assert.deepEqual(lb[0], { exId: "bench", w: +(135 / L.LB_PER_KG).toFixed(3), reps: 10, rir: null });
  // The weight box is used when the entry has no @; kg written in the entry beats the shown lb.
  assert.equal(L.entrySets("bench", L.parseSetEntry("8"), "60", "kg")[0].w, 60);
  assert.equal(L.entrySets("bench", L.parseSetEntry("8 @ 60kg"), "999", "lb")[0].w, 60);
  // No weight: 0 (bodyweight work). Hard: 0 in reserve.
  assert.deepEqual(L.entrySets("push-up", L.parseSetEntry("12H"), "", "kg")[0], { exId: "push-up", w: 0, reps: 12, rir: 0, hard: true });
  // A drop set needs a set of the exercise before it.
  assert.equal(L.entrySets("bench", L.parseSetEntry("d6"), "40", "kg", false)[0].drop, undefined);
  assert.equal(L.entrySets("bench", L.parseSetEntry("d6"), "40", "kg", true)[0].drop, true);
  assert.deepEqual(L.entrySets("bench", L.parseSetEntry("2xd6"), "40", "kg", false).map((x) => !!x.drop), [false, true]);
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
  const [x] = L.entrySets("bench", L.parseSetEntry("10"), "60", "kg");
  assert.equal(L.logAddedMessage({ name: "Bench press", added: 3, set: x, unit: "kg", total: 6 }), "Bench press: 3 sets added, 60 kg × 10 reps. 6 sets on this day.");
  assert.equal(L.logAddedMessage({ name: "Push-up", added: 1, set: { reps: 12 }, unit: "kg", total: 1 }), "Push-up: 1 set added, 12 reps. 1 set on this day.");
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
