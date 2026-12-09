// All time values are milliseconds on the 16 kHz audio tap's sample clock.
const SHORT_VOWELS="َُِ";
const LONG_VOWELS="اۦۥ";
function medianValue(xs){
  const a=[...xs].sort((x,y)=>x-y),i=Math.floor(a.length/2);
  return a.length?(a[i]+a[Math.floor((a.length-1)/2)])/2:null;
}

export function maddSites(ayah){
  const sites=new Map();
  for(let w=0;w<ayah.w.length;w++){
    const offset=ayah.o[w],phones=ayah.p.slice(offset,ayah.o[w+1]);
    for(const m of phones.matchAll(/(ا+|ۦ+|ۥ+)/gu)){
      const length=m[0].length,i=m.index,end=i+length,after=phones[end];
      let label,range;
      if(length===4&&after==="ء"){label="Muttasil";range=[4,5]}
      else if(length===4&&end===phones.length&&/^[أإءآ]/u.test(ayah.w[w+1]||"")){label="Munfasil";range=[4,5]}
      else if(length===6){label="Lazim";range=[6,6]}
      else if(length===2){
        if(w===ayah.w.length-1 && end===phones.length-1){
          label="Pause-dependent madd";range=[2,6];
        }else{
          // Exclude hamzah-preceded badal and pronominal silah from the tabi'i label.
          label=phones.slice(Math.max(0,i-2),i).includes("ء")||/[ۥۦ]/u.test(ayah.w[w])?"Two-unit reference madd":"Tabi‘i";
          range=[2,2];
        }
      }
      if(label)for(let j=i;j<end;j++)sites.set(offset+j,{label,range,word:w+1,arabic:ayah.w[w],onset:offset+i,units:length});
    }
  }
  return sites;
}

function frameRms(pcm,ms){
  const i=Math.round(ms*16),end=Math.min(pcm.length,i+160);
  if(i<0||end<=i)return 0;
  let sum=0;for(let j=i;j<end;j++)sum+=pcm[j]*pcm[j];
  return Math.sqrt(sum/(end-i));
}

// Expand an emission towards neighbouring sound, within hard word limits.
// Preserve a short decay tail and never cross the next supported emission.
export function playbackBounds(pcm,span,left,right){
  const floor=Math.max(0,Math.ceil(left/10)*10);
  const cap=Math.min(pcm.length/16,right);
  let start=Math.max(floor,span.start),end=Math.min(cap,span.end);
  const anchor=Math.max(frameRms(pcm,start),frameRms(pcm,Math.max(start,end-10)));
  const cutoff=Math.max(.0008,anchor*.04);
  while(start-10>=floor && start>span.start-160 && frameRms(pcm,start-10)>cutoff)start-=10;
  let last=end,quiet=0;
  for(let t=end;t+10<=Math.min(cap,span.end+450);t+=10){
    if(frameRms(pcm,t)>cutoff){last=t+10;quiet=0}
    else if(++quiet>=3)break;
  }
  end=Math.min(cap,last+10);
  return {start:Math.round(start),end:Math.round(end)};
}

function bandShape(pcm,ms){
  const i=Math.round(ms*16);
  if(i<0||i+160>pcm.length||frameRms(pcm,ms)<.004)return null;
  const bands=[0,0,0,0];const filters=[.09,.23,.48];
  let a=0,b=0,c=0;
  for(let j=i;j<i+160;j++){
    const v=pcm[j];a+=filters[0]*(v-a);b+=filters[1]*(v-b);c+=filters[2]*(v-c);
    bands[0]+=a*a;bands[1]+=(b-a)**2;bands[2]+=(c-b)**2;bands[3]+=(v-c)**2;
  }
  const total=bands.reduce((x,y)=>x+y,0);
  return bands.map(v=>Math.sqrt(v/total));
}

export function vowelNucleus(pcm,previous,vowel,next,maxDuration=500){
  // Bracket the vowel by independent decoded neighbours. Measure the acoustic
  // region similar to its anchor; the CTC spike width is not a vowel duration.
  const lo=previous.end,hi=next.start;
  const mid=Math.floor((vowel.start+vowel.end)/20)*10;
  const shape=bandShape(pcm,mid);
  if(!shape || mid<lo || mid+10>hi || hi-lo>maxDuration+100)return null;
  const close=t=>{
    const s=bandShape(pcm,t);
    return s && s.reduce((sum,v,i)=>sum+v*shape[i],0)>.982;
  };
  let a=mid,b=mid+10;
  while(a-10>=lo&&close(a-10))a-=10;
  while(b+10<=hi&&close(b))b+=10;
  const duration=b-a;
  return duration>=30 && duration<=maxDuration?{start:a,end:b,duration}:null;
}

function maddMeasurement(pcm,run,next,durations){
  const {site,previous,phones}=run;
  if(site.label==="Pause-dependent madd" || durations.length<4 || !previous ||
     previous.index!==site.onset-1 || next.index!==site.onset+site.units ||
     phones.length!==site.units || [previous,...phones,next].some(p=>p.conf<.65))return null;
  const beat=medianValue(durations);
  const deviation=medianValue(durations.map(ms=>Math.abs(ms-beat)));
  if(deviation>beat*.2)return null;
  const vowel={start:phones[0].start,end:phones.at(-1).end};
  const window=vowelNucleus(pcm,previous,vowel,next,2400);
  // Require a continuous nucleus covering the first and last acoustic anchors.
  if(!window || window.start>Math.floor(phones[0].end/10)*10 ||
     window.end<Math.floor(phones.at(-1).start/10)*10)return null;
  const counts=window.duration/beat;
  const [min,max]=site.range;
  if(counts>=min-.35 && counts<=max+.35)return {site,counts,result:"good",end:next.end};
  if(counts<min-.85 || counts>max+.85)return {site,counts,result:counts<min?"short":"long",end:next.end};
  return null;
}

// Independent, passage-scoped retry matcher. A location cue alone is never
// a grade. Require the whole free-decoded phone sequence, a bounded start,
// and a measured end pause or a second complete repetition.
export function focusedWordRetry(phones,variants,pcm){
  if(!Array.isArray(phones)||!Array.isArray(variants)||!pcm?.length)return null;
  const audioEnd=pcm.length/16;
  const quiet=(from,to)=>{
    if(to-from<120 || from<0 || to>audioEnd)return false;
    for(let t=Math.ceil(from/10)*10;t+10<=to;t+=10)
      if(frameRms(pcm,t)>.003)return false;
    return true;
  };
  for(const variant of variants){
    if(typeof variant?.phones!=="string"||!variant.phones.length)continue;
    const expected=[...variant.phones],n=expected.length;
    const exact=xs=>xs.length===n && xs.every((p,i)=>p.p===expected[i] &&
      Number.isFinite(p.conf)&&p.conf>=(SHORT_VOWELS.includes(p.p)?.78:.65) &&
      Number.isFinite(p.start)&&Number.isFinite(p.end)&&p.end>p.start &&
      (i===0||(p.start>=xs[i-1].end&&p.start-xs[i-1].end<=300))) &&
      xs.reduce((sum,p)=>sum+p.conf,0)/n>=.82;
    const startBound=i=>{
      if(i===0)return phones[i].start<=180 || quiet(phones[i].start-130,phones[i].start);
      return quiet(phones[i-1].end,phones[i].start);
    };
    // Only recent new evidence is eligible, never use stale earlier matches
    // to grade the word just because the SDK moved its cursor.
    for(let i=Math.max(0,phones.length-2*n-2);i+n<=phones.length;i++){
      const xs=phones.slice(i,i+n),end=xs.at(-1).end;
      if(audioEnd-end>1700 || audioEnd<end || !startBound(i)||!exact(xs))continue;
      const next=phones[i+n];
      const limit=next?Math.min(next.start,audioEnd):audioEnd;
      if(quiet(end,Math.min(limit,end+180)))return {start:xs[0].start,end,paused:!!variant.paused};
      if(!variant.paused && i+2*n<=phones.length && exact(phones.slice(i+n,i+2*n)) &&
         phones[i+n].start-end>=0 && phones[i+n].start-end<=450)
        return {start:xs[0].start,end,paused:false};
    }
  }
  return null;
}

// Match a complete independently decoded word, bounded by neighbouring
// reference sounds or a real pause. This does not use a position lock as a grade.
// Thresholds are provisional and need calibration on real learner audio.
export function assessWordWindow(phones,variants,pcm,{before="",after="",startAt=0,focusAt=0}={}){
  if(!Array.isArray(phones)||!phones.length||!pcm?.length)return null;
  const audioEnd=pcm.length/16;
  const quiet=(from,to)=>{
    if(from<0||to>audioEnd||to-from<120)return false;
    for(let t=Math.ceil(from/10)*10;t+10<=to;t+=10)if(frameRms(pcm,t)>.004)return false;
    return true;
  };
  const valid=p=>typeof p?.p==="string"&&Number.isFinite(p.conf)&&p.conf>=.50&&Number.isFinite(p.start)&&Number.isFinite(p.end)&&p.end>p.start;
  const adjacent=(a,b)=>b.start>=a.end&&b.start-a.end<=300;
  const context=(xs,expected)=>expected.length>=2&&xs.length===expected.length&&
    xs.every((p,i)=>valid(p)&&p.conf>=.65&&p.p===expected[i]&&(!i||adjacent(xs[i-1],p)));
  const left=[...before].slice(-2),right=[...after].slice(0,2);
  const candidates=[];
  for(const variant of variants){
    const expected=[...(variant.phones||"")],n=expected.length;
    if(!n)continue;
    for(let i=0;i+n<=phones.length;i++){
      const xs=phones.slice(i,i+n),first=xs[0],last=xs.at(-1);
      if(!xs.every((p,j)=>valid(p)&&(!j||adjacent(xs[j-1],p))))continue;
      if(first.start<startAt||last.end>audioEnd||last.end<focusAt-2500||first.start>focusAt+2500)continue;
      const prev=phones[i-1],next=phones[i+n];
      const startPause=prev?quiet(prev.end,first.start):first.start<=180||quiet(first.start-140,first.start);
      const endPause=quiet(last.end,Math.min(next?.start??audioEnd,last.end+170));
      const leftAnchor=!!prev&&adjacent(prev,first)&&context(phones.slice(Math.max(0,i-left.length),i),left);
      const rightAnchor=!!next&&adjacent(last,next)&&context(phones.slice(i+n,i+n+right.length),right);
      if(!(startPause||leftAnchor)||!(endPause||rightAnchor)||variant.paused&&!endPause)continue;
      // Require vowel-specific support, not just confidence on consonants.
      const diffs=[];
      let mean=0,weak=false;
      xs.forEach((p,j)=>{
        mean+=p.conf;
        if(p.p!==expected[j])diffs.push(j);
        if(SHORT_VOWELS.includes(expected[j])&&p.conf<.68)weak=true;
      });
      if(weak||mean/n<.76)continue;
      if(!diffs.length){
        candidates.push({kind:"matched",start:first.start,end:last.end,confidence:mean/n,paused:!!variant.paused});
      }else if(diffs.length===1&&n>=3){
        const j=diffs[0],p=xs[j];
        if(SHORT_VOWELS.includes(expected[j])&&SHORT_VOWELS.includes(p.p)&&p.conf>=.86&&
           xs.every((x,k)=>k===j||x.conf>=.72)){
          candidates.push({kind:"possible_vowel",start:first.start,end:last.end,expected:expected[j],heard:p.p,confidence:p.conf});
        }
      }
    }
  }
  // If valid reference variants disagree on the same acoustic span, prefer
  // a supported reference match; do not flag a valid pause pronunciation.
  candidates.sort((a,b)=>Math.abs(a.end-focusAt)-Math.abs(b.end-focusAt)||Number(b.kind==="matched")-Number(a.kind==="matched"));
  const best=candidates[0];
  if(!best)return null;
  return candidates.find(x=>x.kind==="matched"&&x.start===best.start&&x.end===best.end)||best;
}

export function continuousTracker(reference,selection){
  let expected="";const sites=new Map(),positions=new Map(),wordEnds=new Map(),wordReferences=new Map();
  for(const a of reference.ayahs.filter(a=>a.s===selection.surah&&a.a>=selection.first&&a.a<=selection.end)){
    for(const [i,site] of maddSites(a))sites.set(expected.length+i,{...site,ref:a.s+":"+a.a,onset:expected.length+site.onset});
    a.w.forEach((word,i)=>{
      const start=expected.length+a.o[i],end=expected.length+(a.o[i+1]??a.p.length);
      for(let j=start;j<end;j++)positions.set(j,{ref:a.s+":"+a.a,word:i+1,arabic:word});
      if(end>start){
        const key=a.s+":"+a.a+":"+(i+1);
        wordEnds.set(end-1,{start,key});
        const connected=a.p.slice(a.o[i],a.o[i+1]??a.p.length);
        const paused=a.iso?.[i];
        const variants=[{phones:connected,paused:false}];
        if(typeof paused==="string" && paused && paused!==connected)variants.push({phones:paused,paused:true});
        wordReferences.set(key,{variants,start,end});
      }
    });
    expected+=a.p;
  }
  const recent=[],durations=[],notes=new Map(),pending=[],completed=new Set(),vowelFlags=new Map();
  let cursor=-1,read=0,active=null,latest=null,madd=null,beat=null,trustedFrom=Infinity;
  const retryPhones=[],focusHistory=new Map(),claimed=[];let focusedKey=null,focusTime=0,decodedPhones=0;
  let lastAssessmentPhoneCount=-1,lastAssessmentEnd=-1;
  function focus(key,ms){
    if(wordReferences.has(key)){
      if(key!==focusedKey){focusedKey=key;focusTime=Number.isFinite(ms)?ms:0;}
      focusHistory.set(key,Number.isFinite(ms)?ms:0);
      if(focusHistory.size>12)focusHistory.delete(focusHistory.keys().next().value);
    }
  }
  function ingest(evidence,pcm){
    for(;read<evidence.length;read++){
      const chunk=evidence[read];
      for(const phone of (chunk.phonemes||[])){
        const event={p:phone.p,start:phone.start*chunk.frameMs,end:(phone.end+1)*chunk.frameMs,conf:phone.conf,index:-1};
        decodedPhones++;
        retryPhones.push(event);if(retryPhones.length>160)retryPhones.shift();
        if(recent.length && event.start-recent.at(-1).end>900){
          // A restart after a pause needs fresh evidence before we locate
          // a word or use adjoining phones for a timing measurement.
          recent.length=0;cursor=-1;active=null;trustedFrom=Infinity;
        }
        recent.push(event);if(recent.length>10)recent.shift();
        let newlyPlaced=[event];
        // Only flag a possible short-vowel substitution at a securely tracked adjacent phoneme.
        // A model prediction is not a certified pronunciation judgement.
        const expectedPhone=expected[cursor+1],prior=recent.at(-2);
        if(cursor>=0 && trustedFrom<=cursor && prior?.index===cursor && prior.conf>=.80 &&
           phone.conf>=.85 && SHORT_VOWELS.includes(expectedPhone||"\u0000") && SHORT_VOWELS.includes(phone.p) &&
           expectedPhone!==phone.p && event.start>=prior.end && event.start-prior.end<250){
          const pos=positions.get(cursor+1);
          if(pos)vowelFlags.set(pos.ref+":"+pos.word,{expected:expectedPhone,heard:phone.p,confidence:phone.conf});
        }
        if(phone.conf>=.55 && cursor>=0 && expected[cursor+1]===phone.p)event.index=++cursor;
        else{
          cursor=-1;trustedFrom=Infinity;
          // Long repeated phrases need more than five phones to locate. After
          // a noisy phone, reacquire from a shorter clean suffix if unique.
          for(let length=recent.length;length>=3;length--){
            const tail=recent.slice(-length);
            if(!tail.every(e=>e.conf>=.55))continue;
            const pattern=tail.map(e=>e.p).join(""),at=expected.indexOf(pattern);
            if(at<0 || at!==expected.lastIndexOf(pattern))continue;
            cursor=at+pattern.length-1;
            tail.forEach((e,i)=>e.index=at+i);
            trustedFrom=at;newlyPlaced=tail;break;
          }
        }
        for(const placed of newlyPlaced){
          if(placed.index<0)continue;
          if(placed.conf<.80)trustedFrom=placed.index+1;
          const word=wordEnds.get(placed.index);
          if(word && trustedFrom<=word.start && !vowelFlags.has(word.key))completed.add(word.key);
        }
        const site=sites.get(cursor);
        if(active && active.site.onset!==site?.onset){
          madd=maddMeasurement(pcm,active,event,durations)??madd;
          active=null;
        }
        if(site){
          if(!active)active={site,previous:recent.at(-2),phones:[]};
          active.phones.push(event);
        }
        if(recent.length<3)continue;
        const [prev,v,next]=recent.slice(-3);
        if(v.index<0||next.index!==v.index+1||prev.index!==v.index-1||
          !SHORT_VOWELS.includes(v.p)||LONG_VOWELS.includes(next.p)||Math.min(v.conf,next.conf,prev.conf)<.6)continue;
        const window=vowelNucleus(pcm,prev,v,next);if(!window)continue;
        const baseline=beat;
        const ratio=baseline?window.duration/baseline:null;
        if(ratio && (ratio>1.4 || ratio<.55)){
          const pos=positions.get(v.index);
          // A short nucleus alone does not distinguish a stop from clipped capture.
          const pauseStart=next.end;
          const note={...pos,ratio,end:window.end,short:ratio<.55};
          if(note.short)pending.push({note,pauseStart,index:v.index});
          else {latest=note;notes.set(v.index,note)}
        }
        if(!baseline || (ratio>=.55&&ratio<=1.8)){
          durations.push(window.duration);if(durations.length>11)durations.shift();
          if(durations.length>=4)beat=medianValue(durations);
        }
      }
    }
    while(pending.length && pcm.length/16>=pending[0].pauseStart+200){
      const item=pending.shift();
      let quiet=true;
      for(let i=2;i<20;i++)if(frameRms(pcm,item.pauseStart+i*10)>=.003){quiet=false;break}
      if(quiet){
        notes.set(item.index,item.note);
        if(!latest||latest.end<=item.note.end)latest=item.note;
      }
    }
    if(focusedKey && !completed.has(focusedKey) && !vowelFlags.has(focusedKey)){
      // Allow the last second of decoded evidence around an SDK position lock:
      // the lock can arrive after the acoustic frames that established it.
      const available=retryPhones.filter(p=>p.end>=Math.max(0,focusTime-1000));
      const hit=focusedWordRetry(available,wordReferences.get(focusedKey).variants,pcm);
      if(hit)completed.add(focusedKey);
    }
    // Reassess recent words after their following sound arrives, even if
    // the global passage tracker lost its place or advanced the highlight.
    if(decodedPhones!==lastAssessmentPhoneCount||pcm.length/16-lastAssessmentEnd>=150){
      lastAssessmentPhoneCount=decodedPhones;lastAssessmentEnd=pcm.length/16;
      for(const [key,at] of focusHistory){
        if(vowelFlags.has(key)||completed.has(key)||pcm.length/16-at>5000)continue;
        const ref=wordReferences.get(key);
        const window=retryPhones.filter(p=>p.end>=Math.max(0,at-3000));
        const result=assessWordWindow(window,ref.variants,pcm,{
          before:expected.slice(Math.max(0,ref.start-2),ref.start),
          after:expected.slice(ref.end,ref.end+2),focusAt:at,startAt:Math.max(0,at-3000)});
        if(!result||claimed.some(x=>x.key!==key&&result.start<x.end&&result.end>x.start))continue;
        claimed.push({key,start:result.start,end:result.end});
        if(claimed.length>64)claimed.shift();
        if(result.kind==="matched")completed.add(key);
        else vowelFlags.set(key,{expected:result.expected,heard:result.heard,confidence:result.confidence});
      }
    }
    const last=recent.at(-1),pos=positions.get(cursor);
    return {position:pos && last?{...pos,end:last.end}:null,beat,active,notes,latest,madd,completed,vowelFlags,decodedPhones};
  }
  return {ingest,focus};
}

function timingAdvice(note){
  return "Estimated short vowel "+note.ratio.toFixed(1)+"× your recent beat. "+
    (note.short?"Replay the ending. Check whether you completed the vowel before the stop.":
     "Repeat the word slowly, keeping the short vowel distinct from a madd.");
}
