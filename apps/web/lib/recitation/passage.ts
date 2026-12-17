import { fetchVerse, type QuranVerse } from "@/lib/verseApi";
import { AYAHS_PER_SURAH, type ReciterId } from "@/lib/quranMetadata";
import type { ExpectedWord } from "./engine";

export type Passage = {
  surah: number;
  from: number;
  to: number;
  verses: QuranVerse[];
  words: (ExpectedWord & { verse: QuranVerse; wordIndex: number })[];
  ayahEnds: Set<number>;
};

const cache = new Map<string, Promise<Passage>>();

export function clampRange(surah: number, from: number, to: number) {
  const max = AYAHS_PER_SURAH[surah] ?? 1;
  const a = Math.min(Math.max(1, from), max);
  const b = Math.min(Math.max(a, to), max, a + 9);
  return [a, b] as const;
}

export function loadPassage(surah: number, from: number, to: number, reciter: ReciterId = "dosari") {
  const key = `${surah}:${from}-${to}:${reciter}`;
  let promise = cache.get(key);
  if (!promise) {
    promise = (async () => {
      const ayahs = Array.from({ length: to - from + 1 }, (_, i) => from + i);
      const verses = await Promise.all(ayahs.map(a => fetchVerse(surah, a, reciter)));
      const words: Passage["words"] = [];
      const ayahEnds = new Set<number>();
      for (const verse of verses) {
        verse.words.forEach((w, wordIndex) => {
          words.push({ key: w.id, arabic: w.arabic, ayah: verse.ayah, index: words.length, verse, wordIndex });
        });
        if (words.length) ayahEnds.add(words.length - 1);
      }
      return { surah, from, to, verses, words, ayahEnds };
    })();
    promise.catch(() => cache.delete(key));
    cache.set(key, promise);
  }
  return promise;
}
