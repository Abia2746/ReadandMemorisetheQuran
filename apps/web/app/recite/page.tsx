"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { RecitationProvider } from "@/components/audio/RecitationProvider";
import dynamic from "next/dynamic";
const RecitationSession = dynamic(() => import("@/components/recite/RecitationSession").then(m => m.RecitationSession), { ssr: false });
import { clampRange } from "@/lib/recitation/passage";

function FromQuery() {
  const search = useSearchParams();
  const raw = Number(search.get("surah") || "2");
  const surah = Number.isInteger(raw) && raw >= 1 && raw <= 114 ? raw : 2;
  const [from, to] = clampRange(surah, Number(search.get("from") || search.get("ayah") || "1"), Number(search.get("to") || search.get("from") || search.get("ayah") || "1"));
  return <RecitationSession surah={surah} from={from} to={to}/>;
}

export default function RecitePage() {
  return <RecitationProvider>
    <Suspense fallback={<div className="am-recite"><p className="am-recite-note">Preparing the passage…</p></div>}>
      <FromQuery/>
    </Suspense>
  </RecitationProvider>;
}
