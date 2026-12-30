---
owns:
  - weight.js
  - weight-view.js
  - tests/instrument-view.test.mjs
  - scans.js
  - scans-view.js
status: current
---

# Weight

The weight card below Today's daily tip shows the 7-day average, change from last week, progress to the goal weight and a chart. Today and Progress share the lb/kg display choice (default lb). The editor and stored weigh-ins always use kg.

| File | Role |
|------|------|
| `weight.js` | 7-day average, weekly change, goal progress, chart axis, CSV parsing. Pure, unit-tested (`tests/weight.test.mjs`) |
| `weight-view.js` | The weight card and chart, the log, history and CSV import sheets |
| `scans.js` | Body scans: the fields, form parsing with lb/kg, the change between scans. Pure, unit-tested (`tests/scans.test.mjs`) |
| `scans-view.js` | The Body scans card on the Progress tab's Weight view, the add/edit and history sheets |

## Weigh-ins

A weigh-in is one weight in kg for one local day (store `weighIns`, keyed by the day; shape in [data-flow.md](data-flow.md#store)). There is at most one per day: logging a day that has one replaces it. Weights must be 30-300 kg (the profile's bounds), rounded to 0.1 kg; days in the future are refused. lb is shown beside kg.

- **Log weight** (card and history): a day (today by default) and a weight, side by side with a wider gap between the fields. Opened on a day that has one, it edits it and offers Delete, which asks to confirm (naming the day and weight) first and then offers an Undo bar (`offerUndo`) that restores the weigh-in (unless that day was re-logged), re-syncs the profile's 7-day average, and refreshes History if still open; moving it to another day replaces that day's.
- **History**: every weigh-in, newest first, with the 7-day average on that day. Tap one to edit or delete it.
- Saving or deleting a weigh-in tells screen readers the new 7-day average ([frontend.md](frontend.md#screen-reader-announcements)).

## The numbers

- **7-day average** for a day: the mean of the weigh-ins in the 7 calendar days ending on it (missing days are skipped, not filled). The card's headline is the average ending on the latest weigh-in.
- **Change vs last week**: that average minus the average ending 7 days before the latest weigh-in; shown once both weeks have weigh-ins. It is green when it moves toward the goal.
- **Progress**: from a start weight (the average over the first 7 days of weigh-ins) to the profile's goal weight, measured with the current average: kg lost, kg to go, and a bar (0-100 %). It works for a goal above the start too. Without a goal weight the card links to the profile instead.

## Chart

The inline SVG marks each measurement with a solid dot. A slate line traces the average, with a shaded area between observations and a ring around the latest average. A dashed green line shows the goal weight, labeled in the legend. A target date adds a dotted plan line from the starting average to the goal. A single observation has a marker and no trend line.

The ranges span 1 month (30 days), 3 months (91 days) or All time (first weigh-in to latest, extended to the target date when later). The vertical axis covers at least two display units, steps in round numbers and keeps the goal in view. The chart has a text summary for screen readers.

The default range is one month when the first and latest weigh-ins are less than 60 days apart, otherwise three months. The line and fill break when readings are more than seven days apart.

Drag across the chart, use the arrow keys or step with the previous and next buttons to inspect actual weigh-ins. The readout gives the date, measurement, rolling average and number of days logged in that seven-day window. Tap it to edit that date. A vertical swipe scrolls the page.

## CSV import

From the empty card or the history sheet. One `date,weight_kg` row per line, for example `2026-01-05,80.4`; an optional header row (a first line not starting with a digit), dates as `YYYY-MM-DD` (or `YYYY/MM/DD`), commas, semicolons or tabs (a row split by semicolons or tabs may use a decimal comma, e.g. `2026-01-05;80,4`), quotes, a BOM and Windows line ends are all accepted; blank lines and `#` lines are ignored. Bad rows (not a real date, no weight, a weight outside 30-300 kg) are skipped with their line number; when a day appears twice the later row wins; future days are skipped. A confirm prompt says how many weigh-ins will be added, over which days, how many replace days already logged, and what was skipped. The import adds to the existing weigh-ins (it never clears them), in one transaction.

## MyFitnessPal weights

The MyFitnessPal import (Data & backup sheet) brings weights from the export's Measurement-Summary file: lb converted to kg, and only on days with no weigh-in, so it never replaces one. Details in [nutrition.md](nutrition.md#myfitnesspal-import). `weightImportRows` calculates the new profile weight for both CSV imports, counting a replaced date once. The profile and imported data commit together.

Moving a weigh-in or body scan saves the replacement and deletes the old key in one transaction. A changed original or storage failure leaves the original in place.

## Profile weight

Every weigh-in change (log, edit, delete, import) sets the profile's `weightKg` to the latest 7-day average, rounded to 0.1 kg, so the calorie, protein, carb and fat targets ([nutrition.md](nutrition.md#targets)) follow the trend. Editing the profile's weight by hand still works, until the next weigh-in change rewrites it. Without a saved profile nothing is written.

## Body scans

A body scan records one InBody-style printout in the [bodyScans store](data-flow.md#store), introduced in version 10. Add scans under Progress → Weight → **Body scans**. Overview shows a one-line summary of scans in the selected week.

- **Kept apart from the weigh-ins.** A scan's weight is taken in clothes and at any time of day, so it is never written to `weighIns`, the 7-day average, the chart or the profile weight. The card instead says how far the scan read above that day's morning weigh-in, when there is one.
- **What it records**: weight, skeletal muscle mass, body fat mass, percent body fat, visceral fat area (cm²), basal metabolic rate (kcal), lean body mass and ECW/TBW. Only the weight is required; a box left empty is stored as null. Masses are typed in lb or kg (the printout's unit, remembered per device in meta `scanUnit`) and stored in kg with 3 decimals so a typed lb value reads back exactly.
- **One per day and time**: the id is `scan-<date>` or `scan-<date>T<HH:MM>`; saving onto an existing one asks before replacing it.
- **The card**: the latest scan's muscle, body fat % and fat mass in large type, then the other fields, each with its change since the previous scan. A change is green when it moves the good way (more muscle or lean mass, less fat, body fat % or visceral fat); weight, BMR and ECW/TBW are never coloured. Add scan, and All scans (newest first; tap one to edit or delete it; delete asks to confirm and offers an Undo bar that restores the scan and refreshes History if still open).
- Saving tells screen readers the muscle and body fat % and their change.
