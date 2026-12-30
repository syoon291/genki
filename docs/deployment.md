---
owns:
  - sw.js
  - .github/**
status: current
---

# Deployment

## Targets

GitHub Pages, published by the `Pages` GitHub Actions workflow (`.github/workflows/pages.yml`; the repo's Pages source is set to "GitHub Actions"). The public URL is in `docs/docsic.json` (`release.url`). The repo is public, so its source is readable by anyone, but only the app files are on the site, and no personal data is ever in either.

## CI and build

No compile step. The workflow's build job runs on every pull request and every push to `main`: the unit tests, the fast check, then it copies an explicit list of app files (`index.html`, the JS modules (including `sync.js`, `merge.js`, `sync-view.js`, `contrast.js`, `progress.js`, `progress-view.js`, `trackers.js`, `trackers-view.js`, `notes.js`, `notes-view.js`, `scans.js`, `scans-view.js`, and the accounts modules `account.js`, `account-view.js` and `account-config.js`), `styles.css`, `sw.js`, `manifest.webmanifest`, `icons/`, and `foods/` with the food tables) into `_site/` and uploads it. Docs, tests, scripts and repo tooling are not published.

A merge to `main` is the release: the deploy job publishes that artifact and the site updates within a minute or two. A manual run (`workflow_dispatch`) redeploys main. Pull requests never deploy.

## How updates reach the phone

The service worker (`sw.js`) caches the app shell in `genki-v17` on install. Other Pages apps share the origin's cache storage. Genki reads and writes only its current cache. On activation it removes only earlier numbered Genki caches, leaving newer versions, similar names and other apps' caches intact.

The worker handles GET requests under its registration scope **network first**. It revalidates past Pages' HTTP cache and saves responses with status 200. Sibling sites, sync requests and barcode lookups bypass the worker.

- After 2.5 seconds it serves a cached copy if available. Otherwise it keeps waiting for the network. A late response can still refresh the cache.
- Offline, an uncached navigation falls back to the current shell's `index.html`. If that is missing, or another file has no cached copy, the request fails with a network error.
- After caching the required shell, the worker gives the two food tables five seconds to download. If the download fails, the app still installs. Open **Add food** online to retry. Saved foods remain searchable without the tables.
- The installed app picks up ordinary updates when it opens online. Increase the cache version in `sw.js` when old files must be dropped, for example after removing or renaming a shell file.

User data is in each device's IndexedDB and is untouched by deploys. A store change ships with an upgrade step (see [data-flow.md](data-flow.md#store)), which runs the first time the new code opens.
