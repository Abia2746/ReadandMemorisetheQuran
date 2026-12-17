/**
 * Qur'an-constrained word tracker for live recitation.
 *
 * It aligns speech-recognition text against the known passage, one word at a
 * time, so the learner sees which word they are on and which words were
 * missed, substituted or repeated. It compares letters, not sound: it cannot
 * certify harakat, shaddah, madd, ghunnah or makharij. A word is only marked
 * correct when that whole word was heard in its expected position.
 *
 * Kept free of runtime imports so it can be unit-tested directly by Node.
 */

export type WordState = "pending" | "correct" | "uncertain" | "incorrect" | "skipped";

export type ExpectedWord = {
  key: string;
  arabic: string;
  ayah: number;
  index: number;
};

export type TrackerEventKind =
  | "correct" | "uncertain" | "incorrect" | "skipped" | "repeated" | "self-corrected" | "noise";

export type TrackerEvent = {
  kind: TrackerEventKind;
  word: number | null;
  heard: string;
  score: number;
};

export type TrackerSnapshot = {
  states: WordState[];
  heard: (string | null)[];
  scores: number[];
  cursor: number;
  assisted: number[];
  repeats: number;
  selfCorrections: number;
};

export const MATCH = 0.82;
export const UNCERTAIN = 0.62;
const LOOKAHEAD = 3;
const LOW_CONFIDENCE = 0.5;
const MAX_CARRY = 2;

const HARAKAT = /[\u0610-\u061A\u064B-\u065F\u06D6-\u06DC\u06DF-\u06E4\u06E7-\u06ED\u08D3-\u08FF\u0640]/g;

/** Letter-only form of a word, with Uthmani spellings mapped to common modern ones. */
export function normalizeArabic(value: string): string {
  return value
    .replace(/\u0649\u0670/g, "\u0649")
    .replace(/\u0670/g, "\u0627")
    .replace(/[\u06E5\u06E6]/g, "")
    .normalize("NFKD")
    .replace(HARAKAT, "")
    .replace(/[\u0622\u0623\u0625\u0671\u0672\u0673]/g, "\u0627")
    .replace(/\u0649/g, "\u064A")
    .replace(/\u0624/g, "\u0648")
    .replace(/\u0626/g, "\u064A")
    .replace(/\u0629/g, "\u0647")
    .replace(/[^\u0621-\u064A\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function skeleton(form: string): string {
  return form.replace(/[\u0627\u0621]/g, "");
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

function ratio(a: string, b: string): number {
  const longest = Math.max(a.length, b.length);
  return longest === 0 ? 0 : 1 - levenshtein(a, b) / longest;
}

/** Similarity of two already-normalised forms, 0..1. Short words must match exactly. */
export function wordSimilarity(heard: string, expected: string): number {
  if (!heard || !expected) return 0;
  if (heard === expected) return 1;
  const full = ratio(heard, expected);
  if (expected.length <= 2 || heard.length <= 2) return full >= 1 ? 1 : Math.min(full, UNCERTAIN - 0.01);
  const a = skeleton(heard), b = skeleton(expected);
  const loose = a.length >= 3 && b.length >= 3 ? ratio(a, b) * 0.97 : 0;
  return Math.max(full, loose);
}

export function tokenize(transcript: string): string[] {
  return normalizeArabic(transcript).split(" ").filter(Boolean);
}

export class RecitationTracker {
  readonly words: ExpectedWord[];
  private forms: string[];
  private states: WordState[];
  private heard: (string | null)[];
  private scores: number[];
  private assisted = new Set<number>();
  private carry: string[] = [];
  private started = false;
  cursor = 0;
  repeats = 0;
  selfCorrections = 0;

  constructor(words: ExpectedWord[]) {
    this.words = words;
    this.forms = words.map(w => normalizeArabic(w.arabic));
    this.states = words.map(() => "pending");
    this.heard = words.map(() => null);
    this.scores = words.map(() => 0);
  }

  get finished() { return this.cursor >= this.words.length; }
  get progress() { return this.words.length ? this.cursor / this.words.length : 0; }

  clone(): RecitationTracker {
    const copy = new RecitationTracker(this.words);
    copy.states = [...this.states];
    copy.heard = [...this.heard];
    copy.scores = [...this.scores];
    copy.assisted = new Set(this.assisted);
    copy.carry = [...this.carry];
    copy.started = this.started;
    copy.cursor = this.cursor;
    copy.repeats = this.repeats;
    copy.selfCorrections = this.selfCorrections;
    return copy;
  }

  /** The learner asked to see a word before reciting it. */
  markAssisted(index: number) {
    if (index >= 0 && index < this.words.length) this.assisted.add(index);
  }

  /** Learner feedback that the tracker misjudged a word. */
  overrideCorrect(index: number) {
    if (index < 0 || index >= this.words.length) return;
    this.states[index] = "correct";
    this.scores[index] = 1;
  }

  snapshot(): TrackerSnapshot {
    return {
      states: [...this.states], heard: [...this.heard], scores: [...this.scores],
      cursor: this.cursor, assisted: [...this.assisted].sort((a, b) => a - b),
      repeats: this.repeats, selfCorrections: this.selfCorrections,
    };
  }

  /** Where the learner appears to be, from a still-changing interim transcript. Never commits. */
  previewCursor(transcript: string): number {
    const trial = this.clone();
    trial.ingest(transcript, null, true);
    return trial.cursor;
  }

  ingest(transcript: string, confidence: number | null, flushCarry = false): TrackerEvent[] {
    const tokens = [...this.carry, ...tokenize(transcript)];
    this.carry = [];
    const events: TrackerEvent[] = [];
    let t = 0;
    while (t < tokens.length && this.cursor < this.words.length) {
      const used = this.step(tokens, t, confidence, events, flushCarry);
      if (used === -1) {
        this.carry = tokens.slice(t, t + MAX_CARRY);
        break;
      }
      t += used;
    }
    return events;
  }

  private score(token: string, index: number) {
    return index >= 0 && index < this.forms.length ? wordSimilarity(token, this.forms[index]) : 0;
  }

  private accept(index: number, heard: string, score: number, confidence: number | null, events: TrackerEvent[]) {
    let kind: WordState = score >= MATCH ? "correct" : "uncertain";
    if (kind === "correct" && typeof confidence === "number" && confidence > 0 && confidence < LOW_CONFIDENCE) {
      kind = "uncertain";
    }
    this.states[index] = kind;
    this.heard[index] = heard;
    this.scores[index] = score;
    this.cursor = index + 1;
    this.started = true;
    events.push({ kind, word: index, heard, score });
  }

  /** Returns tokens consumed, or -1 to wait for more speech before deciding. */
  private step(tokens: string[], t: number, confidence: number | null, events: TrackerEvent[], provisional: boolean): number {
    const c = this.cursor;
    const token = tokens[t];
    const next = tokens[t + 1];
    const s0 = this.score(token, c);

    if (next !== undefined && s0 < MATCH) {
      const joined = this.score(token + next, c);
      if (joined >= MATCH && joined > s0) { this.accept(c, `${token} ${next}`, joined, confidence, events); return 2; }
    }
    if (s0 < MATCH && c + 1 < this.forms.length) {
      const merged = wordSimilarity(token, this.forms[c] + this.forms[c + 1]);
      if (merged >= MATCH && merged > s0) {
        this.accept(c, token, merged, confidence, events);
        this.accept(c + 1, token, merged, confidence, events);
        return 1;
      }
    }
    if (s0 >= MATCH) { this.accept(c, token, s0, confidence, events); return 1; }

    let skipTo = -1, skipScore = 0, skipRank = 0;
    for (let k = 1; k <= LOOKAHEAD && c + k < this.forms.length; k++) {
      const raw = this.score(token, c + k);
      const rank = raw - 0.03 * k;
      if (raw >= MATCH && rank > skipRank) { skipTo = c + k; skipScore = raw; skipRank = rank; }
    }
    let repeatOf = -1, repeatScore = 0;
    for (let j = 1; j <= LOOKAHEAD && c - j >= 0; j++) {
      const s = this.score(token, c - j);
      if (s >= MATCH && s > repeatScore) { repeatOf = c - j; repeatScore = s; }
    }

    if (repeatOf >= 0 && repeatScore >= skipScore) {
      const prev = this.states[repeatOf];
      if (repeatOf === c - 1 && (prev === "incorrect" || prev === "uncertain")) {
        this.states[repeatOf] = "correct";
        this.heard[repeatOf] = token;
        this.scores[repeatOf] = repeatScore;
        this.selfCorrections++;
        events.push({ kind: "self-corrected", word: repeatOf, heard: token, score: repeatScore });
      } else {
        this.repeats++;
        events.push({ kind: "repeated", word: repeatOf, heard: token, score: repeatScore });
      }
      return 1;
    }

    if (skipTo >= 0) {
      const confirmed = next !== undefined
        ? this.score(next, skipTo + 1) >= UNCERTAIN || skipTo + 1 >= this.forms.length
        : this.forms[skipTo].length >= 5;
      if (confirmed) {
        for (let i = c; i < skipTo; i++) {
          this.states[i] = "skipped";
          events.push({ kind: "skipped", word: i, heard: "", score: 0 });
        }
        this.accept(skipTo, token, skipScore, confidence, events);
        return 1;
      }
      if (next === undefined && !provisional) return -1;
    }

    if (s0 >= UNCERTAIN) { this.accept(c, token, s0, confidence, events); return 1; }

    if (!this.started) { events.push({ kind: "noise", word: null, heard: token, score: s0 }); return 1; }

    if (next === undefined) {
      if (provisional) return 1;
      return -1;
    }
    if (this.score(next, c + 1) >= UNCERTAIN || c + 1 >= this.forms.length) {
      this.states[c] = "incorrect";
      this.heard[c] = token;
      this.scores[c] = s0;
      this.cursor = c + 1;
      events.push({ kind: "incorrect", word: c, heard: token, score: s0 });
      return 1;
    }
    events.push({ kind: "noise", word: null, heard: token, score: s0 });
    return 1;
  }
}

export type SessionSummary = {
  total: number;
  correct: number;
  uncertain: number;
  incorrect: number;
  skipped: number;
  unrecited: number;
  assisted: number;
  independentCorrect: number;
  repeats: number;
  selfCorrections: number;
};

export function summarise(snapshot: TrackerSnapshot): SessionSummary {
  const assisted = new Set(snapshot.assisted);
  const count = (state: WordState) => snapshot.states.filter(s => s === state).length;
  return {
    total: snapshot.states.length,
    correct: count("correct"),
    uncertain: count("uncertain"),
    incorrect: count("incorrect"),
    skipped: count("skipped"),
    unrecited: count("pending"),
    assisted: assisted.size,
    independentCorrect: snapshot.states.filter((s, i) => s === "correct" && !assisted.has(i)).length,
    repeats: snapshot.repeats,
    selfCorrections: snapshot.selfCorrections,
  };
}
