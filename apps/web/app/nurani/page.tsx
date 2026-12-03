"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {BookOpen,Moon,Hand,Brain,Mic,ChevronLeft,Settings,Star} from "lucide-react";
import {RecitationProvider,useRecitation} from "@/components/audio/RecitationProvider";
import {fetchVerse,type QuranVerse} from "@/lib/verseApi";
import {AYAHS_PER_SURAH} from "@/lib/quranMetadata";
import {previewPosition} from "@/lib/arabicAlignment";
import "./nurani.css";

function hints(ar:string,next:string){
 const h:string[]=[];
 if(/[ٓ]/u.test(ar))h.push("Stretch");
 if(/[نم]ّ/u.test(ar))h.push("Nasalize");
 if(/[قطبجد]ْ/u.test(ar))h.push("Bounce");
 if(/[نْ][ْ]?$/u.test(ar)&&/^[يرملون]/u.test(next))h.push("Merge");
 return h;
}
function Screen(){
 const [verses,setVerses]=useState<QuranVerse[]>([]),[first,setFirst]=useState(1),[prepare,setPrepare]=useState(true),[blind,setBlind]=useState(false),[settings,setSettings]=useState(false),[error,setError]=useState(""),[active,setActive]=useState<string|null>(null),[engine,setEngine]=useState<"browser"|"whisper">("browser");
 const rec=useRecitation();
 useEffect(()=>{const ctrl=new AbortController();setVerses([]);setError("");Promise.all(Array.from({length:Math.min(7,AYAHS_PER_SURAH[2]-first+1)},(_,i)=>fetchVerse(2,first+i,"dosari","en",ctrl.signal))).then(v=>{if(!ctrl.signal.aborted)setVerses(v)}).catch(()=>{if(!ctrl.signal.aborted)setError("Qur’an source unavailable. Check your connection and configured API.")});return()=>ctrl.abort()},[first]);
 const current=verses[0];const count=verses.reduce((n,v)=>n+v.words.reduce((sum,w)=>sum+Array.from(w.arabic).filter(c=>/\p{L}/u.test(c)).length,0),0)*10;
 async function begin(){if(!current)return;setError("");try{await rec.startMicrophone(o=>{const i=previewPosition(current.words,o.transcript,0);setActive(i===null?null:current.words[i]?.id||null)},engine);setPrepare(false)}catch(e){setError(e instanceof Error?e.message:"Microphone unavailable")}}
 function change(n:number){rec.stopMicrophone();setActive(null);setFirst(Math.max(1,Math.min(286,n)))}
 return <main className="nurani-native" data-prepare={prepare}>
 <div className="nurani-art" aria-hidden="true"/>
 <header><button className="n-round n-back" aria-label="Back to reader" onClick={()=>{rec.stopMicrophone();setPrepare(false)}}><ChevronLeft/></button><div className="n-seal">۞</div><h1><span lang="ar">البقرة</span> · AL-BAQARAH</h1><p>◇ NURANI SANCTUARY ◇</p></header>
 <nav aria-label="Learning"><Link href="/sanctuary/">Sanctuary</Link><button onClick={()=>{rec.stopMicrophone();setPrepare(true)}} aria-current="page">Memorise</button><Link href="/journey/">Review</Link></nav>
 <section className="n-reader" aria-label="Al-Baqarah passage">
 {first===1&&<div className="n-basmala" lang="ar" dir="rtl">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</div>}
 {!verses.length&&!error&&<p role="status">Loading Qur’an passage…</p>}
 {verses.map(v=><article key={v.ayah} className="n-ayah" dir="rtl"><div className="n-words">{v.words.length?v.words.map((w,i)=><button key={w.id} className="n-word" data-active={active===w.id} onClick={()=>{void rec.playVerse(v.audio_url,"2:"+v.ayah).catch(()=>setError("Audio unavailable"))}}><span className="n-ar" lang="ar">{blind&&rec.state.listening&&active!==w.id?"•••":w.arabic}</span><span className="n-gloss" dir="ltr">{v.ayah===1&&i===0?"Alif · Lam · Mim":w.meaning||"Meaning unavailable"}</span><span className="n-rule" dir="ltr">{hints(w.arabic,v.words[i+1]?.arabic||"").join(" · ")}</span></button>):<span lang="ar" className="n-ar">{v.arabic_uthmani}</span>}<span className="n-number">{v.ayah.toLocaleString("ar")}</span></div></article>)}
 </section>
 {prepare?<section className="n-sheet"><div className="n-handle"/><h2>✧ Prepare your tilawa ✧</h2><p className="n-sub">Three simple steps</p><div className="n-steps"><div className="n-rows">{[[BookOpen,"Review the rules","Review the Tajweed cues."],[Moon,"A quiet place","Reduce noise around you."],[Hand,"Recite calmly","Pronounce each word clearly."]].map(([Icon,title,copy])=>{const I=Icon as typeof BookOpen;return <div className="n-step" key={String(title)}><span><I size={19}/></span><div><strong>{String(title)}</strong><small>{String(copy)}</small></div></div>})}</div><figure className="n-noor"><div className="n-portrait" aria-hidden="true"><svg viewBox="0 0 90 145"><defs><linearGradient id="veil"><stop stopColor="#c2cfad"/><stop offset="1" stopColor="#426d60"/></linearGradient></defs><path d="M8 145Q4 110 24 89Q6 60 21 26Q43 -1 68 23Q86 53 69 91Q88 111 85 145" fill="url(#veil)" stroke="#c9a24b"/><ellipse cx="45" cy="51" rx="19" ry="26" fill="#e6bf99"/><path d="M25 40Q43 14 66 43Q63 16 44 18Q25 19 25 40M19 66Q45 94 72 65L65 103Q42 120 20 90" fill="url(#veil)"/><path d="M33 48q5 -3 9 0m7 0q5 -3 9 0m-17 16q5 3 10 0" fill="none" stroke="#634c3b" strokeWidth="1.4"/></svg></div><figcaption>Ustadha Noor</figcaption></figure></div>
 <label className="n-memory"><Brain size={20}/><span>Recite from memory<small>{blind?"On":"Off"}</small></span><input type="checkbox" checked={blind} onChange={e=>setBlind(e.target.checked)}/></label>
 <p className="n-reward"><Moon size={17}/><strong>{count||"—"}</strong> estimated hasanat for this reading</p>
 <button className="n-gold" disabled={!current} onClick={()=>void begin()}>☾ Bismillah, I recite</button></section>:<footer className="n-footer"><button className="n-round" aria-label="Previous passage" onClick={()=>change(first-7)}><ChevronLeft/></button><button className="n-round n-mic" onClick={()=>{if(rec.state.listening)rec.stopMicrophone();else setPrepare(true)}}><Mic/><small>{rec.state.listening?"Stop":"Recite"}</small></button><button className="n-round" aria-label="Settings" onClick={()=>setSettings(!settings)}><Settings/></button></footer>}
 {settings&&<section className="n-settings"><label>Starting ayah <input type="number" min={1} max={286} value={first} onChange={e=>change(Number(e.target.value)||1)}/></label><label>Recognition <select value={engine} onChange={e=>setEngine(e.target.value as "browser"|"whisper")}><option value="browser">Browser speech (may use cloud)</option><option value="whisper">On-device Whisper</option></select></label><button onClick={()=>setSettings(false)}>Done</button></section>}
 {error&&<p role="alert" className="n-error">{error}</p>}{rec.state.listening&&<p className="n-error" role="status">Listening · approximate word following, not certified Tajweed.</p>}
 </main>
}
export default function Nurani(){return <RecitationProvider><Screen/></RecitationProvider>}
