/**
 * Tajweed reading guide derived from the written Uthmani (Hafs) text.
 *
 * These rules are read from the spelling and diacritics of the mushaf text,
 * the same way a printed colour-coded mushaf marks them. They describe what
 * the text asks of the reciter. They are not an assessment of the learner's voice.
 * Kept free of runtime imports so it can be unit-tested directly by Node.
 */

export type TajweedKind = "madd" | "ikhfa" | "idgham" | "iqlab" | "ghunnah" | "qalqalah" | "wasl";

export type TajweedMark = {
  kind: TajweedKind;
  word: number;
  /** Cluster indices (base letter + its marks) coloured inside the word. */
  clusters: number[];
  /** Short label shown under the word; empty for colour-only rules. */
  label: string;
  tip: string;
};

export const TAJWEED_META: Record<TajweedKind, { name: string; plain: string; color: string }> = {
  madd: { name: "Madd", plain: "Stretch", color: "#E3B341" },
  ikhfa: { name: "Ikhfa", plain: "Soften", color: "#E8823A" },
  idgham: { name: "Idgham", plain: "Merge", color: "#A98AEB" },
  iqlab: { name: "Iqlab", plain: "Flip", color: "#4CC38A" },
  ghunnah: { name: "Ghunnah", plain: "Nasalize", color: "#5B9BF0" },
  qalqalah: { name: "Qalqalah", plain: "Bounce", color: "#F2C14E" },
  wasl: { name: "Hamzat al-Wasl", plain: "Silent when joining", color: "#2BB3A3" },
};

const VOWEL_OR_TANWEEN = /[\u064B-\u0650\u08F0-\u08F2]/;
const TANWEEN = /[\u064B-\u064D\u08F0-\u08F2]/;
const SHADDA = "\u0651";
const SUKUN = /[\u0652\u06E1]/;
const MADDAH = "\u0653";
const DAGGER_ALEF = "\u0670";
const HAMZA = /[\u0621\u0623\u0625\u0624\u0626]/;
const MADD_LETTERS = /[\u0627\u0648\u064A\u0649]/;
const SMALL_SILAH = /[\u06E5\u06E6]/;

const IZHAR = new Set([..."ءأإؤئهعحغخ"]);
const IDGHAM_GHUNNAH = new Set([..."ينمو"]);
const IDGHAM_PLAIN = new Set([..."لر"]);
const IKHFA = new Set([..."تثجدذزسشصضطظفقك"]);
const QALQALAH = new Set([..."قطبجد"]);

export type Cluster = { base: string; marks: string };

export function clusters(word: string): Cluster[] {
  const out: Cluster[] = [];
  for (const ch of word) {
    const isMark = /\p{M}/u.test(ch) && !SMALL_SILAH.test(ch);
    if (isMark && out.length) out[out.length - 1].marks += ch;
    else out.push({ base: ch, marks: "" });
  }
  return out;
}

function isLetter(base: string) {
  return /[\u0621-\u064A\u0671\u06E5\u06E6]/.test(base);
}

type Pos = { w: number; c: number };

/**
 * @param words Uthmani words of the passage in order.
 * @param ayahEnds Indices of words that end an ayah (where the reciter stops).
 */
export function detectTajweed(words: string[], ayahEnds: Set<number>): TajweedMark[] {
  const parsed = words.map(clusters);
  const marks: TajweedMark[] = [];

  const nextLetter = (p: Pos): Pos | null => {
    let { w, c } = p;
    for (;;) {
      c++;
      if (c >= parsed[w].length) {
        if (ayahEnds.has(w) || w + 1 >= parsed.length) return null;
        w++; c = 0;
      }
      const cl = parsed[w][c];
      if (cl && isLetter(cl.base) && !SMALL_SILAH.test(cl.base)) return { w, c };
    }
  };
  const firstLetterOfNextWord = (w: number): Pos | null => {
    if (ayahEnds.has(w) || w + 1 >= parsed.length) return null;
    const c = parsed[w + 1].findIndex(cl => isLetter(cl.base));
    return c < 0 ? null : { w: w + 1, c };
  };
  const add = (kind: TajweedKind, at: Pos, extra: Pos | null, label: string, tip: string) => {
    marks.push({ kind, word: at.w, clusters: [at.c], label, tip });
    if (extra) {
      if (extra.w === at.w) marks[marks.length - 1].clusters.push(extra.c);
      else marks.push({ kind, word: extra.w, clusters: [extra.c], label: "", tip });
    }
  };

  parsed.forEach((word, w) => {
    word.forEach((cl, c) => {
      const here = { w, c };
      const sakin = !VOWEL_OR_TANWEEN.test(cl.marks) && !cl.marks.includes(SHADDA);
      const isLast = c === word.length - 1 || word.slice(c + 1).every(x => !isLetter(x.base));

      if (cl.base === "\u0671" && !(c === 0 && (w === 0 || ayahEnds.has(w - 1)))) {
        marks.push({ kind: "wasl", word: w, clusters: [c], label: "",
          tip: "Hamzat al-wasl: silent when joining from the previous word." });
      }

      const tanween = TANWEEN.test(cl.marks);
      if ((cl.base === "ن" && sakin) || tanween) {
        const target = tanween ? firstLetterOfNextWord(w) : nextLetter(here);
        if (target) {
          const letter = parsed[target.w][target.c].base;
          const sameWord = target.w === w;
          if (letter === "ب") {
            add("iqlab", here, target, "Flip ن→م",
              "Iqlab: turn the noon sound into a hidden meem with ghunnah before ب (2 counts).");
          } else if (!sameWord && IDGHAM_GHUNNAH.has(letter)) {
            add("idgham", here, target, "Merge ن",
              "Idgham with ghunnah: merge into the next letter with nasal sound for 2 counts.");
          } else if (!sameWord && IDGHAM_PLAIN.has(letter)) {
            add("idgham", here, target, "Merge ن",
              "Idgham without ghunnah: merge fully into ل or ر, with no nasal hold.");
          } else if (IKHFA.has(letter)) {
            add("ikhfa", here, target, "Soften ن",
              "Ikhfa: hide the noon with a nasal sound before the next letter (2 counts).");
          } else if (IZHAR.has(letter)) {
            // Izhar: pronounce clearly. Not coloured, as in most colour-coded mushafs.
          }
        }
      }

      if (cl.base === "م" && sakin && !cl.marks.includes(SHADDA)) {
        const target = nextLetter(here);
        if (target) {
          const letter = parsed[target.w][target.c].base;
          if (letter === "ب") add("ikhfa", here, target, "Soften م",
            "Ikhfa shafawi: close the lips lightly on م with ghunnah before ب.");
          else if (letter === "م" && target.w !== w) add("idgham", here, target, "Merge م",
            "Idgham shafawi: merge into the next م with ghunnah (2 counts).");
        }
      }

      if ((cl.base === "ن" || cl.base === "م") && cl.marks.includes(SHADDA)) {
        marks.push({ kind: "ghunnah", word: w, clusters: [c], label: `Nasalize ${cl.base}`,
          tip: `Hold the nasal sound of ${cl.base} with shaddah for 2 counts.` });
      }

      if (QALQALAH.has(cl.base) && (SUKUN.test(cl.marks) || (ayahEnds.has(w) && isLast))) {
        marks.push({ kind: "qalqalah", word: w, clusters: [c], label: `Bounce ${cl.base}`,
          tip: `Qalqalah: give ${cl.base} a light echo without adding a vowel.` });
      }

      if (cl.marks.includes(MADDAH)) {
        let label = "Stretch ×4";
        let tip = "Madd: hold the long vowel for 4–5 counts.";
        const after = word[c + 1];
        if (!MADD_LETTERS.test(cl.base) && cl.base !== "\u0627") {
          label = "Stretch ×6";
          tip = "Madd lazim (opening letters): hold for 6 counts.";
        } else if (after && (after.marks.includes(SHADDA) || SUKUN.test(after.marks))) {
          label = "Stretch ×6";
          tip = "Madd lazim: the long vowel meets a sukun or shaddah. Hold for 6 counts.";
        } else if (after && HAMZA.test(after.base)) {
          tip = "Madd muttasil: a hamza follows in the same word. Hold for 4–5 counts.";
        } else {
          tip = "Madd munfasil: a hamza begins the next word. Hold for 4–5 counts.";
        }
        marks.push({ kind: "madd", word: w, clusters: [c], label, tip });
      } else if (SMALL_SILAH.test(cl.base)) {
        const nextStartsHamza = !ayahEnds.has(w) && parsed[w + 1] && HAMZA.test(parsed[w + 1][0]?.base ?? "");
        marks.push({ kind: "madd", word: w, clusters: [c], label: nextStartsHamza ? "Stretch ×4" : "Stretch ×2",
          tip: nextStartsHamza ? "Silah kubra: the pronoun vowel meets a hamza. Hold for 4–5 counts."
            : "Silah sughra: lengthen the pronoun vowel for 2 counts when joining." });
      } else if (cl.marks.includes(DAGGER_ALEF) && !(ayahEnds.has(w) && isLast)) {
        marks.push({ kind: "madd", word: w, clusters: [c], label: "Stretch ×2",
          tip: "Natural madd (small alif): hold for 2 counts." });
      }
    });

    if (ayahEnds.has(w)) {
      const letters = word.map((cl, i) => ({ cl, i })).filter(x => isLetter(x.cl.base));
      const last = letters[letters.length - 1];
      const before = letters[letters.length - 2];
      if (last && before && !before.cl.marks.includes(MADDAH)) {
        const prev = letters[letters.length - 3];
        const longVowel =
          before.cl.marks.includes(DAGGER_ALEF) ||
          (before.cl.base === "ا" && !VOWEL_OR_TANWEEN.test(before.cl.marks)) ||
          ((before.cl.base === "ي" || before.cl.base === "ى") && !before.cl.marks && !!prev?.cl.marks.includes("\u0650")) ||
          (before.cl.base === "و" && !before.cl.marks && !!prev?.cl.marks.includes("\u064F"));
        if (longVowel) {
          marks.push({ kind: "madd", word: w, clusters: [before.i], label: "Stretch ×2–6",
            tip: "Madd at a stop: when you stop on this word, hold the long vowel for 2, 4 or 6 counts." });
        }
      }
    }
  });

  return marks;
}

export function countByKind(marks: TajweedMark[]): Record<TajweedKind, number> {
  const counts = { madd: 0, ikhfa: 0, idgham: 0, iqlab: 0, ghunnah: 0, qalqalah: 0, wasl: 0 };
  for (const m of marks) if (m.label || m.kind === "wasl") counts[m.kind]++;
  return counts;
}
