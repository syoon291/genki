import { test } from "node:test";
import assert from "node:assert/strict";
import { singleFlight, offerUndo, initPanel, openPanel } from "../ui.js";

test("a second call while the first is pending is dropped", async () => {
  const busy = new Set();
  let writes = 0, release;
  const write = () => new Promise((r) => { release = r; }).then(() => { writes++; });
  const first = singleFlight(busy, "add", write);
  assert.equal(singleFlight(busy, "add", write), null);
  release();
  await first;
  assert.equal(writes, 1);
});

test("the key frees once the write settles, even when it fails", async () => {
  const busy = new Set();
  await assert.rejects(singleFlight(busy, "add", async () => { throw new Error("db"); }));
  let ran = false;
  await singleFlight(busy, "add", () => { ran = true; });
  assert.ok(ran);
});

test("a synchronous throw frees the key", () => {
  const busy = new Set();
  assert.throws(() => singleFlight(busy, "k", () => { throw new Error("x"); }));
  assert.equal(busy.has("k"), false);
});

test("different keys do not block each other", async () => {
  const busy = new Set();
  const a = singleFlight(busy, "a", () => new Promise((r) => setTimeout(r, 5)));
  assert.notEqual(singleFlight(busy, "b", () => {}), null);
  await a;
});

test("offerUndo catches rejected undo promises without unhandled rejections", async () => {
  const prevDoc = globalThis.document, prevAlert = globalThis.alert, prevWarn = console.warn;
  const alerts = [];
  const btn = { onclick: null };
  const span = { textContent: "" };
  const bar = { hidden: true, querySelector: (sel) => (sel === "button" ? btn : span) };
  globalThis.document = {
    getElementById: (id) => (id === "undo-bar" ? bar : null),
  };
  globalThis.alert = (msg) => alerts.push(msg);
  console.warn = () => {};
  try {
    offerUndo("Removed item.", async () => { throw new Error("idb down"); }, 50);
    await btn.onclick();
    assert.equal(alerts.length, 1);
    assert.match(alerts[0], /idb down/);
  } finally {
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevAlert === undefined) delete globalThis.alert; else globalThis.alert = prevAlert;
    console.warn = prevWarn;
  }
});

test("initPanel catches async rejections on click and submit handlers", async () => {
  const prevDoc = globalThis.document, prevAlert = globalThis.alert, prevWarn = console.warn;
  const alerts = [];
  const panelListeners = {}, dialogListeners = {};
  const btnEl = { dataset: { act: "save" }, closest: () => btnEl };
  const formEl = {};
  const panelEl = {
    innerHTML: "",
    contains: () => true,
    querySelector: () => null,
    addEventListener: (t, fn) => { panelListeners[t] = fn; },
  };
  const dialogEl = {
    open: false,
    showModal() { this.open = true; },
    close() { this.open = false; },
    addEventListener: (t, fn) => { dialogListeners[t] = fn; },
  };
  globalThis.document = {
    activeElement: null,
    querySelector: (sel) => (sel === "#panel" ? panelEl : sel === "#panel-dialog" ? dialogEl : null),
  };
  globalThis.alert = (msg) => alerts.push(msg);
  console.warn = () => {};
  try {
    initPanel();
    openPanel("<button data-act='save'>Save</button>", {
      click: async () => { throw new Error("click boom"); },
      submit: async () => { throw new Error("submit boom"); },
    });
    panelListeners.click({ target: btnEl });
    panelListeners.submit({ target: formEl, preventDefault() {} });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(alerts.length, 2);
    assert.match(alerts[0], /click boom/);
    assert.match(alerts[1], /submit boom/);
  } finally {
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevAlert === undefined) delete globalThis.alert; else globalThis.alert = prevAlert;
    console.warn = prevWarn;
  }
});
