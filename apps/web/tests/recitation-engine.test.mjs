// Run: node --test tests/*.test.mjs   (Node 22.6+ strips TypeScript types)
import { test } from "node:test";
import assert from "node:assert/strict";
import { RecitationTracker, normalizeArabic, summarise, wordSimilarity } from "../lib/recitation/engine.ts";

// Al-Baqarah 2:60, Uthmani words as served by the Qur'an API.
const AYAH = "وَإِذِ ٱسْتَسْقَىٰ مُوسَىٰ لِقَوْمِهِۦ فَقُلْنَا ٱضْرِب بِّعَصَاكَ ٱلْحَجَرَ ۖ فَٱنفَجَرَتْ مِنْهُ ٱثْنَتَا عَشْرَةَ عَيْنًا"
  .split(" ").filter(w => /[\u0621-\u064A\u0671]/.test(w));
const words = AYAH.map((arabic, i) => ({ key: `2:60:${i + 1}`, arabic, ayah: 60, index: i + 1 }));
const plain = "وإذ استسقى موسى لقومه فقلنا اضرب بعصاك الحجر فانفجرت منه اثنتا عشرة عينا".split(" ");

test("normalises Uthmani spellings to common ASR spellings", () => {
  assert.equal(normalizeArabic("ٱسْتَسْقَىٰ"), normalizeArabic("استسقى"));
  assert.equal(normalizeArabic("لِقَوْمِهِۦ"), "لقومه");
  assert.ok(wordSimilarity(normalizeArabic("الصلاة"), normalizeArabic("ٱلصَّلَوٰةَ")) >= 0.82);
  assert.ok(wordSimilarity(normalizeArabic("ذلك"), normalizeArabic("ذَٰلِكَ")) >= 0.82);
});

test("short different words are never treated as matches", () => {
  assert.ok(wordSimilarity("من", "ما") < 0.62);
});

test("perfect recitation in several final chunks marks every word correct", () => {
  const tracker = new RecitationTracker(words);
  tracker.ingest(plain.slice(0, 4).join(" "), 0.92);
  tracker.ingest(plain.slice(4, 9).join(" "), null);
  tracker.ingest(plain.slice(9).join(" "), 0);
  const s = summarise(tracker.snapshot());
  assert.equal(s.correct, words.length);
  assert.equal(tracker.finished, true);
});

test("first letters alone never confirm a word or the phrase after it", () => {
  const tracker = new RecitationTracker(words);
  tracker.ingest("وإذ است", 0.9);
  const snap = tracker.snapshot();
  assert.equal(snap.states[0], "correct");
  assert.notEqual(snap.states[1], "correct");
  assert.ok(snap.states.slice(2).every(s => s === "pending"));
});

test("detects an omitted word as skipped", () => {
  const tracker = new RecitationTracker(words);
  tracker.ingest([plain[0], plain[1], plain[3], plain[4]].join(" "), null);
  const snap = tracker.snapshot();
  assert.equal(snap.states[2], "skipped");
  assert.equal(snap.states[3], "correct");
});

test("detects a substituted word as incorrect and records what was heard", () => {
  const tracker = new RecitationTracker(words);
  tracker.ingest([plain[0], plain[1], "عيسى", plain[3]].join(" "), null);
  const snap = tracker.snapshot();
  assert.equal(snap.states[2], "incorrect");
  assert.equal(snap.heard[2], normalizeArabic("عيسى"));
  assert.equal(snap.states[3], "correct");
});

test("counts repetitions without advancing", () => {
  const tracker = new RecitationTracker(words);
  tracker.ingest([plain[0], plain[1], plain[1], plain[2]].join(" "), null);
  assert.equal(tracker.repeats, 1);
  assert.equal(tracker.snapshot().states[2], "correct");
});

test("self-correction after a mistake upgrades the word", () => {
  const t2 = new RecitationTracker(words);
  t2.ingest([plain[0], "استسقوا"].join(" "), null);
  assert.equal(t2.snapshot().states[1], "uncertain");
  t2.ingest([plain[1], plain[2]].join(" "), null);
  const snap = t2.snapshot();
  assert.equal(snap.states[1], "correct");
  assert.equal(t2.selfCorrections, 1);
});

test("isti'adha and basmala before the passage are ignored", () => {
  const tracker = new RecitationTracker(words);
  tracker.ingest("أعوذ بالله من الشيطان الرجيم " + plain.slice(0, 3).join(" "), null);
  const snap = tracker.snapshot();
  assert.deepEqual(snap.states.slice(0, 3), ["correct", "correct", "correct"]);
});

test("low recogniser confidence downgrades correct to uncertain", () => {
  const tracker = new RecitationTracker(words);
  tracker.ingest(plain[0], 0.3);
  assert.equal(tracker.snapshot().states[0], "uncertain");
});

test("interim preview never commits states", () => {
  const tracker = new RecitationTracker(words);
  assert.equal(tracker.previewCursor(plain.slice(0, 3).join(" ")), 3);
  assert.equal(tracker.cursor, 0);
  assert.ok(tracker.snapshot().states.every(s => s === "pending"));
});

test("unrecited words stay pending when the learner stops early", () => {
  const tracker = new RecitationTracker(words);
  tracker.ingest(plain.slice(0, 5).join(" "), null);
  const s = summarise(tracker.snapshot());
  assert.equal(s.correct, 5);
  assert.equal(s.unrecited, words.length - 5);
  assert.equal(s.incorrect + s.skipped, 0);
});

test("assisted words are counted separately from independent recall", () => {
  const tracker = new RecitationTracker(words);
  tracker.markAssisted(1);
  tracker.ingest(plain.slice(0, 3).join(" "), null);
  const s = summarise(tracker.snapshot());
  assert.equal(s.correct, 3);
  assert.equal(s.independentCorrect, 2);
  assert.equal(s.assisted, 1);
});
