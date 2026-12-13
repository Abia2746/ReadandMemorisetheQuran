import assert from "node:assert/strict";
import test from "node:test";
import {nextReciterPass,suggestReciterSections,timedReciterWord,reciterClip,linkedReciterStages} from "../reciter_practice.mjs";
import {reciterPronunciation} from "../reciter_pronunciation.mjs";

test("transliteration keeps connected Hafs sounds and uses the published spelling when needed",()=>{
  const verse={p:"مُۥۥسَاالِقَومِهِۦۦمِررِزقِللَااهِ",o:[0,8,19,22,27]};
  assert.deepEqual(verse.o.map((_,i)=>reciterPronunciation(verse,i)),
    ["moosaa","liqawmihee","mir","rizqi","llaahi"]);
  assert.equal(reciterPronunciation({p:"ءَرحَٰيم",o:[0]},0,"<b>ar-raḥīm</b>"),"ar-raḥeem");
  assert.equal(reciterPronunciation(null,0,"mūsā"),"moosaa");
});

test("33 finite plays finish exactly and continuous mode can cross the range indefinitely",()=>{
  let run={index:0,pass:1};
  for(let play=1;play<=33;play++){
    assert.equal(run.pass,play);
    run=nextReciterPass("section",33,run.index,run.pass,1);
    assert.equal(run.done,play===33);
  }
  for(const mode of ["current","section","range"]){
    run={index:0,pass:1};
    for(let play=1;play<=120;play++){
      run=nextReciterPass(mode,Infinity,run.index,run.pass,3);
      assert.deepEqual(run,{done:false,index:mode==="range"?play%3:0,pass:1});
    }
  }
});

test("linked practice overlaps each join, keeps all 33 plays per section and finishes with the ayah",()=>{
  const sections=[{first:0,last:4},{first:5,last:7},{first:8,last:11}];
  const stages=linkedReciterStages(sections,33);
  const parts=stages.filter(stage=>stage.kind==="section");
  assert.deepEqual(parts.filter(stage=>stage.offset===0).map(({first,last})=>[first+1,last+1]),[[1,5],[5,8],[8,12]]);
  assert.deepEqual(sections.map((_,i)=>parts.filter(stage=>stage.section===i).reduce((n,stage)=>n+stage.plays,0)),[33,33,33]);
  assert.deepEqual(stages.slice(1,7).map(({kind,plays})=>[kind,plays]),[
    ["section",11],["bridge",1],["section",11],["bridge",1],["section",11],["join",1],
  ]);
  assert.deepEqual(stages[6],{kind:"join",section:1,first:0,last:7,plays:1});
  assert.deepEqual(stages.at(-1),{kind:"whole",plays:1});
});

test("short batches join once and short or untimed ayahs play straight through",()=>{
  const sections=[{first:0,last:3},{first:4,last:7},{first:8,last:11}];
  assert.deepEqual(linkedReciterStages(sections,3).map(({kind,plays})=>[kind,plays]),[
    ["section",3],["section",3],["join",1],["section",3],["whole",1],
  ]);
  assert.deepEqual(linkedReciterStages(sections.slice(0,1),33),[{kind:"whole",plays:33}]);
  assert.deepEqual(linkedReciterStages([],2),[{kind:"whole",plays:2}]);
  assert.equal(linkedReciterStages(sections,Number.MAX_SAFE_INTEGER).length,13);
});

test("the active word follows the audio clock after rewinding and during pauses",()=>{
  const timings=[{word:10,start:0,end:420},{word:11,start:410,end:900},{word:12,start:1050,end:1600}];
  assert.deepEqual([120,415,960,1510,20,1050].map(ms=>timedReciterWord(timings,ms)),[10,11,-1,12,10,12]);
});

test("suggestions cover every word and account for even chunks, long words and pause signs",()=>{
  const words=Array.from({length:17},()=>({}));
  words[5].pause_after="pause";
  words[11].pause_after="continue";
  const timings=words.map((_,i)=>({start:i*750,end:i*750+670}));
  const sections=suggestReciterSections(words,timings);
  assert.equal(sections[0].first,0);
  assert.equal(sections[0].last,5);
  assert.equal(sections.at(-1).last,words.length-1);
  for(let i=1;i<sections.length;i++){
    assert.equal(sections[i].first,sections[i-1].last+1);
    assert.notEqual(sections[i-1].last,11);
  }
  assert.deepEqual(suggestReciterSections(words.slice(0,3)),[{first:0,last:2}]);
  assert.equal(suggestReciterSections(words,timings.map((_,i)=>({start:i*1600,end:i*1600+1500}))).length>sections.length,true);
});

test("a native-loop clip contains just the requested samples and has its source offset",async()=>{
  const channel=new Float32Array(1000).fill(.5);
  const buffer={sampleRate:1000,duration:1,length:1000,numberOfChannels:1,getChannelData:()=>channel};
  const clip=reciterClip(buffer,200,700);
  const wav=new DataView(await clip.blob.arrayBuffer());
  assert.equal(clip.start,200);
  assert.equal(wav.getUint32(24,true),1000);
  assert.equal(wav.getUint32(40,true),1000);
  assert.equal(wav.getInt16(44,true),0);
  assert.equal(wav.getInt16(44+250*2,true),16384);
  assert.equal(wav.getInt16(44+499*2,true),0);
  assert.throws(()=>reciterClip(buffer,200,1900));
});
