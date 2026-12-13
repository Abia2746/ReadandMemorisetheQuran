// Reciter repetition is separate from recognition of phrases the sheikh repeats.
// A pass means one complete playback (not an additional repetition).
export function nextReciterPass(mode,count,index,pass,length){
  if(length<1)return {done:true,index:0,pass:1};
  // Continuous mode does not count passes or grow an integer indefinitely.
  if(count===Infinity){return {done:false,index:mode==="range"?(index+1)%length:index,pass:1};}
  const more=pass<count;
  if(mode==="current"||mode==="section")return more?{done:false,index,pass:pass+1}:{done:true,index,pass:1};
  if(mode==="each"&&more)return {done:false,index,pass:pass+1};
  if(index+1<length)return {done:false,index:index+1,pass:mode==="range"?pass:1};
  if(mode==="range"&&more)return {done:false,index:0,pass:pass+1};
  return {done:true,index:0,pass:1};
}

/**
 * Partition an ayah into manageable practice sections. The total cost favours
 * short, even phrases, then favours a natural break where the recording and
 * written pause signs support it. Indices are local to the ayah.
 */
export function suggestReciterSections(words,segments){
  const count=words.length;
  if(!count)return [];
  const timed=segments?.length===count;
  const cost=Array(count+1).fill(Infinity),cut=Array(count+1);
  cost[count]=0;
  for(let first=count-1;first>=0;first--){
    for(let last=first;last<Math.min(count,first+11);last++){
      const size=last-first+1;
      const final=last===count-1;
      const pause=words[last].pause_after||"";
      if(!final && pause==="continue")continue;
      const seconds=timed?(segments[last].end-segments[first].start)/1000:size*.70;
      const gap=timed&&!final?(segments[last+1].start-segments[last].end)/1000:0;
      const tooShort=final && first===0?0:Math.max(0,3-size)*2.5;
      const boundary=final?0:1.6-(pause==="pause"?1.25:0)-Math.min(1,Math.max(0,gap)*2);
      const score=.22*(size-6)**2+.22*(seconds-4.4)**2+tooShort+boundary+cost[last+1];
      if(score<cost[first]){cost[first]=score;cut[first]=last}
    }
    // If every candidate ends on a continuation mark, preserve the text as
    // one longer section until a suitable boundary rather than invent a pause.
    if(cut[first]===undefined){cut[first]=count-1;cost[first]=12+(count-first)}
  }
  const sections=[];
  for(let first=0;first<count;first=cut[first]+1)sections.push({first,last:cut[first]});
  return sections;
}

/** Queue a few stages per section regardless of the number of plays. */
export function linkedReciterStages(sections,plays){
  if(sections.length<2)return [{kind:"whole",plays}];
  const stages=[];
  for(const [section,{first,last}] of sections.entries()){
    const previous=sections[section-1];
    const start=previous?.last??first;
    const interval=previous&&plays>=9?Math.ceil(plays/3):plays;
    for(let offset=0;offset<plays;offset+=interval){
      stages.push({kind:"section",section,first:start,last,offset,plays:Math.min(interval,plays-offset)});
      if(offset+interval<plays){
        stages.push({kind:"bridge",section,first:Math.max(previous.first,start-1),last,plays:1});
      }
    }
    if(previous&&section<sections.length-1){
      stages.push({kind:"join",section,first:0,last,plays:1});
    }
  }
  stages.push({kind:"whole",plays:1});
  return stages;
}

export function timedReciterWord(segments,ms){
  let lo=0,hi=segments.length;
  while(lo<hi){
    const mid=(lo+hi)>>1;
    if(segments[mid].start<=ms)lo=mid+1;else hi=mid;
  }
  for(let index=lo-1;index>=0;index--){
    if(ms<segments[index].end)return segments[index].word;
  }
  return -1;
}

export function reciterClip(buffer,first,last){
  const rate=buffer.sampleRate;
  if(first<0 || last<=first || last/1000>buffer.duration+.05)throw Error("This section does not match the audio length.");
  const begin=Math.round(first*rate/1000),end=Math.min(buffer.length,Math.round(last*rate/1000));
  const frames=end-begin;
  if(frames<=0)throw Error("This section has no audio.");
  const result=new ArrayBuffer(44+frames*2),view=new DataView(result);
  const four=(offset,text)=>[...text].forEach((value,i)=>view.setUint8(offset+i,value.charCodeAt(0)));
  four(0,"RIFF");view.setUint32(4,result.byteLength-8,true);four(8,"WAVE");four(12,"fmt ");
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);
  view.setUint16(32,2,true);view.setUint16(34,16,true);
  four(36,"data");view.setUint32(40,frames*2,true);
  const channel=buffer.getChannelData(0);
  const second=buffer.numberOfChannels>1?buffer.getChannelData(1):channel;
  const fade=Math.min(Math.round(rate*.006),frames/4);
  for(let i=0;i<frames;i++){
    const sample=(channel[begin+i]+second[begin+i])/2;
    const envelope=Math.min(1,i/fade,(frames-1-i)/fade);
    view.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,sample*envelope))*32767),true);
  }
  return {blob:new Blob([result],{type:"audio/wav"}),start:begin/rate*1000};
}
