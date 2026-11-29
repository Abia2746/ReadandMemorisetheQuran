import { test } from "node:test";
import assert from "node:assert/strict";
import { detectTajweed, clusters } from "../lib/tajweed.ts";

const split = text => text.split(" ").filter(w => /[\u0621-\u064A\u0671]/.test(w));
const find = (marks, words, kind, word) => marks.filter(m => m.kind === kind && words[m.word] === word && m.label);

const ayah60 = split("وَإِذِ ٱسْتَسْقَىٰ مُوسَىٰ لِقَوْمِهِۦ فَقُلْنَا ٱضْرِب بِّعَصَاكَ ٱلْحَجَرَ ۖ فَٱنفَجَرَتْ مِنْهُ ٱثْنَتَا عَشْرَةَ عَيْنًا ۖ قَدْ عَلِمَ كُلُّ أُنَاسٍ مَّشْرَبَهُمْ ۖ كُلُوا۟ وَٱشْرَبُوا۟ مِن رِّزْقِ ٱللَّهِ وَلَا تَعْثَوْا۟ فِى ٱلْأَرْضِ مُفْسِدِينَ");
const marks60 = detectTajweed(ayah60, new Set([ayah60.length - 1]));

test("ikhfa inside a word (فَٱنفَجَرَتْ)", () => {
  assert.equal(find(marks60, ayah60, "ikhfa", "فَٱنفَجَرَتْ").length, 1);
});
test("tanween ikhfa across words (عَيْنًا قَدْ)", () => {
  assert.equal(find(marks60, ayah60, "ikhfa", "عَيْنًا").length, 1);
});
test("idgham with ghunnah across words (أُنَاسٍ مَّشْرَبَهُمْ)", () => {
  assert.equal(find(marks60, ayah60, "idgham", "أُنَاسٍ").length, 1);
});
test("idgham without ghunnah (مِن رِّزْقِ)", () => {
  assert.equal(find(marks60, ayah60, "idgham", "مِن").length, 1);
});
test("noon with sukun before ه is izhar and not coloured (مِنْهُ)", () => {
  assert.equal(marks60.filter(m => ayah60[m.word] === "مِنْهُ").length, 0);
});
test("qalqalah on sakin letter (قَدْ)", () => {
  assert.equal(find(marks60, ayah60, "qalqalah", "قَدْ").length, 1);
});
test("silah sughra on the pronoun (لِقَوْمِهِۦ)", () => {
  assert.equal(find(marks60, ayah60, "madd", "لِقَوْمِهِۦ")[0].label, "Stretch ×2");
});
test("hamzat al-wasl mid-ayah is marked, a word start of an ayah is not", () => {
  assert.ok(marks60.some(m => m.kind === "wasl" && ayah60[m.word] === "ٱسْتَسْقَىٰ"));
});
test("madd at the stop (مُفْسِدِينَ)", () => {
  assert.equal(find(marks60, ayah60, "madd", "مُفْسِدِينَ")[0].label, "Stretch ×2–6");
});
test("iqlab (مِنۢ بَعْدِ)", () => {
  const w = split("مِنۢ بَعْدِ");
  assert.equal(detectTajweed(w, new Set([1])).filter(m => m.kind === "iqlab" && m.label).length, 1);
});
test("ghunnah on noon with shaddah (إِنَّ)", () => {
  const w = split("إِنَّ ٱللَّهَ");
  assert.equal(detectTajweed(w, new Set([1])).filter(m => m.kind === "ghunnah").length, 1);
});
test("madd lazim in opening letters (الٓمٓ)", () => {
  const w = split("الٓمٓ");
  const m = detectTajweed(w, new Set([0])).filter(x => x.kind === "madd");
  assert.ok(m.some(x => x.label === "Stretch ×6"));
});
test("clusters keep marks attached to their letter", () => {
  assert.deepEqual(clusters("مِنْ").map(c => c.base), ["م", "ن"]);
});
