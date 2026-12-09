import test from 'node:test';
import assert from 'node:assert/strict';
import {paceMeter,pcmWave} from '../recording_lab.js';
test('meter requires calibration and measures actual samples',()=>{
 const m=paceMeter();[0,250,500].forEach(t=>m.tap(t));assert.equal(m.beat(),null);
 m.tap(750);assert.equal(m.beat(),250);
 const tone=Float32Array.from({length:320},(_,i)=>.1*Math.sin(2*Math.PI*i/80));
 let ms;for(let i=0;i<25;i++)ms=m.frame(tone);
 assert.equal(ms/m.beat(),2);m.frame(new Float32Array(320));assert.equal(m.frame(new Float32Array(320)),0);
 [1000,1200,1400,1600,1800].forEach(t=>m.tap(t));assert.equal(m.beat(),200);
});
test('PCM WAV preserves signed sample extremes and frame duration',async()=>{
 const wav=new DataView(await pcmWave([-1,0,1]).arrayBuffer());
 assert.equal(wav.getUint32(24,true),16000);assert.equal(wav.getUint32(40,true),6);
 assert.equal(wav.getInt16(44,true),-32768);assert.equal(wav.getInt16(48,true),32767);
});
test('isolated-vowel calibration excludes outliers and adapts to later durations',()=>{
 const m=paceMeter();for(const ms of [20,700,100,120,120])m.calibrate(ms);
 assert.equal(m.acousticBeat(),null);m.calibrate(140);assert.equal(m.acousticBeat(),120);
 for(let i=0;i<7;i++)m.calibrate(200);assert.equal(m.acousticBeat(),200);
});

import {awaitRecorderStep,trackedWord} from "../recording_lab.js";
test("live word highlighting follows only the strongest locked location inside the selection",()=>{
  const selection={surah:2,first:59,end:61};
  const inside={word:{surah:2,ayah:60,word:3}};
  const outside={word:{surah:2,ayah:58,word:4}};
  const event={type:"position",state:"locked",observed:[inside]};
  assert.deepEqual(trackedWord(event,selection),{ref:"2:60",word:3});
  assert.equal(trackedWord({...event,observed:[outside,inside]},selection),null);
  assert.equal(trackedWord({...event,state:"ambiguous"},selection),null);
  assert.equal(trackedWord({...event,hold:"start"},selection),null);
});
test("stalled startup times out and disposes a late listener exactly once",async()=>{
  const signal=new AbortController().signal;
  let complete,released=0;
  const pending=new Promise(resolve=>{complete=resolve});
  await assert.rejects(awaitRecorderStep(pending,5,signal,"Microphone timed out",()=>released++),/Microphone timed out/);
  complete({});await pending;
  assert.equal(released,1);
});
test("leaving Memorise cancels an unfinished step",async()=>{
  const controller=new AbortController();
  const waiting=awaitRecorderStep(new Promise(()=>{}),15000,controller.signal,"Timeout");
  controller.abort();
  await assert.rejects(waiting,{name:"AbortError"});
});
import {orderedEnglishHints,teacherExpression,recitationScore,recitationInput} from "../recording_lab.js";

test("location locks and audit intervals never grade whole words; flags remain sticky",()=>{
  const score=recitationScore(["1:1:1","1:1:2","1:1:3","1:2:1"]);
  const ref=(ayah,word)=>({surah:1,ayah,word});
  score.event({type:"position",state:"locked",observed:[{per:0,cost:0,confidence:.95,
    span:{start:ref(1,1),end:ref(1,2)}}]});
  assert.deepEqual(score.snapshot().verses.get("1:1"),{matched:0,flagged:0,unverified:3});
  score.audit([{ref:"1:1",index:2,interval:{start:2,end:3}}]);
  assert.equal(score.snapshot().totals.matched,0);
  score.complete(["1:1:1","1:1:2"]);
  assert.equal(score.snapshot().totals.matched,2);
  const flag={type:"checker",id:"one",errorClass:"omitted_word",location:ref(1,3)};
  score.event({...flag,state:"confirmed"});
  score.event({...flag,state:"resolved"});
  score.complete(["1:1:3"]);
  assert.deepEqual(score.snapshot().verses.get("1:1"),{matched:2,flagged:1,unverified:0});
  score.assist("1:1:2");
  score.vowels(new Map([["1:1:1",{expected:"َ",heard:"ُ",confidence:.95}]]));
  score.complete(["1:1:1","1:1:2"]);
  assert.deepEqual(score.snapshot().verses.get("1:1"),{matched:0,flagged:2,unverified:1});
  assert.equal(score.snapshot().assisted.has("1:1:2"),true);
  assert.equal(score.snapshot().details.get("1:1:1").kind,"possible_vowel");
  assert.deepEqual(score.snapshot().verses.get("1:2"),{matched:0,flagged:0,unverified:1});
});

test("microphone batches preserve sample order and flush the tail before stopping",async()=>{
  const batches=[],steps=[];
  const take={state:"active",now:()=>0,
    async pushAudio(block,rate){assert.equal(rate,16000);batches.push(Array.from(block));return []},
    async end(){steps.push("end");return []}};
  const input=recitationInput(take,new Float32Array(1200),1200,x=>x,()=>steps.push("decode"));
  await input.pushAudio(new Float32Array(500).fill(1),16000);
  assert.equal(batches.length,0);
  await input.pushAudio(new Float32Array(400).fill(2),16000);
  await input.pushAudio(new Float32Array(420).fill(3),16000);
  await input.end();
  assert.deepEqual(batches.map(b=>[b.length,b[0],b.at(-1)]),[[900,1,2],[300,3,3]]);
  assert.deepEqual(steps,["decode","decode","end"]);
});

test("teacher expressions ease into a pose and return to rest",()=>{
  assert.deepEqual([-1,0,125,250,500,875,1000,1200].map(t=>teacherExpression(t,1000)),
    [0,0,.5,1,1,.31640625,0,0]);
});

test("memory hints preserve word order and reject mismatched or Arabic clues",()=>{
  const preview=[{ar:"۞ وَإِذِ",english:"And when"},{ar:"ٱسْتَسْقَىٰ",english:"asked for water"},{ar:"مُوسَىٰ",english:"موسى"}];
  assert.deepEqual(orderedEnglishHints(["وَإِذِ","اسْتَسْقَىٰ","مُوسَىٰ"],preview),["And when","asked for water",""]);
  assert.deepEqual(orderedEnglishHints(["وَإِذِ"],preview),[]);
});

test("continuous input delivers audio beyond 90 seconds and flushes the final word",async()=>{
 let sent=0; const take={async pushAudio(block){sent+=block.length;return []},async end(){return []}};
 const input=recitationInput(take,new Float32Array(16000),Infinity,x=>x,()=>{});
 for(let second=0;second<95;second++)await input.pushAudio(new Float32Array(16000).fill(second),16000);
 await input.pushAudio(new Float32Array([42]),16000);await input.end();
 assert.equal(sent,1520001);assert.equal(input.captured[1440000],90);assert.equal(input.captured.at(-1),42);
});

import {continuousTracker} from "../recording_tracker.mjs";
test("passage tracking reacquires a unique suffix after a low-confidence phone",()=>{
  const row=(a,p)=>({s:2,a,p,o:[0],w:["word"],iso:[]});
  const tracker=continuousTracker({ayahs:[row(1,"abcdef"),row(2,"axyz")]},{surah:2,first:1,end:2});
  const chunk={frameMs:10,phonemes:[..."bxyz"].map((p,i)=>({p,start:i,end:i,conf:i ? .99 : .1}))};
  const result=tracker.ingest([chunk],new Float32Array(16000));
  assert.equal(result.position.ref,"2:2");assert.equal(result.position.word,1);
  assert.equal(result.completed.size,0);
});

test("a high-confidence substituted short vowel prevents completion of that word",()=>{
  const row={s:2,a:1,p:"بَتِ",o:[0,4],w:["بَتِ"],iso:["بَت"]};
  const tracker=continuousTracker({ayahs:[row]},{surah:2,first:1,end:1});
  const evidence=[{frameMs:10,phonemes:[..."بَتُ"].map((p,i)=>({p,start:i*2,end:i*2,conf:.99}))}];
  const result=tracker.ingest(evidence,new Float32Array(16000));
  assert.equal(result.completed.size,0);
  assert.equal(result.vowelFlags.get("2:1:1").expected,"ِ");
  assert.equal(result.vowelFlags.get("2:1:1").heard,"ُ");
});

import {focusedWordRetry} from "../recording_tracker.mjs";
test("focused word retry checks entire phoneme sequence, quiet boundary and vowel confidence",()=>{
  const phones=(s,conf=.95)=>[...s].map((p,i)=>({p,conf,start:i*45,end:i*45+35}));
  const quiet=new Float32Array(16000), voiced=new Float32Array(16000).fill(.02);
  const variants=[{phones:"بِ",paused:false}];
  assert.ok(focusedWordRetry(phones("بِ"),variants,quiet));
  assert.equal(focusedWordRetry(phones("بُ"),variants,quiet),null);
  assert.equal(focusedWordRetry(phones("ب"),variants,quiet),null);
  assert.equal(focusedWordRetry(phones("بِ",.60),variants,quiet),null);
  assert.equal(focusedWordRetry(phones("بِت"),variants,voiced),null);
  assert.ok(focusedWordRetry(phones("بِبِ"),variants,voiced));
  assert.ok(focusedWordRetry(phones("ب"),[{phones:"ب",paused:true}],quiet).paused);
});
test("repeating a short ambiguous word grades only the focused location",()=>{
  const ref={ayahs:[{s:2,a:11,p:"بِبِ",o:[0,2,4],w:["بِ","بِ"],iso:["ب","ب"]}]};
  const tracker=continuousTracker(ref,{surah:2,first:11,end:11});
  tracker.focus("2:11:2",0);
  const evidence=[{frameMs:10,phonemes:[{p:"ب",start:0,end:2,conf:.95},{p:"ِ",start:3,end:5,conf:.95}]}];
  const result=tracker.ingest(evidence,new Float32Array(16000));
  assert.ok(result.completed.has("2:11:2"));
  assert.ok(!result.completed.has("2:11:1"));
});

import {memoryWordPresentation} from "../recording_lab.js";
test("memory mode immediately reveals the tracked word without marking pronunciation correct",()=>{
 const base={blind:true,followed:false,revealed:false,assisted:false,state:"unverified",englishHints:false,showEnglish:true,showTransliteration:false};
 assert.equal(memoryWordPresentation(base).visible,false);
 assert.deepEqual(memoryWordPresentation({...base,followed:true}),{visible:true,english:true,transliteration:false,checking:true});
 assert.equal(memoryWordPresentation({...base,followed:true,state:"matched"}).checking,false);
 assert.equal(memoryWordPresentation({...base,state:"flagged"}).visible,true);
 assert.equal(memoryWordPresentation({...base,assisted:true}).checking,false);
 assert.equal(memoryWordPresentation({...base,showTransliteration:true}).transliteration,false);
 assert.equal(memoryWordPresentation({...base,followed:true,showTransliteration:true}).transliteration,true);
 const score=recitationScore(["2:11:1"]);
 memoryWordPresentation({...base,followed:true});
 assert.equal(score.snapshot().totals.matched,0);
});

import {assessWordWindow} from "../recording_tracker.mjs";
test("contextual word assessment resolves continuous recitation without a perfect global lock",()=>{
 const seq=(s,conf=.79)=>[...s].map((p,i)=>({p,conf,start:i*50,end:i*50+40}));
 const voiced=new Float32Array(16000).fill(.02),silent=new Float32Array(16000);
 const ctx={before:"سد",after:"من",focusAt:300},v=[{phones:"بَتِ"}];
 assert.equal(assessWordWindow(seq("سدبَتِمن"),v,voiced,ctx).kind,"matched");
 const wrong=assessWordWindow(seq("سدبَتُمن",.92),v,voiced,ctx);
 assert.equal(wrong.kind,"possible_vowel");assert.equal(wrong.expected,"ِ");assert.equal(wrong.heard,"ُ");
 assert.equal(assessWordWindow(seq("سدبَتمن",.95),v,voiced,ctx),null);
 assert.equal(assessWordWindow(seq("سدبَتِمك",.95),v,voiced,ctx),null);
 assert.equal(assessWordWindow(seq("سكبَتِمن",.95),v,voiced,ctx),null);
 const weak=seq("سدبَتِمن",.95);weak[5].conf=.55;
 assert.equal(assessWordWindow(weak,v,voiced,ctx),null);
 assert.equal(assessWordWindow(seq("بَتِ"),v,silent,{focusAt:200}).kind,"matched");
 assert.ok(assessWordWindow(seq("بَت"),[{phones:"بَت",paused:true}],silent,{focusAt:200}).paused);
 assert.equal(assessWordWindow(seq("بَت"),[{phones:"بَت",paused:true}],voiced,{focusAt:200}),null);
 const row={s:2,a:11,p:"سدبَتِمن",o:[0,2,6,8],w:["سد","بَتِ","من"],iso:["سد","بَت","من"]};
 const tracker=continuousTracker({ayahs:[row]},{surah:2,first:11,end:11});tracker.focus("2:11:2",300);
 const decoded=seq("سدبَتِمن").map(p=>({p:p.p,conf:p.conf,start:p.start/10,end:p.end/10-1}));
 assert.ok(tracker.ingest([{frameMs:10,phonemes:decoded}],voiced).completed.has("2:11:2"));
});
