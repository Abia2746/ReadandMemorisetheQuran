import assert from "node:assert/strict";
import test from "node:test";
import {nextReciterPass,suggestReciterSections,timedReciterWord,reciterClip} from "../reciter_practice.mjs";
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
