// The Account section of the Data & backup sheet: sign in with an emailed
// code, sync to the account, sign out, delete the account; and the
// once-a-day account sync on open. The session and the account sync state
// live in the device-only database (db.js getDevice/setDevice), never in the
// stores a backup carries.
import * as db from "./db.js";
import { diffStores, recordCount } from "./merge.js";
import { esc } from "./ui.js";
import { syncDue } from "./sync.js";
import { ACCOUNT_URL, ACCOUNT_KEY } from "./account-config.js";
import { configured, sendCode, verifyCode, refreshSession, sessionFromLink, needsRefresh, signOut, deleteAccount, cloudSync, looksLikeEmail, looksLikeCode } from "./account.js";

const CFG = { url: ACCOUNT_URL, key: ACCOUNT_KEY };
export const accountsOn = () => configured(CFG);

// Device keys: accountSession ({ accessToken, refreshToken, expiresAt, user:
// { id, email } }), accountOwner (the id of the account this device's data
// was synced with: set means linked, and no other account may sync it),
// accountLastSyncedAt, accountSyncError, accountNoticeHidden.
let busy = false;
let note = { msg: "", tone: "" };
let pendingEmail = "";
let rerender = () => {};
let onRestored = () => {};
let onErased = () => {};
let erased = false;

export function setAccountHooks({ rerender: r, restored, erased: afterErase }) {
  if (r) rerender = r;
  if (restored) onRestored = restored;
  if (afterErase) onErased = afterErase;
}

export function clearAccountNote() { note = { msg: "", tone: "" }; }
const say = (msg, tone = "") => { note = { msg, tone }; };
const fmt = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "never");

// The privacy note, shown before the first sign-in (the backend repo's
// PRIVACY.md, in short).
const PRIVACY = `
  <details class="privacy">
    <summary>What genki keeps about you</summary>
    <ul>
      <li><strong>Your email address</strong>, to sign in. No passwords: you get a code by email.</li>
      <li><strong>What you log yourself</strong>: food, weight, workouts and the day trackers, and your profile if you fill it in (sex, year of birth, height, weight, goal and activity level, used for your targets). Nothing else: no name, phone number, location or contacts.</li>
      <li><strong>Sign-in records</strong> the sign-in service keeps for security: when you signed in, your IP address and kind of browser.</li>
      <li><strong>Who can see it:</strong> only you, through the app; the database refuses your entries to anyone else signed in. The owner, who invited you, runs the database, so they could technically look, and they won't.</li>
      <li><strong>Where:</strong> on your phone, in a database run by Supabase in Tokyo, Japan, and in any encrypted backups. Only the owner can open those backups.</li>
      <li><strong>No ads, analytics or trackers.</strong></li>
      <li><strong>Export</strong> your data any time (Export backup, above). <strong>Delete my account</strong> removes your account and its data from all apps on this service. Copies on your devices can remain. Encrypted backups normally expire after 14 days. Delayed backups can extend that window.</li>
    </ul>
  </details>`;

async function state() {
  return {
    session: await db.getDevice("accountSession", null),
    owner: await db.getDevice("accountOwner", null),
    lastSyncedAt: await db.getDevice("accountLastSyncedAt", null),
    lastError: await db.getDevice("accountSyncError", null),
  };
}

export async function accountSection() {
  if (!accountsOn()) return "";
  let s;
  try { s = await state(); }
  catch (e) { return `<section class="sync" aria-labelledby="account-title"><h3 id="account-title">Account</h3><p class="msg bad" role="status">${esc(`Accounts are unavailable: ${e.message}`)}</p></section>`; }
  const status = `<p class="msg ${note.tone}" role="status">${esc(busy ? "Working…" : note.msg)}</p>`;
  const off = busy ? " disabled" : "";
  if (!s.session) {
    if (pendingEmail) {
      return `
    <section class="sync" aria-labelledby="account-title">
      <h3 id="account-title">Account</h3>
      <p class="hint">Type the 6-digit code sent to ${esc(pendingEmail)}. It works once, for an hour.</p>
      <form class="stack" data-form="account-code">
        <label class="field"><span>Code</span>
          <input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>
        </label>
        <button type="submit" class="btn"${off}>Sign in</button>
      </form>
      <div class="stack">
        <button type="button" class="btn ghost" data-act="account-resend"${off}>Send a new code</button>
        <button type="button" class="btn ghost" data-act="account-other"${off}>Use a different email</button>
      </div>
      ${status}
    </section>`;
    }
    return `
    <section class="sync" aria-labelledby="account-title">
      <h3 id="account-title">Account</h3>
      <p class="hint">Sign in with the email the owner invited, and genki keeps your data in your account as well as on this phone, so a new phone can get it back. Invite only: no password, no sign-up.</p>
      ${PRIVACY}
      <form class="stack" data-form="account-email">
        <label class="field"><span>Email</span>
          <input type="email" name="email" autocomplete="email" autocapitalize="off" spellcheck="false" required>
        </label>
        <label class="check"><input type="checkbox" name="ok" required> I've read what genki keeps about me</label>
        <button type="submit" class="btn"${off}>Email me a code</button>
      </form>
      ${status}
    </section>`;
  }
  const other = s.owner && s.owner !== s.session.user.id;
  return `
    <section class="sync" aria-labelledby="account-title">
      <h3 id="account-title">Account</h3>
      <dl class="facts">
        <div><dt>Signed in as</dt><dd>${esc(s.session.user.email || "your account")}</dd></div>
        <div><dt>Last synced</dt><dd>${esc(fmt(s.lastSyncedAt))}</dd></div>
      </dl>
      ${other ? `<p class="hint">The data on this phone was synced with a different account, so it is not sent to this one. Sign back in to the other account to sync first. Erasing this phone loses unsynced edits.</p>` : ""}
      ${s.lastError ? `<p class="hint">Last automatic sync failed: ${esc(s.lastError)}</p>` : ""}
      ${!other && s.owner ? `<p class="hint">Syncs on its own once a day when you open genki. A sync merges: records from both sides are kept, the newer edit wins, and deletes carry over.</p>` : ""}
      ${!other && !s.owner ? `<p class="hint">Sync now once to send this phone's data to your account and turn on the daily sync.</p>` : ""}
      <div class="stack">
        ${other ? `<button type="button" class="btn" data-act="account-erase"${off}>Erase this phone's data…</button>` : `<button type="button" class="btn" data-act="account-sync"${off}>Sync now</button>`}
        <button type="button" class="btn ghost" data-act="account-signout"${off}>Sign out</button>
        <button type="button" class="btn danger" data-act="account-delete"${off}>Delete my account…</button>
      </div>
      ${PRIVACY}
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
  finally {
    busy = false;
    if (erased) { erased = false; onErased(); }
    rerender();
  }
}

// ---------- session ----------

async function refresh(guard, previous) {
  await guard.check();
  if (guard.session.refreshToken !== previous.refreshToken) return guard.session;
  let next;
  try { next = await refreshSession(CFG, previous, guard.fetch); }
  catch (e) {
    await guard.check();
    if (guard.session.refreshToken !== previous.refreshToken) return guard.session;
    if ([400, 401, 403].includes(e.status)) await guard.write({ accountSession: null }, previous.refreshToken);
    throw e;
  }
  if (next.user.id !== previous.user.id) throw new Error("Sign in again before syncing.");
  await guard.check();
  if (guard.session.refreshToken !== previous.refreshToken) return guard.session;
  await guard.write({ accountSession: next }, previous.refreshToken);
  return next;
}

async function withSession(guard, fn) {
  await guard.check();
  let session = guard.session;
  if (!session) throw new Error("You are signed out. Sign in again.");
  if (needsRefresh(session)) session = await refresh(guard, session);
  try { return await fn(session); }
  catch (e) {
    if (e.status !== 401) throw e;
    return fn(await refresh(guard, session));
  }
}

async function signedIn(guard, session) {
  await guard.write({ accountSession: session });
  pendingEmail = "";
  if (guard.owner && guard.owner !== session.user.id) { say("Signed in. This phone's data belongs to another account, so it was not synced.", "good"); return; }
  await accountSync(guard, { interactive: true, fresh: true });
}

// ---------- actions ----------

export function handleAccountSubmit(form) {
  const kind = form.dataset.form;
  if (kind === "account-email") {
    const email = form.elements.email.value.trim().toLowerCase();
    run(async (guard) => {
      if (!looksLikeEmail(email)) { say("That does not look like an email address.", "bad"); return; }
      await sendCode(CFG, email, guard.fetch);
      pendingEmail = email;
      say("Code sent. Check your email.", "good");
    });
    return true;
  }
  if (kind === "account-code") {
    const code = form.elements.code.value.replace(/\s/g, "");
    run(async (guard) => {
      if (!looksLikeCode(code)) { say("The code is 6 digits.", "bad"); return; }
      await signedIn(guard, await verifyCode(CFG, pendingEmail, code, guard.fetch));
    });
    return true;
  }
  return false;
}

export function handleAccountAct(act) {
  if (act === "account-resend") { run(async (guard) => { await sendCode(CFG, pendingEmail, guard.fetch); say("New code sent.", "good"); }); return true; }
  if (act === "account-other") { pendingEmail = ""; say(""); rerender(); return true; }
  if (act === "account-sync") { run(guard => accountSync(guard, { interactive: true })); return true; }
  if (act === "account-erase") { run(eraseForThisAccount); return true; }
  if (act === "account-signout") {
    run(async (guard) => {
      if (!confirm("Sign out? genki's data stays on this phone, and only this account can sync it again.")) return;
      const session = guard.session;
      if (!session) throw new Error("Already signed out. Reload genki.");
      const linked = guard.owner === session.user.id;
      // Send the latest edits up first, so the account's copy is current
      // before an erase below.
      let synced;
      if (linked) {
        try { synced = await accountSync(guard, { interactive: false }); }
        catch (e) { console.warn("genki: last sync before sign-out failed", e.message); }
      }
      await guard.check();
      const current = guard.session;
      // Best effort: the sign-in is forgotten here even if the server cannot be reached.
      if (current) await signOut(CFG, current, guard.fetch).catch((e) => console.warn("genki: sign-out did not reach the server", e.message));
      await guard.write({ accountSession: null, accountSyncError: null, accountNoticeHidden: null });
      const confirmed = await db.dumpAll(guard.era);
      const changed = synced && diffStores(synced, confirmed, db.KEY_PATHS).length;
      const keeps = changed ? "changes since the last sync are only on this phone and would be lost"
        : synced ? "your account keeps its copy"
        : linked ? "the last sync failed, so unsynced edits would be lost"
        : "this phone's data was never sent to your account, so erasing it loses it";
      // A shared phone: the next person should not be able to read this one's log.
      if (confirm(`Signed out. Also erase genki's data on this phone? Do this if someone else uses this phone: ${keeps}.`)) {
        await eraseLocal(guard, confirmed);
        say("Signed out, and this phone's data erased.", "good");
      } else {
        say("Signed out.", "good");
      }
    });
    return true;
  }
  if (act === "account-delete") { run(deleteMine); return true; }
  return false;
}

async function eraseLocal(guard, confirmed) {
  // Revoke the device link before touching personal records. Keep the owner
  // until the clear and marker rotation have both committed.
  await guard.write({ syncToken: null, syncSha: null, lastSyncedAt: null, lastSyncError: null,
    syncNoticeHidden: null, accountLastSyncedAt: null, accountSyncError: null, accountNoticeHidden: null });
  guard.era = await db.eraseLog(guard.era, confirmed);
  erased = true;
  await guard.write({ accountOwner: null });
}

async function eraseForThisAccount(guard) {
  if (!guard.session || !guard.owner || guard.owner === guard.session.user.id) throw new Error("Reload genki to check the account.");
  const confirmed = await db.dumpAll(guard.era);
  if (!confirm("Erase the other account's genki data on this phone? Unsynced edits will be lost. Cancel to sign back in and sync first.")) return;
  await eraseLocal(guard, confirmed);
  await accountSync(guard, { interactive: true });
}

async function deleteMine(guard) {
  const session = guard.session;
  if (!session) throw new Error("You are signed out. Sign in again.");
  if (!confirm(`Delete the account ${session.user.email}? This removes you and everything you logged, in genki and the owner's other apps, from the database. It cannot be undone.`)) return;
  await withSession(guard, (s) => deleteAccount(CFG, s, guard.fetch));
  // accountOwner stays (the deleted account's id): kept data can then never go
  // up to whoever signs in next, only be erased.
  await guard.write({ accountSession: null, accountLastSyncedAt: null, accountSyncError: null, accountNoticeHidden: null });
  const confirmed = await db.dumpAll(guard.era);
  if (confirm("Your account is deleted. Also erase genki's data on this phone?")) {
    await eraseLocal(guard, confirmed);
    say("Account deleted, and this phone's data erased.", "good");
  } else {
    say("Account deleted. This phone keeps its copy, which no other account can sync.", "good");
  }
}

// ---------- sync ----------

// Merge this device's data with the account's rows record by record, upload
// what changed and apply the merge here. A device not linked to any account
// yet asks before sending its data up (fresh: right after signing in), and a
// device linked to another account never syncs.
async function accountSync(guard, { interactive, fresh = false }) {
  let firstSnapshot;
  return withSession(guard, async (session) => {
    const owner = guard.owner;
    if (owner && owner !== session.user.id) throw new Error("This phone's data belongs to another account. Erase it in Data & backup > Account to use this one.");
    const now = new Date();
    // A push can return 401 after linking. Retry only the records agreed
    // to before the request, even if another tab has since added records.
    const local = firstSnapshot ?? await db.dumpAll(guard.era);
    if (!owner) {
      if (!interactive) return;
      // Only the automatic first-open timestamp is empty-phone bookkeeping.
      // The rest includes the profile, workout drafts and deletion history.
      const n = recordCount(local) + local.deleted.length - local.meta.filter(r => r.key === "createdAt").length;
      if (n > 0 && !confirm(`Send this phone's genki data to ${session.user.email}? The ${n} ${n === 1 ? "record" : "records"} will merge with the account. Newer edits win and deletions carry over.`)) {
        say(fresh ? "Signed in. Nothing was sent: Sync now when you're ready." : "Sync cancelled. Nothing changed.");
        return;
      }
    }
    if (!owner) firstSnapshot = local;
    // The first batch can reach the server even if its reply is lost. Pin
    // ownership before it leaves and before applying a download-only merge.
    const link = () => guard.write({ accountOwner: session.user.id });
    const { merged, pushed, written } = await cloudSync(CFG, session, local, db.KEY_PATHS, guard.fetch, owner ? undefined : link);
    if (guard.owner) await guard.check();
    else await link();
    if (written !== pushed) throw new Error("Your account could not save every record. Keep this phone's data and sync again.");
    let applied, skipped;
    try { ({ applied, skipped } = await db.applyChanges(diffStores(local, merged, db.KEY_PATHS), guard.era)); }
    catch (e) { throw new Error(`Saved to your account, but this phone could not be updated: ${e.message} Sync again to finish.`); }
    if (applied) onRestored();
    // A record edited while syncing stays as it is here; the next open sends it.
    await guard.write({ accountSyncError: null, ...(!skipped && { accountLastSyncedAt: now.toISOString() }) });
    const parts = [pushed ? `${pushed} sent` : "", applied ? `${applied} updated from your account` : ""].filter(Boolean);
    say(`${fresh ? "Signed in and synced." : "Synced."}${parts.length ? ` ${parts.join(", ")}.` : ""}${skipped ? " Some records changed while syncing; they go out on the next sync." : ""}`, "good");
    return merged;
  });
}

// On open: a signed-in, linked device syncs once a local day, quietly. A
// failure is kept to show in the Account section and on Today, never thrown.
export async function accountAutoSync(now = new Date()) {
  if (!accountsOn() || (typeof navigator !== "undefined" && navigator.onLine === false)) return;
  let guard;
  try {
    guard = await db.syncGuard();
    if (!guard.session || guard.owner !== guard.session.user.id || !syncDue(await db.getDevice("accountLastSyncedAt", null), now)) return;
    if (busy) return;
    busy = true;
    try { await accountSync(guard, { interactive: false }); }
    finally { busy = false; }
  } catch (e) {
    if (!guard) { console.warn("genki: account storage unavailable", e); return; }
    try { await guard.write({ accountSyncError: e.message, accountNoticeHidden: null }); }
    catch { /* A stale operation must leave the next person's status alone. */ }
  }
  note = { msg: "", tone: "" };
  try { await rerender(); } catch (e) { console.warn("genki: could not redraw after the account sync", e); }
}

// The email link's landing: the sign-in service sends the browser back with
// the tokens (or an error) in the URL hash. The caller has already taken them
// out of the address bar.
export async function acceptSignInLink(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  if (!accountsOn()) return;
  if (params.get("error") || params.get("error_description")) {
    say(`That sign-in link did not work${params.get("error_description") ? `: ${params.get("error_description")}` : ""}. Ask for a code instead.`, "bad");
    return true;
  }
  if (!params.get("access_token")) return false;
  if (busy) return true;
  busy = true;
  try {
    const guard = await db.syncGuard();
    const session = await sessionFromLink(CFG, params, guard.fetch);
    // Anyone invited can send a link that signs in to their own account, so ask.
    if (!confirm(`Sign in to genki as ${session.user.email}?`)) { say("Not signed in."); return true; }
    await signedIn(guard, session);
  }
  catch (e) { say(e.message, "bad"); }
  finally { busy = false; }
  return true;
}

// Is this URL hash the sign-in service's answer rather than a tab?
export const isSignInHash = (hash) => /(^#|&)(access_token|error_description|error)=/.test(hash);

// The Today tab's notice for a failed automatic account sync.
export async function accountErrorNotice() {
  if (!accountsOn()) return "";
  let error = null, hidden = false;
  try {
    const [err, hid] = await Promise.all([
      db.getDevice("accountSyncError", null),
      db.getDevice("accountNoticeHidden", false),
    ]);
    error = err;
    hidden = !!hid;
  } catch (e) { console.warn("genki: could not read the account state", e); return ""; }
  if (!error || hidden) return "";
  return `
    <div class="card warn-card sync-notice" role="status">
      <div>
        <strong>Account sync failed.</strong> <span class="small">${esc(error)}</span>
        <button type="button" class="link-btn" data-act="account-notice-open">Open Account</button>
      </div>
      <button type="button" class="icon-btn" data-act="account-notice-hide" aria-label="Dismiss account sync notice"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </div>`;
}

export const hideAccountNotice = () => db.setDevice("accountNoticeHidden", true);
