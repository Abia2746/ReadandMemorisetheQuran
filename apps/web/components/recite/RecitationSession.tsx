"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Eye, EyeOff, Palette, Square, X } from "lucide-react";
import { useRecitation, type SpeechObservation } from "@/components/audio/RecitationProvider";
import { RecitationTracker, summarise, type TrackerSnapshot } from "@/lib/recitation/engine";
import { loadPassage, type Passage } from "@/lib/recitation/passage";
import { recordAttempt, attemptsFor, passageKey } from "@/lib/recitation/recallLog";
import { detectTajweed, countByKind, type TajweedMark } from "@/lib/tajweed";
import { flagDifficultWord, removeDifficultWord } from "@/lib/difficultWords";
import { SURAH_NAMES } from "@/lib/quranMetadata";
import { useStudyAuth, accessToken } from "@/lib/auth";
import { postJSON } from "@/lib/verseApi";
import { PassageText, type WordView } from "./PassageText";
import { PrepareSheet } from "./PrepareSheet";
import { SessionSummary } from "./SessionSummary";

type Phase = "prepare" | "listening" | "summary";

export function RecitationSession({ surah, from, to }: { surah: number; from: number; to: number }) {
  const passage = use(loadPassage(surah, from, to));
  return <SessionBody key={passageKey(surah, from, to)} passage={passage}/>;
}

function SessionBody({ passage }: { passage: Passage }) {
  const { state: audio, startMicrophone, stopMicrophone, playVerse } = useRecitation();
  const auth = useStudyAuth();
  const [phase, setPhase] = useState<Phase>("prepare");
  const [fromMemory, setFromMemory] = useState(true);
  const [engine, setEngine] = useState<"browser" | "whisper">("browser");
  const [browserSpeech, setBrowserSpeech] = useState(true);
  const [showTajweed, setShowTajweed] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<TrackerSnapshot>(() => new RecitationTracker(passage.words).snapshot());
  const [preview, setPreview] = useState<number | null>(null);
  const [revealed, setRevealed] = useState<Set<number>>(new Set());
  const [nextDue, setNextDue] = useState<string | null>(null);
  const tracker = useRef(new RecitationTracker(passage.words));
  const frame = useRef<number | null>(null);

  const marks = useMemo(() => detectTajweed(passage.words.map(w => w.arabic), passage.ayahEnds), [passage]);
  const marksByWord = useMemo(() => {
    const map = new Map<number, TajweedMark[]>();
    for (const m of marks) map.set(m.word, [...(map.get(m.word) ?? []), m]);
    return map;
  }, [marks]);
  const ruleCounts = useMemo(() => countByKind(marks), [marks]);
  const lastAttempt = useMemo(() => attemptsFor(passage.surah, passage.from, passage.to).at(-1) ?? null, [passage, phase]);

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    const supported = !!(w.SpeechRecognition || w.webkitSpeechRecognition);
    setBrowserSpeech(supported);
    if (!supported) setEngine("whisper");
  }, []);

  useEffect(() => () => { stopMicrophone(); if (frame.current) cancelAnimationFrame(frame.current); }, [stopMicrophone]);

  const publish = useCallback(() => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      setSnapshot(tracker.current.snapshot());
    });
  }, []);

  const finish = useCallback((auto: boolean) => {
    stopMicrophone();
    tracker.current.ingest("", null, true);
    const snap = tracker.current.snapshot();
    setSnapshot(snap);
    setPreview(null);
    const s = summarise(snap);
    if (!auto && s.correct + s.uncertain + s.incorrect === 0) { setPhase("prepare"); setError("No recited words were recognised. Check the microphone and try again."); return; }
    const { schedule } = recordAttempt(passage.surah, passage.from, passage.to, fromMemory, s);
    setNextDue(schedule.due);
    snap.states.forEach((state, i) => {
      const reason = state === "incorrect" ? "Recited differently during tilawa"
        : state === "skipped" ? "Skipped during tilawa"
        : state === "uncertain" ? "Recognition uncertain during tilawa"
        : snap.assisted.includes(i) ? "Revealed for help during recall" : null;
      if (!reason) return;
      const w = passage.words[i];
      const word = w.verse.words[w.wordIndex];
      flagDifficultWord(passage.surah, w.ayah, word, reason);
      if (auth.isSignedIn) void accessToken().then(token => postJSON("/api/learning/difficult/flag", token,
        { surah: passage.surah, ayah: w.ayah, index: word.index, arabic: word.arabic, meaning: word.meaning, reason })).catch(() => {});
    });
    setPhase("summary");
  }, [stopMicrophone, passage, fromMemory, auth.isSignedIn]);

  const onObservation = useCallback((o: SpeechObservation) => {
    if (o.final) {
      tracker.current.ingest(o.transcript, o.confidence);
      setPreview(null);
      publish();
      if (tracker.current.finished) finish(true);
    } else {
      setPreview(tracker.current.previewCursor(o.transcript));
    }
  }, [publish, finish]);

  const start = async () => {
    setError(null);
    tracker.current = new RecitationTracker(passage.words);
    setSnapshot(tracker.current.snapshot());
    setRevealed(new Set());
    setPreview(null);
    setPhase("listening");
    try {
      await startMicrophone(onObservation, engine, { continuous: true });
    } catch (e) {
      setPhase("prepare");
      const message = e instanceof Error ? e.message : String(e);
      setError(/denied|NotAllowed|permission/i.test(message)
        ? "Microphone access was declined. Allow the microphone for this site (on iPad: Settings › Safari › Microphone), then try again."
        : message);
    }
  };

  const cancel = () => { stopMicrophone(); setPhase("prepare"); setPreview(null); };

  const revealWord = (i: number) => {
    if (phase !== "listening") return;
    const w = passage.words[i];
    if (fromMemory && snapshot.states[i] === "pending" && !revealed.has(i)) {
      tracker.current.markAssisted(i);
      setRevealed(prev => new Set(prev).add(i));
      publish();
      void playVerse(w.verse.audio_url, `${passage.surah}:${w.ayah}`).catch(() => {});
    }
  };

  const override = (i: number) => {
    tracker.current.overrideCorrect(i);
    const snap = tracker.current.snapshot();
    setSnapshot(snap);
    const w = passage.words[i];
    removeDifficultWord(w.key);
  };

  const practiseMistakes = () => {
    const ayahs = new Set<number>();
    snapshot.states.forEach((s, i) => { if (s !== "correct" && s !== "pending") ayahs.add(passage.words[i].ayah); });
    snapshot.assisted.forEach(i => ayahs.add(passage.words[i].ayah));
    const list = [...ayahs].sort((a, b) => a - b);
    if (!list.length) return;
    window.location.href = `/recite/?surah=${passage.surah}&from=${list[0]}&to=${list[list.length - 1]}`;
  };

  const cursor = preview ?? snapshot.cursor;
  const views: WordView[] = passage.words.map((_, i) => {
    const state = snapshot.states[i];
    const spokenAhead = preview !== null && i < preview;
    return {
      state,
      current: phase === "listening" && i === cursor,
      assisted: snapshot.assisted.includes(i),
      hidden: phase === "listening" && fromMemory && state === "pending" && !spokenAhead && !revealed.has(i),
    };
  });
  const progress = Math.round((snapshot.cursor / Math.max(1, passage.words.length)) * 100);
  const name = SURAH_NAMES[passage.surah - 1];
  const range = passage.from === passage.to ? `Ayah ${passage.from}` : `Ayahs ${passage.from}–${passage.to}`;

  return <main className="am-recite" data-phase={phase}>
    <header className="am-recite-header">
      {phase === "listening"
        ? <p className="am-recite-status" role="status" aria-live="polite">
            <span className="am-recite-dot" style={{ transform: `scale(${1 + audio.micLevel * 0.8})` }} aria-hidden/>
            {audio.listening ? "Listening to your tilawa" : "Starting microphone…"}
          </p>
        : <Link href={`/?surah=${passage.surah}&ayah=${passage.from}`} className="am-recite-icon" aria-label="Back to reader"><ChevronLeft size={20}/></Link>}
      <div className="text-center">
        <p className="text-xs uppercase tracking-[0.25em] text-[#C0AB90]">{name}</p>
        <h1 className="font-[family-name:var(--font-editorial)] text-xl text-[#EDD39F]">{range}</h1>
      </div>
      <div className="flex gap-2">
        <button type="button" className="am-recite-icon" aria-pressed={showTajweed} aria-label="Colour Tajweed guide" onClick={() => setShowTajweed(v => !v)}><Palette size={18}/></button>
        <button type="button" className="am-recite-icon" aria-pressed={fromMemory} disabled={phase === "listening"}
          aria-label={fromMemory ? "Recite from memory is on" : "Recite from memory is off"} onClick={() => setFromMemory(v => !v)}>
          {fromMemory ? <EyeOff size={18}/> : <Eye size={18}/>}
        </button>
      </div>
    </header>

    <div className="am-recite-progress" aria-label={`Progress ${progress}%`}>
      <span style={{ width: `${progress}%` }}/>
    </div>

    <PassageText passage={passage} views={views} marksByWord={marksByWord}
      showTajweed={showTajweed} showLabels={phase !== "listening"} onWord={revealWord}/>

    {phase === "listening" && <>
      <p className="am-recite-note" aria-live="polite">{audio.note}</p>
      <footer className="am-recite-controls">
        <button type="button" onClick={cancel} className="am-recite-cancel"><X size={18} aria-hidden/><span>Cancel</span></button>
        <button type="button" onClick={() => finish(false)} className="am-recite-stop" aria-label="Finish recitation"><Square size={26} fill="currentColor"/></button>
        <span className="w-16" aria-hidden/>
      </footer>
    </>}

    {phase === "prepare" && <PrepareSheet ruleCounts={ruleCounts} fromMemory={fromMemory} onFromMemory={setFromMemory}
      engine={engine} onEngine={setEngine} browserSpeech={browserSpeech} wordCount={passage.words.length}
      dueNote={lastAttempt ? `Last attempt: ${lastAttempt.independent}/${lastAttempt.total} words recalled independently` : null}
      error={error} onStart={() => { void start(); }}/>}

    {phase === "summary" && <SessionSummary passage={passage} summary={summarise(snapshot)} snapshot={snapshot}
      fromMemory={fromMemory} nextDue={nextDue} onOverride={override} onRetry={() => setPhase("prepare")} onPracticeMistakes={practiseMistakes}/>}

    <p className="am-recite-disclaimer">
      Word tracking compares recognised text with the mushaf. It does not assess harakat, shaddah, madd, ghunnah or makharij from your voice; the colour guide shows the rules written in the text.
    </p>
  </main>;
}
