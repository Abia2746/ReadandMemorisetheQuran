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
  let blinkAt=-Infinity,reactionAt=-Infinity,kind="",speaking=null,voiceStart=0,boundary=null;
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
    const blink=blinkTime<95?teacherExpression(blinkTime,380):
      1-teacherExpression(blinkTime-95,575);
    const closed=blinkTime>=0 && blinkTime<285?blink:0;
    const reactionTime=Math.max(0,now-reactionAt);
    const reactionDuration=kind==="good"?1600:1200;
    const reaction=teacherExpression(reactionTime,reactionDuration);
    let aperture=0,rounded=0;
    if(speaking){
      const estimated=(now-voiceStart)/82;
      const progress=boundary?boundary.index+Math.max(0,now-boundary.time)/82:estimated;
      const character=speaking[Math.min(speaking.length-1,Math.floor(progress))]||"";
      const emphasis=Math.sin(Math.PI*(progress%1));
      rounded=/[ouw]/i.test(character)?.8:0;
      aperture=/[aeiouy]/i.test(character)?(.43+.43*emphasis):
        /[bmp\s!.,]/i.test(character)?0:(.13+.20*emphasis);
      scene.aperture+=(aperture-scene.aperture)*.45;
    }else scene.aperture=scene.aperture>.005?scene.aperture*.66:0;
    gl.uniform4f(scene.expression,closed,kind==="good"?reaction:0,
      kind==="good"?reaction*Math.sin(Math.PI*Math.min(1,reactionTime/920)):0,
      kind==="guide"?reaction:0);
    gl.uniform2f(scene.speech,scene.aperture,rounded);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    if(blinkTime<285 || reactionTime<reactionDuration || speaking || scene.aperture)schedule();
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
    speak(text){speaking=String(text);voiceStart=performance.now();boundary=null;schedule()},
    word(index){if(Number.isInteger(index))boundary={index,time:performance.now()}},
    stop(){speaking=null;schedule()},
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
  const passage=add("div",data.passageName||"Live recitation",toolbar);passage.className="recite-passage";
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
  const detail=add("p","",coachBody);detail.className="recite-coach-detail";detail.hidden=true;
  const rhythm=add("div","",coachBody);rhythm.className="recite-rhythm";rhythm.hidden=true;
  rhythm.setAttribute("aria-hidden","true");
  for(let beat=1;beat<=6;beat++){
    const mark=add("span",String(beat),rhythm);mark.dataset.beat=beat;
  }
  const reading=add("div","",reader);reading.className="recite-reading";
  const rail=add("nav","",reading);rail.className="recite-rail";rail.setAttribute("aria-label","Jump to an ayah");rail.hidden=true;
  const filters=add("div","",reading);filters.className="recite-filters";filters.setAttribute("aria-label","Highlight Tajwid rules");
  const progress=add("progress","",reading);progress.className="recite-position";progress.hidden=true;
  progress.setAttribute("aria-label","Current word in the passage");
  const canvas=add("div","",reading);canvas.className="recite-canvas";canvas.dir="rtl";canvas.lang="ar";canvas.tabIndex=0;
  canvas.setAttribute("aria-label","Qur’an passage");
  const footer=add("div","",reading);footer.className="recite-footer";
  const controls=add("div","",footer);controls.className="recite-controls";
  const start=add("button","Start reciting",controls),stop=add("button","Stop recording",controls);
  const reviewRecording=add("button","Review recording",controls);reviewRecording.className="recite-open-review";reviewRecording.hidden=true;
  reviewRecording.onclick=()=>showReview(reviewPane.hidden);
  const blindLabel=add("label","Recite from memory ",controls);
  const blind=add("input","",blindLabel);blind.type="checkbox";blind.checked=!!data.blind;
  const englishToggle=add("button","English hints",controls);
  englishToggle.setAttribute("aria-pressed","false");
  englishToggle.className="recite-hint-toggle";
  let showEnglish=false;
  englishToggle.onclick=()=>{
    showEnglish=!showEnglish;
    englishToggle.setAttribute("aria-pressed",String(showEnglish));
    updateMemory();
    followWord();
  };
  const speech=window.speechSynthesis;
  const speechLabel=add("label","Spoken praise (headphones) ",controls);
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
  speechLabel.hidden=!speech || typeof SpeechSynthesisUtterance!=="function";
  const voiceEnabled=add("input","",speechLabel);voiceEnabled.type="checkbox";
  let voiceLine=null,spoken=null,quietSince=null;
  function cancelVoice(){
    voiceLine=null;
    if(spoken){speech.cancel();spoken=null}
    teacherMotion?.stop();speakingStatus.hidden=true;
  }
  voiceEnabled.onchange=()=>{if(!voiceEnabled.checked)cancelVoice()};
  function praiseInPause(){
    if(!voiceLine || !mic || closing || !voiceEnabled.checked || quietSince===null ||
       performance.now()-quietSince<450)return;
    const voice=speech.getVoices().find(v=>v.localService && /^en(?:-|$)/i.test(v.lang));
    if(voice && performance.now()<voiceLine.until){
      const utterance=new SpeechSynthesisUtterance(voiceLine.text);
      utterance.voice=voice;
      utterance.onstart=()=>{
        if(spoken!==utterance)return;
        teacherMotion?.speak(utterance.text);speakingStatus.hidden=false;
      };
      utterance.onboundary=event=>{if(spoken===utterance)teacherMotion?.word(event.charIndex)};
      utterance.onend=utterance.onerror=()=>{
        if(spoken!==utterance)return;
        spoken=null;teacherMotion?.stop();speakingStatus.hidden=true;
      };
      spoken=utterance;speech.speak(utterance);
    }
    voiceLine=null;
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
  }
  const readyCue="Start when you’re ready. I’ll follow your place and show Tajweed cues as you recite.";
  say("ready",readyCue);
  stop.hidden=true;start.disabled=true;
  stop.disabled=true;
  const status=add("p","Audio stays in this browser. Maximum session length is 90 seconds.",footer);
  status.className="recite-status";
  status.setAttribute("role","status");
  const focusNote=add("p","Browser controls stay visible in Focus view.",footer);focusNote.className="recite-focus-note";
  if(navigator.maxTouchPoints>1 && /iPad|Macintosh/.test(navigator.userAgent)){
    focusNote.textContent="For a toolbar-free view on iPad, use Safari’s Share menu → Add to Home Screen. Turn on Open as Web App if shown.";
  }
  const busy=add("progress","",footer);busy.hidden=true;busy.setAttribute("aria-label","Preparing recorder");
  const micHelp="Open this app directly in Safari, allow Microphone in Website Settings, then tap to retry.";
  const modelHelp="The speech model did not load. Check your connection and tap to retry.";
  function loading(message){status.textContent=message;busy.hidden=false}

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
  let sdk,engine,session,mic,prepared,interval,url,dead=false,opening=false,closing=false;
  const abort=new AbortController();
  try{history=practiceHistory(localStorage,data.profile,data.countsCsv.split(",").map(Number))}catch{}
  let wordNodes=new Map(),lit=null,filter="all",currentAyah=null,followFrame=0;
  const ayahButtons=new Map();
  const hintsByWord=new Map(),revealedWords=new Set(),previewByAyah=new Map();
  for(const word of data.preview||[]){
    const ayah=String(word.ayah);
    if(!previewByAyah.has(ayah))previewByAyah.set(ayah,[]);
    previewByAyah.get(ayah).push(word);
  }
  function updateMemoryWord(key,node){
    const covered=blind.checked && !revealedWords.has(key);
    if(node.onclick){
      node.tabIndex=covered?-1:0;
      if(covered)node.removeAttribute("role");else node.setAttribute("role","button");
    }
    node.querySelector(".recite-script").hidden=covered;
    node.querySelector(".recite-labels").hidden=covered;
    const clue=node.querySelector(".recite-clue");
    clue.hidden=!(covered && showEnglish && clue.textContent);
    node.querySelector(".recite-blank").hidden=!covered || !clue.hidden;
  }
  function updateMemory(){
    englishToggle.hidden=!blind.checked;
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
    canvas.replaceChildren();wordNodes.clear();lit=null;rail.replaceChildren();ayahButtons.clear();currentAyah=null;
    const verses=reference?.ayahs.filter(a=>a.s===selection.surah&&a.a>=selection.first&&a.a<=selection.end);
    const rows=verses||[...previewByAyah].map(([ayah,items])=>({s:data.surah,a:Number(ayah),w:items.map(item=>item.ar)}));
    rail.hidden=rows.length<2;
    hintsByWord.clear();
    let ordinal=0;
    const counts=Object.fromEntries(Object.keys(ruleNames).map(k=>[k,0]));
    for(const row of rows){
      const line=add("div","",canvas);line.className="recite-line";
      line.dataset.ayah=row.a;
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
      const english=row.s===data.surah?orderedEnglishHints(row.w,previewByAyah.get(String(row.a))):[];
      row.w.forEach((word,i)=>{
        const node=add("span","",line);node.className="recite-word";node.dataset.ordinal=++ordinal;
        const key=row.s+":"+row.a+":"+(i+1);wordNodes.set(key,node);
        const tags=row.p?referenceTags(word,row.p.slice(row.o[i],row.o[i+1]),row.w[i+1],row.w[i-1],row.iso[i]):[];
        const hints=wordRuleHints(word,tags,wordSites.get(i+1)||[]);
        hintsByWord.set(key,hints);
        const script=add("span","",node);script.className="recite-script";script.lang="ar";
        const clue=add("bdi",english[i]||"",node);clue.className="recite-clue";clue.dir="ltr";clue.lang="en";
        const blank=add("span","",node);blank.className="recite-blank";blank.setAttribute("aria-hidden","true");
        for(const part of word.matchAll(/.\p{M}*/gu)){
          const hint=hints.find(h=>h.index===part.index);
          if(hint)add("span",part[0],script).dataset.rule=hint.kind;
          else script.append(document.createTextNode(part[0]));
        }
        const labels=add("span","",node);labels.className="recite-labels";labels.dir="ltr";labels.lang="en";
        for(const h of hints){counts[h.kind]++;counts.all++}
        for(const h of new Map(hints.map(item=>[item.label,item])).values())add("small",h.label,labels).dataset.rule=h.kind;
      });
      if(verses){const marker=add("span",String(row.a),line);marker.className="recite-ayah";marker.setAttribute("aria-label","Ayah "+row.a)}
    }
    filters.replaceChildren();filters.hidden=!verses;
    for(const [kind,title] of Object.entries(ruleNames)){
      const button=add("button",title+" · "+counts[kind],filters);button.dataset.kind=kind;
      button.onclick=()=>{filter=kind;applyFilter()};
    }
    applyFilter();updateMemory();progress.max=Math.max(1,ordinal);progress.value=0;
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
    if(lit===next)return false;
    lit?.classList.remove("current");lit?.removeAttribute("aria-current");lit=next;
    const ayah=next?position.ref.split(":")[1]:null;
    if(ayah!==currentAyah){
      ayahButtons.get(currentAyah)?.removeAttribute("aria-current");
      ayahButtons.get(ayah)?.setAttribute("aria-current","location");
      currentAyah=ayah;
    }
    if(lit){
      if(blind.checked){revealedWords.add(key);updateMemoryWord(key,lit)}
      lit.classList.add("current");lit.setAttribute("aria-current","location");
      progress.value=Number(lit.dataset.ordinal);
      followWord();
    }
    return true;
  }
  drawPassage();
  const loadReference=()=>awaitRecorderStep(verifiedReference(abort.signal),60000,abort.signal,modelHelp).then(value=>{
    if(!dead){reference=value;drawPassage();refresh()}return value;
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
  function prepare(){
    start.disabled=true;
    loading("Preparing the recorder…");
    const moduleTask=import("https://esm.sh/@tilawa/core@1.0.0-rc.0/web?bundle&deps=onnxruntime-web@1.30.0");
    return awaitRecorderStep(moduleTask,45000,abort.signal,modelHelp).then(module=>{
      if(dead)return;sdk=module;status.textContent="Ready to recite. Audio stays on this device.";
    }).catch(()=>{if(!dead)status.textContent="The recorder could not load. Check your connection and tap to retry."})
      .finally(()=>{if(!dead){busy.hidden=true;start.disabled=false}});

  }
  void prepare();
  refresh();
  let wake,raw,rawCount,interrupted=false;
  let samples,count=0;
  function clearRecording(){
    if(!reviewPane.hidden)showReview(false);
    cancelVoice();quietSince=null;canvas.scrollTop=0;
    clearAudit?.();clearAudit=null;report.replaceChildren();metrics.replaceChildren();spotlight(null);
    revealedWords.clear();updateMemory();progress.value=0;for(const n of wordNodes.values()){n.classList.remove("review");n.onclick=null;n.removeAttribute("role");n.removeAttribute("tabindex");n.onkeydown=null}
    if(url){player.pause();player.removeAttribute("src");player.load();URL.revokeObjectURL(url);url=null}
    save.hidden=player.hidden=reviewRecording.hidden=true;
  }
  async function finish(){
    if(!mic||closing)return;
    closing=true;stop.disabled=true;clearTimeout(interval);
    cancelVoice();spotlight(null);say("ready","Recording complete. Listen back or start another recitation.");
    const current=mic;mic=null;
    try{
      await current.stop();
      if(dead)return;
      if(!count){say("ready",readyCue);status.textContent="No audio was captured. Try again when you are ready.";return}
      const evidence=session.evidence();
      autoState=tracker.ingest(evidence,samples.subarray(0,count));
      url=URL.createObjectURL(pcmWave(raw.subarray(0,Math.min(rawCount,count))));
      player.src=save.href=url;player.hidden=save.hidden=reviewRecording.hidden=false;
      status.textContent=interrupted?"Recording interrupted. The captured portion is ready for playback.":"Recording ready for playback.";

      const result=passageAudit(reference,selection,evidence,samples.subarray(0,count));
      const sessionId=crypto.randomUUID();
      if(!interrupted && result.matched){
        const verses=new Map();
        for(const w of result.words){
          const v=verses.get(w.ayah)||{s:selection.surah,a:w.ayah,supported:0,unresolved:0,timing:0,flags:[]};
          if(w.interval)v.supported++;else v.unresolved++;
          verses.set(w.ayah,v);
        }
        for(const n of autoState.notes.values()){
          const v=verses.get(Number(n.ref.split(":")[1]));if(v)v.timing++;
        }
        try{history.merge(JSON.stringify({version:1,sessions:[{id:sessionId,time:Date.now(),verses:[...verses.values()]}]}));refresh()}catch{summary.textContent="Session could not be saved on this device."}
      }
      const saveFlag=(!interrupted&&result.matched&&history)?(w,skill)=>{
        history.flag(sessionId,selection.surah,w.ayah,w.index+1,skill);refresh();
      }:null;
      const drawWord=renderAudit(report,result,samples.subarray(0,count),selection,add,abort.signal,autoState,false,saveFlag,raw.subarray(0,rawCount),metrics,hintsByWord);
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
          if(blind.checked && !revealedWords.has(key))return;
          showReview(true);drawWord.show(w);
        };
        node.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();node.click()}};
      }
      updateMemory();
    }catch{if(!dead)status.textContent="Recording interrupted. Please try again."}
    finally{await wake?.release().catch(()=>{});wake=null;blind.disabled=false;session?.dispose();session=null;prepared?.release();prepared=null;closing=false;stop.hidden=true;start.hidden=false;progress.hidden=true;start.disabled=dead;refresh();if(dead)await engine?.dispose();}
  }
  blind.onchange=()=>{revealedWords.clear();updateMemory()};
  stop.onclick=()=>void finish();
  start.onclick=async()=>{
    if(opening||closing||dead)return;
    opening=true;start.disabled=true;
    try{
      if(!sdk){await prepare();return}
      // iPad requires AudioContext.resume and getUserMedia in the tap itself.
      loading("1 of 2 · Requesting microphone. Allow access when prompted.");
      const policy=document.permissionsPolicy||document.featurePolicy;
      if(policy?.allowsFeature && !policy.allowsFeature("microphone"))throw Error(micHelp);
      if(!navigator.mediaDevices?.getUserMedia)throw Error(micHelp);
      prepared=sdk.prepareMicrophone();
      await awaitRecorderStep(prepared.stream,15000,abort.signal,"Microphone did not respond within 15 seconds. "+micHelp);
      loading("2 of 2 · Loading the speech model. The first download can take a minute.");
      if(!reference && !(await referenceTask)){
        referenceTask=fetchRules();
        if(!(await referenceTask))throw Error(modelHelp);
      }
      if(dead)return;
      if(!engine){
        engine=await awaitRecorderStep(sdk.createTilawa({reference,tier:"lite",threads:1,providers:["wasm"],recordEvidence:true,signal:abort.signal}),
          90000,abort.signal,modelHelp,lateEngine=>lateEngine.dispose());
      }
      if(dead)return;
      tracker=continuousTracker(reference,selection);autoState=null;
      interrupted=false;blind.disabled=true;drill.disabled=true;
      const capture=prepared;
      void navigator.wakeLock?.request("screen").then(lock=>{
        if(dead||closing||prepared!==capture)void lock.release();else wake=lock;
      }).catch(()=>{});
      clearRecording();samples=new Float32Array(16000*90);count=rawCount=0;raw=new Float32Array(samples.length);

      const take=engine.startMemorization({surah:selection.surah,fromAyah:selection.first,toAyah:selection.end},
        {confirm:{after:"next-word"},minConfidence:.60});
      session=take;
      let heard=null,lastMadd=null,feedbackUntil=0,hasWordLock=false,allowPassageMatch=true;
      let resumeAfter=0,lastCoachAt=-Infinity;
      function guide(){
        const hint=hintsByWord.get(heard.ref+":"+heard.word)?.[0];
        say(hint?"guide":"listening",hint?.tip||"Keep reciting at your natural pace.",
          "Ayah "+heard.ref.split(":")[1]+" · word "+heard.word);
      }
      take.subscribe(event=>{
        if(dead||closing||session!==take||event.type!=="position")return;
        const word=trackedWord(event,selection);
        if(word){
          hasWordLock=true;
          heard=word;
          if(spotlight(word)&&performance.now()>=feedbackUntil)guide();
        }else if(event.state==="lost" || (event.state==="locked" && !event.hold)){
          hasWordLock=false;
          allowPassageMatch=event.state==="lost";
          resumeAfter=count/16;
          heard=null;
          spotlight(null);
          say("listening","Listening for the selected passage.");
        }
      });
      take.onAudio((pcm,ms)=>{
        if(dead||session!==take)return;
        const at=Math.round(ms*16);
        if(at!==count||at>=samples.length)return;
        const part=pcm.subarray(0,samples.length-at);samples.set(part,at);count+=part.length;
      });
      function coachFromEvidence(){
        if(dead||closing||session!==take)return;
        const now=performance.now();
        if(now-lastCoachAt<40)return;
        lastCoachAt=now;
        autoState=tracker.ingest(take.evidence(),samples.subarray(0,count));
        const {madd,position}=autoState;
        // A short phrase may match the selected passage before the SDK can
        // distinguish it across the whole Quran. Keep a later SDK lock first.
        if(!hasWordLock && allowPassageMatch && position && position.end>resumeAfter && count/16-position.end<1500){
          heard=position;
          if(spotlight(position)&&now>=feedbackUntil)guide();
        }
        if(madd && madd!==lastMadd && heard?.ref===madd.site.ref && Math.abs(heard.word-madd.site.word)<=1 &&
           count/16-madd.end<2500){
          lastMadd=madd;
          feedbackUntil=now+2200;
          const [min,max]=madd.site.range;
          const target=min===max?String(min):min+"–"+max;
          const message=madd.result==="good"?"That stretch was on target!":
            madd.result==="short"?"Hold that long vowel a little longer.":"Try a shorter hold on that long vowel.";
          say(madd.result==="good"?"good":"guide",message,
            "About "+madd.counts.toFixed(1)+" counts · target "+target,madd);
          if(madd.result==="good"&&voiceEnabled.checked)voiceLine={text:message,until:now+1800};
        }else if(feedbackUntil && now>=feedbackUntil){
          feedbackUntil=0;
          if(heard)guide();
        }
        praiseInPause();
      }
      const condition=microphoneConditioner();
      const input={
        get state(){return take.state},
        end:()=>take.end(),
        pushAudio:async(pcm,rate)=>{
          if(dead||session!==take)return Promise.resolve([]);
          const n=Math.min(pcm.length,raw.length-rawCount);
          if(n<=0)return Promise.resolve([]);
          const chunk=pcm.subarray(0,n);
          raw.set(chunk,rawCount);rawCount+=n;
          const events=await take.pushAudio(condition(chunk),rate);
          coachFromEvidence();
          return events;
        }
      };
      loading("Starting audio capture…");
      mic=await awaitRecorderStep(engine.listen(input,{prepared,vad:false,onLevel:db=>{
        if(db< -47)quietSince??=performance.now();
        else quietSince=null;
      },onError:()=>{
        if(session===take){interrupted=true;if(mic)void finish()}
      }}),15000,abort.signal,"Audio capture did not start. "+micHelp,lateMic=>lateMic.stop());
      const stream=await prepared.stream;
      const lost=()=>{interrupted=true;if(mic)void finish()};
      stream.getAudioTracks().forEach(track=>track.addEventListener("ended",lost,{once:true}));
      if(dead){await finish();return}
      interval=setTimeout(()=>void finish(),90000);stop.disabled=false;
      start.hidden=true;stop.hidden=false;progress.hidden=false;
      teacherMotion?.react("guide");
      if(!heard)say("listening","Begin reciting when you’re ready. I’m listening for the first clear word.");
      status.textContent="Recording on this device · up to 90 seconds";
    }catch(error){blind.disabled=false;spotlight(null);
      say("ready",readyCue);
      await wake?.release().catch(()=>{});wake=null;session?.dispose();session=null;prepared?.release();prepared=null;
      if(!dead){
        if(["NotAllowedError","SecurityError"].includes(error?.name))status.textContent="Microphone access was blocked. "+micHelp;
        else if(error?.name==="NotFoundError")status.textContent="No microphone is available. Connect one and try again.";
        else if(error?.message===modelHelp||error?.message?.endsWith(micHelp))status.textContent=error.message;
        else status.textContent="Recording could not start. Check microphone access and your connection, then retry.";
      }}
    finally{busy.hidden=true;opening=false;start.disabled=dead||!!mic||closing;if(dead && !closing)await engine?.dispose();}
  };
  const hidden=()=>{if(document.hidden && mic){interrupted=true;void finish()}};
  document.addEventListener("visibilitychange",hidden);
  return ()=>{
    document.removeEventListener("visibilitychange",hidden);
    if(exportUrl)URL.revokeObjectURL(exportUrl);
    dead=true;void leaveView();abort.abort();clearTimeout(interval);cancelAnimationFrame(followFrame);clearRecording();teacherMotion?.dispose();prepared?.release();
    if(mic)void finish();
    else if(!opening && !closing){session?.dispose();void engine?.dispose()}
  };
}
