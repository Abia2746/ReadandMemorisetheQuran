"use client";

import { memo } from "react";
import { clusters, TAJWEED_META, type TajweedMark } from "@/lib/tajweed";
import type { WordState } from "@/lib/recitation/engine";
import type { Passage } from "@/lib/recitation/passage";

export type WordView = {
  state: WordState;
  hidden: boolean;
  current: boolean;
  assisted: boolean;
};

type Props = {
  passage: Passage;
  views: WordView[];
  marksByWord: Map<number, TajweedMark[]>;
  showTajweed: boolean;
  showLabels: boolean;
  onWord: (index: number) => void;
};

const STATE_LABEL: Record<WordState, string> = {
  pending: "not yet recited",
  correct: "recited correctly",
  uncertain: "uncertain, please check",
  incorrect: "did not match",
  skipped: "skipped",
};

function WordGlyphs({ arabic: raw, marks, colour }: { arabic: string; marks: TajweedMark[]; colour: boolean }) {
  const arabic = raw.replace(/\s+(?=[\u06D6-\u06ED])/g, "");
  if (!colour || !marks.length) return <>{arabic}</>;
  const tint = new Map<number, string>();
  for (const m of marks) for (const c of m.clusters) if (!tint.has(c)) tint.set(c, TAJWEED_META[m.kind].color);
  return <>{clusters(arabic).map((cl, i) => {
    const color = tint.get(i);
    return color ? <span key={i} style={{ color }}>{cl.base + cl.marks}</span> : <span key={i}>{cl.base + cl.marks}</span>;
  })}</>;
}

export const PassageText = memo(function PassageText({ passage, views, marksByWord, showTajweed, showLabels, onWord }: Props) {
  return <div className="am-recite-text" dir="rtl" lang="ar">
    {passage.words.map((w, i) => {
      const view = views[i];
      const marks = marksByWord.get(i) ?? [];
      const label = showTajweed && showLabels && !view.hidden ? marks.find(m => m.label) : undefined;
      const end = passage.ayahEnds.has(i);
      return <span key={w.key} className="am-recite-unit">
        <button type="button" className="am-recite-word"
          data-state={view.state} data-hidden={view.hidden} data-current={view.current} data-assisted={view.assisted}
          aria-label={view.hidden ? `Hidden word ${i + 1}. Tap to reveal and hear it.` : `${w.arabic}, ${STATE_LABEL[view.state]}`}
          title={label?.tip}
          onClick={() => onWord(i)}>
          <span className="am-recite-glyphs"><WordGlyphs arabic={w.arabic} marks={marks} colour={showTajweed && !view.hidden}/></span>
          {label && <span className="am-recite-rule" dir="ltr" style={{ color: TAJWEED_META[label.kind].color }}>{label.label}</span>}
        </button>
        {end && <span className="am-recite-ayah" aria-label={`End of ayah ${w.ayah}`}>
          {"\u06DD"}{w.ayah.toLocaleString("ar-EG")}
        </span>}
      </span>;
    })}
  </div>;
});
