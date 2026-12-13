
// Keep ORT external to the SDK bundle: its JS loader and WASM binary must
// come from the same pinned release. Configure the shared module before
// creating any recognition sessions.
let nuraniSdkTask;
function loadNuraniSpeechSdk(){
  if(!nuraniSdkTask){
    nuraniSdkTask=(async()=>{
      const ort=await import("https://esm.sh/onnxruntime-web@1.30.0?target=es2022");
      const env=ort.env||ort.default?.env;
      if(!env?.wasm)throw Error("ONNX WebAssembly runtime unavailable");
      env.wasm.numThreads=1;
      env.wasm.proxy=false;
      env.wasm.wasmPaths="https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/";
      const sdk=await import("https://esm.sh/@tilawa/core@1.0.0-rc.0/web?deps=onnxruntime-web@1.30.0&target=es2022");
      return sdk;
    })().catch(error=>{nuraniSdkTask=null;throw error});
  }
  return nuraniSdkTask;
}
// Values are PCM sample counts at the SDK audio tap's specified rate, 16 kHz.
export function paceMeter(){
  const taps=[];
  const isolated=[];
  let lastTap=null, run=0, quiet=0;
  return {
    tap(ms){
      const gap=ms-lastTap;
      if(lastTap!==null && gap>=100 && gap<=1200){
        taps.push(gap);
        if(taps.length>7)taps.shift();
      }else taps.length=0;
      lastTap=ms;
    },
    beat(){
      if(taps.length<3)return null;
      const sorted=[...taps].sort((a,b)=>a-b);
      const mid=Math.floor(sorted.length/2);
      return (sorted[mid]+sorted[Math.floor((sorted.length-1)/2)])/2;
    },
    calibrate(duration){
      if(duration>=60 && duration<=600){
        isolated.push(duration);
        if(isolated.length>7)isolated.shift();
      }
    },
    acousticBeat(){
      if(isolated.length<4)return null;
      const sorted=[...isolated].sort((a,b)=>a-b);
      const mid=Math.floor(sorted.length/2);
      return (sorted[mid]+sorted[Math.floor((sorted.length-1)/2)])/2;
    },
    frame(pcm){
      // A periodic-sound gate in 20 ms windows. It also responds to humming.
      let energy=0;
      for(const x of pcm)energy+=x*x;
      let periodic=false;
      if(energy/pcm.length>.00012){
        for(let lag=32;lag<=192;lag+=2){
          let cross=0,a=0,b=0;
          for(let i=lag;i<pcm.length;i+=2){
            cross+=pcm[i]*pcm[i-lag];a+=pcm[i]**2;b+=pcm[i-lag]**2;
          }
          if(cross>0 && cross*cross>.65*a*b){periodic=true;break}
        }
      }
      if(periodic){run+=pcm.length+quiet;quiet=0}
      else {quiet+=pcm.length;if(quiet>=640){run=0;quiet=0}}
      return run/16;
    }
  };
}

export function pcmWave(samples){
  const buffer=new ArrayBuffer(44+samples.length*2);
  const d=new DataView(buffer);
  const tag=(offset,word)=>[...word].forEach((c,i)=>d.setUint8(offset+i,c.charCodeAt(0)));
  tag(0,"RIFF");d.setUint32(4,buffer.byteLength-8,true);tag(8,"WAVE");tag(12,"fmt ");
  d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);
  d.setUint32(24,16000,true);d.setUint32(28,32000,true);d.setUint16(32,2,true);
  d.setUint16(34,16,true);tag(36,"data");d.setUint32(40,samples.length*2,true);
  samples.forEach((x,i)=>d.setInt16(44+2*i,Math.round(Math.max(-1,Math.min(1,x))*(x<0?32768:32767)),true));
  return new Blob([buffer],{type:"audio/wav"});
}

// Release resources that arrive after the browser has timed out or the
// learner has left the tab. Timers and abort listeners belong to one wait.
export function awaitRecorderStep(task,ms,signal,message,releaseLate){
  return new Promise((resolve,reject)=>{
    let done=false;
    function settle(callback,value){
      if(done)return false;
      done=true;clearTimeout(timer);signal.removeEventListener("abort",cancel);
      callback(value);return true;
    }
    const cancel=()=>settle(reject,new DOMException("Recording closed","AbortError"));
    const timer=setTimeout(()=>settle(reject,new Error(message)),ms);
    signal.addEventListener("abort",cancel,{once:true});
    if(signal.aborted)cancel();
    Promise.resolve(task).then(value=>{
      if(!settle(resolve,value) && releaseLate)Promise.resolve(releaseLate(value)).catch(()=>{});
    },error=>settle(reject,error));
  });
}

export function trackedWord(event,selection){
  const word=event?.observed?.[0]?.word;
  if(event?.type!=="position" || event.state!=="locked" || event.hold || !word ||
     word.surah!==selection.surah || word.ayah<selection.first || word.ayah>selection.end)return null;
  return {ref:word.surah+":"+word.ayah,word:word.word};
}

// Display and acoustic grading are intentionally independent. Revealing
// the expected reference at a detected position does not validate it.
export function memoryWordPresentation({blind,followed,revealed,assisted,state,englishHints,showEnglish,showTransliteration}){
  const visible=!blind||followed||revealed||assisted||state==="matched"||state==="flagged";
  return {visible,english:blind?(visible||englishHints):showEnglish,
    transliteration:visible&&showTransliteration,
    checking:blind&&followed&&state!=="matched"&&state!=="flagged"&&!assisted};
}

export function recitationScore(wordKeys){
  const order=new Map(wordKeys.map((key,i)=>[key,i]));
  const matched=new Set(),flagged=new Set(),assisted=new Set(),details=new Map();
  const wordKey=word=>word&&[word.surah,word.ayah,word.word].join(":");
  function flag(key,detail){
    if(!order.has(key))return false;
    const changed=!flagged.has(key);flagged.add(key);
    if(detail)details.set(key,detail);
    return changed;
  }
  return {
    event(event){
      // A position lock is navigation, NOT pronunciation evidence.
      if(event.type!=="checker" || event.state!=="confirmed")return false;
      if(!["wrong_word","omitted_word"].includes(event.errorClass))return false;
      return flag(wordKey(event.location),{kind:event.errorClass});
    },
    audit(_words){ /* forced alignment is playback evidence, not a grade */ },
    complete(keys){
      let changed=false;
      for(const key of keys)if(order.has(key)&&!matched.has(key)){matched.add(key);changed=true}
      return changed;
    },
    assist(key){if(!order.has(key)||assisted.has(key))return false;assisted.add(key);return true;},
    vowels(flags){
      let changed=false;
      for(const [key,detail] of flags||[])changed=flag(key,{kind:"possible_vowel",...detail})||changed;
      return changed;
    },
    snapshot(){
      const verses=new Map(),words=new Map(),totals={matched:0,flagged:0,unverified:0};
      for(const key of wordKeys){
        const ref=key.slice(0,key.lastIndexOf(":"));
        const verse=verses.get(ref)||{matched:0,flagged:0,unverified:0};
        const state=flagged.has(key)?"flagged":matched.has(key)&&!assisted.has(key)?"matched":"unverified";
        verse[state]++;totals[state]++;verses.set(ref,verse);words.set(key,state);
      }
      return {verses,words,totals,assisted:new Set(assisted),details:new Map(details)};
    }
  };
}

function growPcm(buffer,required){
  if(required<=buffer.length)return buffer;
  const next=new Float32Array(Math.max(required,Math.ceil(buffer.length*1.5),16000));
  next.set(buffer);return next;
}

export function recitationInput(take,source,length,condition,onDecoded){
  let received=0,sent=0;
  function flush(){
    if(sent===received)return Promise.resolve([]);
    const batch=source.subarray(sent,received);
    sent=received;
    return take.pushAudio(condition(batch),16000).then(events=>{onDecoded();return events});
  }
  return {
    get state(){return take.state},
    async end(){await flush();return take.end()},
    pushAudio(pcm,rate){
      if(rate!==16000)return Promise.reject(Error("Unexpected microphone sample rate"));
      const part=pcm.subarray(0,length-received);
      source=growPcm(source,received+part.length);
      source.set(part,received);received+=part.length;
      // The worklet delivers tiny blocks. Group them before conditioning
      // and inference, without dropping audio at the end of a take.
      return received-sent>=800?flush():Promise.resolve([]);
    },
    get length(){return received},
    get captured(){return source.subarray(0,received)},
    get backlog(){return received/16-(take.now?.()??received/16)},
  };
}

function comparableQuranWord(word){
  return String(word||"").normalize("NFKC").replace(/[ۥۦـ\p{M}\p{P}\p{S}\p{Cf}\s]/gu,"").replace(/ٱ/g,"ا");
}

export function orderedEnglishHints(arabic,preview){
  if(arabic.length!==preview?.length)return [];
  return arabic.map((word,i)=>{
    const hint=preview[i];
    return comparableQuranWord(word)===comparableQuranWord(hint.ar) &&
      !/\p{Script=Arabic}/u.test(hint.english||"") ? (hint.english||"").trim() : "";
  });
}

const teacherLandmarks={
  noor:{eyes:[128,152,176,152],mouth:[150,210],face:[156,164]},
  omar:{eyes:[137,148,186,147],mouth:[161,202],face:[164,162]},
};

const teacherFragment=`
precision highp float;
varying vec2 uv;
uniform sampler2D portrait;
uniform vec4 eyes;
uniform vec2 mouth, face;
uniform vec4 expression;
uniform vec2 speech;
const vec2 photoSize = vec2(340.0, 510.0);

float falloff(vec2 p, vec2 center, vec2 extent) {
  return 1.0 - smoothstep(.15, 1.0, length((p - center) / extent));
}
float eyelid(vec2 p, vec2 eye, float blink) {
  vec2 d = p - eye - vec2(0., 1.3 * blink);
  float rim = (1. - smoothstep(.34, 1., abs(d.x) / 20.));
  float edge = 1. - smoothstep(.25, 1., abs(d.y) / 14.);
  return blink * rim * edge * (clamp(d.y * 2.8, -7., 7.) + 1.3);
}
vec3 closedLid(vec3 color, vec2 p, vec2 eye, float blink) {
  vec2 d=p-eye;
  float arc=d.y-1.1+.006*d.x*d.x;
  float coverage=(1.-smoothstep(10.,17.,abs(d.x)))*
      (1.-smoothstep(1.4,3.6,abs(arc)))*smoothstep(.75,1.,blink);
  vec3 skin=texture2D(portrait,vec2(p.x,eye.y-7.+arc*.40)/photoSize).rgb;
  float crease=1.-smoothstep(.2,1.25,abs(arc));
  return mix(color,skin*(1.-.29*crease),coverage);
}
void main() {
  vec2 p = uv * photoSize;
  float blink=expression.x, warmth=expression.y, nod=expression.z, attention=expression.w;
  float openMouth=speech.x, rounded=speech.y;
  vec2 moving = p;
  moving.y -= nod * 2.3 * falloff(p, face, vec2(87., 120.));
  moving.y += eyelid(p, eyes.xy, blink) + eyelid(p, eyes.zw, blink);
  moving.y += attention * 1.3 * (
      falloff(p, eyes.xy - vec2(0., 14.), vec2(22., 12.)) +
      falloff(p, eyes.zw - vec2(0., 14.), vec2(22., 12.)));

  vec2 lip=p-mouth;
  float lips=falloff(p, mouth, vec2(35., 24.));
  moving.x += lip.x * lips * (.30 * rounded - .10 * warmth);
  moving.y -= max(0.,lip.y + 1.) * lips * openMouth * .62;
  moving.y += warmth * 2.8 * (falloff(p, mouth-vec2(19.,0.), vec2(13.,13.)) +
      falloff(p, mouth+vec2(19.,0.), vec2(13.,13.)));

  vec3 color=texture2D(portrait,moving/photoSize).rgb;
  if(blink>.75){
    color=closedLid(color,p,eyes.xy,blink);
    color=closedLid(color,p,eyes.zw,blink);
  }
  float opening=length(vec2(lip.x/(12.-3.5*rounded), (lip.y-.5)/max(.01,openMouth*4.2)));
  float aperture=(1.-smoothstep(.50,1.,opening))*smoothstep(.13,.28,openMouth);
  vec3 lipShade=texture2D(portrait,(mouth+vec2(4.,1.))/photoSize).rgb;
  color=mix(color,lipShade*.45,aperture*.84);
  gl_FragColor=vec4(color,1.0);
}`;

export function teacherExpression(elapsed,duration){
  // Ease in, briefly hold, then settle back into the resting expression.
  const ease=value=>{const t=Math.max(0,Math.min(1,value));return t*t*(3-2*t)};
  return ease(elapsed/duration*4)*ease((duration-elapsed)/duration*3);
}

function mountTeacherMotion(photo,teacher){
  const landmarks=teacherLandmarks[teacher];
  const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame=0,blinkTimer=0,disposed=false,gl=null,scene=null,lastDraw=-Infinity;
  let blinkAt=-Infinity,reactionAt=-Infinity,kind="",speaking=null,boundaryAt=-Infinity,boundaryShape=0;
  const surface=document.createElement("canvas");
  surface.className="recite-teacher-frame";surface.setAttribute("aria-hidden","true");
  const clear=()=>{clearTimeout(blinkTimer);cancelAnimationFrame(frame);frame=0};
  function schedule(){if(scene && !frame && !disposed && !reduced.matches)frame=requestAnimationFrame(draw)}
  function nextBlink(delay=4100+Math.random()*3800){
    clearTimeout(blinkTimer);
    if(!scene || disposed || reduced.matches || document.hidden)return;
    blinkTimer=setTimeout(()=>{
      blinkAt=performance.now();schedule();nextBlink();
    },delay);
  }
  function draw(now){
    frame=0;
    if(!scene || disposed || reduced.matches || document.hidden)return;
    if(now-lastDraw<28){schedule();return}
    lastDraw=now;
    const blinkTime=now-blinkAt;
    const blink=blinkTime<95?Math.sin(Math.PI/2*Math.max(0,blinkTime)/95):
      Math.cos(Math.PI/2*Math.min(1,(blinkTime-95)/190));
    const closed=blinkTime>=0 && blinkTime<285?blink:0;
    const reactionTime=Math.max(0,now-reactionAt);
    const reactionDuration=kind==="good"?1600:1200;
    const reaction=teacherExpression(reactionTime,reactionDuration);
    let aperture=0,rounded=0;
    if(speaking){
      const {context,started,samples,rate}=speaking;
      const at=Math.max(0,Math.round((context.currentTime-started)*rate));
      let power=0,count=0;
      for(let i=at;i<Math.min(samples.length,at+rate*.025);i+=4){
        power+=samples[i]*samples[i];count++;
      }
      aperture=Math.min(.85,Math.sqrt(power/Math.max(1,count))*2.8);
      rounded=aperture*.22;
      scene.aperture+=(aperture-scene.aperture)*.65;
    }else if(now-boundaryAt<180){const phase=(now-boundaryAt)/180;scene.aperture=boundaryShape*Math.sin(Math.PI*phase);rounded=boundaryShape*.25;}else scene.aperture=scene.aperture>.005?scene.aperture*.66:0;
    gl.uniform4f(scene.expression,closed,kind==="good"?reaction:0,
      kind==="good"?reaction*Math.sin(Math.PI*Math.min(1,reactionTime/920)):0,
      kind==="guide"?reaction:0);
    gl.uniform2f(scene.speech,scene.aperture,rounded);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    if(blinkTime<285 || reactionTime<reactionDuration || speaking || now-boundaryAt<180 || scene.aperture)schedule();
  }
  function initialise(){
    if(disposed || !landmarks || reduced.matches || scene || !photo.naturalWidth)return;
    try{
      surface.width=Math.min(768,photo.naturalWidth);
      surface.height=Math.round(surface.width*photo.naturalHeight/photo.naturalWidth);
      gl=surface.getContext("webgl",{antialias:false,alpha:false,preserveDrawingBuffer:true});
      if(!gl)return;
      const program=gl.createProgram();
      const sources=[
        [gl.VERTEX_SHADER,"attribute vec2 p; varying vec2 uv; void main(){uv=vec2((p.x+1.)*.5,(1.-p.y)*.5);gl_Position=vec4(p,0.,1.);}"],
        [gl.FRAGMENT_SHADER,teacherFragment],
      ];
      for(const [type,code] of sources){
        const shader=gl.createShader(type);
        gl.shaderSource(shader,code);gl.compileShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))return;
        gl.attachShader(program,shader);
      }
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))return;
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
      const position=gl.getAttribLocation(program,"p");
      gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
      gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,photo);
      const uniform=name=>gl.getUniformLocation(program,name);
      gl.uniform4f(uniform("eyes"),...landmarks.eyes);
      gl.uniform2f(uniform("mouth"),...landmarks.mouth);
      gl.uniform2f(uniform("face"),...landmarks.face);
      gl.viewport(0,0,surface.width,surface.height);
      scene={expression:uniform("expression"),speech:uniform("speech"),aperture:0};
      draw(performance.now());
      if(!surface.isConnected)photo.after(surface);
      nextBlink(1450);
    }catch{/* Use the original portrait if the graphics context cannot start. */}
  }
  function visibility(){
    if(document.hidden || reduced.matches){
      clear();surface.hidden=true;
    }else{
      initialise();surface.hidden=false;
      schedule();nextBlink();
    }
  }
  surface.addEventListener("webglcontextlost",event=>{
    event.preventDefault();clear();scene=null;surface.hidden=true;
  });
  surface.addEventListener("webglcontextrestored",()=>{scene=null;visibility()});
  if(photo.complete)initialise();else photo.addEventListener("load",initialise,{once:true});
  document.addEventListener("visibilitychange",visibility);
  reduced.addEventListener("change",visibility);
  return {
    react(next){
      if(next!=="good" && (next!=="guide" || performance.now()-reactionAt<1800))return;
      kind=next;reactionAt=performance.now();schedule();
    },
    speak(context,clip,started){
      speaking={context,started,samples:clip.getChannelData(0),rate:clip.sampleRate};schedule();
    },
    boundary(word){boundaryAt=performance.now();boundaryShape=/[ومبف]/u.test(word)? .24:.42;schedule();},
    stop(){speaking=null;boundaryAt=-Infinity;schedule()},
    dispose(){
      disposed=true;clear();photo.removeEventListener("load",initialise);
      document.removeEventListener("visibilitychange",visibility);reduced.removeEventListener("change",visibility);
      gl?.getExtension("WEBGL_lose_context")?.loseContext();surface.remove();
    },
  };
}

export function mountRecitation(root,data){
  root.replaceChildren();
  const add=(tag,text,parent=root)=>{
    const el=document.createElement(tag);el.textContent=text;parent.appendChild(el);return el;
  };
  const reader=add("section","");reader.className="recite-reader";reader.setAttribute("aria-label","Live recitation");
  const toolbar=add("div","",reader);toolbar.className="recite-toolbar";
  const topBack=add("button","‹",toolbar);topBack.className="nurani-top-back";topBack.setAttribute("aria-label","Back");
  const passage=add("div","",toolbar);passage.className="recite-passage";
  const arabicTitle=add("span",data.passageArabic||"",passage);arabicTitle.className="nurani-title-ar";arabicTitle.lang="ar";
  add("span",String(data.passageName||"Live recitation").toUpperCase(),passage).className="nurani-title-en";
  const emblem=add("span","۞",passage);emblem.className="nurani-emblem";
  const brand=add("small","NURANI SANCTUARY",passage);brand.className="nurani-brand";
  const fullscreen=add("button","Full screen",toolbar);
  fullscreen.className="recite-fullscreen";
  const dialog=add("dialog","");dialog.className="recite-dialog";dialog.setAttribute("aria-label","Full-screen recitation");
  dialog.setAttribute("closedby","closerequest");
  const nativeRequest=reader.requestFullscreen
    ?()=>reader.requestFullscreen({navigationUI:"hide"})
    :reader.webkitRequestFullscreen?.bind(reader);
  const nativeExit=document.exitFullscreen||document.webkitExitFullscreen;
  let viewPending=false,immersive=false;
  function nativeActive(){
    const scope=reader.getRootNode();
    return scope.fullscreenElement===reader || document.webkitFullscreenElement===reader ||
      reader.matches(":is(:fullscreen, :-webkit-full-screen)");
  }
  function updateView(){
    if(dead)return;
    const native=nativeActive();
    // Safari or its host can end native fullscreen in response to a gesture.
    // Keep the same reader and microphone session in the modal in that case.
    if(immersive && !native && !viewPending)openFocusView();
    reader.dataset.view=native?"native":dialog.open?"focus":"page";
    fullscreen.textContent=immersive?"Exit reader":"Full screen";
    followWord();
  }
  function openFocusView(){
    if(dead || dialog.open || typeof dialog.showModal!=="function")return;
    dialog.append(reader);
    dialog.showModal();
  }
  function leaveView(){
    immersive=false;
    if(nativeActive())return Promise.resolve(nativeExit?.call(document)).catch(()=>{});
    if(dialog.open)dialog.close();
    return Promise.resolve();
  }
  fullscreen.hidden=!nativeRequest && typeof dialog.showModal!=="function";
  fullscreen.onclick=async()=>{
    if(viewPending)return;
    viewPending=true;
    try{
      if(immersive){await leaveView();return}
      immersive=true;
      if(nativeRequest){
        try{
          await nativeRequest();
          updateView();
          return;
        }catch{/* The embedding page or browser may withhold native fullscreen. */}
      }
      openFocusView();
      if(dialog.open)fullscreen.focus({preventScroll:true});
    }finally{viewPending=false;updateView()}
  };
  reader.addEventListener("fullscreenchange",updateView);
  reader.addEventListener("webkitfullscreenchange",updateView);
  dialog.addEventListener("close",()=>{
    if(dead)return;
    if(immersive){openFocusView();return}
    root.insertBefore(reader,dialog);
    updateView();fullscreen.focus();
  });
  dialog.addEventListener("cancel",event=>{
    event.preventDefault();
    void leaveView();
  });

  const coach=add("section","",reader);coach.className="recite-coach";
  const portrait=add("div","",coach);portrait.className="recite-portrait";
  const portraitMotion=add("div","",portrait);portraitMotion.className="recite-portrait-motion";
  let teacherMotion=null;
  if(data.avatar){
    const photo=add("img","",portraitMotion);photo.src=data.avatar;photo.alt="";
    teacherMotion=mountTeacherMotion(photo,data.teacherId);
  }
  const speakingStatus=add("span","Speaking",portrait);
  speakingStatus.className="recite-speaking";speakingStatus.hidden=true;
  const coachBody=add("div","",coach);coachBody.className="recite-coach-body";
  const coachName=add("span",data.teacherName||"Recitation coach",coachBody);coachName.className="recite-coach-name";
  const cue=add("p","",coachBody);cue.className="recite-cue";cue.setAttribute("aria-live","polite");cue.setAttribute("aria-atomic","true");
  const bubble=add("p","",coachBody);bubble.lang="ar";bubble.dir="rtl";bubble.hidden=true;Object.assign(bubble.style,{border:"1px solid #d7ad6055",borderRadius:"12px",padding:"8px 12px",color:"#f6d994",margin:"6px 0",fontSize:"1.1rem"});
  const detail=add("p","",coachBody);detail.className="recite-coach-detail";detail.hidden=true;
  const rhythm=add("div","",coachBody);rhythm.className="recite-rhythm";rhythm.hidden=true;
  rhythm.setAttribute("aria-hidden","true");
  for(let beat=1;beat<=6;beat++){
    const mark=add("span",String(beat),rhythm);mark.dataset.beat=beat;
  }
  const reading=add("div","",reader);reading.className="recite-reading";
  const rail=add("nav","",reading);rail.className="recite-rail";rail.setAttribute("aria-label","Jump to an ayah");rail.hidden=true;
  const scoreCard=add("div","",reading);scoreCard.className="recite-score";scoreCard.hidden=true;
  scoreCard.setAttribute("role","group");scoreCard.setAttribute("aria-label","Word match score");
  const scoreTotals={};
  for(const label of ["Matched","Flagged","Unverified"]){
    const metric=add("span","",scoreCard);metric.dataset.result=label.toLowerCase();
    scoreTotals[label.toLowerCase()]=add("strong","0",metric);
    metric.append(document.createTextNode(" "+label.toLowerCase()));
  }
  const filters=add("div","",reading);filters.className="recite-filters";filters.setAttribute("aria-label","Highlight Tajwid rules");
  const progress=add("progress","",reading);progress.className="recite-position";progress.hidden=true;
  progress.setAttribute("aria-label","Current word in the passage");
  const basmala=add("div","بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ",reading);basmala.className="nurani-basmala";basmala.lang="ar";basmala.dir="rtl";basmala.hidden=Number(data.first)!==1||Number(data.surah)===9;
  const canvas=add("div","",reading);canvas.className="recite-canvas";canvas.dir="rtl";canvas.lang="ar";canvas.tabIndex=0;
  canvas.setAttribute("aria-label","Qur’an passage");
  const footer=add("div","",reading);footer.className="recite-footer";
  const controls=add("div","",footer);controls.className="recite-controls";
  const navigation=add("nav","",footer);navigation.className="nurani-nav";navigation.setAttribute("aria-label","Reader controls");
  const back=add("button","‹",navigation);back.setAttribute("aria-label","Back");
  const recite=add("button","",navigation);recite.className="nurani-primary";recite.setAttribute("aria-label","Recite");
  add("span","",recite).className="nurani-mic";add("span","Recite",recite).className="nurani-nav-caption";
  const settings=add("button","⚙",navigation);settings.setAttribute("aria-label","Settings");
  const start=add("button","Bismillah, I recite",controls),stop=add("button","Stop recording",controls);
  const preparation=add("section","",reading);preparation.className="nurani-prepare";preparation.hidden=true;
  add("div","",preparation).className="nurani-handle";
  add("h2","Prepare your tilawa",preparation);add("p","Three simple steps",preparation).className="nurani-subtitle";
  for(const [icon,title,description] of [["◇","Review the rules","Review the Tajweed cues for this passage."],["☾","A quiet place","Reduce background noise so the listener can follow."],["✧","Recite calmly","Pronounce each word clearly and take your time."]]){
    const row=add("div","",preparation);row.className="nurani-step";add("span",icon,row).className="nurani-icon";const copy=add("div","",row);add("strong",title,copy);add("p",description,copy);
  }
  if(data.avatar){const portraitPreview=add("img","",preparation);portraitPreview.src="data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20220%20300%22%3E%3Cdefs%3E%3CradialGradient%20id%3D%22halo%22%3E%3Cstop%20stop-color%3D%22%23f4e2a0%22%20stop-opacity%3D%22.7%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%237ab9a1%22%20stop-opacity%3D%220%22%2F%3E%3C%2FradialGradient%3E%3ClinearGradient%20id%3D%22veil%22%20x2%3D%22.8%22%20y2%3D%221%22%3E%3Cstop%20stop-color%3D%22%23d3d8b5%22%2F%3E%3Cstop%20offset%3D%22.45%22%20stop-color%3D%22%2392ac96%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23385e56%22%2F%3E%3C%2FlinearGradient%3E%3ClinearGradient%20id%3D%22skin%22%20x2%3D%221%22%20y2%3D%22.8%22%3E%3Cstop%20stop-color%3D%22%23fff0d2%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23c99475%22%2F%3E%3C%2FlinearGradient%3E%3ClinearGradient%20id%3D%22robe%22%20x2%3D%221%22%20y2%3D%221%22%3E%3Cstop%20stop-color%3D%22%23f7eed4%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23809e8b%22%2F%3E%3C%2FlinearGradient%3E%3C%2Fdefs%3E%3Cellipse%20cx%3D%22110%22%20cy%3D%22150%22%20rx%3D%22108%22%20ry%3D%22146%22%20fill%3D%22url(%23halo)%22%2F%3E%3Cpath%20d%3D%22M22%20275V112Q22%2048%20110%2012Q198%2048%20198%20112V275%22%20fill%3D%22%23a7d4bc%22%20fill-opacity%3D%22.09%22%20stroke%3D%22%23e4ca86%22%2F%3E%3Cpath%20d%3D%22M29%20273V112Q29%2052%20110%2020Q191%2052%20191%20112V273%22%20fill%3D%22none%22%20stroke%3D%22%23e4ca86%22%20stroke-opacity%3D%22.55%22%2F%3E%3Cg%20fill%3D%22%23c9b77c%22%20opacity%3D%22.7%22%3E%3Cpath%20d%3D%22M24%20245q-17%20-20%20-9%20-31q17%2010%209%2031m172%200q17%20-20%209%20-31q-17%2010%20-9%2031%22%2F%3E%3Cpath%20d%3D%22M26%20226q-17%20-20%20-9%20-31q17%2010%209%2031m168%200q17%20-20%209%20-31q-17%2010%20-9%2031%22%2F%3E%3Cpath%20d%3D%22M28%20207q-17%20-20%20-9%20-31q17%2010%209%2031m164%200q17%20-20%209%20-31q-17%2010%20-9%2031%22%2F%3E%3Cpath%20d%3D%22M30%20188q-17%20-20%20-9%20-31q17%2010%209%2031m160%200q17%20-20%209%20-31q-17%2010%20-9%2031%22%2F%3E%3Cpath%20d%3D%22M32%20169q-17%20-20%20-9%20-31q17%2010%209%2031m156%200q17%20-20%209%20-31q-17%2010%20-9%2031%22%2F%3E%3Cpath%20d%3D%22M34%20150q-17%20-20%20-9%20-31q17%2010%209%2031m152%200q17%20-20%209%20-31q-17%2010%20-9%2031%22%2F%3E%3Cpath%20d%3D%22M36%20131q-17%20-20%20-9%20-31q17%2010%209%2031m148%200q17%20-20%209%20-31q-17%2010%20-9%2031%22%2F%3E%3Cpath%20d%3D%22M38%20112q-17%20-20%20-9%20-31q17%2010%209%2031m144%200q17%20-20%209%20-31q-17%2010%20-9%2031%22%2F%3E%3Cpath%20d%3D%22M40%2093q-17%20-20%20-9%20-31q17%2010%209%2031m140%200q17%20-20%209%20-31q-17%2010%20-9%2031%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M37%20285Q35%20217%2064%20181L89%20159H141Q178%20184%20188%20285%22%20fill%3D%22url(%23robe)%22%20stroke%3D%22%23b8a66c%22%2F%3E%3Cpath%20d%3D%22M63%20173Q45%20129%2059%2078Q72%2035%20111%2038Q158%2039%20169%2089Q180%20133%20153%20179L168%20214Q111%20251%2066%20211Z%22%20fill%3D%22url(%23veil)%22%20stroke%3D%22%23d9c897%22%2F%3E%3Cpath%20d%3D%22M77%2092Q83%2062%20110%2063Q141%2065%20147%2094L141%20126Q133%20151%20112%20158Q90%20153%2080%20128Z%22%20fill%3D%22url(%23skin)%22%20stroke%3D%22%23b18c70%22%2F%3E%3Cpath%20d%3D%22M73%2099Q71%2066%2096%2053Q133%2040%20151%2076L149%2096Q133%2069%20108%2071Q85%2072%2073%2099Z%22%20fill%3D%22url(%23veil)%22%2F%3E%3Cg%20fill%3D%22none%22%20stroke%3D%22%23d7d8b5%22%20stroke-opacity%3D%22.65%22%3E%3Cpath%20d%3D%22M65%2090Q66%2049%20111%2045Q157%2045%20164%2096M62%20111Q61%20162%20103%20184Q135%20201%20157%20183M68%20139Q79%20187%20147%20208M69%20176Q101%20220%20160%20217%22%2F%3E%3C%2Fg%3E%3Cg%20stroke%3D%22%236e5043%22%20stroke-linecap%3D%22round%22%3E%3Cpath%20d%3D%22M88%20100q9%20-5%2017%200m15%200q9%20-5%2017%200%22%20fill%3D%22none%22%20stroke-width%3D%222%22%2F%3E%3Cpath%20d%3D%22M88%20108q9%207%2017%200m15%200q9%207%2017%200%22%20fill%3D%22%23fff5df%22%2F%3E%3Cellipse%20cx%3D%2297%22%20cy%3D%22109%22%20rx%3D%223%22%20ry%3D%224%22%20fill%3D%22%234b5544%22%2F%3E%3Cellipse%20cx%3D%22128%22%20cy%3D%22109%22%20rx%3D%223%22%20ry%3D%224%22%20fill%3D%22%234b5544%22%2F%3E%3Cpath%20d%3D%22M112%20110l-3%2014%205%201%22%20fill%3D%22none%22%20stroke-width%3D%221%22%2F%3E%3Cpath%20d%3D%22M104%20137q8%205%2016%20-1%22%20fill%3D%22none%22%20stroke%3D%22%23a86d61%22%20stroke-width%3D%222%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M51%20227Q44%20184%2048%20153L47%20119Q49%20109%2053%20119L56%20140L57%20108Q61%20100%2064%20109L65%20139L69%20114Q73%20109%2075%20117L73%20154Q69%20171%2066%20181L76%20222Z%22%20fill%3D%22url(%23skin)%22%20stroke%3D%22%23b68e70%22%2F%3E%3Cpath%20d%3D%22M40%20283L43%20207Q59%20195%2078%20212L91%20283%22%20fill%3D%22url(%23robe)%22%20stroke%3D%22%23c9b77c%22%2F%3E%3Cg%20fill%3D%22none%22%20stroke%3D%22%23c4ae70%22%20opacity%3D%22.8%22%3E%3Cpath%20d%3D%22M48%20218q-9%2015%200%2025t0%2030M147%20223q-9%2015%200%2025t0%2030%22%2F%3E%3Cpath%20d%3D%22M54%20218q-9%2015%200%2025t0%2030M152%20223q-9%2015%200%2025t0%2030%22%2F%3E%3Cpath%20d%3D%22M60%20218q-9%2015%200%2025t0%2030M157%20223q-9%2015%200%2025t0%2030%22%2F%3E%3Cpath%20d%3D%22M66%20218q-9%2015%200%2025t0%2030M162%20223q-9%2015%200%2025t0%2030%22%2F%3E%3Cpath%20d%3D%22M72%20218q-9%2015%200%2025t0%2030M167%20223q-9%2015%200%2025t0%2030%22%2F%3E%3Cpath%20d%3D%22M78%20218q-9%2015%200%2025t0%2030M172%20223q-9%2015%200%2025t0%2030%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E";portraitPreview.alt="";portraitPreview.className="nurani-prep-portrait";}
  const reward=add("p","",preparation);reward.className="nurani-reward";const rewardCount=add("strong","",reward);const rewardCopy=add("span"," estimated hasanat for this reading",reward);reward.title="Illustrative letter-count estimate, not a guaranteed reward.";
  const settingsPanel=add("div","",footer);settingsPanel.className="nurani-settings";settingsPanel.hidden=true;
  controls.hidden=true;
  const setPreparation=show=>{preparation.hidden=!show;reader.classList.toggle("nurani-preparing",show);navigation.hidden=show;start.hidden=!show; if(show){start.disabled=!!(opening||closing||mic||dead);settingsPanel.hidden=true;preparation.append(blindLabel,reward,start);start.focus({preventScroll:true});canvas.scrollTop=0;}else{controls.append(blindLabel,start);}};
  back.onclick=()=>{if(typeof data.onBack==="function")data.onBack();else if(immersive)void leaveView();};
  topBack.onclick=()=>{if(opening||closing||mic)return;if(!preparation.hidden)setPreparation(false);else back.onclick();};
  recite.onclick=()=>{if(!mic&&!opening&&!closing){data.onRecordingStart?.();setPreparation(true);}};
  settings.onclick=()=>{settingsPanel.hidden=!settingsPanel.hidden;settings.setAttribute("aria-expanded",String(!settingsPanel.hidden));};
  const cancelPrep=add("button","‹",preparation);cancelPrep.setAttribute("aria-label","Back to Mushaf");cancelPrep.className="nurani-cancel";cancelPrep.onclick=()=>{if(!opening)setPreparation(false);};
  const reviewRecording=add("button","Review recording",navigation);reviewRecording.className="recite-open-review";reviewRecording.hidden=true;
  reviewRecording.onclick=()=>showReview(reviewPane.hidden);
  const blindLabel=add("label","Recite from memory ",controls);
  const blind=add("input","",blindLabel);blind.type="checkbox";blind.checked=!!data.blind;const memoryState=add("small",blind.checked?"On":"Off",blindLabel);memoryState.className="nurani-memory-state";blind.addEventListener("change",()=>{memoryState.textContent=blind.checked?"On":"Off"});
  const englishToggle=add("button","English hints",controls);
  
  englishToggle.className="recite-hint-toggle";
  let showEnglish=true,blindHints=false,showTransliteration=Boolean(data.showTransliteration);
  const transliterationToggle=add("button","Transliteration",controls);
  transliterationToggle.className="recite-hint-toggle";
  function setTransliteration(enabled){
    if(showTransliteration===enabled)return;
    showTransliteration=enabled;
    updateMemory();
  }
  transliterationToggle.onclick=()=>{
    setTransliteration(!showTransliteration);
    data.onTransliterationChange?.(showTransliteration);
  };
  englishToggle.onclick=()=>{
    if(blind.checked)blindHints=!blindHints;else showEnglish=!showEnglish;
    updateMemory();
    followWord();
  };
  const speechLabel=add("label","Spoken praise (headphones) ",controls);
  const previewVoice=add("button","Test voice",controls);previewVoice.className="recite-open-review";
  const textLabel=add("label","Text size ",controls);
  const textSize=add("select","",textLabel);
  for(const size of ["Standard","Large","Extra large"]){
    const option=add("option",size,textSize);option.value=size;
  }
  try{textSize.value=localStorage.getItem("al-muallim-recitation-text-size")||"Standard"}catch{}
  if(!textSize.value)textSize.value="Standard";
  reader.dataset.textSize=textSize.value;
  textSize.onchange=()=>{
    reader.dataset.textSize=textSize.value;
    try{localStorage.setItem("al-muallim-recitation-text-size",textSize.value)}catch{}
    followWord();
  };
  settingsPanel.append(englishToggle,transliterationToggle,speechLabel,previewVoice,textLabel,fullscreen);
  const synth=window.speechSynthesis;
  const arabicVoice=()=>{const voices=synth?.getVoices()||[];return voices.find(v=>/^ar[-_]SA/i.test(v.lang)&&/female|mageda|salma|hala|laila/i.test(v.name))||voices.find(v=>/^ar/i.test(v.lang)&&/female|salma|hala|laila/i.test(v.name))||voices.find(v=>/^ar[-_]SA/i.test(v.lang))||voices.find(v=>/^ar/i.test(v.lang));};
  let utterance=null,voiceTimer=0;
  const PraiseContext=window.AudioContext||window.webkitAudioContext;
  const praiseURL=data.avatar&&new URL("praise-"+(data.teacherId==="omar"?"omar":"noor")+".mp3",
    new URL(data.avatar,document.baseURI));
  speechLabel.hidden=previewVoice.hidden=!PraiseContext || !praiseURL;
  const voiceEnabled=add("input","",speechLabel);voiceEnabled.type="checkbox";
  let voiceLine=false,spoken=null,quietSince=null,praiseContext=null,praiseAudio=null,lastPraise=-Infinity;
  function unlockPraise(){
    if(!PraiseContext || !praiseURL)return;
    praiseContext??=new PraiseContext();
    if(praiseContext.state!=="running")void praiseContext.resume().catch(()=>{});
    praiseAudio??=fetch(praiseURL,{signal:abort.signal}).then(response=>{
      if(!response.ok)throw Error("Praise audio unavailable");
      return response.arrayBuffer();
    }).then(bytes=>praiseContext.decodeAudioData(bytes)).catch(()=>{
      praiseAudio=null;return null;
    });
  }
  function cancelVoice(){
    voiceLine=false;
    if(utterance){utterance=null;synth?.cancel();clearTimeout(voiceTimer);}
    if(spoken){try{spoken.stop()}catch{}spoken=null}
    teacherMotion?.stop();speakingStatus.hidden=true;
  }
  voiceEnabled.onchange=()=>{
    if(voiceEnabled.checked)unlockPraise();
    else cancelVoice();
  };
  previewVoice.onclick=()=>{
    unlockPraise();teacherMotion?.react("good");
    void playPraise(true);
  };
  async function playPraise(preview=false){
    if(spoken || utterance)return;
    const voice=arabicVoice();
    if(voice && typeof SpeechSynthesisUtterance!=="undefined" && !dead && (preview?!(mic||opening):voiceEnabled.checked)){
      const phrase=coach.dataset.state==="quiet"?"لا أسمع صوتك بوضوح":coach.dataset.state==="guide"?"خذ وقتك":preview?"السلام عليكم، ما شاء الله، أحسنت":"ما شاء الله، بارك الله فيك";
      const u=new SpeechSynthesisUtterance(phrase);u.voice=voice;u.lang=voice.lang;u.rate=.88;utterance=u;
      const done=()=>{if(utterance!==u)return;utterance=null;clearTimeout(voiceTimer);teacherMotion?.stop();speakingStatus.hidden=true;};
      u.onstart=()=>{if(utterance===u){speakingStatus.hidden=false;lastPraise=performance.now();}};
      u.onboundary=e=>{if(utterance===u)teacherMotion?.boundary(phrase.slice(e.charIndex,e.charIndex+(e.charLength||1)));};
      u.onend=done;u.onerror=done;voiceTimer=setTimeout(()=>{if(utterance===u){synth.cancel();done();}},12000);synth.speak(u);return;
    }
    if(!praiseContext)return;
    const clip=await praiseAudio;
    if(dead || spoken || (preview?(mic||opening):!voiceEnabled.checked))return;
    if(!clip || praiseContext.state!=="running"){
      if(preview)status.textContent="Voice is unavailable. Check your media volume and tap Test voice again.";
      return;
    }
    const source=praiseContext.createBufferSource();source.buffer=clip;source.connect(praiseContext.destination);
    spoken=source;lastPraise=performance.now();
    source.onended=()=>{
      source.disconnect();
      if(spoken!==source)return;
      spoken=null;teacherMotion?.stop();speakingStatus.hidden=true;
    };
    const started=praiseContext.currentTime;
    source.start(started);teacherMotion?.speak(praiseContext,clip,started);speakingStatus.hidden=false;
  }
  function praiseInPause(){
    const now=performance.now();
    if(!voiceLine || !mic || closing || !voiceEnabled.checked || quietSince===null ||
       now-quietSince<380 || now-lastPraise<4500)return;
    voiceLine=false;
    void playPraise();
  }
  function say(kind,message,extra="",measurement=null){
    if(kind==="good" || (kind==="guide" && coach.dataset.state!==kind))teacherMotion?.react(kind);
    if(coach.dataset.state!==kind || cue.textContent!==message)cue.textContent=message;
    if(detail.textContent!==extra)detail.textContent=extra;
    detail.hidden=!extra;
    rhythm.hidden=!measurement;
    if(measurement){
      const [min,max]=measurement.site.range;
      for(const marker of rhythm.children){
        const beat=Number(marker.dataset.beat);
        marker.classList.toggle("target",beat>=min&&beat<=max);
        marker.style.setProperty("--measured",Math.min(1,Math.max(0,measurement.counts-beat+1))*100+"%");
      }
    }
    coach.dataset.state=kind;
    const arabic=kind==="good"?"ما شاء الله، أحسنت":kind==="listening"?"أنا أستمع إليك":kind==="quiet"?"لا أسمع صوتك بوضوح":kind==="guide"?"خذ وقتك":"";
    if(bubble.textContent!==arabic)bubble.textContent=arabic;
    bubble.hidden=!arabic;
  }
  const readyCue="Start when you’re ready. I’ll follow your place and show Tajweed cues as you recite.";
  say("ready",readyCue);
  stop.hidden=true;start.disabled=false;
  stop.disabled=true;
  start.hidden=true;
  const status=add("p","Audio stays in this browser. Tap Stop recording when you finish.",footer);
  status.className="recite-status";
  status.setAttribute("role","status");
  const signal=add("p","",footer);signal.className="recite-signal";signal.hidden=true;
  const focusNote=add("p","Browser controls stay visible in Focus view.",footer);focusNote.className="recite-focus-note";
  if(navigator.maxTouchPoints>1 && /iPad|Macintosh/.test(navigator.userAgent)){
    focusNote.textContent="For a toolbar-free view on iPad, use Safari’s Share menu → Add to Home Screen. Turn on Open as Web App if shown.";
  }
  const busy=add("progress","",footer);busy.hidden=true;busy.setAttribute("aria-label","Preparing recorder");
  const micHelp="Open this app directly in Safari, allow Microphone in Website Settings, then tap to retry.";
  const modelHelp="The speech model did not load. Check your connection and tap to retry.";
  const prepStatus=add("p","Ready to prepare your recitation.",preparation);prepStatus.className="recite-prep-status";prepStatus.setAttribute("role","status");
  function loading(message){status.textContent=message;prepStatus.textContent=message;busy.hidden=false}

  const reviewPane=add("section","",reading);reviewPane.className="recite-review";reviewPane.hidden=true;
  reviewPane.setAttribute("aria-label","Recording review");
  const backToPassage=add("button","Back to passage",reviewPane);
  const player=add("audio","",reviewPane);player.controls=true;player.hidden=true;
  function showReview(show){
    if(!show)player.pause();
    reviewPane.hidden=!show;
    if(show)reviewPane.scrollTop=0;
    for(const element of [rail,filters,progress,canvas])element.inert=show;
    (show?backToPassage:reviewRecording).focus({preventScroll:true});
  }
  backToPassage.onclick=()=>showReview(false);
  const save=add("a","Download session WAV");save.download="recitation.wav";save.hidden=true;
  let selection=data;
  const historyPanel=add("details","");add("summary","Device practice history",historyPanel);
  const summary=add("p","",historyPanel),drill=add("button","Practice weak verses");
  const tech=add("details","");add("summary","Technical Acoustic Lab",tech);
  const exportBtn=add("button","Export history",tech);
  const importLabel=add("label","Import history ",tech),file=add("input","",importLabel);
  file.type="file";file.accept=".json,application/json";
  let history,queue=[],drillIndex=0,exportUrl;
  function refresh(){
    try{
      queue=history.queue();
      summary.textContent=history.read().length+" saved sessions on this browser. "+queue.slice(0,3).map(v=>
        v.s+":"+v.a+" · "+v.unresolved+" recall reviews · "+v.timing+" timing reviews "+
        Object.entries(v.flags).map(([label,n])=>label+" ×"+n).join(", ")).join(" | ");
      drill.hidden=!queue.length;drill.disabled=!reference||!queue.length||!!mic||opening||closing;
    }catch{summary.textContent="Practice history unavailable in this browser.";drill.disabled=true}
  }
  drill.onclick=()=>{
    if(!reference||!queue.length||mic||opening||closing)return;
    clearRecording();
    const v=queue[drillIndex++%queue.length];
    selection={...data,surah:v.s,first:v.a,end:v.a};blind.checked=true;drawPassage();
    status.textContent="Blind drill · "+v.s+":"+v.a+". Start when ready.";
  };
  exportBtn.onclick=()=>{
    try{
      const text=JSON.stringify({version:1,sessions:history.read()});
      if(exportUrl)URL.revokeObjectURL(exportUrl);
      exportUrl=URL.createObjectURL(new Blob([text],{type:"application/json"}));
      const a=document.createElement("a");a.href=exportUrl;a.download="al-muallim-practice.json";a.click();
    }catch{summary.textContent="Export unavailable."}
  };
  file.onchange=async()=>{
    try{
      const f=file.files[0];if(!f)return;
      if(f.size>1000000)throw Error();
      history.merge(await f.text());refresh();
    }catch{summary.textContent="Import failed. Choose an Al-Mu’allim practice history file."}
    file.value="";
  };
  const report=add("section","",reviewPane);root.append(drill,historyPanel,tech);tech.append(save);
  const metrics=add("section","",tech);
  let reference,clearAudit,tracker,autoState;
  let sdk,engine,engineTask,session,mic,prepared,healthTimer,url,dead=false,opening=false,closing=false;
  const abort=new AbortController();
  try{history=practiceHistory(localStorage,data.profile,data.countsCsv.split(",").map(Number))}catch{}
  let wordNodes=new Map(),lit=null,filter="all",currentAyah=null,followFrame=0;
  const ayahButtons=new Map(),ayahLines=new Map();
  const hintsByWord=new Map(),revealedWords=new Set(),assistedWords=new Set(),followedWords=new Set(),followedAt=new Map(),previewByAyah=new Map();
  let assessmentFinished=false;
  for(const word of data.preview||[]){
    const ayah=String(word.ayah);
    if(!previewByAyah.has(ayah))previewByAyah.set(ayah,[]);
    previewByAyah.get(ayah).push(word);
  }
  function updateMemoryWord(key,node){
    const view=memoryWordPresentation({blind:blind.checked,followed:followedWords.has(key),
      revealed:revealedWords.has(key),assisted:assistedWords.has(key),state:node.dataset.result,
      englishHints:blindHints,showEnglish,showTransliteration});
    if(node.onclick){node.tabIndex=0;node.setAttribute("role","button");}
    node.querySelector(".recite-script").hidden=!view.visible;
    node.querySelector(".recite-labels").hidden=!view.visible;
    const clue=node.querySelector(".recite-clue");
    clue.hidden=!(clue.textContent && view.english);
    const translit=node.querySelector(".recite-translit");
    if(translit)translit.hidden=!(view.transliteration && translit.textContent);
    if(assistedWords.has(key))node.dataset.assisted="true";else delete node.dataset.assisted;
    const checking=node.querySelector(".recite-checking");
    if(checking){
      checking.hidden=!view.checking;
      const elapsed=performance.now()-(followedAt.get(key)??performance.now());
      checking.textContent=assessmentFinished||elapsed>=2200?"Not verified · repeat":"Checking pronunciation";
    }
    node.querySelector(".recite-blank").hidden=view.visible || !clue.hidden;
  }
  function revealGap(key,node){
    if(!blind.checked||revealedWords.has(key)||followedWords.has(key))return;
    assistedWords.add(key);revealedWords.add(key);score?.assist(key);updateMemoryWord(key,node);
    if(score)paintScore(score.snapshot());
    status.textContent="Word revealed · saved as assisted practice, not an unaided match.";
  }
  function updateMemory(){
    englishToggle.textContent=blind.checked?"English hints":"English word meanings";
    englishToggle.setAttribute("aria-pressed",String(blind.checked?blindHints:showEnglish));
    transliterationToggle.setAttribute("aria-pressed",String(showTransliteration));
    filters.hidden=blind.checked || !reference;
    canvas.classList.toggle("memory",blind.checked);
    for(const [key,node] of wordNodes)updateMemoryWord(key,node);
  }
  function applyFilter(){
    for(const button of filters.children)button.setAttribute("aria-pressed",String(button.dataset.kind===filter));
    for(const [key,node] of wordNodes){
      node.classList.toggle("filtered",filter!=="all"&&hintsByWord.get(key).some(h=>h.kind===filter));
    }
    for(const item of canvas.querySelectorAll("[data-rule]")){
      const selected=filter==="all"||item.dataset.rule===filter;
      if(item.tagName==="SMALL")item.hidden=!selected;
      else item.classList.toggle("ink",selected);
    }
  }
  function drawPassage(){
    canvas.replaceChildren();wordNodes.clear();lit=null;rail.replaceChildren();ayahButtons.clear();ayahLines.clear();currentAyah=null;
    const verses=reference?.ayahs.filter(a=>a.s===selection.surah&&a.a>=selection.first&&a.a<=selection.end);
    const rows=verses||[...previewByAyah].map(([ayah,items])=>({s:data.surah,a:Number(ayah),w:items.map(item=>item.ar)}));
    rail.hidden=rows.length<2;
    hintsByWord.clear();
    let ordinal=0;
    const counts=Object.fromEntries(Object.keys(ruleNames).map(k=>[k,0]));
    for(const row of rows){
      const line=add("div","",canvas);line.className="recite-line";
      line.dataset.ayah=row.a;
      if(row.w.length<=2)line.classList.add("nurani-short");
      ayahLines.set(row.s+":"+row.a,line);
      if(rows.length>1){
        const jump=add("button",String(row.a),rail);
        jump.setAttribute("aria-label","Jump to ayah "+row.a);
        jump.onclick=()=>canvas.scrollTo({top:line.offsetTop,behavior:"instant"});
        ayahButtons.set(String(row.a),jump);
      }
      const sites=row.p?[...new Map([...maddSites(row).values()].map(site=>[site.onset,site])).values()]:[];
      const wordSites=new Map();
      for(const site of sites){
        if(!wordSites.has(site.word))wordSites.set(site.word,[]);
        wordSites.get(site.word).push(site);
      }
      const preview=previewByAyah.get(String(row.a));
      const english=row.s===data.surah?orderedEnglishHints(row.w,preview):[];
      row.w.forEach((word,i)=>{
        const node=add("span","",line);node.className="recite-word";node.dataset.ordinal=++ordinal;
        const key=row.s+":"+row.a+":"+(i+1);node.dataset.audioKey=key;wordNodes.set(key,node);
        const tags=row.p?referenceTags(word,row.p.slice(row.o[i],row.o[i+1]),row.w[i+1],row.w[i-1],row.iso[i]):[];
        const hints=wordRuleHints(word,tags,wordSites.get(i+1)||[]);
        if(hints.length)node.classList.add("nurani-rule-word");
        hintsByWord.set(key,hints);
        const script=add("span","",node);script.className="recite-script";script.lang="ar";
        const clue=add("bdi",(row.s===2&&row.a===1&&i===0)?"Alif · Lam · Mim":(english[i]||""),node);clue.className="recite-clue";clue.dir="ltr";clue.lang="en";
        const blank=add("span","",node);blank.className="recite-blank";blank.setAttribute("aria-hidden","true");
        const item=preview?.length===row.w.length?preview[i]:null;
        const published=item&&comparableQuranWord(item.ar)===comparableQuranWord(word)?item.tr:"";
        const tr=reciterPronunciation(row,i,published);
        const translit=add("bdi",tr,node);translit.className="recite-translit";translit.dir="ltr";translit.hidden=true;
        node.setAttribute("role","button");node.tabIndex=0;node.setAttribute("aria-label","Word "+(i+1)+" of ayah "+row.a+" · reveal or review");
        node.onclick=()=>revealGap(key,node);
        node.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();node.click()}};
        for(const part of word.matchAll(/.\p{M}*/gu)){
          const hint=hints.find(h=>h.index===part.index);
          if(hint)add("span",part[0],script).dataset.rule=hint.kind;
          else script.append(document.createTextNode(part[0]));
        }
        const labels=add("span","",node);labels.className="recite-labels";labels.dir="ltr";labels.lang="en";
        const flagLabel=add("small","",node);flagLabel.className="recite-vowel-flag";flagLabel.hidden=true;
        const checking=add("small","Checking pronunciation",node);checking.className="recite-checking";checking.hidden=true;
        for(const h of hints){counts[h.kind]++;counts.all++}
        for(const h of new Map(hints.map(item=>[item.label,item])).values())add("small",h.label,labels).dataset.rule=h.kind;
      });
      {const marker=add("span",String(row.a).replace(/\d/g,d=>"٠١٢٣٤٥٦٧٨٩"[Number(d)]),line);marker.className="recite-ayah";marker.setAttribute("aria-label","Ayah "+row.a)}
      const tafsir=add("a","Tafsir ↗",line);tafsir.className="recite-source-link";tafsir.href="https://quran.com/"+row.s+":"+row.a+"/tafsirs/en-tafisr-ibn-kathir";tafsir.target="_blank";tafsir.rel="noopener noreferrer";tafsir.setAttribute("aria-label","Read Quran.com Tafsir Ibn Kathir for ayah "+row.a);
    }
    filters.replaceChildren();filters.hidden=!verses;
    for(const [kind,title] of Object.entries(ruleNames)){
      const button=add("button",title+" · "+counts[kind],filters);button.dataset.kind=kind;
      button.onclick=()=>{filter=kind;applyFilter()};
    }
    applyFilter();updateMemory();progress.max=Math.max(1,ordinal);progress.value=0;
    const letters=rows.reduce((sum,row)=>sum+row.w.reduce((n,w)=>n+(String(w).match(/\p{Script=Arabic}/gu)||[]).filter(c=>/\p{L}/u.test(c)).length,0),0);
    rewardCount.textContent=letters?"☾ "+(letters*10):"☾";rewardCopy.textContent=letters?" estimated hasanat for this reading":" Every letter is an opportunity for reward";
  }
  function followWord(){
    if(!lit || followFrame)return;
    followFrame=requestAnimationFrame(()=>{
      followFrame=0;
      if(!lit || dead || !reviewPane.hidden)return;
      const view=canvas.getBoundingClientRect(),word=lit.getBoundingClientRect();
      if(word.bottom>view.bottom-24 || word.top<view.top+16){
        canvas.scrollTo({top:canvas.scrollTop+word.top-view.top-canvas.clientHeight*.27,
          behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
      }
    });
  }
  function spotlight(position){
    const key=position&&position.ref+":"+position.word;
    const next=key&&wordNodes.get(key);
    // Only reveal the exact detected position, not skipped words or spans.
    if(next && blind.checked){if(!followedWords.has(key))followedAt.set(key,performance.now());followedWords.add(key);updateMemoryWord(key,next);}
    if(lit===next)return false;
    lit?.classList.remove("current");lit?.removeAttribute("aria-current");lit=next;
    const ayah=next?position.ref.split(":")[1]:null;
    if(ayah!==currentAyah){
      ayahButtons.get(currentAyah)?.removeAttribute("aria-current");
      ayahButtons.get(ayah)?.setAttribute("aria-current","location");
      currentAyah=ayah;
    }
    if(lit){
      lit.classList.add("current");lit.setAttribute("aria-current","location");
      progress.value=Number(lit.dataset.ordinal);
      followWord();
    }
    return true;
  }
  function paintScore(result,finished=false){
    assessmentFinished=finished;
    for(const [ref,counts] of result.verses){
      const state=counts.flagged?"flagged":!counts.unverified?"matched":
        finished && counts.matched?"unverified":"";
      const line=ayahLines.get(ref),button=ayahButtons.get(ref.split(":")[1]);
      if(line)line.dataset.result=state;
      if(button){
        button.dataset.result=state;
        button.setAttribute("aria-label","Jump to ayah "+ref.split(":")[1]+
          " · "+counts.matched+" matched, "+counts.flagged+" flagged, "+counts.unverified+" unverified");
      }
    }
    for(const [key,node] of wordNodes){
      const state=result.words.get(key);
      if(node.dataset.result!==state){node.dataset.result=state||"";}
      const detail=result.details?.get(key);
      if(detail?.kind==="possible_vowel"){const names={"َ":"fathah","ِ":"kasrah","ُ":"dammah"};node.title="Possible vowel difference: expected "+(names[detail.expected]||detail.expected)+", heard "+(names[detail.heard]||detail.heard)+". Replay and check with a teacher.";const label=node.querySelector(".recite-vowel-flag");if(label){label.hidden=false;label.textContent="Possible vowel · "+(names[detail.expected]||detail.expected)+" / "+(names[detail.heard]||detail.heard);}}
      if(blind.checked && (state==="matched"||state==="flagged"))revealedWords.add(key);
      updateMemoryWord(key,node);
    }
    for(const key of Object.keys(result.totals))scoreTotals[key].textContent=result.totals[key];
    const supported=[...wordNodes].reduce((sum,[key,node])=>sum+(result.words.get(key)==="matched"?(node.querySelector(".recite-script").textContent.match(/\p{L}/gu)||[]).length:0),0);
    rewardCount.textContent="☾ "+(supported*10);rewardCopy.textContent=" illustrative letter-based estimate · "+supported+" model-matched letters";
    scoreCard.hidden=false;
  }
  function restoreCompletedScore(){
    const saved=data.completedRecording;
    if(!saved||saved.surah!==selection.surah||saved.first!==selection.first||saved.last!==selection.end||!Array.isArray(saved.words))return;
    for(const key of saved.assisted||[]){assistedWords.add(key);revealedWords.add(key);}
    const valid=new Map(saved.words), result={words:new Map(),verses:new Map(),totals:{matched:0,flagged:0,unverified:0}};
    for(const key of wordNodes.keys()){
      const raw=valid.get(key),state=["matched","flagged","unverified"].includes(raw)?raw:"unverified";
      const ref=key.slice(0,key.lastIndexOf(":")),v=result.verses.get(ref)||{matched:0,flagged:0,unverified:0};
      result.words.set(key,state);v[state]++;result.totals[state]++;result.verses.set(ref,v);
    }
    result.details=new Map(saved.vowelFlags||[]);updateMemory();paintScore(result,true);
    const cached=globalThis.__amuallimLastLiveAudio;
    if(!url&&saved.id&&cached?.id===saved.id&&cached.profile===data.profile){
      url=URL.createObjectURL(cached.blob);player.src=save.href=url;player.hidden=save.hidden=reviewRecording.hidden=false;
    }
  }
  drawPassage();restoreCompletedScore();
  const loadReference=()=>awaitRecorderStep(data.getReference?.()??verifiedReference(abort.signal),60000,abort.signal,modelHelp).then(value=>{
    if(!dead){reference=value;drawPassage();restoreCompletedScore();refresh()}return value;
  });
  const ruleNotice=add("p","Loading rule labels…",footer);ruleNotice.className="recite-status";
  function fetchRules(){
    ruleNotice.hidden=false;
    return loadReference().then(value=>{ruleNotice.hidden=true;return value}).catch(()=>{
      if(!dead)ruleNotice.textContent="Rule labels could not load. Check your connection and retry recording.";
      return null;
    });
  }
  let referenceTask=fetchRules();
  function warmModel(){
    if(engine)return Promise.resolve(engine);
    if(engineTask)return engineTask;
    engineTask=(async()=>{
      if(!reference && !(await referenceTask)){
        referenceTask=fetchRules();
        if(!(await referenceTask))throw Error(modelHelp);
      }
      if(dead)throw Error(modelHelp);
      const ready=await awaitRecorderStep(sdk.createTilawa({
        reference,tier:"lite",threads:1,providers:["wasm"],recordEvidence:true,signal:abort.signal,
        onProgress(event){
          if(dead || mic)return;
          if(event.stage==="model" && !event.fromCache && event.total>0){
            const percent=Math.round(event.fraction*100);
            loading("Downloading speech model · "+percent+"%");
            busy.max=100;busy.value=percent;
          }else if(event.stage==="warmup"){
            busy.removeAttribute("value");
            loading("Starting on-device recognition…");
          }
        },
      }),90000,abort.signal,modelHelp,lateEngine=>lateEngine.dispose());
      if(dead){await ready.dispose();throw Error(modelHelp)}
      engine=ready;
      if(!opening){busy.hidden=true;status.textContent="Ready to recite. Audio stays on this device.";prepStatus.textContent=status.textContent;}
      return engine;
    })().catch(error=>{
      if(!dead && !opening){busy.hidden=true;status.textContent="Speech model paused. Tap Start reciting to retry.";prepStatus.textContent=status.textContent;}
      throw error;
    }).finally(()=>{engineTask=null});
    return engineTask;
  }
  let sdkTask=null;
  function prepare(){
    if(sdk)return Promise.resolve(sdk);
    if(sdkTask)return sdkTask;
    loading("Preparing the recorder…");
    const moduleTask=loadNuraniSpeechSdk();
    sdkTask=awaitRecorderStep(moduleTask,45000,abort.signal,modelHelp).then(module=>{
      if(dead)return;
      sdk=module;loading("Preparing the speech model…");
      void warmModel().catch(()=>{});return sdk;
    }).catch(error=>{if(!dead){status.textContent="The recorder could not load. Check your connection and tap to retry.";prepStatus.textContent=status.textContent;}throw error;})
      .finally(()=>{sdkTask=null;if(!dead&&!sdk)busy.hidden=true;});
    return sdkTask;

  }
  void prepare().catch(()=>{});
  refresh();
  let wake,captureInput,interrupted=false;
  let samples,count=0,score=null;
  function clearRecording(){
    if(!reviewPane.hidden)showReview(false);
    cancelVoice();quietSince=null;canvas.scrollTop=0;
    clearAudit?.();clearAudit=null;report.replaceChildren();metrics.replaceChildren();spotlight(null);
    signal.hidden=true;revealedWords.clear();assistedWords.clear();followedWords.clear();followedAt.clear();assessmentFinished=false;progress.value=0;for(const [key,n] of wordNodes){n.classList.remove("review");n.onclick=()=>revealGap(key,n);n.setAttribute("role","button");n.tabIndex=0;n.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();n.click()}}}
    if(url){player.pause();player.removeAttribute("src");player.load();URL.revokeObjectURL(url);url=null}
    save.hidden=player.hidden=reviewRecording.hidden=true;
    score=null;scoreCard.hidden=true;
    for(const line of ayahLines.values())delete line.dataset.result;
    for(const [ayah,button] of ayahButtons){delete button.dataset.result;button.setAttribute("aria-label","Jump to ayah "+ayah)}
    for(const node of wordNodes.values()){delete node.dataset.result;const label=node.querySelector(".recite-vowel-flag");if(label){label.hidden=true;label.textContent="";}node.removeAttribute("title");node.style.removeProperty("background-color");node.style.removeProperty("color");}
    updateMemory();
  }
  async function finish(){
    if(!mic||closing)return;
    signal.hidden=true;
    closing=true;stop.disabled=true;clearInterval(healthTimer);
    let completedReward=null;
    const pendingPraise=voiceLine;voiceLine=false;
    spotlight(null);say("ready","Recording complete. Listen back or start another recitation.");
    const current=mic;mic=null;
    try{
      await current.stop().catch(()=>{interrupted=true});
      if(dead)return;
      if(!captureInput.length){say("ready",readyCue);status.textContent="No audio was captured. Try again when you are ready.";return}
      const evidence=session.evidence();
      autoState=tracker.ingest(evidence,samples.subarray(0,count));
      const captured=captureInput.captured;
      const recordingBlob=pcmWave(captured);
      url=URL.createObjectURL(recordingBlob);
      player.src=save.href=url;player.hidden=save.hidden=reviewRecording.hidden=false;
      status.textContent=interrupted?"Recording interrupted. The captured portion is ready for playback.":"Recording ready for playback.";

      const result=passageAudit(reference,selection,evidence,samples.subarray(0,count));
      score.complete(autoState.completed);
      score.vowels(autoState.vowelFlags);
      const outcome=score.snapshot();
      result.score=outcome.totals;
      paintScore(outcome,true);
      if(!interrupted && [...outcome.verses.values()].some(verse=>verse.matched&&!verse.flagged&&!verse.unverified)){
        say("good","Every word matched in at least one ayah.");
        if(pendingPraise || performance.now()-lastPraise>4500)void playPraise();
      }else if(!interrupted && pendingPraise){
        say("good","Well done on your stretch.");
        void playPraise();
      }
      const sessionId=globalThis.crypto?.randomUUID?.()||("live-"+Date.now()+"-"+Math.random().toString(36).slice(2));
      // Report only completed, non-interrupted practice with actual word evidence.
      // The server validates passage scope and enforces daily award limits.
      if(!interrupted&&(outcome.totals.matched>0||outcome.totals.flagged>0||outcome.assisted.size>0)&&selection.surah===data.surah&&selection.first===data.first&&selection.end===data.end){
        completedReward={id:sessionId,surah:selection.surah,first:selection.first,last:selection.end,matched:outcome.totals.matched,flagged:outcome.totals.flagged,unverified:outcome.totals.unverified,words:[...outcome.words],assisted:[...outcome.assisted],vowelFlags:[...outcome.details].filter(([,v])=>v.kind==="possible_vowel")};
        // A Streamlit reward submission remounts the component. Keep just
        // this WAV in document memory, never send microphone audio to Python.
        globalThis.__amuallimLastLiveAudio={id:sessionId,profile:data.profile,blob:recordingBlob};
      }
      if(!interrupted && (result.matched || Array.from(outcome.verses.values()).some(v=>v.matched||v.flagged))){
        const verses=new Map();
        for(const [ref,v] of outcome.verses){
          if(!v.matched && !v.flagged)continue;
          const ayah=Number(ref.split(":")[1]);
          verses.set(ayah,{s:selection.surah,a:ayah,supported:v.matched,unresolved:v.unverified+v.flagged,timing:0,flags:[]});
        }
        for(const n of autoState.notes.values()){
          const v=verses.get(Number(n.ref.split(":")[1]));if(v)v.timing++;
        }
        try{history.merge(JSON.stringify({version:1,sessions:[{id:sessionId,time:Date.now(),verses:[...verses.values()]}]}));refresh()}catch{summary.textContent="Session could not be saved on this device."}
      }
      const saveFlag=(!interrupted&&result.matched&&history)?(w,skill)=>{
        history.flag(sessionId,selection.surah,w.ayah,w.index+1,skill);refresh();
      }:null;
      const drawWord=renderAudit(report,result,samples.subarray(0,count),selection,add,abort.signal,autoState,false,saveFlag,captured,metrics,hintsByWord);
      clearAudit=drawWord;
      if(!blind.checked && result.matched>0 && result.matched<result.words.length && !interrupted)status.textContent="Underlined words are worth another listen.";
      spotlight(null);
      const timingReviewWords=new Set([...autoState.notes.values()].map(note=>note.ref+":"+note.word));
      for(const w of result.words){
        const key=w.ref+":"+(w.index+1);
        const node=wordNodes.get(key);
        if(!node)continue;
        if(result.aligned && result.matched>0 && (!w.interval||timingReviewWords.has(key)))node.classList.add("review");
        node.setAttribute("role","button");node.tabIndex=0;
        node.onclick=()=>{
          if(blind.checked && !revealedWords.has(key)){revealGap(key,node);return;}
          showReview(true);drawWord.show(w);
        };
        node.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();node.click()}};
      }
      updateMemory();
    }catch(error){console.error("Recitation review",error);if(!dead)status.textContent="Recording review could not finish: "+String(error?.message||error).slice(0,160)}
    finally{try{await wake?.release()}catch(_){};wake=null;blind.disabled=false;previewVoice.disabled=false;try{session?.dispose()}catch(_){};session=null;try{prepared?.release()}catch(_){};prepared=null;closing=false;reader.classList.remove("nurani-live");stop.hidden=true;start.hidden=true;navigation.hidden=false;controls.hidden=true;progress.hidden=true;start.disabled=dead;refresh();if(dead)await engine?.dispose();
      if(!dead&&completedReward&&data.onRecordingComplete){try{data.onRecordingComplete(completedReward)}catch(error){status.textContent="Review ready; reward could not be submitted. "+String(error?.message||error)}}
    }
  }
  blind.onchange=()=>{revealedWords.clear();for(const key of assistedWords)revealedWords.add(key);updateMemory()};
  stop.onclick=()=>void finish();
  start.onclick=async()=>{
    if(opening||closing||dead)return;
    opening=true;start.disabled=true;
    setPreparation(false);navigation.hidden=true;controls.hidden=false;start.hidden=true;stop.hidden=true;
    reader.classList.add("nurani-starting");
    loading("Preparing live microphone recognition…");
    let startupStage="initialising reader";
    try{
      data.onRecordingStart?.();
      if(!sdk){await prepare();status.textContent="Recorder ready. Tap Recite, then Bismillah again to grant microphone access.";return}
      if(voiceEnabled.checked)unlockPraise();
      // iPad requires AudioContext.resume and getUserMedia in the tap itself.
      loading("1 of 2 · Requesting microphone. Allow access when prompted.");
      const policy=document.permissionsPolicy||document.featurePolicy;
      if(policy?.allowsFeature && !policy.allowsFeature("microphone"))throw Error(micHelp);
      if(!navigator.mediaDevices?.getUserMedia)throw Error(micHelp);
      startupStage="microphone permission";
      prepared=sdk.prepareMicrophone();
      await awaitRecorderStep(prepared.stream,15000,abort.signal,"Microphone did not respond within 15 seconds. "+micHelp);
      startupStage="speech model";
      if(!engine){
        loading("Preparing the speech model · the first download may take a minute.");
        await warmModel();
      }
      if(dead)return;
      startupStage="passage alignment";
      tracker=continuousTracker(reference,selection);autoState=null;
      interrupted=false;blind.disabled=true;drill.disabled=true;previewVoice.disabled=true;
      const capture=prepared;
      void Promise.resolve(navigator.wakeLock?.request("screen")).then(lock=>{
        if(!lock)return;
        if(dead||closing||prepared!==capture)void lock.release();else wake=lock;
      }).catch(()=>{});
      startupStage="recording state";
      if(globalThis.__amuallimLastLiveAudio?.profile===data.profile)delete globalThis.__amuallimLastLiveAudio;
      clearRecording();samples=new Float32Array(16000);count=0;
      score=recitationScore([...wordNodes.keys()]);

      startupStage="recognition session";
      const take=engine.startMemorization({surah:selection.surah,fromAyah:selection.first,toAyah:selection.end},
        {confirm:{after:"delay",ms:650},minConfidence:.60,countSelfCorrections:true});
      session=take;
      let heard=null,lastMadd=null,feedbackUntil=0,allowPassageMatch=true;
      let resumeAfter=0,lastCoachAt=-Infinity,lastLock=-Infinity,lastAudio=performance.now();
      let lastMove=lastAudio,lastSpeech=-Infinity,levelDb=-Infinity;
      let lastDecodeAt=-Infinity,previousDecoded=0;
      const praisedVerses=new Set();
      const recordStatus="Listening across the selected ayahs · tap Stop recording when finished";
      function accept(word,timeMs){
        heard=word;
        tracker.focus(word.ref+":"+word.word,Number.isFinite(timeMs)?timeMs:count/16);
        if(spotlight(word)){
          lastMove=performance.now();
          if(lastMove>=feedbackUntil)guide();
        }
      }
      function guide(){
        const hint=hintsByWord.get(heard.ref+":"+heard.word)?.[0];
        say(hint?"guide":"listening",hint?.tip||"Keep reciting at your natural pace.",
          "Ayah "+heard.ref.split(":")[1]+" · word "+heard.word);
      }
      function updateScore(praise){
        const outcome=score.snapshot();
        paintScore(outcome);
        if(!praise)return;
        for(const [ref,verse] of outcome.verses){
          if(verse.unverified || verse.flagged || praisedVerses.has(ref))continue;
          praisedVerses.add(ref);
          feedbackUntil=performance.now()+1800;
          say("good","Every word matched in ayah "+ref.split(":")[1]+".");
          if(voiceEnabled.checked)voiceLine=true;
        }
      }
      take.subscribe(event=>{
        if(dead||session!==take)return;
        if(score.event(event) && !closing)updateScore(event.type==="position" && trackedWord(event,selection));
        if(closing||event.type!=="position")return;
        const word=trackedWord(event,selection);
        if(word){
          lastLock=count/16;allowPassageMatch=true;
          accept(word,event.timeMs);
        }else if(event.state==="lost"){
          lastLock=-Infinity;
          allowPassageMatch=true;
          resumeAfter=Math.max(0,count/16-350);
        }else if(event.state==="ambiguous" || event.state==="acquiring" || (event.state==="locked" && !event.hold)){
          // An SDK lock outside this passage must not suppress independent,
          // recent in-passage phoneme evidence.
          allowPassageMatch=true;
        }
      });
      take.onAudio((pcm,ms)=>{
        if(dead||session!==take)return;
        const at=Math.round(ms*16);
        if(!Number.isSafeInteger(at)||at<0)return;
        samples=growPcm(samples,at+pcm.length);
        const part=pcm;
        samples.set(part,at);count=Math.max(count,at+part.length);
      });
      function coachFromEvidence(){
        if(dead||closing||session!==take)return;
        const now=performance.now();
        if(now-lastCoachAt<65)return;
        lastCoachAt=now;
        autoState=tracker.ingest(take.evidence(),samples.subarray(0,count));
        const {madd,position,completed,decodedPhones}=autoState;
        if(decodedPhones>previousDecoded){previousDecoded=decodedPhones;lastDecodeAt=now;}
        const focused=heard&&heard.ref+":"+heard.word;
        if(focused && completed.has(focused))lastMove=now;
        // A short phrase may match the selected passage before the SDK can
        // distinguish it across the whole Quran. Keep a later SDK lock first.
        if(count/16-lastLock>400 && allowPassageMatch && position &&
           position.end>Math.max(resumeAfter,lastLock-250) && count/16-position.end<1500){
          accept(position,position.end);
        }
        const newlyFlagged=score.vowels(autoState.vowelFlags);
        const newlyMatched=allowPassageMatch && score.complete(completed);
        if(newlyFlagged||newlyMatched)updateScore(true);
        if(madd && madd!==lastMadd && [heard,position].some(word=>word?.ref===madd.site.ref && Math.abs(word.word-madd.site.word)<=1) &&
           count/16-madd.end<2500){
          lastMadd=madd;
          feedbackUntil=now+2200;
          const [min,max]=madd.site.range;
          const target=min===max?String(min):min+"–"+max;
          const message=madd.result==="good"?"That stretch was on target!":
            madd.result==="short"?"Hold that long vowel a little longer.":"Try a shorter hold on that long vowel.";
          say(madd.result==="good"?"good":"guide",message,
            "About "+madd.counts.toFixed(1)+" counts · target "+target,madd);
          if(madd.result==="good"&&voiceEnabled.checked)voiceLine=true;
        }else if(feedbackUntil && now>=feedbackUntil){
          feedbackUntil=0;
          if(heard)guide();
        }
        praiseInPause();
      }
      startupStage="audio input";
      captureInput=recitationInput(take,new Float32Array(16000),Infinity,microphoneConditioner(),coachFromEvidence);
      loading("Starting audio capture…");
      startupStage="audio capture";
      mic=await awaitRecorderStep(engine.listen(captureInput,{prepared,vad:false,onLevel:db=>{
        const now=performance.now();lastAudio=now;
        levelDb=Number.isFinite(db)?db:-Infinity;
        // Do not compare a quiet learner against an earlier loud syllable.
        // Keep low-level microphone audio flowing into the acoustic model.
        if(levelDb < -54)quietSince??=now;
        else{quietSince=null;lastSpeech=now;if(utterance || spoken)cancelVoice();}
      },onError:()=>{
        if(session===take){interrupted=true;if(mic)void finish()}
      }}),15000,abort.signal,"Audio capture did not start. "+micHelp,lateMic=>lateMic.stop());
      const stream=await prepared.stream;
      const lost=()=>{interrupted=true;if(mic)void finish()};
      stream.getAudioTracks().forEach(track=>track.addEventListener("ended",lost,{once:true}));
      if(dead){await finish();return}
      stop.disabled=false;
      healthTimer=setInterval(()=>{
        const now=performance.now();
        // A last decoded phoneme may become a complete isolated word once
        // enough trailing silence arrives, even without a new decoder event.
        let assessmentError=false;
        try{coachFromEvidence()}catch(error){assessmentError=true;console.warn("Live recognition update unavailable",error?.name||"Error")}
        for(const key of followedWords){const node=wordNodes.get(key);if(node&&node.dataset.result!=="matched"&&node.dataset.result!=="flagged")updateMemoryWord(key,node);}
        const inputPaused=now-lastAudio>2800;
        const recentSpeech=now-lastSpeech<1400 || now-lastDecodeAt<1400;
        const backlog=captureInput.backlog;
        const focusKey=heard&&heard.ref+":"+heard.word;
        const awaitingWord=focusKey && score.snapshot().words.get(focusKey)==="unverified";
        const message=assessmentError?"Word assessment failed. Stop recording and retry; no guessed grade will be assigned.":inputPaused?"Microphone input paused. Stop and start again if it does not return.":
          backlog>1800?"Speech model catching up. Allow a short pause.":
          recentSpeech && now-lastDecodeAt>2200?"Voice received, but the model has not resolved the sounds yet.":
          awaitingWord && now-lastMove>2200?"Word not yet verified. Repeat naturally; a brief pause may help.":
          recordStatus;
        if(message!==status.textContent)status.textContent=message;
        signal.hidden=false;
        signal.textContent=inputPaused?"Microphone: no recent audio":
          "Microphone: "+(Number.isFinite(levelDb)?Math.round(levelDb)+" dBFS":"receiving")+" · "+(recentSpeech?"voice detected":"waiting for voice")+" · "+previousDecoded+" decoded sounds";
        if(inputPaused || (!recentSpeech && quietSince!==null && now-quietSince>6500 && now>=feedbackUntil)){
          say("quiet",inputPaused?"Microphone audio has paused.":"Recite when you’re ready.");
        }else if(coach.dataset.state==="quiet" && recentSpeech){
          if(heard)guide();else say("listening","I’m listening.");
        }
        if(now-lastAudio<500)praiseInPause();
      },220);
      setPreparation(false);reader.classList.remove("nurani-starting");reader.classList.add("nurani-live");navigation.hidden=true;controls.hidden=false;start.hidden=true;stop.hidden=false;progress.hidden=false;
      paintScore(score.snapshot());
      teacherMotion?.react("guide");
      if(!heard)say("listening","Begin reciting when you’re ready. I’m listening for the first clear word.");
      status.textContent=recordStatus;
    }catch(error){console.error("Al-Muallim recording startup",startupStage,error);blind.disabled=false;previewVoice.disabled=false;spotlight(null);
      say("ready",readyCue);
      clearInterval(healthTimer);const failedMic=mic;mic=null;try{await failedMic?.stop()}catch(_){};try{await wake?.release()}catch(_){};wake=null;try{session?.dispose()}catch(_){};session=null;try{prepared?.release()}catch(_){};prepared=null;reader.classList.remove("nurani-live");
      if(!dead){
        if(["NotAllowedError","SecurityError"].includes(error?.name))status.textContent="Microphone access was blocked. "+micHelp;
        else if(error?.name==="NotFoundError")status.textContent="No microphone is available. Connect one and try again.";
        else if(error?.message===modelHelp||error?.message?.endsWith(micHelp))status.textContent=error.message;
        else status.textContent="Recording failed at "+startupStage+": "+String(error?.name||"Error")+" — "+String(error?.message||error).slice(0,240)+". Tap Recite to retry.";
      }}
    finally{busy.hidden=true;opening=false;reader.classList.remove("nurani-starting");start.disabled=dead||!!mic||closing;if(!dead&&!mic){navigation.hidden=false;controls.hidden=true;start.hidden=true;prepStatus.textContent=status.textContent;}if(dead && !closing)await engine?.dispose();}
  };
  const hidden=()=>{if(document.hidden && mic){interrupted=true;void finish()}};
  document.addEventListener("visibilitychange",hidden);
  const dispose=()=>{
    document.removeEventListener("visibilitychange",hidden);
    if(exportUrl)URL.revokeObjectURL(exportUrl);
    dead=true;void leaveView();abort.abort();clearInterval(healthTimer);cancelAnimationFrame(followFrame);clearRecording();
    teacherMotion?.dispose();void praiseContext?.close().catch(()=>{});prepared?.release();
    if(mic)void finish();
    else if(!opening && !closing){session?.dispose();void engine?.dispose()}
  };
  dispose.setTransliteration=setTransliteration;
  return dispose;
}
