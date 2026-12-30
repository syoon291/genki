---
owns:
  - workouts.js
  - workouts-view.js
  - tests/daylog.test.mjs
  - scripts/workout-history.mjs
status: current
---

# Workouts

On a day with no logged or pending exercises, the illustrated start card explains the 3x10 shortcut. Add exercise opens the same picker used by a populated log. No plan or account is needed.

The Workouts tab is a free-form day log, laid out like the food log: open it and log what you did today (owner decision 2026-12-01: "just a free form typa thing like logging food", plans kept but not pushed). Behind three quiet rows at the bottom of the tab are **Progress & records**, **Export & import** and **Plans & programs**: the planner ported from Liftlog, the workout planner on the owner's website (`syoon291.github.io/workout/`). Liftlog itself is unchanged and keeps working; genki can bring its data over (below). Each of those views has a "Workout log" back link; the Workouts tab button and a reload return to the log. Plans & programs is also linked from the Data & backup sheet ("Workout plans & programs").

| File | Role |
|------|------|
| `workouts.js` | Exercise library, plan generator, double progression, estimated 1RM, sets per muscle, weekly volume, records, the CSV, drafts, rep notation, the day log (records, day grouping and summaries, the most-used picker, the "3x10 @ 135" entry, owner exercise ids), the Liftlog migration, the workout history file. Pure, unit-tested (`tests/workouts.test.mjs`, `tests/notation.test.mjs`, `tests/daylog.test.mjs`) |
| `scripts/workout-history.mjs` | Turns the owner's older workout log into a workout history file, on the owner's computer (below) |
| `workouts-view.js` | The day log and its sheets (add exercise, change a set), Progress & records, Export & import, Plans & programs (Train and Plan) with the rest timer, the Today tab's workout card, and their handlers (acts starting `lift-`; the entry rows' submit) |

## Day log

The tab opens on today with the same [date controls](frontend.md#dates-and-unfinished-entries) as Nutrition. Each day includes the following controls and records.

- A summary card (sets, exercises, load moved) once anything is logged.
- A card per exercise, in the order first logged, with its sets numbered ("135 lb × 8", "12 reps" when there is no weight, "BW × 10" for an imported bodyweight set) and a dated reference to the previous working set. Tapping a set opens a sheet to change its weight and reps (rep notation) or delete it. Deleting a set offers an Undo bar (`offerUndo`) that merges the deleted set back via `restoreRemovedSet` without overwriting sets logged during the Undo window (and reverses any drop-set promotion when nothing else changed). Deleting an exercise's last set keeps its card on screen, empty, with the cursor in its reps box (`emptiedBy`), until **Remove** or leaving the day.
- The entry row under the sets: weight (in the shown unit, filled with the last weight used) and reps, then **Add** (or Enter). The reps box takes rep notation for one set (8, 7.4H, 10R:7L, d6), or several sets at once as `3x10` (3 sets of 10, 1-20 sets), optionally with the weight after `@` (`3x10 @ 135`, `5x5 @ 100 kg`; a unit written there beats the shown one). Text that reads as neither gets a red border and adds nothing. One Add at a time per card: a double tap on Add (or Enter pressed twice) while the first is still saving is dropped (`singleFlight`, the sheets' guard); **+ Add set** shares the same guard. RIR is not asked for: a hard set (H) is saved with 0 in reserve, others with none (`parseSetEntry`, `entrySets`).
- **+ Add set (...)** copies the exercise's last working set on this date. **Remove** takes the exercise and its sets off the day, with confirmation for logged sets. Undo (`restoreRemovedExercise`) restores the sets while preserving concurrent edits.
- **+ Add exercise** opens a sheet: every library and owner exercise, the most used first (number of sessions it is in, counting plan sessions, day logs, Liftlog and history imports; the most recently used breaks a tie; then by name; the hint "Your most used exercises first." shows only once there are sessions), with a search where every typed word starts a word of the name (`pickerList`). A typed name that matches no exercise offers **Add "<name>"**, which saves an owner exercise in the `exercises` store with the same id scheme as the history import (`x-` plus a slug, a hash for names the slug cannot spell, a counter when another name has the slug; `ownerExerciseId`); a name already known (any case) picks that exercise instead. An added exercise shows its card straight away, with the cursor in its reps box; it is stored once it has a set. Cards with no sets live only in memory and go when you leave the day (`logCardOrder`).
- Plan, Liftlog and history sessions on that day show as read-only cards (delete them under Progress & records > History). A plan session in progress shows a Continue link.
- **Earlier**: the days before the shown one with any sets, newest first, one line each like "Bench press, Back squat, Barbell row +2 more · 9 sets" (`groupDays`, `daySummary`); tap one to open it. Ten at first, then Show more days.

**Use a past workout** stages selected exercises as blank cards. Exercises already logged or staged on the destination date are unavailable. This leaves completed sessions unchanged.

The dated reference matches the next working set by position on the latest earlier day with that exercise, falling back to its last working set. Drop sets do not advance the count. Tap the reference to see sets from up to five earlier dates. **Use** fills weight and reps, including the bodyweight choice where applicable. Effort, notes and drop flags stay with the original. Only **Add** or Enter logs the recalled set.

Adding sets tells screen readers the exercise, how many sets, the load and the day's set count (`logAddedMessage`).

**Storage**: a day's log is one `workouts` session record, `{ id: "d-YYYY-MM-DD", date, day: "Workout", sets, source: "log" }`, with the same set shape as every session; `date` is local noon that day, or the time of the save when that is earlier (logging this morning), so windows that end now count it. Its day comes from the id (`sessionDay`). Every change rewrites the record with `put`; removing its last set deletes it with `del` (a tombstone), so sync and backups carry edits and deletes like any record. Changes run one after another, each reading the stored record fresh. No store or record shape changed, so there is no database or backup schema bump. Two devices logging the same day before syncing: the newer edit wins the whole day (sync merges per record). PRs, estimated 1RM, the strength trend, sets per muscle, weekly volume, the consistency grid, the CSV and the Today card read day logs like plan sessions.

## Plans & programs

Optional: a Train / Plan toggle (Train when a plan exists, Plan otherwise).

### Plan

Four toggles (goal: strength / muscle / general; 2-6 days a week; equipment: full gym / dumbbells / bodyweight; experience) generate a plan straight away; "Use this plan" saves it. Days per week set the split: 2-3 full body, 4 upper/lower, 5 push/pull/legs plus upper/lower, 6 push/pull/legs twice. Each day is a template of movement patterns; each pattern takes the best exercise the equipment allows, and a repeated day rotates to a variant. The goal sets sets, rep range, reps in reserve (RIR) and rest for main lifts and accessories; beginners get one set fewer, advanced lifters one more accessory set; bodyweight exercises use a higher rep range.

The **volume check** charts planned hard sets per muscle a week (1 per primary muscle, 0.5 per assisting one) against a shaded 10-20 band, and names muscles under or over it. Switching plans keeps logged sessions and drops a session in progress (after a confirm).

### Export & import

The day log’s **Export & import** screen offers **Export CSV** (one row per set: date, session, exercise, pattern, set, weight, reps, rir, e1rm, primary muscles, notation: the set's reps written as in the table below; a session or exercise name that starts with =, +, - or @ gets a leading ' so a spreadsheet keeps it as text) and **Import Liftlog file**.

### Train

The plan's days, with the next one in the rotation marked. Starting a day creates a session in progress (the draft) with a card per exercise:

- **Last** shows the last session's sets of that exercise; **Try** gives the progression suggestion. Set rows are pre-filled with the suggested weight; the reps and RIR placeholders show the targets.
- Progression is double progression: stay at a weight until every set reaches the top of the rep range, then add the exercise's smallest jump; most sets below the range drops about 10%; bodyweight work adds a rep. At the same weight the target is a whole rep more than the best set's whole reps, so after a fractional set (7.4) it suggests 8, not 8.4, never above the top of the range.
- A swap menu offers the other exercises of the same pattern that the plan's equipment allows (the suggestion follows the new exercise).
- The reps box takes the owner's rep notation (below), on a full keyboard; text that does not read as notation gets a red border and cannot be ticked done. The weight box keeps a number with one decimal point (a comma keyboard's "72,5" reads as 72.5) and the RIR box a whole number. In all three boxes full-width digits and signs (a Japanese or Chinese keyboard) read as their ASCII forms, so "８０" is 80 (`cleanSetInput`).
- The check button marks a set done; on an empty row it logs the placeholders. Marking a set done starts the rest timer: a bar above the tabs with +30 s and Skip, vibrating at zero where the phone allows. Screen readers hear the set logged (weight × reps and the rest), and on finish the session's sets and new PRs ([frontend.md](frontend.md#screen-reader-announcements)).
- Every keystroke is saved, so a reload or a closed app keeps the session.
- **Remove last set** offers an Undo bar for a few seconds that puts the set back.
- **Finish and save** keeps rows whose reps read as notation (blank RIR takes the target, or 0 on a hard set; a drop set on an exercise's first row is saved as a normal set), stores the session, moves the rotation on, and shows a summary with sets, load moved, minutes and new PRs. **Discard** drops it.

The Today tab's Workouts card shows today's log in one line with "Log a workout" (or "Open today's log"); with a plan, a small "Start <day> from your plan" link under it, never the main button. A plan session in progress shows "Workout in progress" with Continue instead.

## Progress & records

Sessions (a day log counts as one) in the last 28 days and per week, load moved in the last 7 days against the 7 before, PRs in the last 28 days; then:

- **Strength trend**: the best estimated one-rep max per session for a chosen weighted exercise, with a least-squares trend line (from 3 sessions), the latest, the best and the slope a week with R².
- **Recent PRs**: a session whose best estimated 1RM beats every earlier session of that exercise.
- **Sets per muscle, last 7 days**, with the plan's weekly target as a tick.
- **Weekly volume**: weight × reps per Monday-start week, 12 weeks.
- **Consistency**: a 16-week day grid shaded by sets.
- **History**: the last 20 sessions, each deletable (serialized through the workout write queue, with an Undo bar that restores the deleted session).

Estimated 1RM is Epley, weight × (1 + reps ÷ 30), counting RIR as reps you could have done, with reps plus RIR capped at 15 (a total of 1 or less is the weight itself). Reps may be fractional (7.4 counts as 7.4); extra reps count toward load moved but not toward the 1RM. Imported exercises with a weight show in the trend picker beside the library's weighted ones.

## Rep notation

How the owner writes a set, read by `parseReps` the same way in the reps box and in an imported log (`formatReps` writes it back; the Last line, the CSV's `notation` column and screen reader messages use it):

| Written | Means |
|---------|-------|
| `7.4` | 7 reps and 0.4 of the 8th; `12.55` is 12 and 0.55 of the 13th |
| `7.7H` | H: a hard set, stopped near failure (saved with 0 in reserve) |
| `7+1H` | +1: extra reps after the set (assisted, cheat or rest-pause) |
| `7R`, `7L`, `7RH` | One side only. RH and LH are right and left hand, so `7RH` is not hard; a hard right-hand set is `7HR` |
| `10R:7L` | Each side on its own (the set's reps are the lower side) |
| `d6` | A drop set: lighter weight straight after the set before (a drop on an exercise's first set is saved as a normal set) |
| `7 (slow)` | Text in brackets is a note, `(H)` is hard; a comma reads as a decimal point |

The reps box is strict: any other text is refused. Full-width digits and signs (a Japanese or Chinese keyboard) read as their ASCII forms. An imported log is read leniently, keeping words after the reps as the set's note, but never a second number: "3x10", "8-10" or "12/10" are refused rather than read as 3, 8 or 12 reps. Reps must be above 0 and under 1000.

Genki stores workout loads in pounds and displays them to 0.1 lb. An explicit kg entry is converted to pounds on input. Bodyweight sets (imported) show as `BW`. When a previous set carries the bodyweight flag, the day log offers a checkbox to keep it and enter added load.

## Storage

Finished sessions and day logs are in the `workouts` store; the owner's own exercises (imported with a workout history, names only) are in the `exercises` store (database version 9, backup schema 9); the plan, rotation position, draft, unit, plan form and the chart's exercise are `meta` keys starting `lift` (shapes in [data-flow.md](data-flow.md#store)). All of it is in the JSON backup.

Draft edits save in order, including the final keystroke before Finish. Saving, starting, switching plans, discarding and finishing check the stored plan, rotation and draft against what the person saw. A change in another tab stops the write and asks the person to reopen Workouts.

Finishing commits the session, rotation and cleared draft together. If storage fails, the draft remains available to retry. Workout history imports save exercise names and sessions together. Liftlog imports save the sessions, any new plan and the import marker together.

## Workout history import

The owner's older training log (written in the notation above) comes in as a file, so the data enters only on the owner's devices and travels by sync. Nothing of it is in this repo.

1. On the owner's computer, `node scripts/workout-history.mjs propose <dir>` reads `<dir>/workouts.json` (the log parsed into sessions, exercises and sets) and writes `aliases.proposed.json`: exercise names grouped by spelling, plural, word order and abbreviation ("dumbbell bicep curls" with "dumbbell curl"), never across equipment, with a genki library id where a group is one of the library's exercises, and names that read like notes flagged.
2. The owner checks it and saves it as `aliases.json`: `{ exercises: [{ name, exId?, keys: [names as in the log] }] }`.
3. `node scripts/workout-history.mjs convert <dir>` writes `genki-workout-history.json`. It reads each set's written reps again with `parseReps` (so "9.7" is 9.7 reps), takes weights as pounds unless the log says kg, keeps words around the reps as the set's note (falling back to the log's own parsed columns when the text does not read), marks bodyweight sets, keeps a set counted in plates as weight 0 with a note, drops sets without reps and sessions without sets, and prints the counts (sets kept with a note under `noted`). A set whose reps have a second number ("3x10", "8-10", "12/10": sets x reps, a range, or two sides?) is left out, never guessed and never read from the old parsed columns; the count is under `skipped.unclear` and the first 20 texts under `unclear`, with a warning to rewrite them and convert again. An owner exercise's id is `x-` plus a slug of its name; a name with letters the slug drops (Korean, Japanese, Cyrillic and so on) also gets a short hash of the whole name, so each such name has its own id and a re-run gives the same one. A drop set on an exercise's first set is written as a normal set.
4. In the app, Export & import > **Import workout history** picks that file. `fromHistoryFile` rebuilds every field (ids, dates, numbers, names checked; a drop set must follow a set of the same exercise), then the sessions genki does not have yet are added (by id, so a second import adds nothing) with `source: "history"`, a local-noon date and no minutes, and the exercises they use go to the `exercises` store (only when new or renamed). The message says how many sessions and sets were added and how many were already there, and names the owner exercises the file renamed ("Renamed 1 exercise: Test row is now Test cable row."; the first three, then a count), since a re-run after merging names takes the file's names. The converter now writes `storedUnit: "lb"`. Two older v1 converters used the same `unit` display flag for different stored values. For an unmarked file with new weighted sets, check the first weight against the original log and choose its unit. Closing the sheet cancels the import. If unsure, regenerate the file from the source log.

The converter and the app's **Add "<name>"** make owner exercise ids with the same functions (`exerciseSlug` in `workouts.js`), so a name added on the phone and the same name in a later history file get the same id.

A group with a library id joins that exercise's history, so progression suggestions and PRs see it; the others are the owner's own exercises, named in the `exercises` store (no muscles, so they do not count in sets per muscle).

## Liftlog migration

Liftlog v1 saves all set weights in kilograms, even with pounds selected. Genki converts those loads to pounds once on import. Reimporting skips existing session IDs. For previously imported weights, compare against the original log before correcting a set. There is no safe automatic conversion for unmarked records.

Liftlog kept one JSON object in `localStorage` under `liftlog.v1`, and its backup file is the same object. genki on GitHub Pages shares the website's origin, so it can read that key directly: when it holds sessions genki does not have (or a plan while genki has none), the Workouts tab offers to bring them over. Sessions are added by id (never twice, never replacing genki's); the plan, rotation and unit are taken only when genki has no plan yet. "Not now" or an import hides the offer for good (deleting an imported session does not bring it back); the imported plan is rebuilt field by field (numbers clamped, goal, equipment and level checked against the allowed values), so a hand-edited file cannot inject markup; a Liftlog backup file can still be imported from Export & import. Imported sessions carry `source: "liftlog"`. genki never writes to Liftlog's key. Liftlog's demo data is deliberately not ported: made-up data must never mix with the owner's real data.
