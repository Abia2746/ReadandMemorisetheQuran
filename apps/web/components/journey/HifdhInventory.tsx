"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {accessToken} from "@/lib/auth";
import {fetchJSON,postJSON} from "@/lib/verseApi";
import {AYAHS_PER_SURAH,SURAH_NAMES,validVerse} from "@/lib/quranMetadata";

type Range={surah:number;first:number;last:number};
type Inventory={total_memorised:number;total_ayahs:number;ranges:Range[];changed?:number};

export function HifdhInventory({onChanged}:{onChanged:()=>Promise<void>}){
 const [state,setState]=useState<Inventory|null>(null);
 const [range,setRange]=useState<Range>({surah:2,first:1,last:1});
 const [pending,setPending]=useState<Range|null>(null);
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const [error,setError]=useState(""),[notice,setNotice]=useState("");
 const mounted=useRef(false),locked=useRef(false);
 const load=useCallback(async(signal?:AbortSignal)=>{
   setLoading(true);setError("");
   try{const token=await accessToken();const result=await fetchJSON<Inventory>("/api/learning/inventory",signal,token);
     if(mounted.current&&!signal?.aborted)setState(result);
   }catch(e){if(mounted.current&&!signal?.aborted)setError(e instanceof Error?e.message:"Saved passages unavailable.");}
   finally{if(mounted.current&&!signal?.aborted)setLoading(false);}
 },[]);
 useEffect(()=>{mounted.current=true;const controller=new AbortController();void load(controller.signal);
   return()=>{mounted.current=false;controller.abort()};},[load]);
 const valid=(r:Range)=>validVerse(r.surah,r.first)&&validVerse(r.surah,r.last)&&r.first<=r.last;
 const select=(r:Range)=>{setRange(r);setPending(null);setNotice("");};
 async function mutate(operation:"add"|"remove",target:Range){
   if(locked.current||!valid(target)||!state)return;
   locked.current=true;setBusy(true);setError("");setNotice("");
   try{
     const token=await accessToken();
     const result=await postJSON<Inventory>("/api/learning/inventory",token,{...target,operation,confirmed:operation==="remove"});
     if(!mounted.current)return;
     setState(result);setPending(null);
     setNotice(`${result.changed??0} ayahs ${operation==="add"?"added":"removed"}. Your other saved passages and rewards are preserved.`);
     try{await onChanged();}catch{if(mounted.current)setNotice("Passages saved. Reload the planner to refresh today's targets.");}
   }catch(e){if(mounted.current)setError(e instanceof Error?e.message:"Changes could not be saved. Try again.");}
   finally{locked.current=false;if(mounted.current)setBusy(false);}
 }
 const name=(s:number)=>SURAH_NAMES[s-1];
 const label=(r:Range)=>`${name(r.surah)} ${r.surah}:${r.first}–${r.last}`;
 return <section className="nj-inventory" aria-labelledby="nj-inventory-title">
   <p className="nj-eyebrow">YOUR EXISTING HIFDH</p>
   <h2 id="nj-inventory-title" className="font-editorial text-2xl">What have you memorised?</h2>
   <p className="nj-muted">Record entire surahs or exact ayahs. This is your own record, not a certificate of mastery.</p>
   {loading&&<p role="status">Loading your saved passages…</p>}
   {error&&<p role="alert" className="nj-error">{error}</p>}
   {!state&&!loading&&<button type="button" onClick={()=>void load()}>Retry loading passages</button>}
   {state&&<>
     <p className="nj-count">{state.total_memorised.toLocaleString()} <small>/ {state.total_ayahs.toLocaleString()} ayahs recorded</small></p>
     <div className="nj-progress" role="progressbar" aria-label="Recorded memorisation" aria-valuemin={0} aria-valuemax={state.total_ayahs} aria-valuenow={state.total_memorised}><span style={{width:`${100*state.total_memorised/state.total_ayahs}%`}}/></div>
     <fieldset disabled={busy} className="nj-fields">
       <label>Surah<select value={range.surah} onChange={e=>select({surah:Number(e.target.value),first:1,last:1})}>{SURAH_NAMES.map((n,i)=><option value={i+1} key={n}>{i+1}. {n}</option>)}</select></label>
       <label>From ayah<input type="number" min={1} max={AYAHS_PER_SURAH[range.surah]} value={range.first} onChange={e=>select({...range,first:Number(e.target.value)})}/></label>
       <label>To ayah<input type="number" min={range.first} max={AYAHS_PER_SURAH[range.surah]} value={range.last} onChange={e=>select({...range,last:Number(e.target.value)})}/></label>
       <button type="button" onClick={()=>select({...range,first:1,last:AYAHS_PER_SURAH[range.surah]})}>Select entire surah</button>
       <button type="button" className="nj-gold" disabled={!valid(range)} onClick={()=>void mutate("add",range)}>Add memorised passage</button>
       <button type="button" className="nj-remove" disabled={!valid(range)} onClick={()=>setPending({...range})}>Remove selected ayahs</button>
     </fieldset>
     <details><summary>View all memorised passages · {state.ranges.length} ranges</summary>
       {!state.ranges.length&&<p className="nj-muted">No passages recorded yet.</p>}
       {state.ranges.map(r=><div key={label(r)} className="nj-range"><span>{label(r)}</span><div><button disabled={busy} type="button" onClick={()=>select(r)}>Edit range</button><button disabled={busy} className="nj-remove" type="button" onClick={()=>setPending(r)}>Remove</button></div></div>)}
     </details>
     {pending&&<section className="nj-confirm" role="group" aria-label="Confirm removal">
       <p>Remove {label(pending)} from your memorised record? Your other passages and past rewards stay saved.</p>
       <div><button type="button" disabled={busy} onClick={()=>setPending(null)}>Cancel</button><button type="button" className="nj-remove" disabled={busy} onClick={()=>void mutate("remove",pending)}>Confirm removal</button></div>
     </section>}
     {busy&&<p role="status">Saving to your account…</p>}
     {notice&&<p role="status" className="nj-muted">{notice}</p>}
   </>}
 </section>;
}
