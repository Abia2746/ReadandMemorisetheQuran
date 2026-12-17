"use client";

import { BookOpen, Brain, Moon, Mic, Cpu } from "lucide-react";
import { TAJWEED_META, type TajweedKind } from "@/lib/tajweed";

type Props = {
  ruleCounts: Record<TajweedKind, number>;
  fromMemory: boolean;
  onFromMemory: (v: boolean) => void;
  engine: "browser" | "whisper";
  onEngine: (v: "browser" | "whisper") => void;
  browserSpeech: boolean;
  wordCount: number;
  dueNote: string | null;
  error: string | null;
  onStart: () => void;
};

export function PrepareSheet({ ruleCounts, fromMemory, onFromMemory, engine, onEngine, browserSpeech, wordCount, dueNote, error, onStart }: Props) {
  const focus = (Object.keys(ruleCounts) as TajweedKind[])
    .filter(k => ruleCounts[k] > 0 && k !== "wasl")
    .sort((a, b) => ruleCounts[b] - ruleCounts[a])
    .slice(0, 3);

  return <section className="am-recite-sheet" aria-labelledby="prepare-title">
    <div className="am-recite-handle" aria-hidden />
    <h2 id="prepare-title" className="font-[family-name:var(--font-editorial)] italic text-2xl text-[#F5EBE0] text-center">Prepare your tilawa</h2>

    <ol className="mt-5 grid gap-4 rounded-2xl border border-[#4A3828] bg-[#241913]/70 p-4">
      <li className="flex gap-3">
        <BookOpen className="mt-0.5 shrink-0 text-[#D4AF37]" size={20} aria-hidden />
        <div>
          <p className="font-semibold text-[#F5EBE0]">Review the rules</p>
          <p className="text-sm text-[#C0AB90]">
            {focus.length
              ? <>This passage has {focus.map(k => `${TAJWEED_META[k].name} ×${ruleCounts[k]}`).join(" · ")}. The coloured guide marks them from the written text.</>
              : <>Read the passage once with the colour guide before reciting.</>}
          </p>
        </div>
      </li>
      <li className="flex gap-3">
        <Moon className="mt-0.5 shrink-0 text-[#D4AF37]" size={20} aria-hidden />
        <div>
          <p className="font-semibold text-[#F5EBE0]">A quiet place</p>
          <p className="text-sm text-[#C0AB90]">Background noise makes word recognition far less reliable.</p>
        </div>
      </li>
      <li className="flex gap-3">
        <Mic className="mt-0.5 shrink-0 text-[#D4AF37]" size={20} aria-hidden />
        <div>
          <p className="font-semibold text-[#F5EBE0]">Recite calmly</p>
          <p className="text-sm text-[#C0AB90]">Pronounce each word clearly. Words light up as they are recognised in order.</p>
        </div>
      </li>
    </ol>

    <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 p-4">
      <Brain className="mt-0.5 shrink-0 text-[#D4AF37]" size={20} aria-hidden />
      <span className="flex-1">
        <span className="block font-semibold text-[#F5EBE0]">Recite from memory</span>
        <span className="block text-sm text-[#C0AB90]">
          The text stays hidden until you recite each word. Tap a hidden word to reveal it and hear the Qari; it then counts as assisted.
        </span>
      </span>
      <input type="checkbox" role="switch" className="am-switch" checked={fromMemory} onChange={e => onFromMemory(e.target.checked)}/>
    </label>

    <fieldset className="mt-4 rounded-2xl border border-[#4A3828] p-4">
      <legend className="px-1 text-sm font-semibold text-[#E6D5B8]">Speech recogniser</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="am-radio-card" data-checked={engine === "browser"}>
          <input type="radio" name="engine" value="browser" checked={engine === "browser"} onChange={() => onEngine("browser")} disabled={!browserSpeech}/>
          <Mic size={16} aria-hidden/> <span><strong>Browser</strong> · fastest{!browserSpeech && " (unavailable here)"}</span>
        </label>
        <label className="am-radio-card" data-checked={engine === "whisper"}>
          <input type="radio" name="engine" value="whisper" checked={engine === "whisper"} onChange={() => onEngine("whisper")}/>
          <Cpu size={16} aria-hidden/> <span><strong>On-device Whisper</strong> · private, first use downloads a model</span>
        </label>
      </div>
    </fieldset>

    {dueNote && <p className="mt-3 text-center text-sm text-[#C8A96E]">{dueNote}</p>}
    {error && <p role="alert" className="mt-3 rounded-xl border border-[#C62828]/60 bg-[#C62828]/15 p-3 text-sm text-[#F5EBE0]">{error}</p>}

    <button type="button" onClick={onStart} className="am-recite-start mt-5">
      <Mic size={20} aria-hidden/> Bismillah, I recite
      <span className="ml-auto rounded-full bg-[#1A120D]/15 px-2.5 py-0.5 text-sm">{wordCount} words</span>
    </button>
  </section>;
}
