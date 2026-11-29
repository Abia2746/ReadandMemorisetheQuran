"use client";

import { RotateCcw, Target, CheckCircle2 } from "lucide-react";
import type { SessionSummary as Summary, TrackerSnapshot } from "@/lib/recitation/engine";
import type { Passage } from "@/lib/recitation/passage";

type Props = {
  passage: Passage;
  summary: Summary;
  snapshot: TrackerSnapshot;
  fromMemory: boolean;
  nextDue: string | null;
  onOverride: (index: number) => void;
  onRetry: () => void;
  onPracticeMistakes: () => void;
};

const KIND_TEXT = { incorrect: "Did not match", skipped: "Skipped", uncertain: "Uncertain", pending: "Not reached" } as const;

export function SessionSummary({ passage, summary, snapshot, fromMemory, nextDue, onOverride, onRetry, onPracticeMistakes }: Props) {
  const flagged = snapshot.states
    .map((state, index) => ({ state, index }))
    .filter(x => x.state === "incorrect" || x.state === "skipped" || x.state === "uncertain");
  const assisted = new Set(snapshot.assisted);
  const pct = summary.total ? Math.round((summary.independentCorrect / summary.total) * 100) : 0;
  const stats = [
    { label: "Independent", value: summary.independentCorrect, tone: "text-[#4CC38A]" },
    { label: "Assisted", value: summary.assisted, tone: "text-[#C8A96E]" },
    { label: "Uncertain", value: summary.uncertain, tone: "text-[#E3B341]" },
    { label: "Mismatched", value: summary.incorrect, tone: "text-[#F07167]" },
    { label: "Skipped", value: summary.skipped, tone: "text-[#F07167]" },
    { label: "Not reached", value: summary.unrecited, tone: "text-[#C0AB90]" },
  ];

  return <section className="am-recite-sheet" aria-labelledby="summary-title">
    <h2 id="summary-title" className="font-[family-name:var(--font-editorial)] italic text-2xl text-[#F5EBE0] text-center">Session summary</h2>
    <p className="mt-1 text-center text-sm text-[#C0AB90]">
      {fromMemory ? "From memory" : "Reading"} · {pct}% recalled independently{summary.repeats ? ` · ${summary.repeats} repeated` : ""}{summary.selfCorrections ? ` · ${summary.selfCorrections} self-corrected` : ""}
    </p>

    <dl className="mt-4 grid grid-cols-3 gap-2">
      {stats.map(s => <div key={s.label} className="rounded-xl border border-[#4A3828] bg-[#241913]/70 p-3 text-center">
        <dt className="text-xs uppercase tracking-wider text-[#C0AB90]">{s.label}</dt>
        <dd className={`text-2xl font-semibold ${s.tone}`}>{s.value}</dd>
      </div>)}
    </dl>

    {nextDue && <p className="mt-3 text-center text-sm text-[#C8A96E]">Next review of this passage: {nextDue}</p>}

    {flagged.length > 0 && <div className="mt-4">
      <h3 className="text-sm font-semibold text-[#E6D5B8]">Words to check</h3>
      <p className="text-xs text-[#C0AB90]">Added to your revision list automatically. If the assessment was wrong, mark the word as correct.</p>
      <ul className="mt-2 grid gap-2">
        {flagged.map(({ state, index }) => {
          const w = passage.words[index];
          return <li key={w.key} className="flex items-center gap-3 rounded-xl border border-[#4A3828] p-2.5">
            <span lang="ar" dir="rtl" className="font-[family-name:var(--font-quran)] text-2xl text-[#F5EBE0]">{w.arabic}</span>
            <span className="flex-1 text-xs text-[#C0AB90]">
              {KIND_TEXT[state as keyof typeof KIND_TEXT]} · ayah {w.ayah}
              {snapshot.heard[index] ? <> · heard <span lang="ar" dir="rtl">{snapshot.heard[index]}</span></> : null}
              {assisted.has(index) ? " · revealed" : ""}
            </span>
            <button type="button" onClick={() => onOverride(index)} className="am-small-action inline-flex items-center gap-1">
              <CheckCircle2 size={14} aria-hidden/> I said it correctly
            </button>
          </li>;
        })}
      </ul>
    </div>}

    <div className="mt-5 grid gap-2 sm:grid-cols-2">
      <button type="button" onClick={onRetry} className="am-small-action inline-flex items-center justify-center gap-2 py-3">
        <RotateCcw size={16} aria-hidden/> Recite again
      </button>
      <button type="button" onClick={onPracticeMistakes} disabled={!flagged.length && !summary.assisted}
        className="am-gold-action inline-flex items-center justify-center gap-2 py-3 disabled:opacity-40">
        <Target size={16} aria-hidden/> Practise the difficult ayahs
      </button>
    </div>
  </section>;
}
