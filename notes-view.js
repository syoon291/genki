// Daily reminder card (on Today) and the Field Guide study-notes page (#notes).
// Pure client-side view over notes.js; read checkmarks stay in localStorage so
// they never touch IndexedDB or the backup schema.
import { dayKey } from "./nutrition.js";
import { TOPICS, DAILY_TIPS, CHAPTERS, VIDEOS, dailyTip, filterChapters, filterVideos, topicLabel } from "./notes.js";
import { esc, announce } from "./ui.js";

const READ_KEY = "genki.notesRead.v1";

let rerender = () => {};
export function setNotesRerender(fn) { rerender = fn; }

let tipDay = "";
let tipOffset = 0;
let tipExpanded = false;
export function rememberTip(open) { tipExpanded = open; }
let activeMode = "chapters"; // "chapters" | "videos" | "tips"
let activeTopic = "all";
let searchQuery = "";
let openChapterId = "";
let pendingScrollChapter = "";

function loadReadSet() {
  try {
    const raw = globalThis.localStorage?.getItem(READ_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

function saveReadSet(set) {
  try { globalThis.localStorage?.setItem(READ_KEY, JSON.stringify([...set])); } catch {}
}

function currentOffset(today) {
  if (tipDay !== today) { tipDay = today; tipOffset = 0; tipExpanded = false; }
  return tipOffset;
}

export function openNotesChapter(chapterId = "") {
  activeMode = "chapters";
  activeTopic = "all";
  searchQuery = "";
  openChapterId = chapterId;
  pendingScrollChapter = chapterId;
}

export function afterNotesRender() {
  if (pendingScrollChapter) {
    const id = pendingScrollChapter;
    pendingScrollChapter = "";
    const target = document.getElementById(`chapter-${id}`);
    if (target) target.scrollIntoView({ behavior: globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ? "instant" : "smooth", block: "start" });
  }
  const activePill = document.querySelector(".note-pill.on");
  if (activePill && activeTopic !== "all") {
    activePill.scrollIntoView({ block: "nearest", inline: "center" });
  }
}

// ---------- Today tab card (tane-style daily reminder) ----------

export function dailyTipCard(today = dayKey()) {
  const { tip, index, total, topicLabel: cat } = dailyTip(today, currentOffset(today));
  const quote = tip.quote ? `<blockquote class="note-quote">${esc(tip.quote)}</blockquote>` : "";
  return `<article class="card note-daily" aria-label="Daily reminder">
    <svg class="contours" viewBox="0 0 128 104" aria-hidden="true">
      <circle cx="89" cy="32" r="17" fill="currentColor" fill-opacity=".72" stroke="none"/>
      <path d="M35 34h32m-15-5h10m37 12h29M5 77Q31 72 56 48L72 33l14 16q23 23 42 25" />
      <path d="M50 54l15-7 4 4 5-6 3 5 9-1m-11-4 5 16m-19-8L47 67" />
      ${Array.from({ length: 6 }, (_, i) => `<path transform="translate(0 ${i * 5})" d="M0 84C16 84 24 69 44 69S69 79 88 70 112 55 132 56"/>`).join("")}
    </svg>
    <details class="tip-reading"${tipExpanded ? " open" : ""}>
      <summary>
        <span class="note-meta-row"><span class="note-chip">Daily tip</span><span class="note-counter">${index} / ${total}</span></span>
        <span class="note-daily-title">${esc(tip.title)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 9 7 7 7-7"/></svg></span>
      </summary>
      <p class="note-daily-body">${esc(tip.body)}</p>
      ${quote}
      <span class="tip-topic">${esc(cat)}</span>
    </details>
    <div class="note-actions">
      <button type="button" class="btn ghost note-btn" data-act="note-another"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10a8 8 0 1 0-.7 6M20 4v6h-6"/></svg>Another tip</button>
      <button type="button" class="btn ghost note-btn" data-act="note-open-chapter" data-chapter="${esc(tip.chapterId)}" aria-label="Open notes for video ${esc(tip.videoNum)}">Open notes<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg></button>
    </div>
  </article>`;
}

// ---------- Full Field Guide page (#notes) ----------

function chapterCard(c, readSet, forceOpen) {
  const done = readSet.has(c.id);
  const openAttr = forceOpen ? " open" : "";
  const tldr = c.tldr.map((x) => `<span class="note-pill-stat">${esc(x)}</span>`).join("");
  const sections = c.sections.map((s) => `
    <div class="note-sec">
      <h5>${esc(s.heading)}</h5>
      <ul>${s.items.map((it) => `<li>${esc(it)}</li>`).join("")}</ul>
    </div>`).join("");
  const callout = c.callout ? `<blockquote class="note-quote">${esc(c.callout)}</blockquote>` : "";
  return `<article class="card note-chapter${done ? " is-read" : ""}" id="chapter-${esc(c.id)}">
    <div class="note-meta-row">
      <span class="note-chip">${esc(topicLabel(c.topic))}</span>
      ${done ? `<span class="note-done-badge" aria-label="Reviewed">✓ Reviewed</span>` : `<span class="hint">${c.sections.length} ${c.sections.length === 1 ? "section" : "sections"}</span>`}
    </div>
    <h4 class="note-ch-title">${esc(c.title)}</h4>
    <p class="muted small note-ch-sum">${esc(c.summary)}</p>
    <div class="note-tldr">${tldr}</div>
    <details class="note-details"${openAttr}>
      <summary>Read full playbook</summary>
      <div class="note-body">
        ${sections}
        ${callout}
        <button type="button" class="btn ${done ? "ghost" : ""} note-read-btn" data-act="note-toggle-read" data-chapter="${esc(c.id)}">${done ? "Reviewed ✓ (tap to undo)" : "Mark playbook reviewed"}</button>
      </div>
    </details>
  </article>`;
}

function videoRow(v) {
  return `<li class="card note-video">
    <div class="note-meta-row">
      <span class="note-chip">${esc(topicLabel(v.topic))}</span>
      <span class="hint note-counter">#${esc(v.num)} · ${esc(v.duration)}</span>
    </div>
    <h4 class="note-ch-title">${esc(v.title)}</h4>
    <p class="small note-video-body">${esc(v.takeaway)}</p>
    <a class="note-ext-link" href="${esc(v.url)}" target="_blank" rel="noopener noreferrer">Watch on TikTok ↗<span class="visually-hidden"> (opens a new tab)</span></a>
  </li>`;
}

function tipRow(t) {
  return `<article class="card note-tip-item">
    <div class="note-meta-row">
      <span class="note-chip">${esc(topicLabel(t.topic))}</span>
      <span class="hint note-counter">${esc(t.videoNum)}</span>
    </div>
    <h4 class="note-ch-title">${esc(t.title)}</h4>
    <p class="small note-video-body">${esc(t.body)}</p>
    ${t.quote ? `<blockquote class="note-quote">${esc(t.quote)}</blockquote>` : ""}
    <button type="button" class="link-btn note-jump" data-act="note-open-chapter" data-chapter="${esc(t.chapterId)}">Open full playbook →</button>
  </article>`;
}

export function notesView() {
  const readSet = loadReadSet();
  const readCount = CHAPTERS.filter((c) => readSet.has(c.id)).length;
  const pct = CHAPTERS.length ? readCount / CHAPTERS.length : 0;
  const q = searchQuery.trim().toLowerCase();

  let content = "";
  if (activeMode === "chapters") {
    const list = filterChapters(activeTopic, searchQuery);
    content = list.length
      ? list.map((c) => chapterCard(c, readSet, c.id === openChapterId || (q.length >= 2 && list.length <= 3))).join("")
      : `<div class="card empty"><p><strong>No matching playbooks.</strong></p><p class="muted small">Try another keyword or switch topic to All.</p></div>`;
  } else if (activeMode === "videos") {
    const list = filterVideos(activeTopic, searchQuery);
    content = list.length
      ? `<ul class="note-video-list" role="list">${list.map(videoRow).join("")}</ul>`
      : `<div class="card empty"><p><strong>No matching videos.</strong></p><p class="muted small">Try another keyword or switch topic to All.</p></div>`;
  } else {
    const list = DAILY_TIPS.filter((t) => {
      if (activeTopic !== "all" && t.topic !== activeTopic) return false;
      if (!q) return true;
      return `${t.title} ${t.body} ${t.quote ?? ""} ${topicLabel(t.topic)} ${t.videoNum}`.toLowerCase().includes(q);
    });
    content = list.length
      ? list.map(tipRow).join("")
      : `<div class="card empty"><p><strong>No matching tips.</strong></p><p class="muted small">Try another keyword or switch topic to All.</p></div>`;
  }

  return `<section class="notes-page" aria-labelledby="notes-heading">
    <a class="link-btn lift-back" href="#today"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Today</a>
    <h2 id="notes-heading">Field Guide</h2>
    <p class="sub">Everything distilled from 27 Jon Mango (@jmangofit) videos — read at your own pace.</p>

    <div class="card note-progress">
      <div class="sum-row small">
        <span><strong>${readCount} of ${CHAPTERS.length}</strong> playbooks reviewed</span>
        <span class="muted note-counter">${Math.round(pct * 100)}%</span>
      </div>
      <div class="note-bar" aria-hidden="true"><span style="transform:scaleX(${pct.toFixed(3)})"></span></div>
      <div class="range note-modes" role="group" aria-label="Notes view">
        <button type="button" data-act="note-mode" data-mode="chapters" aria-pressed="${activeMode === "chapters"}">Playbooks (${CHAPTERS.length})</button>
        <button type="button" data-act="note-mode" data-mode="videos" aria-pressed="${activeMode === "videos"}">Videos (${VIDEOS.length})</button>
        <button type="button" data-act="note-mode" data-mode="tips" aria-pressed="${activeMode === "tips"}">Tips (${DAILY_TIPS.length})</button>
      </div>
    </div>

    <div class="note-controls">
      <label class="visually-hidden" for="note-search">Search notes</label>
      <input id="note-search" class="note-search" type="search" value="${esc(searchQuery)}" placeholder="Search the field guide" autocomplete="off" data-note-search>
      <div class="note-pills" role="group" aria-label="Filter by topic">
        ${TOPICS.map((t) => `<button type="button" class="note-pill${t.id === activeTopic ? " on" : ""}" data-act="note-topic" data-topic="${esc(t.id)}" aria-pressed="${t.id === activeTopic}">${esc(t.label)}</button>`).join("")}
      </div>
    </div>

    <div class="note-list">${content}</div>
  </section>`;
}

// ---------- interaction handlers ----------

export async function handleNotesClick(act, el) {
  if (act === "note-another") {
    const today = dayKey();
    currentOffset(today);
    tipOffset += 1;
    const { tip } = dailyTip(today, tipOffset);
    rerender();
    announce(`Daily tip: ${tip.title}`);
    return;
  }
  if (act === "note-open-chapter") {
    const ch = el.dataset.chapter || "";
    openNotesChapter(ch);
    if (location.hash !== "#notes") location.hash = "notes";
    else rerender();
    return;
  }
  if (act === "note-mode") {
    const m = el.dataset.mode;
    if (m === "chapters" || m === "videos" || m === "tips") {
      activeMode = m;
      openChapterId = "";
      rerender();
    }
    return;
  }
  if (act === "note-topic") {
    activeTopic = el.dataset.topic || "all";
    openChapterId = "";
    rerender();
    return;
  }
  if (act === "note-toggle-read") {
    const id = el.dataset.chapter;
    if (!id) return;
    const set = loadReadSet();
    const nowDone = !set.has(id);
    if (nowDone) set.add(id); else set.delete(id);
    saveReadSet(set);
    openChapterId = id;
    rerender();
    announce(nowDone ? "Playbook marked reviewed." : "Playbook marked unread.");
  }
}

export function handleNotesInput(e) {
  if (!e.target.matches("[data-note-search]")) return false;
  searchQuery = e.target.value;
  openChapterId = "";
  const listEl = document.querySelector(".note-list");
  if (!listEl) { rerender(); return true; }
  // Fast in-place update so typing never drops focus or caret position.
  const readSet = loadReadSet();
  const q = searchQuery.trim().toLowerCase();
  if (activeMode === "chapters") {
    const list = filterChapters(activeTopic, searchQuery);
    listEl.innerHTML = list.length
      ? list.map((c) => chapterCard(c, readSet, q.length >= 2 && list.length <= 3)).join("")
      : `<div class="card empty"><p><strong>No matching playbooks.</strong></p><p class="muted small">Try another keyword or switch topic to All.</p></div>`;
  } else if (activeMode === "videos") {
    const list = filterVideos(activeTopic, searchQuery);
    listEl.innerHTML = list.length
      ? `<ul class="note-video-list" role="list">${list.map(videoRow).join("")}</ul>`
      : `<div class="card empty"><p><strong>No matching videos.</strong></p><p class="muted small">Try another keyword or switch topic to All.</p></div>`;
  } else {
    const list = DAILY_TIPS.filter((t) => {
      if (activeTopic !== "all" && t.topic !== activeTopic) return false;
      if (!q) return true;
      return `${t.title} ${t.body} ${t.quote ?? ""} ${topicLabel(t.topic)} ${t.videoNum}`.toLowerCase().includes(q);
    });
    listEl.innerHTML = list.length
      ? list.map(tipRow).join("")
      : `<div class="card empty"><p><strong>No matching tips.</strong></p><p class="muted small">Try another keyword or switch topic to All.</p></div>`;
  }
  return true;
}
