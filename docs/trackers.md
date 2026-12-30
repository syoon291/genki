---
owns:
  - trackers.js
  - trackers-view.js
status: current
---

# Day trackers

Today shows Exercise between Weight and Workouts. `trackers-view.js` renders the card, exercise sheet and Nutrition summary line. `trackers.js` holds the calculations and legacy helpers, tested in `tests/trackers.test.mjs`.

## Exercise

**Log exercise** or **Change** opens a sheet for calories burned and steps. Today shows calories burned first, or steps when only steps are logged. Today and Nutrition show net calories (food minus exercise) only when both food and exercise calories are recorded. From [Progress](progress.md#the-week), a day's exercise action opens the same sheet for that date. The profile's activity level already counts everyday movement, so logging exercise leaves the targets unchanged. Clearing exercise preserves any previous water record. Undo restores the cleared calories and steps unless someone has logged new exercise in the meantime.

The MyFitnessPal import reads the Exercise-Summary file too: each day's exercise calories and steps are added up and fill days that have no exercise yet (marked `exerciseSource: "mfp"`; saving the day by hand drops the mark). See [nutrition.md](nutrition.md#myfitnesspal-import).

Saving or clearing exercise announces the change through the polite live region (`exerciseMessage` in `trackers.js`).

## Data

Keep both [stores](data-flow.md#store) in backups, restores and sync. Exercise uses `days`, keyed by local date. The former Fasting and Water controls are absent from Today.

## Fasting

Older backups can contain completed or still-open records in `fasts`, keyed by id, and the plan in `meta.fastPlan`. An open record has a null end time.

## Water

Legacy glass counts share the exercise record in `days.water`. Editing or clearing exercise preserves the count. Older backups can also contain the goal in `meta.waterGoal`.
