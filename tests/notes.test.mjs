// Field Guide notes, 27-video catalog, and tane-style daily tip rotation.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TOPICS, DAILY_TIPS, CHAPTERS, VIDEOS, dayNumber, dailyTip, filterChapters, filterVideos } from "../notes.js";
import { shiftDay } from "../nutrition.js";

test("every tip, chapter, and video uses a valid topic and chapter reference", () => {
  const topicIds = new Set(TOPICS.filter((t) => t.id !== "all").map((t) => t.id));
  const chapterIds = new Set(CHAPTERS.map((c) => c.id));
  assert.equal(VIDEOS.length, 27);
  assert.equal(CHAPTERS.length, 12);
  assert.ok(DAILY_TIPS.length >= 40);

  for (const tip of DAILY_TIPS) {
    assert.ok(topicIds.has(tip.topic), `bad tip topic: ${tip.topic}`);
    assert.ok(chapterIds.has(tip.chapterId), `bad tip chapterId: ${tip.chapterId}`);
    assert.ok(tip.title && tip.body);
  }
  for (const c of CHAPTERS) {
    assert.ok(topicIds.has(c.topic), `bad chapter topic: ${c.topic}`);
    assert.ok(c.sections.length > 0 && c.tldr.length > 0);
  }
  for (const v of VIDEOS) {
    assert.ok(topicIds.has(v.topic), `bad video topic: ${v.topic}`);
    assert.match(v.url, /^https:\/\/www\.tiktok\.com\/@jmangofit\/video\/\d+$/);
  }
});

test("dailyTip is deterministic for a date and cycles through every tip without repeats", () => {
  const seen = new Set();
  let day = "2026-12-21";
  for (let i = 0; i < DAILY_TIPS.length; i++) {
    const pick = dailyTip(day);
    assert.equal(pick.tip.id, dailyTip(day).tip.id); // stable on same day
    seen.add(pick.tip.id);
    day = shiftDay(day, 1);
  }
  assert.equal(seen.size, DAILY_TIPS.length);
});

test("dailyTip offset cycles cleanly for 'Another tip' without repeating until full pass", () => {
  const seen = new Set();
  for (let off = 0; off < DAILY_TIPS.length; off++) {
    const { tip, index, total } = dailyTip("2026-12-21", off);
    assert.equal(total, DAILY_TIPS.length);
    assert.ok(index >= 1 && index <= total);
    seen.add(tip.id);
  }
  assert.equal(seen.size, DAILY_TIPS.length);
});

test("dayNumber handles calendar steps cleanly across DST boundaries", () => {
  assert.equal(dayNumber("2026-03-09") - dayNumber("2026-03-08"), 1);
  assert.equal(dayNumber("2026-11-02") - dayNumber("2026-11-01"), 1);
});

test("filterChapters and filterVideos filter by topic and keyword", () => {
  assert.equal(filterChapters("all", "").length, CHAPTERS.length);
  assert.ok(filterChapters("sleep", "").every((c) => c.topic === "sleep"));
  assert.ok(filterChapters("all", "pears").some((c) => c.id === "macros-foods"));
  assert.ok(filterChapters("all", "500 mL").some((c) => c.id === "diet-fatigue"));
  assert.equal(filterChapters("all", "zzzz-no-match").length, 0);

  assert.equal(filterVideos("all", "").length, 27);
  assert.ok(filterVideos("scale", "").every((v) => v.topic === "scale"));
  assert.ok(filterVideos("all", "testosterone").some((v) => v.num === "27"));
});
