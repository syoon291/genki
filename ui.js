// Small shared UI helpers: escaping, number formats, and the one general
// bottom sheet (#panel-dialog) that views fill with their own content.

export const $ = (sel, root = document) => root.querySelector(sel);

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const nf0 = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
export const int = (n) => nf0.format(Math.round(n));
export const dec1 = (n) => nf1.format(Math.round(n * 10) / 10);

// Match the displayed whole numbers, including a valid zero-gram target.
export function targetBar(value, target, cls = "") {
  const shown = Math.round(value);
  const goal = Math.round(target);
  const over = shown > goal;
  const pct = goal > 0 ? Math.min(100, (shown / goal) * 100) : over ? 100 : 0;
  return `<div class="bar ${cls}${over ? " over" : ""}" aria-hidden="true"><span style="width:${pct.toFixed(1)}%"></span></div>`;
}

// Same lower bound as workout history imports. It is a Monday, so day and
// week navigation stop together and date keys keep four-digit years.
const FIRST_DAY = "1900-01-01";

// Keep the date visible when navigating backward. The center button is a
// shortcut home, so its label stays short even in a cross-year week.
export function periodHeading(title, prefix, date, today, end = null) {
  const week = !!end;
  const period = week ? "week" : "day";
  const current = date <= today && today <= (end ?? date);
  const home = week ? "This week" : "Today";
  const format = (key, showYear) => {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, {
      month: "short", day: "numeric", weekday: week ? undefined : "short",
      year: showYear ? "numeric" : undefined,
    });
  };
  const crossesYear = week && date.slice(0, 4) !== end.slice(0, 4);
  const label = format(date, crossesYear || (!week && date.slice(0, 4) !== today.slice(0, 4))) +
    (week ? ` – ${format(end, crossesYear || end.slice(0, 4) !== today.slice(0, 4))}` : "");
  return `<div class="title-row">
    <div><h2>${esc(title)}</h2>
      <button type="button" class="period-pick" data-act="${prefix}-date" aria-label="Choose ${period}, showing ${esc(label)}">
        <span class="period-date">${esc(label)}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M8 3v4m8-4v4M4 10h16M8 14h2m4 0h2"/></svg>
      </button>
    </div>
    <div class="day-nav" role="group" aria-label="Choose ${period}">
      <button type="button" class="icon-btn" data-act="${prefix}-prev" aria-label="Previous ${period}" ${date <= FIRST_DAY ? "disabled" : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
      <button type="button" class="day-label" data-act="${prefix}-${week ? "now" : "today"}" ${current ? "disabled" : ""} aria-label="${current ? home : "Go to " + home.toLowerCase()}">${home}</button>
      <button type="button" class="icon-btn" data-act="${prefix}-next" aria-label="Next ${period}" ${(end ?? date) >= today ? "disabled" : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
    </div>
  </div>`;
}

// Keep daily and weekly history reachable without many previous-day taps.
export function openDatePicker(date, today, pick, weekly = false) {
  openPanel(`<div class="sheet-head"><h2 id="panel-title">Jump to date</h2>${closeBtn}</div>
    <form class="form" id="jump-date">
      <label class="field"><span>${weekly ? "Any day in the week" : "Date"}</span>
        <input name="date" type="date" value="${esc(date)}" min="${FIRST_DAY}" max="${esc(today)}" required>
      </label>
      <button class="btn" type="submit">Show ${weekly ? "week" : "day"}</button>
      <p class="msg bad" role="alert"></p>
    </form>`, {
    submit: async (form) => {
      const field = form.elements.date;
      const selected = field.value;
      if (!field.checkValidity() || !/^\d{4}-\d{2}-\d{2}$/.test(selected) || selected < FIRST_DAY || selected > today) {
        form.querySelector(".msg").textContent = "Pick a date from 1900 through today.";
        field.focus();
        return;
      }
      await closeForNavigation();
      await pick(selected);
    },
  });
}

// Tell screen readers what just changed in the view, through the one polite
// live region in index.html (#announcer). It sits outside #view, so a
// re-render never replaces it. Emptying it first and filling it a moment
// later makes the same message twice in a row be read again, and lets the
// re-render and its focus restore settle before the message is spoken.
let announceTimer = null;
export function announce(text) {
  const el = document.getElementById("announcer");
  if (!el) return;
  clearTimeout(announceTimer);
  el.textContent = "";
  announceTimer = setTimeout(() => { el.textContent = text; }, 150);
}

function reportError(what, err) {
  console.warn(`genki: ${what} failed`, err);
  if (typeof alert === "function") alert(`That did not work: ${err?.message || err}`);
}

// A short bar above the tab bar (or inside an open modal sheet so it stays
// reachable in the top layer) after a removal: what went, and an Undo button
// that puts it back. One at a time; a new one replaces the last, and it goes
// by itself after a few seconds. The message is also spoken.
let undoTimer = null;
export function offerUndo(text, undo, ms = 8000) {
  let bar = document.getElementById("undo-bar");
  const dlg = document.querySelector?.("#panel-dialog");
  const host = dlg?.open ? dlg : document.body;
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "undo-bar";
    bar.className = "undo-bar";
    bar.hidden = true;
    bar.innerHTML = `<span></span><button type="button">Undo</button>`;
    host?.append(bar);
  } else if (host && bar.parentNode !== host && typeof host.append === "function") {
    host.append(bar);
  }
  const hide = () => { clearTimeout(undoTimer); bar.hidden = true; bar.querySelector("button").onclick = null; };
  clearTimeout(undoTimer);
  bar.querySelector("span").textContent = text;
  let used = false;
  bar.querySelector("button").onclick = async () => {
    if (used) return;
    used = true;
    hide();
    try { await undo(); }
    catch (err) { reportError("undo", err); }
  };
  bar.hidden = false;
  undoTimer = setTimeout(hide, ms);
  announce(`${text} Undo is available for a few seconds.`);
}

export function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// ---------- panel (general bottom sheet) ----------
// openPanel(html, handlers) fills the sheet and shows it. handlers:
//   click(act, el, event)  for any [data-act] tapped inside
//   submit(form, event)    for any form submitted inside (default prevented)
//   input(event)           for any input or change inside
// Returning from a handler never closes the sheet; call closePanel().

let handlers = {};
let opener = null;

// One tap = one write. run() is called only when `key` is not already in
// `busy` (a Set or WeakSet); the key stays busy until run's promise settles,
// so a second tap or submit while the first write is pending is dropped
// (returns null) instead of logging the same entry twice.
export function singleFlight(busy, key, run) {
  if (busy.has(key)) return null;
  busy.add(key);
  let p;
  try { p = Promise.resolve(run()); } catch (err) { busy.delete(key); throw err; }
  return p.finally(() => busy.delete(key));
}
const busyEls = new WeakSet();
const dialog = () => $("#panel-dialog");

// ---------- focus that survives a re-render ----------
// Views re-render by replacing #view's HTML, which drops the focused button
// (and the button a sheet was opened from). focusKey() names a control by its
// data attributes so the same control can be found and focused again.

export function focusKey(el) {
  if (!el?.dataset?.act) return null;
  return Object.entries(el.dataset).map(([k, v]) => `[data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${CSS.escape(v)}"]`).join("");
}

let pendingFocus = null;
// Called by the app after each render of `root`: focus the control a closed
// sheet was opened from, if one is waiting.
export function restoreFocus(root) {
  if (!pendingFocus) return;
  const el = root.querySelector(pendingFocus);
  pendingFocus = null;
  if (el) el.focus(); else root.focus({ preventScroll: true });
}

function returnFocus(op) {
  if (!op || op.isConnected) return; // the browser already put focus back on it
  const key = focusKey(op);
  const root = $("#view");
  const el = key && root.querySelector(key);
  if (el) { el.focus(); return; }
  // Its view has not re-rendered yet: focus it when it does, else the view itself.
  pendingFocus = key;
  if (!key) root.focus({ preventScroll: true });
  else setTimeout(() => {
    if (pendingFocus !== key) return;
    pendingFocus = null;
    // Only if nothing took focus meanwhile (the user may have moved on).
    const a = document.activeElement;
    if (!a || a === document.body || a === document.documentElement || !a.isConnected) root.focus({ preventScroll: true });
  }, 1000);
}
const panel = () => $("#panel");

export function openPanel(html, h = {}) {
  handlers = h;
  panel().innerHTML = html;
  const d = dialog();
  if (!d.open) { opener = document.activeElement; d.showModal(); }
  // Focus the first field marked autofocus (showModal only does this on open).
  panel().querySelector("[autofocus]")?.focus();
}

// Replace the sheet's content while keeping it open (a step inside one flow).
export function swapPanel(html, h) {
  if (h) handlers = h;
  panel().innerHTML = html;
  panel().querySelector("[autofocus]")?.focus();
  panel().scrollTop = 0;
}

export function closePanel() {
  const d = dialog();
  if (d.open) d.close();
}

// The document's close listener applies any midnight change deferred while
// the sheet was open. Apply an explicit choice only once that has happened.
export async function closeForNavigation() {
  const d = dialog();
  if (!d.open) return;
  await new Promise(resolve => {
    d.addEventListener("close", resolve, { once: true });
    d.close();
  });
}

export function panelEl() { return panel(); }

export function initPanel() {
  const d = dialog();
  const p = panel();
  const runInput = (e) => {
    try { Promise.resolve(handlers.input?.(e)).catch((err) => reportError("sheet input", err)); }
    catch (err) { reportError("sheet input", err); }
  };
  p.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]");
    if (!el || !p.contains(el)) return;
    if (el.dataset.act === "close") { closePanel(); return; }
    // A tapped control whose handler is still writing ignores a second tap.
    const h = handlers;
    try { singleFlight(busyEls, el, () => h.click?.(el.dataset.act, el, e))?.catch((err) => reportError("sheet action", err)); }
    catch (err) { reportError("sheet action", err); }
  });
  p.addEventListener("submit", (e) => {
    e.preventDefault();
    // A form whose submit is still writing ignores a second tap or Enter.
    const h = handlers;
    try { singleFlight(busyEls, e.target, () => h.submit?.(e.target, e))?.catch((err) => reportError("sheet submit", err)); }
    catch (err) { reportError("sheet submit", err); }
  });
  p.addEventListener("input", runInput);
  p.addEventListener("change", (e) => { if (e.target.matches("select, input[type=radio], input[type=checkbox]")) runInput(e); });
  d.addEventListener("click", (e) => { if (e.target === d) closePanel(); });
  d.addEventListener("close", () => {
    const bar = document.getElementById?.("undo-bar");
    if (bar && !bar.hidden && d.contains?.(bar)) document.body?.append?.(bar);
    handlers.close?.(); handlers = {};
    const op = opener; opener = null;
    setTimeout(() => returnFocus(op), 0);
  });
}

export const closeBtn = `<button type="button" class="icon-btn" data-act="close" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
export const backBtn = (act = "back") => `<button type="button" class="icon-btn" data-act="${act}" aria-label="Back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>`;
