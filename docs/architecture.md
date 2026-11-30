---
owns:
  - index.html
  - manifest.webmanifest
  - package.json
status: current
---

# genki - Architecture

## Overview

genki is a personal nutrition and workout tracker: an installable, offline-capable web app (PWA) built for a phone. It logs food against calorie and protein targets, tracks weigh-ins, and logs workouts day by day (with optional plans), with one shared on-device store. There is no build step: the repo is the website, served by GitHub Pages. Personal data never enters this public repo; it stays in the browser's IndexedDB, in backup files the person keeps, (when the owner turns on sync) in their private repo genki-data, and (for invited people who sign in) in their own account on the owner's backend, where the database shows each person only their own rows ([accounts.md](accounts.md)).

The product plan and its decisions live in the owner's knowledge hub, not here. Built so far: the app shell (four tabs), the store, JSON backup, nutrition (profile, calorie, protein, carb and fat targets, the food log with search over bundled Japanese and US food tables, recently logged, serving sizes and numbers of servings, adding to several days, the share of today's targets, frequently paired foods, quick add, my foods (with an import file), my meals and recipes, optional fiber, sugar and sodium), weigh-ins (7-day average, progress to goal, a chart, CSV import), weekly body scans (an InBody printout's muscle, body fat and more, kept apart from the weigh-ins), and workouts ported from Liftlog (plan templates, set logging pre-filled from last time, a rest timer, PRs, strength trend and volume charts, Liftlog data import, the owner's rep notation (fractional, hard, extra, one-sided and drop sets) and an import of their older workout log), sync to the owner's private GitHub repo (sync now, daily sync, restore on a new phone), a Progress tab (a week's calories, macros, nutrients and weight, foods highest in a macro, a week CSV export), day trackers on the Today tab (fasting with a plan, a live timer, history and a streak; water glasses against a goal; exercise calories and steps with net calories), and coach cards on the Today tab (today against the targets with meal ideas that fit, protein this week, this week against last week, the week's biggest win), and barcode scan (the camera reads the barcode on the phone, Open Food Facts fills in a my food) and voice search in the add sheet.

## System Overview

| Surface | Path | Role |
|---------|------|------|
| Page shell | `index.html` | Header (brand, Data & backup button), the `<main id="view">` the app renders into, the polite live region `#announcer` that speaks view changes to screen readers (see [frontend.md](frontend.md#screen-reader-announcements)), the rest-timer bar, the four-tab bottom bar, the backup sheet `<dialog>`, PWA meta tags, the Content Security Policy meta (see [sync.md](sync.md#content-security-policy)) |
| App logic | `app.js`, `ui.js`, `contrast.js` | Tab routing (URL hash), view rendering, the Data & backup sheet; shared UI helpers and the general sheet; the High contrast setting. See [frontend.md](frontend.md) |
| Nutrition | `nutrition.js`, `foods.js`, `nutrition-view.js`, `mfp.js`, `foods/` | Targets maths and food search (pure, unit-tested), the Nutrition tab and its sheets, the MyFitnessPal import, the bundled food tables. See [nutrition.md](nutrition.md) |
| Barcode and voice | `barcode.js`, `openfoodfacts.js`, `scan-view.js` | The bundled barcode decoder and the Open Food Facts lookup (pure, unit-tested), the scanner screen and voice search. See [nutrition.md](nutrition.md#barcode-scan) |
| Weight | `weight.js`, `weight-view.js`, `scans.js`, `scans-view.js` | Weigh-in maths and CSV parsing (pure, unit-tested), the Today tab's weight card, chart and sheets; body scans (InBody-style printouts, kept apart from the weigh-ins) on the Progress tab. See [weight.md](weight.md) |
| Workouts | `workouts.js`, `workouts-view.js` | Workout maths, rep notation, the Liftlog migration and the workout history import (pure, unit-tested), the Workouts tab (the free-form day log first, plans behind a bottom row), the rest timer and the Today tab's workout card. See [workouts.md](workouts.md) |
| Progress | `progress.js`, `progress-view.js` | Week totals, averages, macro split, foods highest in and the week CSV (pure, unit-tested), the Progress tab. See [progress.md](progress.md) |
| Day trackers | `trackers.js`, `trackers-view.js` | Fasting, water and exercise maths (pure, unit-tested), the Today tab's Fasting, Water and Exercise cards and their sheets. See [trackers.md](trackers.md) |
| Coach cards | `coach.js`, `coach-view.js` | Today against the targets, meal ideas, the week's protein, comparison and biggest win (pure, unit-tested), and the Today tab's two coach cards. See [coach.md](coach.md) |
| Store | `db.js` | IndexedDB wrapper: versioned upgrades, get/put/delete, dump and atomic replace; the separate device-only database for the sync token. See [data-flow.md](data-flow.md) |
| Sync | `sync.js`, `merge.js`, `sync-view.js` | GitHub Contents API calls for `app/latest.json` in the private genki-data repo (pure, unit-tested with a mocked fetch), the record-by-record merge with tombstones (pure), the Sync section of the Data & backup sheet and the daily sync. See [sync.md](sync.md) |
| Accounts | `account.js`, `account-view.js`, `account-config.js` | Invite-only sign-in by emailed code and the account sync (pure, unit-tested with a mocked backend), the Account section of the Data & backup sheet and its daily sync; the config holds only the project address and publishable key. See [accounts.md](accounts.md) |
| Backup format | `backup.js` | Builds and validates the JSON export file; pure functions, unit-tested. See [data-flow.md](data-flow.md) |
| Styles | `styles.css` | Color tokens (light + dark), layout, components. See [design-system.md](design-system.md) |
| Offline + install | `sw.js`, `manifest.webmanifest`, `icons/` | Service worker caches the app for offline use; the manifest and icons make it installable. See [deployment.md](deployment.md) |
| Tests and checks | `tests/`, `scripts/`, `package.json` | Unit tests (Node's built-in runner), a fast repo check (including the color contrast floors), the food-table build script and the workout history converter (run on the owner's computer against their own files); `package.json` has no dependencies and only marks the scripts as ES modules. See [local-dev.md](local-dev.md) |

How they relate: `index.html` loads `styles.css` and `app.js` (an ES module), which imports `db.js`, `backup.js`, `ui.js`, `contrast.js` (the High contrast setting), `mfp.js` (the MyFitnessPal import), `sync-view.js` (which imports `sync.js` and `merge.js`), `account-view.js` (which imports `account.js` and `account-config.js`), `weight-view.js` (which imports `weight.js`), `workouts-view.js` (which imports `workouts.js`), `progress-view.js` (which imports `progress.js` and `scans-view.js`, which imports `scans.js`), `trackers-view.js` (which imports `trackers.js`), `coach-view.js` (which imports `coach.js`) and `nutrition-view.js` (which imports `nutrition.js`, `foods.js`, `scan-view.js` (which imports `barcode.js`) and `openfoodfacts.js`, and fetches the food tables from `foods/` on first use). On start, `app.js` opens the IndexedDB database (creating or upgrading it), renders the tab named in the URL hash, runs the daily sync when it is due, and registers `sw.js` when served over https.

## Repository Layout

```text
.
├── index.html             page shell + PWA meta
├── app.js                 tabs, views, backup sheet
├── ui.js                  shared UI helpers, general sheet
├── contrast.js            High contrast setting (per device)
├── nutrition.js           targets maths (pure, tested)
├── foods.js               food search + units (pure, tested)
├── nutrition-view.js      Nutrition tab, Today tiles, food sheets
├── weight.js              weigh-in maths + CSV (pure, tested)
├── weight-view.js         Today weight card, chart, sheets
├── scans.js               body scan fields + changes (pure, tested)
├── scans-view.js          Body scans card and sheets (Progress)
├── mfp.js                 MyFitnessPal export import (pure, tested)
├── barcode.js             EAN/UPC barcode decoder (pure, tested)
├── openfoodfacts.js       barcode lookup on Open Food Facts (parse tested)
├── scan-view.js           scanner screen, voice search
├── workouts.js            workout maths + Liftlog import (pure, tested)
├── workouts-view.js       Workouts tab, rest timer, Today card
├── progress.js            week totals, split, top foods, CSV (pure, tested)
├── progress-view.js       Progress tab
├── trackers.js            fasting, water, exercise maths (pure, tested)
├── trackers-view.js       Today fasting, water, exercise cards
├── coach.js               coach cards maths and wording (pure, tested)
├── coach-view.js          Today coach cards, one-tap meal ideas
├── foods/                 bundled food tables (built, committed)
├── db.js                  IndexedDB store
├── backup.js              export/import format (pure, tested)
├── sync.js                GitHub sync calls (pure, tested)
├── sync-view.js           Sync section, daily sync
├── merge.js               Sync merge: per-record, newer edit wins, tombstones
├── account.js             account sign-in + sync calls (pure, tested)
├── account-view.js        Account section, daily account sync
├── account-config.js      backend address + publishable key (public)
├── styles.css             design tokens + components
├── sw.js                  service worker (offline cache)
├── manifest.webmanifest   install metadata
├── icons/                 app icons (svg + png sizes)
├── tests/                 unit tests (node --test)
├── scripts/               fast repo check, food-table build, workout history converter
├── package.json           test scripts only, no dependencies
├── .github/workflows/     CI + Pages deploy
├── docs/                  this documentation
├── AGENTS.md              agent orientation (CLAUDE.md links to it)
└── README.md              public face
```

## Tech Stack

- Plain HTML, CSS and JavaScript (ES modules), no framework, no dependencies, no bundler.
- IndexedDB for all user data; JSON export/import for backup; the GitHub Contents API for sync and Open Food Facts for barcode lookups (the only network calls besides this site; a lookup sends only the barcode).
- Service worker + web app manifest for offline use and "Add to Home Screen".
- Node's built-in test runner for unit tests; GitHub Actions for CI; GitHub Pages for hosting.

## Doc Index

| Doc | Scope |
|-----|-------|
| [Frontend](frontend.md) | Tabs, views, the general sheet, the Data & backup sheet |
| [Nutrition](nutrition.md) | Targets, the food log, adding food, the bundled food tables and their sources |
| [Weight](weight.md) | Weigh-ins, the 7-day average, progress to goal, the chart, CSV import, body scans |
| [Workouts](workouts.md) | The free-form day log, plans, set logging and rep notation, progression, PRs and charts, the Liftlog migration, the workout history import |
| [Progress](progress.md) | The Progress tab: week views, foods highest in, the week CSV export |
| [Day trackers](trackers.md) | Fasting (plan, timer, history, streak), water, exercise and net calories |
| [Coach cards](coach.md) | Today against the targets, meal ideas that fit, the week's protein, comparison and biggest win |
| [Data Flow](data-flow.md) | The IndexedDB store, upgrades, the backup file format, export and import, the device-only store |
| [Sync](sync.md) | The token, sync now and the daily sync, restore, the Content Security Policy |
| [Accounts](accounts.md) | Invite-only sign-in by emailed code, the account sync, linking a phone, delete my account, the config and its checks |
| [Design System](design-system.md) | Color tokens, type, components, voice of the copy |
| [Local Development](local-dev.md) | Running it locally, tests, gotchas (exact commands: `.claude/test-manifest.json`) |
| [Deployment](deployment.md) | CI, GitHub Pages, the service worker cache, release behavior |
| [docsic.json](docsic.json) | Machine-read release facts (not a document) |
| [gate.json](gate.json) | Docs gate config: files no doc needs to describe (not a document) |
| [worklog/](worklog/) | Ship log, one entry per PR (written by `/pr-create`) |
