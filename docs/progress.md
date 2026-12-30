---
owns:
  - progress.js
  - progress-view.js
status: current
---

# Progress

The Progress tab (`#progress`) brings food, weigh-ins, exercise, workouts and body scans together by local date. The chosen view, week and "foods highest in" macro live in memory and reset on reload.

| File | Role |
|------|------|
| `progress.js` | Pure maths, unit-tested in `tests/progress.test.mjs`: the week's daily totals, averages, macro split, foods highest in a macro, the week CSV, the screen-reader message |
| `progress-view.js` | The tab: week navigation, the view switcher, the cards and charts, the CSV download |

## The week

Weeks run Monday to Sunday (`weekDays()` in `nutrition.js`). Use the [date controls](frontend.md#dates-and-unfinished-entries) to select the week containing a date. Overview compares Monday through today with the same weekdays one week earlier. For past weeks it compares all seven days.

Each metric shows its own count of logged days. Weight, calories, protein, steps and exercise calories are daily averages. Sets are totals. A recorded zero counts, a dash means no record, and body scans never count as weigh-ins. Fiber, sugar and sodium use only days with known values.

**Review a day** in Overview and the day rows in Calories open a fresh summary through today. Choose weight or exercise to open its editor, or Nutrition or Workouts to open the corresponding log on that date.

## Views

A five-button switcher (`aria-pressed`): Overview, Calories, Macros, Nutrients, Weight.

| View | What it shows |
|------|---------------|
| Overview | Week comparison, selected week's scan summary, day review and, when food is logged, calories and macro averages |
| Calories | The calorie card plus each day's kcal and how far over or under the target it was, and the week total |
| Macros | The daily split as stacked bars (carbs, fat, protein share of each day's calories, always adding up to 100 %, with left axis margin wide enough for the `100%` tick at 320 px), a table of the average split against the target split (`macroTargets()` percents), and **foods highest in** carbs, fat or protein: the top five foods by grams that week. Foods are grouped by the food they were logged from (`logKey()`); imported MyFitnessPal entries are one meal's total each, so each stays one item and shows its day |
| Nutrients | Daily averages of calories, protein, carbs and fat against the targets, then fiber, sugar and sodium where the week's foods list them (my foods, recipes and MyFitnessPal imports carry them when entered or in the export; the bundled tables carry none, so the screen says the real amounts may be higher) |
| Weight | Selected week's average and change over matching weekdays, days logged and daily readings. Tap a date through today to log or edit a weigh-in. Overall shows the starting average, latest rolling average and change, followed by [Body scans](weight.md#body-scans). |

Without a profile the targets, target lines and over/under figures are left out and a hint points to the Nutrition tab's profile.

## Export (CSV)

**Export week (CSV)** at the bottom of every view downloads `genki-week-<monday>.csv`: a header `date,kcal,protein_g,carbs_g,fat_g,fiber_g` and one row a day, Monday first. kcal is whole, grams have one decimal. A day with nothing logged has empty cells, and fiber is empty when none of the day's foods list it. The button is off when the week has nothing logged. On the installed iPhone app the download opens the share sheet, so the file can go to Files or a message.
