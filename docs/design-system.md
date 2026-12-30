---
owns:
  - styles.css
  - icons/**
status: current
---

# Design System

Warm Stone and Slate Blue, built for one-handed use on a phone. All values are CSS custom properties on `:root` in `styles.css`; components use the tokens, never raw colors.

## Color tokens

| Token | Role |
|-------|------|
| `--bg` | Page background (warm stone; matte charcoal in dark mode) |
| `--surface`, `--surface-2` | Cards and the sheet; secondary fills (ghost buttons, icon buttons) |
| `--ink`, `--muted` | Primary text; secondary text, labels and hints |
| `--line` | Card edges and dividers: at least 1.4:1 against the page and the card so a card's edge shows |
| `--field-line` | Borders that outline a control (inputs, selects, the dashed add button, the set check, the danger button), at least 3:1 against every surface |
| `--accent`, `--accent-ink`, `--accent-soft`, `--accent-deep` | Primary buttons, the active tab, the target mark; text on accent; soft accent fills; accent text on a soft accent fill (`.lift-pill`) |
| `--protein`, `--carbs`, `--fat` | Protein, carb and fat figures and bars (calories use the accent) |
| `--good`, `--bad` | Success and error messages |
| `--chart-2` | Secondary chart bars (outside the volume band, past weeks), 3:1 against the card |
| `--warn`, `--warn-soft` | Warnings: the "Storage is unavailable" banner, over-target figures and bars |

Contrast floors, checked in CI by `scripts/contrast.mjs` (part of the fast check) against `--bg`, `--surface` and `--surface-2` in every theme:

| Pairing | Standard | High contrast |
|---------|----------|---------------|
| `--ink`, `--muted` text | 7:1 | 10:1 |
| Colored text (`--accent`, macros, `--good`, `--bad`, `--warn`), also as bar fills | 4.5:1 | 7:1 |
| `--field-line`, `--chart-2` | 3:1 | 4.5:1 |
| `--line` (against page and card) | 1.4:1 | 3:1 |

Plus text on fills: `--accent-ink` on `--accent`, `--accent-deep` on `--accent-soft`, `--ink` on `--accent-soft` / `--warn-soft`, `--warn` on `--warn-soft`. Tune a token by changing its lightness, never its hue, and keep macro figures labelled in words (protein, carbs, fat) so color is never the only cue. A new color pairing gets a row in `scripts/contrast.mjs`.

**High contrast** (`contrast.js`): a per-device setting in the Data & backup sheet (Match phone / On / Off; stored in localStorage, not in backups or sync). Match phone follows `prefers-contrast: more` (iOS Increase Contrast). When on, `<html data-contrast="more">` switches to the stronger token blocks under `:root[data-contrast="more"]`; the light and dark blocks set the same tokens so the dark one fully replaces the light one.

Dark mode follows the system (`prefers-color-scheme: dark`) and redefines the same tokens. `index.html` sets a matching `theme-color` per scheme; `manifest.webmanifest` uses the light background.

Shape and depth: `--radius` for cards, `--shadow` for raised surfaces, `--tabs-h` for the bottom bar height (safe-area insets are added on top). Icons are inline SVG line icons (stroke `currentColor`, 1.8 wide).

## Type

System type follows the browser text size. Screen titles scale with available width, section labels are small and muted, and large readouts use tabular figures.

The main view, sheets and tabs are inline-size containers. Below 18rem, date controls stack, range buttons wrap and paired form fields become a single column. Below 17rem the tabs form two rows. The app measures the tab bar to reserve space for the last field, timer and Undo.

## Components

- **Card** (`.card`); `.empty` for placeholder and empty states; `.warn-card` for warnings.
- **Stat tile** (`.stat` in a `.grid2`): label, big number, hint.
- **Button** (`.btn`, full width, 48px tall; `.ghost` for secondary) and **icon button** (`.icon-btn`, 44px). Every tap target is at least 44px tall (toggles, `.range`, `.link-btn`, `.small-btn`, selects); only `.link-btn.inline` inside running text is exempt.
- **Bottom tabs** (`.tabs`) use four equal columns at regular sizes, with the icon over the label and the active tab in the accent.
- **Sheet** (`dialog` + `.sheet`): bottom sheet on a phone, centered card from 640px; `.facts` for label/value rows and `.msg` (`.good`/`.bad`) for the status line. The general sheet scrolls inside itself up to 92% of the screen height; `.sheet-head .grow` takes a long title between a back and a close button. The Data & backup sheet scrolls the same way; its `.display` (High contrast), Account and Sync sections (`.sync`) sit under a divider with an `h3` heading. The Account section's privacy note is a `details.privacy` (an accent summary row at least 44px tall, the list in `--ink`).
- **Undo bar** (`.undo-bar`): one fixed bar above the tab bar (or pinned to the bottom of an open modal `<dialog>` via `dialog > .undo-bar`) with a message and an Undo button, shown by `offerUndo`.
- **Progress bar** (`.bar`): accent fill for calories, `.protein`, `.carbs` and `.fat` for those macros, `.goal` (good color) for progress to the goal weight, `.over` turns it to the warning color past the target.
- **Day summary** (`.summary`, `.sum-row`, `.sum-big`, `.energy-ring`, `.diary-macros`) and **day navigation** (`.title-row`, `.period-pick`, `.day-nav`, `.day-label`).
- **List rows** (`.entries` with `.entry` or `.result` buttons) show a name and hint on the left, kcal and protein on the right. In Nutrition, `.entry-kcal` uses 1.1875rem, weight 750 and ink with a smaller muted `.unit`. The meal header holds `.meal-add`.
- **Forms** use `.form`, `.field`, `.seg` radio groups, `.check` checkbox rows, `.preview` live results, `.btn.danger` for destructive actions and `.search`. Full-width, left-aligned date inputs use `appearance: none` to fit the iOS grid. The weigh-in row (`.grid2.weigh-fields`) has a 16px column gap. Paired controls align at the top when hints are present and at the bottom otherwise. The fields use `align-content: start` to allow wrapping at 320 px.
- **Sync notice** (`.warn-card.sync-notice`): the Today tab's dismissible "Sync failed" card; text and an Open Sync link button on the left, a transparent `.icon-btn` X on the right.
- **Weight chart** uses a dotted grid, solid measured points, a slate average line with a soft fill and a ring on the latest average. The line and fill break across missing weeks. A slider and step buttons select a reading for the dated edit button. The legend identifies the dashed goal line. The average uses tabular numerals, with separate labels for weekly change and multi-week pace.
- **Workouts** (`.lift-*`): `.lift-ex` exercise cards with `.lift-tip` (last / try) and `.lift-set` rows (set number, weight, reps, RIR inputs, `.lift-check` done button; `.done` tints the row; a reps box whose text is not rep notation gets `aria-invalid` and a 2px `--bad` border), `.lift-notation` the notation hint under the rows, `.lift-pill` small accent badge, `.lift-kpis` number grid, `.lift-list` dashed list, `.lift-plan-day`; bar charts use `.lift-in` (accent) / `.lift-out` (`--chart-2`) / `.lift-band` (the 10-20 band); the trend reuses `.avg-line` and a dashed `.goal-line`. **Day log**: `.lift-log-ex` exercise cards with an `h3.lift-ex-name`, `.lift-log-sets` numbered set rows (`.lift-log-set` buttons, 44px), the `.lift-entry` row (two `.lift-in` labelled boxes, weight and reps, with an `.lift-add` button; `aria-invalid` gives the reps box a 2px `--bad` border), `.lift-add-ex` the dashed add button, `.lift-days` the Earlier list, `.lift-more` the quiet bottom rows (`.entry` with a muted `.chev`), `.lift-other` read-only plan or imported sessions, `.lift-back` the "Workout log" back link, `.lift-pick` the add-exercise sheet's list, `.lift-today` the Today card. **Rest timer** (`.rest-timer`): a dark bar fixed above the tabs with a draining progress line. **Weekly history** (`.weeks` list of `.week` rows: dates and kcal a day, a hint line of macros). **Visually hidden** (`.visually-hidden`) for labels only screen readers need. `.btn:disabled` dims a button.
- **Faster logging**: `.days` fieldset with `.days-row` of seven `.day-tog` buttons (`aria-pressed`, the accent when on; disabled after today), `.meal-item` list rows with a trailing icon button (`.add-one` the one-tap add of a my meal, or a remove button in a recipe), `.meal-actions` (the add button with "Save as meal" beside it), `.more` disclosure (`details`) for the optional nutrients in a `.grid3`, `.pct-line` for the share of today's targets, `fieldset.plain` for a list of checkboxes with a legend.
- **Progress** uses `.modes` for the five views, `.prog` for the card grid, `.week-compare` for the comparison table and `.review-day` for daily summaries. The `.trio`, `.day-row`, `.split-table` and `.export` styles cover summary numbers, daily values, the macro split and CSV export. The chart pairs `.kcal-bar` with a dashed `.target-line`. The `.over` class marks values above the target. Stacked bars use `.seg-carbs`, `.seg-fat` and `.seg-protein`. The `.tick.now` class marks today.
- **Today**: Daily reminder, Weight, Exercise, Workouts and a single Macros card, in that order. The exercise card logs steps or active calories. Warm or cool macro labels pair with explicit nutrient names.
- **Daily reminder** uses a slate card with an expandable title, tip count and two actions. The decorative contours stay inside the right edge (`overflow: clip`, `right: 0`). High contrast hides the decoration. Dark mode uses a low-glare slate surface.
- **Barcode and voice**: `.search-row` the search box with two icon buttons beside it, `.mic` (voice search, the accent while `aria-pressed="true"`, listening) and the barcode button, `.scan-view` the camera picture (black, 4:3, at most 46 % of the screen height) with `.scan-guide` the white guide box (a red center line, the rest dimmed); these are the only fixed colors outside the tokens, since they sit on a camera picture, not on a theme surface.
- Text colors: `.protein-text`, `.carbs-text`, `.fat-text`, `.over-text` (warn), `.good-text`, `.bad-text`, `.warn-text`.

## App icon

`icons/icon.svg` (slate blue rounded square, white ring and dot) with PNG renders at 180, 192 and 512 px. The PNGs are full-bleed slate blue so the 512 one also works as a maskable icon (the ring sits inside the safe zone).

## Voice

Short, plain and friendly. Say what happens ("Import merges the backup with this log"), no exclamation marks, no fitness-bro hype. Targets are guidelines, never medical advice.
