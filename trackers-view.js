// Daily exercise & steps tracker on the Today tab, plus its sheet and the
// exercise / net calories line on the Nutrition tab. The maths lives in trackers.js.
import * as db from "./db.js";
import { dayKey, sumEntries } from "./nutrition.js";
import { EXERCISE_MAX, dayRecord, exerciseProblem, netCalories, exerciseMessage } from "./trackers.js";
import { esc, int, announce, openPanel, swapPanel, closePanel, panelEl, closeBtn, offerUndo } from "./ui.js";

let rerender = () => {};
export function setTrackerRerender(fn) { rerender = fn; }

function fmtDay(key, opts = { weekday: "short", month: "short", day: "numeric" }) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, opts);
}
const loadDay = async (date) => dayRecord(date, await db.get("days", date));

// ---------- exercise card ----------

export async function dayTrackersCard(data = null) {
  const today = data?.today ?? dayKey();
  const [rec, entries] = data
    ? [dayRecord(today, data.days.find((d) => d.date === today) ?? null), data.todayEntries]
    : await Promise.all([loadDay(today), db.getByIndex("entries", "date", today)]);
  const food = sumEntries(entries).kcal;
  const hasEx = rec.exerciseKcal !== null || rec.steps !== null;
  const parts = [
    rec.steps !== null && rec.exerciseKcal !== null ? `${int(rec.steps)} steps` : "",
    rec.exerciseKcal !== null && entries.length ? `Net ${int(netCalories(food, rec.exerciseKcal))} kcal` : "",
  ].filter(Boolean);
  return `<h3>Exercise</h3>
  <div class="card exercise-card">
    <div class="sum-row">
      <div>
        <span class="stat-label">${rec.exerciseKcal !== null ? "Calories burned" : "Today's activity"}</span>
        ${hasEx ? `<span class="sum-big">${int(rec.exerciseKcal ?? rec.steps)}</span>
        <span class="muted"> ${rec.exerciseKcal !== null ? "kcal" : "steps"}</span>` : "<strong>Not logged</strong>"}
      </div>
      <button type="button" class="btn ghost small-btn" data-act="t-exercise" data-date="${today}">${hasEx ? "Change" : "Log exercise"}</button>
    </div>
    ${!hasEx || parts.length ? `<p class="hint">${hasEx ? esc(parts.join(" · ")) : "Enter steps or calories burned from your watch."}</p>` : ""}
  </div>`;
}

// The Nutrition tab's line under the day summary: exercise and net calories
// for the day shown there ("" when nothing is logged).
export async function exerciseLine(date, foodKcal) {
  const rec = await loadDay(date);
  if (rec.exerciseKcal === null && rec.steps === null) return "";
  const parts = [];
  if (rec.exerciseKcal !== null) {
    parts.push(`Exercise ${int(rec.exerciseKcal)} kcal`);
    if (foodKcal !== null) parts.push(`Net <strong>${int(netCalories(foodKcal, rec.exerciseKcal))}</strong> kcal`);
  }
  if (rec.steps !== null) parts.push(`${int(rec.steps)} steps`);
  return `<p class="macros">${parts.join(" · ")} <button type="button" class="link-btn inline" data-act="t-exercise" data-date="${esc(date)}">Change</button></p>`;
}

// ---------- clicks ----------

export async function handleTrackerClick(act, el) {
  if (act === "t-exercise") await openExercise(el.dataset.date || dayKey());
}

const show = (html, handlers) => (document.querySelector("#panel-dialog").open ? swapPanel(html, handlers) : openPanel(html, handlers));

// ---------- exercise ----------

async function openExercise(date) {
  const today = dayKey();
  const original = await db.get("days", date);
  const rec = dayRecord(date, original);
  const has = rec.exerciseKcal !== null || rec.steps !== null;
  const v = (n) => (n === null ? "" : String(n));
  const html = `
    <div class="sheet-head"><h2 id="panel-title">Exercise</h2>${closeBtn}</div>
    <form class="form" id="ex-form" novalidate>
      <label class="field"><span>Day</span><input name="date" type="date" max="${today}" value="${esc(date)}" required></label>
      <div class="grid2">
        <label class="field"><span>Calories burned</span><input name="kcal" type="number" inputmode="numeric" min="0" max="${EXERCISE_MAX.kcal}" step="1" value="${v(rec.exerciseKcal)}" autofocus></label>
        <label class="field"><span>Steps</span><input name="steps" type="number" inputmode="numeric" min="0" max="${EXERCISE_MAX.steps}" step="1" value="${v(rec.steps)}"></label>
      </div>
      ${rec.exerciseSource === "mfp" ? `<p class="hint">These came from your MyFitnessPal import. Saving makes them your own.</p>` : ""}
      <p class="hint">The total for the day, for example from your watch or a fitness app. Net calories (food minus exercise) show beside your food. Your targets stay the same, since your activity level already counts everyday movement.</p>
      <button class="btn" type="submit">Save</button>
      ${has ? `<button class="btn danger" type="button" data-act="clear">Clear this day's exercise</button>` : ""}
      <p class="msg bad" role="status" id="ex-msg"></p>
    </form>`;
  const save = async (d, kcal, steps, { silent = false } = {}) => {
    const stored = d === date ? original : await db.get("days", d);
    const cur = dayRecord(d, stored);
    const { exerciseSource, ...rest } = cur;
    const next = { ...rest, exerciseKcal: kcal, steps };
    await db.changeRecord("days", stored ?? null, next);
    const food = sumEntries(await db.getByIndex("entries", "date", d)).kcal;
    rerender();
    closePanel();
    if (!silent) announce(exerciseMessage(fmtDay(d), next, food));
  };
  show(html, {
    click: async (act) => {
      if (act === "clear") {
        const prev = rec;
        await save(date, null, null, { silent: true });
        offerUndo(`Cleared exercise for ${fmtDay(date)}.`, async () => {
          const stored = await db.get("days", date);
          if (!stored) return;
          const cur = dayRecord(date, stored);
          if (cur.exerciseKcal !== null || cur.steps !== null) return;
          const next = {
            ...cur,
            exerciseKcal: prev.exerciseKcal,
            steps: prev.steps,
            ...(prev.exerciseSource ? { exerciseSource: prev.exerciseSource } : {}),
          };
          await db.changeRecord("days", stored ?? null, next);
          const food = sumEntries(await db.getByIndex("entries", "date", date)).kcal;
          rerender();
          announce(exerciseMessage(fmtDay(date), next, food));
        });
      }
    },
    input: async (e) => {
      // Picking another day loads what that day has.
      if (e.target.name === "date" && /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) && e.target.value >= "2000-01-01" && e.target.value <= today && e.target.value !== date) await openExercise(e.target.value);
    },
    submit: async (form) => {
      const msg = panelEl().querySelector("#ex-msg");
      const d = String(form.elements.date.value);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > today) { msg.textContent = "Pick a day up to today."; return; }
      const kcal = String(form.elements.kcal.value).trim(), steps = String(form.elements.steps.value).trim();
      const problem = exerciseProblem(kcal, steps);
      if (problem) { msg.textContent = problem; return; }
      await save(d, kcal === "" ? null : Math.round(Number(kcal)), steps === "" ? null : Number(steps));
    },
  });
}
