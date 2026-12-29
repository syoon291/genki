// The Sync section of the Data & backup sheet, and the once-a-day auto-sync.
// The token and the sync state live in the device-only database (db.js
// getDevice/setDevice), never in the stores a backup carries.
import * as db from "./db.js";
import { buildBackup, parseBackup } from "./backup.js";
import { mergeStores, diffStores, recordCount } from "./merge.js";
import { esc } from "./ui.js";
import { REPO, PATH, checkAccess, fetchRemote, mergeSync, syncDue, looksLikeToken } from "./sync.js";

// Device keys: syncToken, syncSha (the file version this device last wrote or
// restored: set means this device is linked and may auto-sync), lastSyncedAt,
// lastSyncError, syncNoticeHidden (the Today notice for lastSyncError was
// dismissed; cleared by the next automatic failure, so a new failure shows again).
let busy = false;
let note = { msg: "", tone: "" };
let rerender = () => {};
let onRestored = () => {};

export function setSyncHooks({ rerender: r, restored }) {
  if (r) rerender = r;
  if (restored) onRestored = restored;
}

export function clearSyncNote() { note = { msg: "", tone: "" }; }

const say = (msg, tone = "") => { note = { msg, tone }; };

function fmt(iso) {
  return iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "never";
}

export async function syncSection() {
  let token = null, lastSyncedAt = null, lastError = null, linked = false;
  try {
    token = await db.getDevice("syncToken", null);
    lastSyncedAt = await db.getDevice("lastSyncedAt", null);
    lastError = await db.getDevice("lastSyncError", null);
    linked = !!(await db.getDevice("syncSha", null));
  } catch (e) {
    return `<section class="sync" aria-labelledby="sync-title"><h3 id="sync-title">Sync</h3><p class="msg bad" role="status">${esc(`Sync is unavailable: ${e.message}`)}</p></section>`;
  }
  const status = `<p class="msg ${note.tone}" role="status">${esc(busy ? "Working…" : note.msg)}</p>`;
  if (!token) {
    return `
    <section class="sync" aria-labelledby="sync-title">
      <h3 id="sync-title">Sync</h3>
      <p class="hint">Keep a copy in your private GitHub repo ${esc(REPO)} (file ${esc(PATH)}). Paste a fine-grained token that can reach only genki-data, with Contents read and write. It stays on this device and is never part of a backup.</p>
      <form class="stack" data-form="sync-token">
        <label class="field"><span>GitHub token</span>
          <input type="password" name="token" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…" required>
        </label>
        <button type="submit" class="btn ghost"${busy ? " disabled" : ""}>Save token</button>
      </form>
      ${status}
    </section>`;
  }
  return `
    <section class="sync" aria-labelledby="sync-title">
      <h3 id="sync-title">Sync</h3>
      <dl class="facts">
        <div><dt>Syncs to</dt><dd>${esc(REPO)}</dd></div>
        <div><dt>Last synced</dt><dd>${esc(fmt(lastSyncedAt))}</dd></div>
      </dl>
      ${lastError ? `<p class="hint">Last automatic sync failed: ${esc(lastError)}</p>` : ""}
      ${linked ? `<p class="hint">Syncs on its own once a day when you open genki. A sync merges: records from both sides are kept, the newer edit wins, and deletes carry over.</p>` : `<p class="hint">Sync now or restore once to turn on the daily sync.</p>`}
      <div class="stack">
        <button type="button" class="btn" data-act="sync-now"${busy ? " disabled" : ""}>Sync now</button>
        <button type="button" class="btn ghost" data-act="sync-restore"${busy ? " disabled" : ""}>Restore from genki-data…</button>
        <button type="button" class="btn ghost" data-act="sync-forget"${busy ? " disabled" : ""}>Remove token</button>
      </div>
      ${status}
    </section>`;
}

async function run(job) {
  if (busy) return;
  busy = true;
  say("");
  rerender();
  try { await job(await db.syncGuard()); }
  catch (e) { say(e.message, "bad"); }
  finally { busy = false; rerender(); }
}

export function handleSyncSubmit(form) {
  if (form.dataset.form !== "sync-token") return false;
  const input = form.elements.token;
  const token = input.value.trim();
  if (busy) return true;
  input.value = "";
  run(async (guard) => {
    if (!looksLikeToken(token)) { say("That does not look like a fine-grained GitHub token (github_pat_…). Classic ghp_ tokens are not accepted.", "bad"); return; }
    const access = await checkAccess(token, guard.fetch);
    if (!access.private) { say("genki-data is not a private repo. Make it private before syncing to it.", "bad"); return; }
    await guard.write({ syncToken: token, syncSha: null, lastSyncError: null });
    let remote;
    try { remote = await fetchRemote(token, guard.fetch); }
    catch (e) { say(`Token saved, but could not read genki-data yet: ${e.message}`, "bad"); return; }
    say(remote ? "Token saved. genki-data already has a backup: sync now to merge it with the data on this device." : "Token saved. Sync now to make the first copy.", "good");
  });
  return true;
}

export function handleSyncAct(act) {
  if (act === "sync-now") { run(guard => syncNow(guard, { interactive: true })); return true; }
  if (act === "sync-restore") { run(restore); return true; }
  if (act === "sync-forget") {
    run(async (guard) => {
      if (!confirm("Remove the GitHub token from this device? The copy in genki-data stays.")) return;
      await guard.write({ syncToken: null, syncSha: null, lastSyncedAt: null, lastSyncError: null, syncNoticeHidden: null });
      say("Token removed.", "good");
    });
    return true;
  }
  return false;
}

function summary(backup) {
  const total = recordCount(backup.stores);
  const when = backup.exportedAt ? ` from ${fmt(backup.exportedAt)}` : "";
  return { total, when };
}

// Merge this device's data with app/latest.json record by record (merge.js),
// write the merged copy back and apply it here. A device that is not linked
// yet (never synced or restored here) asks before merging into a file already
// there, so a fresh phone never touches the real copy unasked.
async function syncNow(guard, { interactive }) {
  const token = guard.token;
  if (!token) throw new Error("No token saved.");
  if (!(await db.getDevice("syncSha", null))) {
    if (!interactive) return;
    const remote = await fetchRemote(token, guard.fetch);
    if (remote) {
      const parsed = parseBackup(remote.text, await db.storeNames(), db.KEY_PATHS);
      const what = parsed.ok ? (({ total, when }) => `${when} (${total} records)`)(summary(parsed.backup)) : "";
      if (!confirm(`genki-data already has a backup${what}. Merge it with the data on this device? Records from both are kept; where both have the same one, the newer edit wins.`)) { say("Sync cancelled. Nothing changed."); return; }
    }
  }
  const now = new Date();
  const names = await db.storeNames();
  const local = await db.dumpAll(guard.era);
  let merged = local;
  const { sha } = await mergeSync(token, (remote) => {
    merged = local;
    if (remote) {
      const parsed = parseBackup(remote.text, names, db.KEY_PATHS);
      // Never write over a copy this app cannot read (corrupt, or from a newer genki).
      if (!parsed.ok) throw new Error(`The copy in genki-data cannot be used: ${parsed.error} Nothing was changed.`);
      merged = mergeStores(local, parsed.backup.stores, db.KEY_PATHS);
    }
    return JSON.stringify(buildBackup(merged, now), null, 2);
  }, { fetchFn: guard.fetch, message: `genki sync ${now.toISOString()}` });
  // genki-data has the merged copy now: record its version before applying it here.
  await guard.write({ syncSha: sha });
  let applied, skipped;
  try {
    ({ applied, skipped } = await db.applyChanges(diffStores(local, merged, db.KEY_PATHS), guard.era));
  } catch (e) {
    // Not marked synced, so the next open syncs again and applies the merge.
    throw new Error(`Saved to genki-data, but this device could not be updated: ${e.message} Sync again to finish.`);
  }
  if (applied) onRestored();
  // A record edited while syncing was left as it is here; leave the device
  // unmarked so the next open syncs again and sends that edit out.
  await guard.write({ lastSyncError: null, ...(!skipped && { lastSyncedAt: now.toISOString() }) });
  const n = `${applied} ${applied === 1 ? "record" : "records"}`;
  say(`Synced.${applied ? ` ${n} updated from genki-data.` : ""}${skipped ? " Some records changed while syncing; they go out on the next sync." : ""}`, "good");
}

async function restore(guard) {
  const token = guard.token;
  if (!token) throw new Error("No token saved.");
  const remote = await fetchRemote(token, guard.fetch);
  if (!remote) { say("genki-data has no backup yet. Sync now to make the first copy.", "bad"); return; }
  await guard.check();
  const parsed = parseBackup(remote.text, await db.storeNames(), db.KEY_PATHS);
  if (!parsed.ok) { say(`The copy in genki-data cannot be used: ${parsed.error}`, "bad"); return; }
  const { total, when } = summary(parsed.backup);
  const confirmed = await db.dumpAll(guard.era);
  if (!confirm(`Replace the data on this device with the genki-data backup${when} (${total} records)? This cannot be undone.`)) { say("Restore cancelled. Nothing changed."); return; }
  await guard.check();
  await db.replaceAll(parsed.backup.stores, guard.era, confirmed);
  // The data is replaced from here on: show it even if the sync state cannot be saved.
  onRestored();
  try { await db.setMeta("lastImportAt", new Date().toISOString()); } catch (e) { console.warn("genki: could not record the import time", e); }
  try {
    await guard.write({ syncSha: remote.sha, lastSyncedAt: new Date().toISOString(), lastSyncError: null });
  } catch (e) {
    say(`Restored ${total} records, but could not save the sync state: ${e.message}`, "bad");
    return;
  }
  say(`Restored ${total} records.`, "good");
}

// The Today tab's notice for a failed automatic sync: shown until a sync
// succeeds or it is dismissed. Empty when there is nothing to show.
export async function syncErrorNotice() {
  let error = null, hidden = false;
  try {
    const [err, hid] = await Promise.all([
      db.getDevice("lastSyncError", null),
      db.getDevice("syncNoticeHidden", false),
    ]);
    error = err;
    hidden = !!hid;
  } catch (e) { console.warn("genki: could not read the sync state", e); return ""; }
  if (!error || hidden) return "";
  return `
    <div class="card warn-card sync-notice" role="status">
      <div>
        <strong>Sync failed.</strong> <span class="small">${esc(error)}</span>
        <button type="button" class="link-btn" data-act="sync-notice-open">Open Sync</button>
      </div>
      <button type="button" class="icon-btn" data-act="sync-notice-hide" aria-label="Dismiss sync notice"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </div>`;
}

export async function hideSyncNotice() {
  await db.setDevice("syncNoticeHidden", true);
}

// On open: a linked device with a token syncs once a local day, quietly.
// A failure is kept to show in the Sync section and on Today, never thrown.
export async function autoSync(now = new Date()) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  let guard;
  try {
    guard = await db.syncGuard();
    const sha = await db.getDevice("syncSha", null);
    if (!guard.token || !sha || !syncDue(await db.getDevice("lastSyncedAt", null), now)) return;
    if (busy) return;
    busy = true;
    try { await syncNow(guard, { interactive: false }); }
    finally { busy = false; }
  } catch (e) {
    if (!guard) { console.warn("genki: sync storage unavailable", e); return; }
    try { await guard.write({ lastSyncError: e.message, syncNoticeHidden: null }); }
    catch { /* A late callback must not restore status for a removed link. */ }
  }
  note = { msg: "", tone: "" };
  try { await rerender(); } catch (e) { console.warn("genki: could not redraw after the sync", e); }
}
