---
owns:
  - scripts/**
  - .claude/test-manifest.json
status: current
---

# Local Development

## Prerequisites

- Any static file server. The manifest's dev server uses Python 3's built-in one.
- Node 22 or newer, for the unit tests and the fast check.

Nothing to install for local use: no packages, build, env files or running backend. Test logging and backup with synthetic entries in an unlinked browser profile. Optional [account sync](accounts.md) and [private repository sync](sync.md) are separate integrations; mock them rather than entering live credentials.

## Setup

Clone and serve the repo root. Opening `index.html` straight from disk does not work, because module scripts need an http origin.

## Environment Variables

None.

## Running

Start the static server from `.claude/test-manifest.json` (`devServer`) and open its base URL. Data you enter is saved in that browser's IndexedDB for that origin, so a different port starts empty; use Export / Import in the Data & backup sheet to carry it over. To clear it, delete the site data in the browser's developer tools.

To try it on a phone, serve on your machine and open the machine's LAN address from the phone, or use the live site (see [deployment.md](deployment.md)). The service worker only registers over HTTPS. Use an HTTPS origin to test an installed copy offline; plain HTTP is enough to test local data entry.

## Checking changes

For browser checks, follow the manifest’s `notes` and the [current Today layout](frontend.md#tabs). Test [legacy tracker data](trackers.md#data) with a synthetic backup. Import it, change exercise on the same date, export again and compare the water count and fast records. The retired controls should stay absent.

For date checks, use a synthetic log with gaps across two weeks. Include a recorded zero and a missing value for the same metric on different days. Compare [Progress](progress.md#the-week) with the source logs, then test [midnight rollover](frontend.md#dates-and-unfinished-entries) with an open food sheet and an unfinished workout separately.

Two fast stacks, both in the manifest and both run by CI on every PR:

- **unit**: Node's built-in test runner over `tests/*.test.mjs`. Code that can run without a browser (formats, calculations) goes in its own module so it can be tested here.
- **check** (`scripts/check.mjs`): every script parses, the web manifest is valid and its icons exist, every file `sw.js` precaches exists, every module the app imports is precached, the food tables are well formed and loaded on demand rather than precached, the Pages workflow copies both the shell and runtime food tables into the site, `index.html`'s Content Security Policy keeps `script-src 'self'` and `connect-src 'self' https://api.github.com https://world.openfoodfacts.org` (plus exactly the backend project `account-config.js` names, which may hold only a publishable key: [accounts.md](accounts.md#turned-on-by-config)), the page has no inline or remote script and no inline event handler, only `sync.js` calls the GitHub API, only `account.js` calls the backend, only `openfoodfacts.js` calls Open Food Facts, and the color tokens in `styles.css` meet their contrast floors in all four themes (`scripts/contrast.mjs`; floors in [design-system.md](design-system.md)).

## Food tables

`foods/jp.json` and `foods/us.json` are built files, committed. To rebuild them after a source update, download the three sources named at the top of `scripts/build-foods.mjs` into one folder (the MEXT 2020 sheet as `mext2020.xlsx`, the 2015 English sheet as `mext2015en.xlsx`, the USDA SR Legacy CSV zip unzipped as `sr/`), then run the script from the repo root with that folder as its argument. It needs `unzip` on the path (`scripts/xlsx.mjs` reads the spreadsheets with it) and no packages. Review the diff: one food per line. What the script keeps and why is in [nutrition.md](nutrition.md#food-tables).

`scripts/workout-history.mjs` turns the owner's parsed older workout log into a file the app imports ([workouts.md](workouts.md#workout-history-import)); it makes owner exercise ids with `workouts.js`'s `exerciseSlug`, the same as the app's Add "<name>". It reads and writes only the folder it is given (the owner's data folder, never this repo); its tests use made-up sets.

## Gotchas

- Public repo: test fixtures use made-up values only, never the owner's real data.
- When updating backup or display code, round-trip a synthetic older export with day and fast records. Preserve those records even though Today no longer offers water or fasting controls; check displayed units independently of the stored numbers.
- A new file the app loads must go in three places: the `SHELL` list in `sw.js`, the copy step in the Pages workflow, and (if it is a module) the `MODULES` list in `scripts/check.mjs`. The check catches the first two.
- The worker attempts the food tables as an optional batch during install. The add-food sheet retries on first use. A fresh download is about 1 MB (about 200 KB compressed on Pages).
