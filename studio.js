export default function(component) {
  "use strict";
  const D=typeof component.data?.payload==="string"?JSON.parse(component.data.payload):component.data||{};
  const words=Array.isArray(D.words)?D.words:[];
  const meta=D.meta || {};
  const language=String(D.language||"en");
  const labels=D.uiStrings||{};
  const T=(key,fallback)=>String(labels[key]||fallback);
  const verseTranslations=D.verseTranslations||{};
  const root=component.parentElement.querySelector(".am-mount");
  if(!root)return;
  root.replaceChildren();
  if(typeof localizeStudioShell==="function")queueMicrotask(()=>localizeStudioShell(root,String(D.language||"en"),D.uiCatalogue||{}));
  const CE=(tag,cls,text)=>{
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(text!==undefined&&text!==null)n.textContent=String(text);
    return n;
  };
  const append=(parent,...items)=>{items.forEach(x=>{if(x)parent.appendChild(x)});return parent};
  const btn=(label,cls="am-button")=>{const b=CE("button",cls,label);b.type="button";return b};
  const header=CE("div","am-top");
  const brand=CE("div","am-logo");
  const seal=CE("div","am-seal","۞");
  const brandText=CE("div","am-brand");
  append(brandText,CE("strong","", "Al-Mu'allim"),CE("small","", "Your Qur'an companion"));
  append(brand,seal,brandText);
  const headRight=CE("div","am-head-right");
  append(headRight,
    CE("span","am-chip","✧ "+String(D.room?.xp??meta.xp??0)+" XP"),
    CE("span","am-chip","◈ "+String(D.room?.coins??0)+" coins"),
    CE("span","am-chip","✺ "+String(meta.streak||0)+" day streak"));
  append(header,brand,headRight);
  const app=CE("section","am-app");
  app.appendChild(header);
  root.appendChild(app);
  const tabs=CE("div","am-tabs");
  tabs.setAttribute("role","tablist");
  const pages=[
    ["read","☷",T("read","Read")],
    ["cover","◉",T("cover","Memorise")],
    ["listen","♫",T("listen","Listen")],
    ["quiz","◇","Word quiz"],
    ["review","↻","Verse review"],
    ["journey","✦",T("journey","My journey")]
  ];
  const tabBtns={};
  pages.forEach(([id,icon,title])=>{
    const b=btn(icon+" "+title,"am-tab");
    b.setAttribute("role","tab");
    b.setAttribute("aria-selected","false");
    b.onclick=()=>selectTab(id);
    tabBtns[id]=b;
    tabs.appendChild(b);
  });
  app.appendChild(tabs);
  const hero=CE("div","am-hero");
  hero.appendChild(CE("div","am-eyebrow","A moment with the Qur'an"));
  const titleAr=CE("div","am-ar-title",String(D.surahArabic||"القرآن الكريم"));
  const titleEn=CE("h1","",String(D.surahEnglish||"Surah "+meta.s));
  hero.appendChild(titleAr);
  hero.appendChild(titleEn);
  const subtitle=CE("p","", "Ayahs "+meta.a+"–"+meta.end+" · "+words.length+" words · "+String(D.reciter||"Recitation practice"));
  hero.appendChild(subtitle);
  hero.appendChild(CE("div","am-ornament","✦ ── ✦"));
  app.appendChild(hero);
  if(D.roomMessage){const notice=CE("div","am-room-result",D.roomMessage);notice.setAttribute("role","status");app.appendChild(notice);}
  const stage=CE("div","am-stage");
  app.appendChild(stage);
  const layout=CE("div","am-layout");
  const main=CE("div","am-main");
  const side=CE("div","am-side");
  append(layout,main,side);stage.appendChild(layout);
  const quizPanel=CE("section","am-panel am-meaning-quiz");
  quizPanel.hidden=true;
  const quizBody=CE("div");
  append(quizPanel,CE("h2","","Word meanings"),quizBody);
  stage.appendChild(quizPanel);
  let quizReady=false;
  const verseRecallPanel=CE("section","am-panel");
  verseRecallPanel.hidden=true;
  stage.appendChild(verseRecallPanel);
  const schedule=D.hifdhPlan?.verseReview;
  function sendReview(action,values={}){
    component.setTriggerValue("plan_action",{id:Date.now()+"-"+Math.random(),action,...values});
  }
  function showReview(){
    verseRecallPanel.replaceChildren();
    append(verseRecallPanel,CE("h2","","Verse review"));
    if(D.planMessage)verseRecallPanel.appendChild(CE("p","am-note",D.planMessage));
    if(!schedule){
      verseRecallPanel.appendChild(CE("p","","Your review schedule could not be loaded."));
      return;
    }
    if(schedule.guest)verseRecallPanel.appendChild(CE("p","am-note","Guest reviews belong to this session. Sign in before adding ayahs to keep a review schedule for later visits."));
    const next=schedule.next[0];
    if(next){
      const open=btn("Review "+next.surah+":"+next.ayah+" · "+schedule.dueCount+" due");
      open.onclick=()=>sendReview("open_review");
      if(next.surah!==meta.s || next.ayah!==meta.a || meta.a!==meta.end)verseRecallPanel.appendChild(open);
    }else if(schedule.nextDue){
      verseRecallPanel.appendChild(CE("p","","Next review on "+schedule.nextDue+"."));
    }
    for(let ayah=meta.a;ayah<=meta.end;ayah++){
      const row=schedule.passage.find(item=>item.ayah===ayah);
      const card=CE("section","am-panel");
      append(card,CE("h3","","Ayah "+meta.s+":"+ayah));
      verseRecallPanel.appendChild(card);
      if(row && row.due>schedule.today){
        card.appendChild(CE("p","","Scheduled for "+row.due+"."));
        continue;
      }
      card.appendChild(CE("p","","Recite the ayah from memory. Then explain its meaning in your own words."));
      const reveal=btn("Compare with the ayah");
      card.appendChild(reveal);
      reveal.onclick=()=>{
        reveal.hidden=true;
        const arabic=CE("p","am-ar-title");words.forEach((w,i)=>{if(Number(w.ayah)===ayah){const token=CE("span","am-review-audio-word",w.ar);token.dataset.audioWord=String(i);arabic.append(token,document.createTextNode(" "));}});
        arabic.dir="rtl";arabic.lang="ar";
        const meaning=verseTranslations[ayah];
        append(card,arabic,CE("p","",meaning || "A verse translation is unavailable for this passage."));
        const actions=CE("div","am-control-row");
        card.appendChild(actions);
        const choices=row?[["prompt","Needed a recitation prompt"],["meaning","Revisit the meaning"],["recalled","Recalled words and meaning"]]:
          [["learnt","I learnt this ayah · review tomorrow"]];
        for(const [rating,label] of choices){
          const button=btn(label);
          button.onclick=()=>sendReview("recall",{ayah,rating});
          actions.appendChild(button);
        }
        const listenAyah=btn("♫ Listen to this ayah");
        listenAyah.onclick=()=>playSpecificAyah(ayah-Number(meta.a));actions.appendChild(listenAyah);
        const study=btn("Study this passage again");
        study.onclick=()=>selectTab("read");
        actions.appendChild(study);
      };
    }
  }
  const readerPanel=CE("section","am-panel");
  main.appendChild(readerPanel);
  const sectionTop=CE("div","am-section-top");
  const sectionHeading=CE("h2","", "The Noble Qur'an");
  const range=CE("span","am-verse-range","Surah "+meta.s+" · "+meta.a+"–"+meta.end);
  append(sectionTop,sectionHeading,range);
  readerPanel.appendChild(sectionTop);
  const basmalah=CE("div","am-basmala","بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ");
  if(meta.a!==1 || meta.s===9)basmalah.hidden=true;
  readerPanel.appendChild(basmalah);
  const textArea=CE("div","am-mushaf");
  textArea.setAttribute("aria-label","Uthmani Qur'an text");
  readerPanel.appendChild(textArea);
  // Published verse meanings follow the selected locale; never replace Arabic.
  const translatedEntries=Object.entries(verseTranslations)
    .filter(([ayah,text])=>Number(ayah)>=Number(meta.a)&&Number(ayah)<=Number(meta.end)&&String(text).trim());
  if(translatedEntries.length){
    const translations=CE("section","am-panel am-translations");
    translations.style.marginTop="14px";
    translations.setAttribute("lang",language);
    const heading=CE("h3","am-smallhead",T("translation","Translation")+" · "+language.toUpperCase());
    translations.appendChild(heading);
    translatedEntries.sort((a,b)=>Number(a[0])-Number(b[0])).forEach(([ayah,meaning])=>{
      const row=CE("div","am-translation-ayah");
      row.style.padding="10px 0";
      row.style.borderBottom="1px solid rgba(155,135,99,.2)";
      append(row,CE("strong","",String(meta.s)+":"+ayah),CE("p","",meaning));
      translations.appendChild(row);
    });
    readerPanel.appendChild(translations);
  }
  const controls=CE("div","am-control-row");
  const toggleHint=btn("✧ "+T("hints","Show hints"));
  const toggleColour=btn("◈ Tajweed signs");
  const resetBtn=btn("↺ "+T("reset","Start over"));
  const recordHint=btn("🎙 Start live word tracking","am-button am-primary");
  append(controls,toggleHint,toggleColour,resetBtn,recordHint);
  const recallButton=btn("Test this passage from memory");
  recallButton.onclick=()=>selectTab("review");
  controls.appendChild(recallButton);
  readerPanel.appendChild(controls);
  const status=CE("div","am-status");
  status.dataset.state="idle";
  const stateLine=CE("div","am-status-line");
  const dot=CE("span","am-pulse");
  const statusText=CE("span","", "Ready to practise. Tap the microphone to start.");
  append(stateLine,dot,statusText);
  const progress=CE("div","am-track");const progressFill=CE("div","");
  progress.appendChild(progressFill);
  const transcript=CE("div","am-note","");
  transcript.style.marginTop="10px";
  append(status,stateLine,progress,transcript);
  readerPanel.appendChild(status);
  const detail=CE("div","am-detail");detail.hidden=true;readerPanel.appendChild(detail);
  const audioPanel=CE("div","am-audio");
  const sharedAudio=CE("section","am-shared-audio");stage.prepend(sharedAudio);

  const playNow=btn("▶ Play reciter","am-button am-primary");
  audioPanel.appendChild(CE("small","", "LISTEN TO THE RECITER · "+String(D.reciter||"")));
  const audio=CE("audio");
  audio.controls=true;audio.preload="none";
  audio.setAttribute("controlslist","noplaybackrate");
  audio.preservesPitch=true;
  if("webkitPreservesPitch" in audio)audio.webkitPreservesPitch=true;
  const playlist=Array.isArray(D.audio)?D.audio:[];
  const inlineAudio=Array.isArray(D.inlineAudio)?D.inlineAudio:[];
  let playingIndex=0;
  if(playlist.length)audio.src=playlist[0];
  audioPanel.appendChild(audio);
  const playCaption=CE("div","am-note","Follow the teacher's recitation at your own pace.");
  playCaption.style.marginTop="8px";
  audioPanel.appendChild(playCaption);
  const repeatControls=CE("div","am-control-row");
  const repeatBtn=btn("⟲ Follow repeated phrases","am-button am-on");
  repeatBtn.setAttribute("aria-pressed","true");
  const analyseRepeatBtn=btn("✧ Analyse repeats");
  const repeatHelp=CE("div","am-note","Repeat-aware following uses local Qur'an speech recognition when supported. Source-matched word timings remain the fallback.");
  repeatHelp.style.margin="0 12px 10px";
  repeatControls.appendChild(repeatBtn);
  repeatControls.appendChild(analyseRepeatBtn);
  repeatControls.hidden=!inlineAudio.some(Boolean);
  repeatHelp.hidden=repeatControls.hidden;
  audioPanel.appendChild(repeatControls);
  audioPanel.appendChild(repeatHelp);
  let reciterRepeatMode="off",reciterPass=1,reciterRepeatTotal=3,reciterUnlimited=false,reciterDisposed=false;
  let sectionClip=null,sectionGeneration=0,reciterPlayAttempt=0,decodedTrack=null;
  let linkedPractice=null;
  let pickingWords=false,pickAnchor=null;
  const reciterAbort=new AbortController();
  const speedKey="al-muallim-reciter-speed",pronunciationKey="al-muallim-transliteration";
  let reciterRate=1,showTransliteration=false;
  try{
    const saved=Number(localStorage.getItem(speedKey));
    if(saved>=.8&&saved<=1.15)reciterRate=Math.round(saved*20)/20;
    showTransliteration=localStorage.getItem(pronunciationKey)==="on";
  }catch{}
  const speedDrawer=CE("div","am-speed-drawer");speedDrawer.hidden=true;
  const speedToggle=btn("","am-button am-speed-toggle");
  speedToggle.disabled=!playlist.length;
  speedToggle.setAttribute("aria-expanded","false");
  speedToggle.onclick=()=>{
    speedDrawer.hidden=!speedDrawer.hidden;
    speedToggle.setAttribute("aria-expanded",String(!speedDrawer.hidden));
  };
  const speedLabel=CE("label","am-speed-label");
  const speedValue=CE("span","am-speed-value");
  const speedInput=CE("input","am-speed-input");
  speedInput.type="range";speedInput.min="0.8";speedInput.max="1.15";speedInput.step="0.05";
  speedInput.setAttribute("aria-label","Playback speed");
  append(speedLabel,CE("span","","Playback speed"),speedValue,speedInput);
  const speedPresets=CE("div","am-speed-presets");
  const presetButtons=[[.8,"Slow"],[.9,"Gentle"],[1,"Original"],[1.15,"Brisk"]].map(([rate,label])=>{
    const button=btn(label,"am-button");
    append(button,CE("small","",rate.toFixed(2)+"×"));
    button.onclick=()=>setReciterRate(rate);
    speedPresets.appendChild(button);
    return [rate,button];
  });
  append(speedDrawer,speedLabel,speedPresets);
  function syncReciterRate(){
    audio.defaultPlaybackRate=reciterRate;
    audio.playbackRate=reciterRate;
  }
  function paintReciterRate(){
    const value=reciterRate.toFixed(2)+"×";
    speedToggle.textContent="Speed · "+value;
    speedValue.textContent=value;
    speedInput.value=String(reciterRate);
    speedInput.setAttribute("aria-valuetext",reciterRate.toFixed(2)+" times original speed");
    speedInput.style.setProperty("--speed-fill",((reciterRate-.8)/.35*100)+"%");
    for(const [rate,button] of presetButtons)button.setAttribute("aria-pressed",String(rate===reciterRate));
  }
  function setReciterRate(rate){
    reciterRate=rate;
    syncReciterRate();paintReciterRate();
    try{localStorage.setItem(speedKey,String(rate))}catch{}
  }
  speedInput.oninput=()=>setReciterRate(speedInput.valueAsNumber);
  syncReciterRate();paintReciterRate();

  let referenceTask;
  const passagePronunciations=[];
  function getPassageReference(){
    referenceTask??=verifiedReference(reciterAbort.signal).then(reference=>{
      if(reciterAbort.signal.aborted)return reference;
      for(const verse of reference.ayahs){
        if(verse.s!==Number(meta.s)||verse.a<Number(meta.a)||verse.a>Number(meta.end))continue;
        const row=wordsByAyah.get(verse.a);
        if(row?.length!==verse.w.length)continue;
        row.forEach((word,i)=>{
          if(comparableQuranWord(word.ar)===comparableQuranWord(verse.w[i]))
            passagePronunciations[word.index]=reciterPronunciation(verse,i,word.tr||word.transliteration);
        });
      }
      if(showTransliteration)updateStudioPronunciation();
      return reference;
    }).catch(error=>{referenceTask=null;throw error});
    return referenceTask;
  }
  const pronunciationToggle=btn("Transliteration","am-button am-pronunciation-toggle");
  const pronunciationGuide=CE("p","am-pronunciation-guide","aa as in ‘father’ · ee as in ‘see’ · oo as in ‘moon’. Follow the reciter for sounds like ḥ and ʿ and for how long to hold them.");
  function paintPronunciationToggle(){
    pronunciationToggle.setAttribute("aria-pressed",String(showTransliteration));
    pronunciationToggle.classList.toggle("am-on",showTransliteration);
    pronunciationGuide.hidden=!showTransliteration;
  }
  function setShowTransliteration(enabled){
    showTransliteration=enabled;
    try{localStorage.setItem(pronunciationKey,enabled?"on":"off")}catch{}
    paintPronunciationToggle();
    updateStudioPronunciation();
    disposeRecitation?.setTransliteration(enabled);
    if(enabled&&!referenceTask)void getPassageReference().catch(()=>{});
  }
  pronunciationToggle.onclick=()=>setShowTransliteration(!showTransliteration);
  paintPronunciationToggle();
  const repeatDrawer=CE("div","am-repeat-drawer");repeatDrawer.hidden=true;
  const repeatToggle=btn("↻ Repeat verses","am-button am-repeat-toggle");
  repeatToggle.setAttribute("aria-expanded","false");
  repeatToggle.onclick=()=>{repeatDrawer.hidden=!repeatDrawer.hidden;repeatToggle.setAttribute("aria-expanded",String(!repeatDrawer.hidden));};
  const repeatTitle=CE("div","am-repeat-title","REPEAT WITH INTENTION");
  const repeatModes=CE("div","am-repeat-modes");repeatModes.setAttribute("role","group");repeatModes.setAttribute("aria-label","Repeat mode");
  const repeatChoices={};
  const repeatDescription=CE("p","am-repeat-description","");
  const sectionPicker=CE("div","am-section-picker");sectionPicker.hidden=true;
  const suggestionList=CE("div","am-section-suggestions");
  suggestionList.setAttribute("aria-label","Suggested sections");
  const sectionFields=CE("div","am-section-fields");
  function sectionSelect(label){
    const wrapper=CE("label","",label);
    const select=CE("select");
    append(wrapper,select);append(sectionFields,wrapper);
    select.setAttribute("aria-label",label);
    return select;
  }
  const sectionAyah=sectionSelect("Practice ayah"),sectionFrom=sectionSelect("From word"),sectionTo=sectionSelect("Through word");
  const sectionMessage=CE("p","am-note");sectionMessage.setAttribute("role","status");
  const pickWords=btn("Tap words in the passage");
  pickWords.setAttribute("aria-pressed","false");
  pickWords.onclick=()=>{
    pickingWords=!pickingWords;pickAnchor=null;
    pickWords.setAttribute("aria-pressed",String(pickingWords));
    if(pickingWords)sectionMessage.textContent="Tap the first word, then the last word in the same ayah.";
  };
  append(sectionPicker,sectionFields,suggestionList,pickWords,sectionMessage);
  const linkedPicker=CE("div","am-section-picker am-linked-picker");linkedPicker.hidden=true;
  const linkedAyah=CE("select");linkedAyah.setAttribute("aria-label","Ayah to link");
  const linkedAyahLabel=CE("label","","Ayah to link");linkedAyahLabel.appendChild(linkedAyah);
  const linkedSections=CE("ol","am-linked-sections");linkedSections.setAttribute("aria-label","Sections in order");
  const linkedMessage=CE("p","am-note");linkedMessage.setAttribute("role","status");
  append(linkedPicker,linkedAyahLabel,linkedSections,linkedMessage);
  const repeatSettings=CE("div","am-repeat-settings");
  const repeatNumberLabel=CE("label","am-repeat-count-label");
  const repeatCountText=CE("span","","Total plays");
  const repeatNumber=CE("input","am-repeat-number");repeatNumber.type="number";repeatNumber.min="1";repeatNumber.step="1";repeatNumber.value="3";repeatNumber.inputMode="numeric";repeatNumber.setAttribute("aria-label","Total plays");
  append(repeatNumberLabel,repeatCountText,repeatNumber);
  const dec=btn("−","am-button am-repeat-step"),inc=btn("+","am-button am-repeat-step");dec.setAttribute("aria-label","Decrease total plays");inc.setAttribute("aria-label","Increase total plays");
  const forever=btn("∞ Continuous","am-button am-repeat-infinite");forever.setAttribute("aria-pressed","false");
  const repeatProgress=CE("div","am-repeat-progress");repeatProgress.setAttribute("role","status");repeatProgress.setAttribute("aria-live","polite");
  const resetRepeat=btn("↺ Restart selection","am-button am-repeat-restart");
  const repeatStop=btn("■ Stop repeat","am-button am-repeat-stop");
  const repeatFooter=CE("div","am-repeat-footer");
  append(repeatSettings,dec,repeatNumberLabel,inc,forever);
  append(repeatFooter,resetRepeat,repeatStop);
  append(repeatDrawer,repeatTitle,repeatModes,repeatDescription,sectionPicker,linkedPicker,repeatSettings,repeatProgress,repeatFooter);
  const repeatHeader=CE("div","am-player-actions");append(repeatHeader,playNow,repeatToggle,speedToggle,pronunciationToggle);
  append(sharedAudio,repeatHeader,repeatDrawer,speedDrawer,pronunciationGuide,audioPanel);
  const repeatLimit=()=>reciterUnlimited&&reciterRepeatMode!=="off"?Infinity:reciterRepeatTotal;
  let reciterEndArmed=false;
  function syncNativeRepeat(){
    // Safari can loop a single MP3 without repeatedly tearing down playback.
    audio.loop=reciterUnlimited&&(reciterRepeatMode==="current"||reciterRepeatMode==="each"||
      (reciterRepeatMode==="section"&&Boolean(sectionClip))||(reciterRepeatMode==="range"&&playlist.length===1));
  }
  const activeClip=()=>reciterRepeatMode==="linked"?linkedPractice?.clip:sectionClip;
  const playLabel=()=>reciterRepeatMode==="linked"?(linkedPractice?.done?"↻ Repeat whole ayah × "+reciterRepeatTotal:"▶ Play linked practice"):
    reciterRepeatMode==="section"?"▶ Play section":"▶ Play reciter";
  const modeLabel={current:"Ayah",each:"Each ayah",section:"Section",linked:"Linked",range:"Range"};
  function paintRepeat(){
    for(const [mode,b] of Object.entries(repeatChoices)){b.classList.toggle("am-on",mode===reciterRepeatMode);b.setAttribute("aria-pressed",String(mode===reciterRepeatMode));}
    const enabled=reciterRepeatMode!=="off";
    repeatToggle.classList.toggle("am-on",enabled);
    const linking=reciterRepeatMode==="linked";
    const preparingLink=linking&&!linkedPractice?.stages.length;
    repeatToggle.textContent=enabled?"↻ Repeat · "+modeLabel[reciterRepeatMode]+" × "+(reciterUnlimited?"∞":reciterRepeatTotal):"↻ Repeat verses";
    sectionPicker.hidden=reciterRepeatMode!=="section";
    linkedPicker.hidden=!linking;
    if(sectionPicker.hidden){
      pickingWords=false;pickAnchor=null;pickWords.setAttribute("aria-pressed","false");
    }
    playNow.disabled=preparingLink||(reciterRepeatMode==="section"&&!sectionClip);
    if(audio.paused)playNow.textContent=playLabel();
    if(!repeatNumber.matches?.(":focus"))repeatNumber.value=String(reciterRepeatTotal);
    repeatNumber.disabled=reciterUnlimited||!enabled;
    const countLabel=linking?"Plays per section":"Total plays";
    repeatCountText.textContent=countLabel;
    repeatNumber.setAttribute("aria-label",countLabel);
    dec.disabled=reciterUnlimited||!enabled||reciterRepeatTotal<=1;inc.disabled=reciterUnlimited||!enabled;
    forever.hidden=linking;forever.disabled=linking||!enabled;forever.classList.toggle("am-on",reciterUnlimited);forever.setAttribute("aria-pressed",String(reciterUnlimited));
    repeatStop.disabled=!enabled;resetRepeat.disabled=!playlist.length||preparingLink;
    const current=Number(meta.a)+playingIndex;
    const rangeText=Number(meta.a)===Number(meta.end)?"Ayah "+meta.a:"Ayahs "+meta.a+"–"+meta.end;
    repeatDescription.textContent=linking?"Repeat overlapping sections, practise the joins, then finish with the whole ayah.":reciterRepeatMode==="section"?"Choose a suggested section or set your own first and last word.":reciterRepeatMode==="current"?"Repeat the current ayah, then stop.":reciterRepeatMode==="each"?(reciterUnlimited?"Repeat the current ayah continuously; choose Range for continuous whole-passage playback.":"Repeat every ayah before moving to the next.") :reciterRepeatMode==="range"?"Repeat the whole selected passage: "+rangeText+".":"Play the selected passage once.";
    const status=linking?linkedProgress():enabled?(reciterRepeatMode==="range"?"Range":reciterRepeatMode==="section"?"Section":"Ayah "+current)+(reciterUnlimited?" · ∞ Continuous repeat":" · play "+reciterPass+" of "+reciterRepeatTotal):rangeText+" · repeat off";
    if(repeatProgress.textContent!==status)repeatProgress.textContent=status;
  }
  function playReciterSafely(message){
    if(reciterDisposed||!playlist.length||playNow.disabled)return;
    const attempt=++reciterPlayAttempt;
    if(audio.error)audio.load();
    audio.play().then(()=>{
      if(!reciterDisposed && reciterPlayAttempt===attempt && !audio.paused && !audio.ended){
        reciterEndArmed=true;startPlaybackFollow();
      }
    }).catch(error=>{
      if(!reciterDisposed && reciterPlayAttempt===attempt && error?.name!=="AbortError")
        playCaption.textContent=message||"Playback unavailable. Tap Play to continue.";
    });
  }
  function clearReciterHighlight(){
    stopPlaybackFollow();currentAudioIdx=-1;lastPlaybackUiKey="";
    stage.querySelectorAll(".recite-audio-current").forEach(el=>el.classList.remove("recite-audio-current"));
    wordNodes.forEach(el=>el.classList.remove("am-active","am-ayah-playing"));
  }
  function seekReciter(index,play){
    if(!playlist.length||reciterDisposed)return;
    reciterEndArmed=false;
    clearReciterHighlight();
    const next=Math.max(0,Math.min(playlist.length-1,index));
    const desired=activeClip()?.url??playlist[next];
    const same=audio.getAttribute("src")===desired;
    playingIndex=next;
    if(same){try{audio.currentTime=0}catch(_){}}
    else audio.src=desired;
    syncReciterRate();
    analyseRepeatBtn.textContent=smartAudioTracks.has(playingIndex)?"✓ Audio analysis ready":"✧ Analyse repeats";
    paintRepeat();
    if(play)playReciterSafely();else audio.pause();
  }
  function configureRepeat(mode,resetRange=true){
    const wasPlaying=!audio.paused&&!audio.ended;
    const changed=mode!==reciterRepeatMode;
    const previousWasSection=reciterRepeatMode==="section";
    const previousWasLinked=reciterRepeatMode==="linked";
    if(!changed&&mode==="linked")return;
    reciterRepeatMode=mode;reciterPass=1;
    if(mode==="linked")reciterUnlimited=false;
    if(changed&&previousWasSection)releaseSection();
    if(changed&&previousWasLinked)releaseLinkedPractice();
    syncNativeRepeat();
    if(mode==="linked"){
      void prepareLinkedAyah(selectCurrentAyah());
    }else if(changed&&mode==="section"){
      populateSectionWords(selectCurrentAyah());
    }else if(changed&&(previousWasSection||previousWasLinked)){
      seekReciter(mode==="range"&&resetRange?0:playingIndex,wasPlaying&&mode!=="off");
    }else if(mode==="range"&&resetRange&&playlist.length)seekReciter(0,wasPlaying);
    paintRepeat();
  }
  function changeRepeatTotal(value){
    const n=Number(value);
    if(Number.isSafeInteger(n)&&n>=1&&n!==reciterRepeatTotal){
      reciterRepeatTotal=n;
      if(reciterRepeatMode==="linked"&&linkedPractice?.stages.length){
        audio.pause();resetLinkedPractice(false);
        return;
      }
    }
    if(reciterRepeatMode!=="linked")reciterPass=1;
    paintRepeat();
  }
  for(const [mode,label] of [["off","Off"],["current","This ayah"],["each","Each ayah"],["range","Selected range"],["section","Word section"],["linked","Link sections"]]){
    const b=btn(label,"am-button am-repeat-choice");b.disabled=!playlist.length;b.onclick=()=>configureRepeat(mode);repeatChoices[mode]=b;repeatModes.appendChild(b);
  }
  repeatNumber.onchange=()=>changeRepeatTotal(repeatNumber.value);
  dec.onclick=()=>changeRepeatTotal(Math.max(1,reciterRepeatTotal-1));
  inc.onclick=()=>changeRepeatTotal(reciterRepeatTotal+1);
  forever.onclick=()=>{reciterUnlimited=!reciterUnlimited;reciterPass=1;syncNativeRepeat();paintRepeat()};
  resetRepeat.onclick=()=>{
    const wasPlaying=!audio.paused&&!audio.ended;
    if(reciterRepeatMode==="linked"){resetLinkedPractice(wasPlaying);return;}
    reciterPass=1;seekReciter(["current","section"].includes(reciterRepeatMode)?playingIndex:0,wasPlaying);
  };
  repeatStop.onclick=()=>{audio.pause();configureRepeat("off",false)};
  function playSpecificAyah(index){
    // A deliberate individual-ayah request should not count a partial range
    // as a complete repeated passage.
    if(reciterRepeatMode==="section")releaseSection();
    if(reciterRepeatMode==="linked")releaseLinkedPractice();
    if(reciterRepeatMode!=="off")reciterRepeatMode="current";
    reciterPass=1;syncNativeRepeat();seekReciter(index,true);
  }
  repeatToggle.disabled=!playlist.length;
  paintRepeat();
  playNow.onclick=()=>{
    if(!audio.paused){audio.pause();return;}
    if(reciterRepeatMode==="linked"&&linkedPractice?.done){playSpecificAyah(linkedPractice.index);return;}
    playReciterSafely();
  };
  const micPanel=CE("div","am-panel");
  micPanel.style.marginTop="14px";
  const micTop=CE("div","am-section-top");
  append(micTop,CE("h2","", "Live recitation"),CE("span","am-badge","Word-following practice"));
  micPanel.appendChild(micTop);
  const micBody=CE("div","am-scaffold");
  const micDescription=CE("p","am-note",
     "The Qur’an listener follows the sounds in your microphone on this device. A dashed gold outline shows your estimated place. Pronunciation and Tajweed remain ungraded.");
  const micControls=CE("div","am-control-row");
  const micButton=btn("🎙 Start listening","am-button am-primary");

  const engineSelect=CE("select","am-input");
  engineSelect.setAttribute("aria-label","Speech recognition method");
  [
    ["local","On-device Qur’an listener"],
    ["vowels","Short-vowel review · 12 seconds on device"],
    ["browser","Optional · browser Arabic transcription"],
    ["cloud",D.cloudAvailable?"Optional · cloud Arabic transcription":"Cloud transcription · requires API key"]
  ].forEach(([value,label])=>{
    const op=CE("option","",label);op.value=value;engineSelect.appendChild(op);
  });
  engineSelect.value="local";
  append(micControls,micButton,engineSelect);
  const meter=CE("div","am-meter"),meterFill=CE("div","");
  meter.appendChild(meterFill);
  const micText=CE("div","am-note","Choose a listener, then tap Start listening.");
  const micMessage=CE("div","am-note","Audio stays on this device while using the Qur’an listener.");
  append(micBody,micDescription,micControls,meter,micText,micMessage);
  let vowelPlayback=null;
  const vowelReport=CE("div","am-note");
  vowelReport.setAttribute("role","status");
  micBody.appendChild(vowelReport);
  micPanel.appendChild(micBody);
  main.appendChild(micPanel);
  const teacher=CE("section","am-panel am-teacher");
  const portrait=D.avatar ? CE("img","am-portrait") : CE("div","am-portrait","✧");
  if(D.avatar){portrait.src=D.avatar;portrait.alt="Illustrated AI tutor avatar";}
  append(teacher,portrait,CE("div","am-eyebrow","Your learning companion"));
  teacher.appendChild(CE("h3","",String(D.teacherName||"AI Teacher")));
  teacher.appendChild(CE("p","", "Listen · Repeat · Reflect"));
  const teacherQuote=CE("div","am-quote",
    "Begin with a little, recite steadily, and review what needs attention. I can guide your practice, but detailed pronunciation should be checked against clear audio.");
  teacher.appendChild(teacherQuote);
  side.appendChild(teacher);
  const stats=CE("section","am-panel am-mini");
  stats.appendChild(CE("h3","am-smallhead","Your selected passage"));
  const statRows=[
    ["Verses",String((meta.end||meta.a)-(meta.a||0)+1)],
    ["Words",String(words.length)],
    ["Reciter",String(D.reciter||"Selected reciter")],
    ["Reviewed previously",String(D.reviewed||0)+" words"]
  ];
  statRows.forEach(([label,value])=>{
    const line=CE("div","am-mini-row");
    append(line,CE("span","",label),CE("b","",value));stats.appendChild(line);
  });
  const liveCount=CE("b","","Waiting for recitation");
  const liveCountLabel=CE("span","","Current listening position");
  const matchedRow=CE("div","am-mini-row");
  append(matchedRow,liveCountLabel,liveCount);
  stats.appendChild(matchedRow);
  side.appendChild(stats);
  const journeyPanel=CE("section","am-subpage");
  journeyPanel.hidden=true;
  stage.appendChild(journeyPanel);
  const journeyGrid=CE("div","am-guide");
  [
    ["✦","Begin with presence","Listen once and notice where each verse begins and ends."],
    ["☾","Strengthen your Hifz","Recite from English clues. Reveal hints only when you need them."],
    ["✧","Review with evidence","Use the recording review to identify possible mistakes; verify subtle Tajweed with a qualified teacher."]
  ].forEach(([icon,title,desc])=>{
    const c=CE("div","am-guide-card");
    append(c,CE("div","am-guide-icon",icon),CE("b","",title),CE("p","",desc));
    journeyGrid.appendChild(c);
  });
  journeyPanel.appendChild(journeyGrid);
  const history=CE("div","am-panel am-history");
  history.style.marginTop="14px";
  history.appendChild(CE("h3","", "Your practice session"));
  const repeatLine=CE("div","am-mini-row");
  const repeatCount=CE("b","", "0 repetitions");
  const repeatButton=btn("✓ I repeated this passage");
  append(repeatLine,repeatCount,repeatButton);
  history.appendChild(repeatLine);
  const repeatMessage=CE("div","am-note","Small, consistent repetition is more useful than rushing through verses.");
  history.appendChild(repeatMessage);
  journeyPanel.appendChild(history);
  const prayerRoom=attachPrayerRoom(component,D,{
    stage,main,tabs,tabBtns,CE,btn,append,
    onNavigate:(page)=>selectTab(page),
    getCurrentTab:()=>currentTab,
  });
  const journeyPlanner=attachHifdhJourney(component,D,{
    panel:journeyPanel,stage,CE,btn,append,tabBtns,
    navigate:(page)=>selectTab(page),
  });
  const footer=CE("footer","am-footer","");
  footer.appendChild(CE("strong","", "Al-Mu'allim"));
  footer.appendChild(document.createTextNode(" · Recitation tracking is practice guidance, not a certified Tajweed assessment."));
  app.appendChild(footer);

  let currentTab=["read","cover","room","listen","journey","review","quiz"].includes(D.resumeTab)
    ?D.resumeTab:(D.mode==="blind"?"cover":"read");
  let showHints=false,showTajweed=false;
  let acousticCursor=-1;
  let currentWord=-1,confirmedWord=-1; // A fresh live session must establish its own word evidence.
  // A locked position only establishes that individual word. Never reveal
  // all intervening Arabic words after a skip, seek or erroneous match.
  const confirmedIndices=new Set();
  const practiceReview=new Set();
  const reviewLocations=[];
  const reviewByAyah=new Map();
  function readFlags(key){
    const stored=JSON.parse(localStorage.getItem(key)||"[]");
    return new Set(Array.isArray(stored)?stored.filter(Number.isInteger):[]);
  }
  for(const [i,w] of words.entries()){
    const key="amuallim:flags:"+D.reviewProfile+":"+meta.s+":"+w.ayah;
    let group=reviewByAyah.get(key);
    if(!group){
      group={count:0,saved:new Set()};
      if(D.reviewProfile){try{group.saved=readFlags(key)}catch(_){}}
      reviewByAyah.set(key,group);
    }
    const position=++group.count;
    reviewLocations.push({key,position});
    if(group.saved.has(position))practiceReview.add(i);
  }
  function saveReviewFlag(i,flag){
    const location=reviewLocations[i];
    if(!location)return false;
    if(flag)practiceReview.add(i);else practiceReview.delete(i);
    wordNodes[i]?.classList.toggle("am-practice-flag",flag);
    if(!D.reviewProfile)return false;
    try{
      const saved=readFlags(location.key);
      if(flag)saved.add(location.position);else saved.delete(location.position);
      if(saved.size)localStorage.setItem(location.key,JSON.stringify([...saved]));
      else localStorage.removeItem(location.key);
      return true;
    }catch(_){return false}
  }
  let lastReviewIndex=-1;
  let revealIndex=-1;
  let selectedPracticeWord=-1;
  let revealTimer=null;

  let wordNodes=[];
  let live=false,starting=false,cleanupLive=null,recognition=null;
  let meterAnimation=0,micStream=null,micContext=null;
  let audioSegments=Array.isArray(D.segments)?D.segments:[];
  let currentAudioIdx=-1;
  let repeatAwareEnabled=false;
  repeatBtn.classList.remove("am-on");repeatBtn.setAttribute("aria-pressed","false");repeatBtn.textContent="⟲ Enable repeat analysis";
  const smartAudioTracks=new Map();
  const smartAudioErrors=new Map();
  let audioAnalysisQueue=Promise.resolve();
  const audioAnalysisPending=new Map();
  let repetitions=0;
  const sessionKey="amuallim:practice:"+String(meta.s||0)+":"+String(meta.a||0)+":"+String(meta.end||0);
  try{repetitions=Math.max(0,Math.min(1000,Number(localStorage.getItem(sessionKey)||0)||0))}catch(_){}
  // Gentle, accessible live coaching: status remains visible for screen readers.
  // Gentle rescue controls: the user can reveal and hear the difficult
  // phrase without treating recognition uncertainty as a recitation error.
  const rescuePanel=CE("div","am-rescue-panel");
  rescuePanel.style.cssText="margin-top:12px;padding:12px;border:1px solid #c9d6c5;border-radius:14px;background:rgba(231,239,226,.6)";
  const rescueHeading=CE("div","am-note","✦ Stuck on a phrase? Practice it, then return to recitation.");
  const rescueControls=CE("div","am-control-row");
  const revealButton=btn("✦ Reveal phrase","am-button");
  const hearButton=btn("▶ Hear recitation","am-button");
  const correctButton=btn("Clear selected review flag","am-button");
  const flagButton=btn("⚑ Flag selected phrase","am-button");
  const roundButton=btn("↻ Review difficult words","am-button");
  const rescueText=CE("div","am-note","");
  rescueText.style.marginTop="8px";
  append(rescueControls,revealButton,hearButton,flagButton,correctButton,roundButton);
  append(rescuePanel,rescueHeading,rescueControls,rescueText);
  micPanel.appendChild(rescuePanel);
  function rescueTarget(){
    if(selectedPracticeWord>=0&&selectedPracticeWord<words.length)return selectedPracticeWord;
    if(currentWord>=0&&currentWord<words.length)return currentWord;
    return Math.min(words.length-1,Math.max(0,confirmedWord+1));
  }
  function rescuePhrase(index){
    const w=words[index];if(!w)return [];
    const first=Math.max(0,index-1),last=Math.min(words.length-1,index+2);
    return words.slice(first,last+1).filter(x=>x.ayah===w.ayah);
  }
  function showRescue(index){
    const phrase=rescuePhrase(index);
    if(!phrase.length)return;
    revealIndex=index;
    rescueText.replaceChildren();
    const ar=CE("div","am-detail-ar",phrase.map(w=>w.ar).join(" "));
    ar.dir="rtl";ar.style.cssText="font-size:1.55rem;line-height:2.3;margin:8px 0";
    rescueText.appendChild(ar);
    rescueText.appendChild(CE("div","", "Repeat this short phrase, then continue. A reveal is a learning aid, not a mistake."));
    clearTimeout(revealTimer);
    revealTimer=setTimeout(()=>{revealIndex=-1;rescueText.textContent="✦ Phrase hidden again. Try reciting from memory.";},16000);
  }
  const selectedLabel=CE("div","am-note","Tap any Qur'an word above to select the exact phrase you want to practise.");
  selectedLabel.style.margin="8px 0";
  rescuePanel.insertBefore(selectedLabel,rescueControls);
  function selectPracticeWord(i){
    if(i<0||i>=words.length)return;
    selectedPracticeWord=i;
    selectedLabel.textContent="Selected · Ayah "+words[i].ayah+", word "+reviewLocations[i].position+": "+words[i].ar;
    wordNodes.forEach((el,j)=>el.classList.toggle("am-practice-selected",j===i));
    rescueText.textContent="Choose Flag, Reveal or Hear for this selected phrase.";
  }
  const audioCues=new Map();
  const cuePanel=CE("div","am-audio-cues");
  const cueLabels=new Map([
    ["wrong_word","Possible word change"],["omitted_word","Possible missed word"],
    ["added_word","Possible extra word"],["skipped_passage","Possible skipped passage"]
  ]);
  rescuePanel.appendChild(cuePanel);
  function renderAudioCues(){
    cuePanel.replaceChildren();
    cuePanel.hidden=audioCues.size===0;
    if(cuePanel.hidden)return;
    cuePanel.appendChild(CE("div","am-note","From this recording · select a suggestion to review it."));
    for(const {index,label,clip} of audioCues.values()){
      const control=btn(label+" · Ayah "+words[index].ayah+", word "+reviewLocations[index].position,"am-button");
      control.onclick=()=>selectPracticeWord(index);
      cuePanel.appendChild(control);
      if(clip){
        const replay=btn("Hear my recitation near this word","am-button");
        replay.disabled=live;
        replay.title=live?"Stop listening to replay your recording.":"Replay the surrounding sounds.";
        replay.onclick=()=>{if(!live)void replaySamples(clip,0,clip.length,replay)};
        cuePanel.appendChild(replay);
      }
    }
  }
  function clearAudioCues(){
    audioCues.clear();
    renderAudioCues();
  }
  renderAudioCues();
  flagButton.onclick=()=>{
    const i=rescueTarget();
    if(i<0)return;
    selectedPracticeWord=i;
    const persisted=saveReviewFlag(i,true);
    selectedLabel.textContent="⚑ Flagged · Ayah "+words[i].ayah+", word "+reviewLocations[i].position;
    rescueText.textContent=persisted?"Saved on this device for difficult-phrase review.":"Flagged for this session.";
  };
  revealButton.onclick=()=>{const i=rescueTarget();practiceReview.add(i);showRescue(i)};
  hearButton.onclick=()=>{
    const i=rescueTarget(),w=words[i];if(!w)return;
    practiceReview.add(i);showRescue(i);
    const verseIndex=Math.max(0,Number(w.ayah)-Number(meta.a));
    const url=playlist[verseIndex]||playlist[0];
    if(!url){rescueText.appendChild(CE("div","am-note","No reciter audio available for this verse."));return}
    playSpecificAyah(verseIndex);
    rescueText.appendChild(CE("div","am-note","Playing the selected ayah; repeat the displayed phrase."));
  };
  correctButton.onclick=()=>{
    const i=rescueTarget();if(i<0)return;
    saveReviewFlag(i,false);
    wordNodes[i]?.classList.remove("am-review","am-uncertain","am-practice-flag");
    
    rescueText.textContent="Review flag cleared by you.";
  };
  roundButton.onclick=()=>{
    const indices=[...practiceReview].sort((a,b)=>a-b);
    if(!indices.length){rescueText.textContent="No difficult words saved yet. Reveal or flag a phrase to add it.";return}
    const first=indices.find(i=>i>lastReviewIndex)??indices[0];
    lastReviewIndex=selectedPracticeWord=first;
    selectPracticeWord(first);
    showRescue(first);
    rescueText.appendChild(CE("div","am-note","Review "+(indices.indexOf(first)+1)+" of "+indices.length+". Tap Review difficult words for the next phrase."));
    wordNodes[first]?.scrollIntoView({behavior:"instant",block:"nearest"});
  };
  const coaching=CE("div","am-live-coaching");
  coaching.setAttribute("role","status");
  coaching.setAttribute("aria-live","polite");
  coaching.hidden=true;
  micPanel.appendChild(coaching);
  let lastCoachingText="",lastCoachingAt=0;
  function coach(message,tone="neutral"){
    const now=Date.now();
    if(message===lastCoachingText&&now-lastCoachingAt<6500)return;
    lastCoachingText=message;lastCoachingAt=now;
    coaching.textContent=message;
    coaching.dataset.tone=tone;
    coaching.hidden=false;
  }
  function setStatus(message,state="idle"){
    if(status.dataset.state!==state)status.dataset.state=state;
    if(statusText.textContent!==message)statusText.textContent=message;
  }
  function normalized(text) {
    return String(text||"").normalize("NFKD")
      .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g,"")
      .replace(/[ٱأإآ]/g,"ا").replace(/[ؤ]/g,"و")
      .replace(/[ئ]/g,"ي").replace(/[ى]/g,"ي")
      .replace(/[ة]/g,"ه")
      .replace(/[^\u0621-\u064A\s]/g,"").replace(/\s+/g," ").trim();
  }
  const expected=words.map(w=>normalized(w.ar));
  function distance(a,b) {
    if(a===b)return 0;
    if(Math.abs(a.length-b.length)>1)return 2;
    let row=Array.from({length:b.length+1},(_,i)=>i);
    for(let i=1;i<=a.length;i++){
      let previous=row[0];row[0]=i;
      for(let j=1;j<=b.length;j++){
        const old=row[j];
        row[j]=Math.min(row[j]+1,row[j-1]+1,previous+(a[i-1]===b[j-1]?0:1));
        previous=old;
      }
    }
    return row[b.length];
  }
  // Only a complete run of exact Arabic word tokens verifies a phrase.
  // Position predictions and interim ASR may be displayed, never confirmed.
  const PHRASE_WORDS=4;
  function phraseEnd(start){
    if(start>=words.length)return words.length;
    const ayah=words[start].ayah;
    let end=start;
    while(end<words.length&&end-start<PHRASE_WORDS&&words[end].ayah===ayah)end++;
    return end;
  }
  function phraseMatches(tokens,start){
    const count=phraseEnd(start)-start;
    return count>0&&tokens.length>=count&&
      tokens.slice(0,count).every((token,i)=>token===expected[start+i]);
  }
  // Accept a new starting position only when four consecutive final tokens
  // identify exactly one location within an ayah of the selected passage.
  function uniquePhrase(tokens){
    if(tokens.length<PHRASE_WORDS)return -1;
    let found=-1;
    for(let i=0;i+PHRASE_WORDS<=words.length;i++){
      if(phraseEnd(i)-i!==PHRASE_WORDS||!phraseMatches(tokens,i))continue;
      if(found>=0)return -1;
      found=i;
    }
    return found;
  }
  function matchFinalTokens(pending,cursor){
    let matched=false;
    while(pending.length){
      let start=cursor;
      if(!phraseMatches(pending,start)){
        start=uniquePhrase(pending);
        if(start<0){
          if(pending.length<PHRASE_WORDS)break;
          pending.shift();
          continue;
        }
      }
      const end=phraseEnd(start);
      for(let i=start;i<end;i++)markMatched(i);
      pending.splice(0,end-start);
      cursor=end;
      matched=true;
    }
    if(matched){
      updateMatchCount();
      wordNodes[cursor-1]?.scrollIntoView({behavior:"instant",block:"nearest",inline:"nearest"});
      coach("Words matched in the transcript. Listen back to check the sounds.","guide");
    }
    return {cursor,matched};
  }
  function updateMatchCount(){
    if(engineSelect.value==="vowels"){
      liveCountLabel.textContent="Short-vowel review";
      liveCount.textContent="Ungraded";
      progressFill.style.width="0%";
      return;
    }
    if(engineSelect.value==="local"){
      liveCountLabel.textContent="Current listening position";
      liveCount.textContent=acousticCursor<0?"Waiting for recitation":String(words[acousticCursor].ayah)+", word "+reviewLocations[acousticCursor].position;
      progressFill.style.width="0%";
      return;
    }
    liveCountLabel.textContent="Words matched in transcript";
    liveCount.textContent=confirmedIndices.size+" / "+words.length;
    progressFill.style.width=Math.round(100*confirmedIndices.size/Math.max(1,words.length))+"%";
  }
  // An interim transcript can move one location cue, but never reveal or grade words.
  function previewTranscript(tokens,cursor){
    wordNodes[currentWord]?.classList.remove("am-active");
    currentWord=-1;
    let index=cursor;
    for(const token of tokens){
      if(token!==expected[index])break;
      index++;
    }
    if(index>cursor){
      currentWord=index-1;
      wordNodes[currentWord]?.classList.add("am-active");
    }
  }
  function markMatched(index){
    wordNodes[currentWord]?.classList.remove("am-active");
    currentWord=confirmedWord=index;
    confirmedIndices.add(index);
    const el=wordNodes[index];
    if(!el)return;
    el.classList.remove("am-review","am-uncertain","am-ayah-playing");
    el.classList.add("am-active");
    if(currentTab==="cover"&&!el.querySelector(".am-revealed-ar")){
      el.appendChild(CE("span","am-revealed-ar",words[index].ar||""));
    }
  }
  const digits="٠١٢٣٤٥٦٧٨٩";
  function arabicDigits(n){return String(n).replace(/[0-9]/g,d=>digits[Number(d)])}
  function wordMarks(w) {
    const out=[];
    const graphemes=Array.isArray(w.letters)?w.letters:[];
    graphemes.forEach(g=> (g.marks||[]).forEach(mark=>out.push([mark,g.text])));
    return out;
  }
  function classification(w){
    const all=wordMarks(w).map(x=>x[0]);
    if(all.some(s=>/Maddah|Superscript alif/.test(s)))return "am-madd";
    if(all.some(s=>/Shaddah/.test(s)))return "am-shaddah";
    if(all.some(s=>/Sukoon/.test(s)))return "am-sukun";
    return "";
  }
  function openWord(index){
    const w=words[index];if(!w)return;
    detail.replaceChildren();
    detail.appendChild(CE("h3","", "Word study · Ayah "+w.ayah));
    detail.appendChild(CE("div","am-detail-ar",w.ar));
    if(w.tr)detail.appendChild(CE("div","am-detail-meta",w.tr));
    if(w.en)detail.appendChild(CE("div","am-detail-meta",w.en));
    const marks=wordMarks(w);
    if(marks.length){
      const marksRow=CE("div","");
      marks.forEach(([mark,letter])=>{
        marksRow.appendChild(CE("span","am-detail-mark",letter+" · "+mark));
      });
      detail.appendChild(marksRow);
    }
    const actions=CE("div","am-control-row");
    const hear=btn("♫ Play this ayah");
    hear.onclick=()=>{
      const idx=Number(w.ayah)-Number(meta.a);
      if(idx<0||idx>=playlist.length)return;
      playSpecificAyah(idx);
    };
    const close=btn("Close");close.onclick=()=>{detail.hidden=true};
    append(actions,hear,close);detail.appendChild(actions);
    detail.hidden=false;
    detail.scrollIntoView({behavior:"smooth",block:"nearest"});
  }
  function renderWords(){
    textArea.replaceChildren();wordNodes=[];
    const cover=currentTab==="cover",showArabic=currentTab!=="cover";
    textArea.className=cover?"am-mushaf am-cover":"am-mushaf";
    textArea.dir=cover?"ltr":"rtl";
    textArea.setAttribute("lang",cover?language:"ar");
    textArea.setAttribute("aria-label",cover?"English clues for memorising the selected verses":"Arabic Qur'an passage");
    if(currentTab==="journey")return;
    words.forEach((w,i)=>{
      const el=CE("span","am-word"+(showTajweed&&showArabic?" "+classification(w):""));
      el.dataset.audioKey=audioKeys[i];
      el.tabIndex=0;el.setAttribute("role","button");
      if(cover){
        el.appendChild(CE("span","am-covered",w.en||"Meaning unavailable"));
        if(showHints){
          if(w.tr)el.appendChild(CE("span","am-sub-hint",w.tr));
          const names=[...new Set(wordMarks(w).map(x=>x[0]))];
          if(names.length)el.appendChild(CE("span","am-marks",names.join(" · ")));
        }
        el.setAttribute("aria-label","English clue "+(i+1)+". Tap for pronunciation hints.");
      } else {
        el.appendChild(CE("span","nurani-read-script",w.ar||""));
        appendWordPronunciation(el,i);
        const gloss=CE("bdi","nurani-read-gloss",w.english||w.en||"Meaning unavailable");gloss.dir="ltr";el.appendChild(gloss);
        el.setAttribute("aria-label","Study Arabic word "+(w.tr||String(i+1)));
      }
      const view=()=>{selectPracticeWord(i);if(cover)showIndividualHint(i);else openWord(i)};
      el.addEventListener("click",view);
      el.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();view()}});
      // Only the single actively followed word is visually highlighted.
      // Completed words can reveal Arabic in Cover, but are not all gold.
      if(i===acousticCursor&&live)el.classList.add("am-acoustic-cursor");
      else if(i===currentWord&&live&&engineSelect.value!=="local")el.classList.add("am-active");
      if(practiceReview.has(i))el.classList.add("am-practice-flag");
      if(selectedPracticeWord===i)el.classList.add("am-practice-selected");
      if(cover && confirmedIndices.has(i)){
        el.appendChild(CE("span","am-revealed-ar",w.ar||""));
        appendWordPronunciation(el,i);
      }
      textArea.appendChild(el);
      wordNodes.push(el);
      if(i===words.length-1 || Number(words[i+1].ayah)!==Number(w.ayah)){
        if(!cover)textArea.appendChild(CE("span","am-ayah-end","۝"+arabicDigits(w.ayah)));
      }else{
        textArea.appendChild(document.createTextNode(" "));
      }
    });
    toggleHint.textContent=showHints?"✧ Hide hints":"✧ Show hints";
    toggleHint.classList.toggle("am-on",showHints);
    toggleColour.classList.toggle("am-on",showTajweed);
    toggleColour.hidden=cover;
    detail.hidden=true;
    basmalah.hidden=cover||Number(meta.a)!==1||Number(meta.s)===9;
  }
  function appendWordPronunciation(word,index){
    const phonetic=CE("bdi","am-word-pronunciation");phonetic.dir="ltr";phonetic.lang="en";
    word.appendChild(phonetic);paintWordPronunciation(phonetic,index);
  }
  function paintWordPronunciation(node,index){
    if(showTransliteration){
      const word=words[index];
      node.textContent=passagePronunciations[index]||reciterPronunciation(null,index,word.tr||word.transliteration);
    }
    node.hidden=!showTransliteration||!node.textContent;
  }
  function updateStudioPronunciation(){
    wordNodes.forEach((word,index)=>{
      const phonetic=word.querySelector(".am-word-pronunciation");
      if(phonetic)paintWordPronunciation(phonetic,index);
    });
  }
  function showIndividualHint(index){
    const el=wordNodes[index],w=words[index];if(!el||!w)return;
    // Hint only reveals pronunciation, not Arabic, during the cover test.
    let block=el.querySelector(".am-extra");
    if(block){block.remove();return}
    block=CE("span","am-extra");
    if(w.tr)block.appendChild(CE("span","am-sub-hint",w.tr));
    const names=[...new Set(wordMarks(w).map(x=>x[0]))];
    if(names.length)block.appendChild(CE("span","am-marks",names.join(" · ")));
    if(!block.childNodes.length)block.appendChild(CE("span","am-marks","No pronunciation hints available"));
    el.appendChild(block);
  }
  const recitation=CE("section","timing-lab");
  stage.appendChild(recitation);recitation.hidden=true;
  let disposeRecitation;
  let mountedReaderTab=null;
  function selectTab(tab){
    const integrated=typeof mountRecitation==="function";
    const memorising=integrated && (tab==="cover"||tab==="read");
    app.classList.toggle("nurani-mode",memorising);
    app.classList.toggle("am-sanctuary-mode",tab==="room");
    sharedAudio.hidden=tab==="room";lastPlaybackUiKey="";
    recitation.hidden=!memorising;
    if(disposeRecitation&&(!memorising||mountedReaderTab!==tab)){stage.prepend(sharedAudio);disposeRecitation();disposeRecitation=null;mountedReaderTab=null;recitation.replaceChildren()}
    if(memorising && !disposeRecitation){
      if(live)void stopLive();
      audio.pause();
      disposeRecitation=mountRecitation(recitation,{surah:meta.s,first:meta.a,end:meta.end,profile:D.recordingProfile,
        countsCsv:D.countsCsv,blind:tab==="cover"&&D.mode==="blind",preview:words.map(w=>({ar:w.ar,ayah:w.ayah,english:w.english||w.en,tr:w.tr||w.transliteration||""})),onBack:()=>selectTab("listen"),
        showTransliteration,onTransliterationChange:setShowTransliteration,getReference:getPassageReference,
        passageName:D.surahEnglish,passageArabic:D.surahArabic,teacherName:D.teacherName,teacherId:D.teacherId,avatar:D.avatar,completedRecording:D.completedRecording, onRecordingComplete:result=>component.setTriggerValue("room_action",{...result,action:"live_recording",tab}),onRecordingStart:()=>{audio.pause();stage.querySelectorAll(".recite-audio-current").forEach(el=>el.classList.remove("recite-audio-current"));}});
      mountedReaderTab=tab;
      const toolbar=recitation.querySelector(".recite-toolbar");if(toolbar)toolbar.after(sharedAudio);
    }
    if(live && (tab==="journey"||tab==="listen"||tab==="room"||tab==="quiz"||tab==="review"))void stopLive();
    if(tab==="room" && !audio.paused)audio.pause();
    if(tab==="cover"&&!audio.paused)audio.pause();
    currentTab=tab;
    if(!integrated && tab==="cover"&&engineSelect.value==="local")warmMemorisationModel();
    showHints=false;detail.hidden=true;
    Object.entries(tabBtns).forEach(([id,b])=>b.setAttribute("aria-selected",String(id===tab)));
    const journey=tab==="journey",room=tab==="room";
    prayerRoom.setVisible(room);
    prayerRoom.setPracticeMode(tab);
    journeyPlanner.setVisible(journey);
    const review=tab==="review";
    verseRecallPanel.hidden=!review;
    if(review)showReview();
    const quiz=tab==="quiz";
    quizPanel.hidden=!quiz;
    if(quiz&&!quizReady){
      let lastAyah=null,position=0;
      mountMeaningQuiz(quizBody,words.map(w=>{
        if(w.ayah!==lastAyah){lastAyah=w.ayah;position=0}
        return {arabic:w.ar||"",meaning:w.en||"",ref:meta.s+":"+w.ayah+":"+(++position)};
      }),D.reviewProfile,language);
      quizReady=true;
    }
    layout.hidden=journey||room||quiz||review||memorising;
    journeyPanel.hidden=!journey;
    hero.hidden=journey||room||memorising;
    if(journey||room||quiz||review||memorising){return}
    // Switching between Read, Memorise and Listen resets stale playback
    // highlights. Only an actively playing reciter or mic can mark a word.
    lastPlaybackUiKey="";
    if(!live)currentWord=-1;
    sectionHeading.textContent=tab==="cover"?"Memorise with meaning":tab==="listen"?"Listen and follow":"The Noble Qur'an";
    micPanel.hidden=tab==="listen";
    recallButton.hidden=tab!=="cover";
    toggleHint.hidden=tab==="listen";
    toggleColour.hidden=tab==="cover";
    resetBtn.hidden=tab==="listen";
    recordHint.hidden=tab==="listen";
    audioPanel.hidden=false;
    readerPanel.style.borderColor=tab==="cover"?"#d9aa5960":"";
    renderWords();
    if(tab==="listen"){
      audio.scrollIntoView({behavior:"smooth",block:"nearest"});
    }
  }
  toggleHint.onclick=()=>{showHints=!showHints;renderWords()};
  toggleColour.onclick=()=>{showTajweed=!showTajweed;renderWords()};
  resetBtn.onclick=async()=>{if(live)await stopLive();clearAudioCues();clearVowelReview();currentWord=-1;confirmedWord=-1;confirmedIndices.clear();updateMatchCount();lastPlaybackUiKey="";progressFill.style.width="0%";setStatus("Ready to practise from the beginning.");transcript.textContent="";renderWords()};
  recordHint.onclick=()=>{
    // Start capture from the original tap, preserving the iPad user gesture.
    if(!starting)void micButton.onclick();
  };
  repeatCount.textContent=String(repetitions)+" repetitions";
  repeatButton.onclick=()=>{
    repetitions++;repeatCount.textContent=String(repetitions)+" repetitions";
    repeatMessage.textContent="Alhamdulillah · "+String(repetitions)+" repetitions in this passage.";
    try{localStorage.setItem(sessionKey,String(repetitions))}catch(_){}
  };
  // The audio files are the source-matched EveryAyah recordings. Word times
  // originate from QuranLife's automatically generated alignments for each
  // *same* reciter and audio file. Never invent word positions by text length.
  let playbackFrame=null;
  let playbackTimingWarning="";
  let lastPlaybackUiKey="";
  // Analyse the *actual MP3 samples* using the Quran-specific speech model.
  // A 1-time mapping from recording milliseconds to observed Quran words can
  // contain 4,5,6,4,5 when the sheikh repeats a phrase. Static word timings
  // cannot represent this because each expected word appears only once.
  async function buildAudioAwareTrack(verseIndex){
    const encoded=inlineAudio[verseIndex];
    const ayah=Number(meta.a)+verseIndex;
    if(typeof encoded!=="string"||encoded.length<512){
      const reason="This reciter clip could not be downloaded within the size limit; following the published word timings instead.";
      smartAudioErrors.set(verseIndex,reason);
      repeatHelp.textContent=reason;
      return;
    }
    if(live){
      repeatHelp.textContent="Stop live recitation before analysing the sheikh recording; the microphone has priority.";
      return;
    }  // microphone should have priority on limited iPad CPU
    let ctx=null,session=null;
    try{
      repeatHelp.textContent="Preparing Quran-aware listening for "+meta.s+":"+ayah+
        " · reciter playback still uses verified-source timings.";
      const engine=await ensureQuranEngine("reciter");
      if(live)return;
      const AudioContextClass=window.AudioContext||window.webkitAudioContext;
      if(!AudioContextClass)throw Error("This browser cannot decode recitation for analysis.");
      ctx=new AudioContextClass();
      const bytes=Uint8Array.from(atob(encoded),ch=>ch.charCodeAt(0));
      const buffer=await ctx.decodeAudioData(bytes.buffer.slice(0));
      const duration=buffer.duration;
      if(!Number.isFinite(duration)||duration>120||duration<0.4)
        throw Error("The clip exceeds the analysis duration limit.");
      const left=buffer.getChannelData(0);
      let mono=left;
      if(buffer.numberOfChannels>1){
        const right=buffer.getChannelData(1);
        mono=new Float32Array(left.length);
        for(let i=0;i<left.length;i++)mono[i]=(left[i]+right[i])*0.5;
      }
      const sourceRate=buffer.sampleRate;
      session=engine.startFreeRecitation({minConfidence:0.60});
      const locations=[];
      const countForAyah=words.reduce((sum,w)=>sum+(Number(w.ayah)===ayah?1:0),0);
      let base=words.findIndex(w=>Number(w.ayah)===ayah);
      const validLocation=location=>{
        if(Number(location?.surah)!==Number(meta.s)||Number(location?.ayah)!==ayah)return -1;
        const wi=Number(location?.word);
        return Number.isInteger(wi)&&wi>=1&&wi<=countForAyah?base+wi-1:-1;
      };
      session.subscribe(event=>{
        if(event?.type!=="position"||event.state!=="locked")return;
        const possible=(Array.isArray(event.observed)?event.observed:[])
          .filter(candidate=>validLocation(candidate.word)>=0);
        if(!possible.length)return;
        const candidate=possible[0];
        const word=validLocation(candidate.word);
        const confidence=Number(candidate.confidence);
        if(Number.isFinite(confidence)&&confidence<0.48)return;
        const timeMs=Number(event.timeMs);
        if(!Number.isFinite(timeMs)||timeMs<0||timeMs>duration*1000+800)return;
        const previous=locations[locations.length-1];
        if(previous?.word===word && timeMs-previous.timeMs<800)return;
        const repeated=Boolean(previous&&word<previous.word);
        locations.push({word,timeMs:Math.round(timeMs),repeat:repeated});
      });
      const chunkSamples=Math.max(2048,Math.floor(sourceRate*.32));
      for(let start=0;start<mono.length;start+=chunkSamples){
        if(engineAbort.signal.aborted||live||!repeatAwareEnabled)return;
        const part=mono.subarray(start,Math.min(start+chunkSamples,mono.length));
        await session.pushAudio(part,sourceRate);
        if((Math.floor(start/chunkSamples)%12)===0){
          repeatHelp.textContent="Analysing "+meta.s+":"+ayah+" for repeated words · "+
            Math.round(start/mono.length*100)+"% · normal playback remains available";
          await new Promise(resolve=>setTimeout(resolve,0));
        }
      }
      await session.end();
      if(!locations.length){
        throw Error("The recogniser did not locate enough Quran words to build an audio-aware timeline.");
      }
      locations.sort((a,b)=>a.timeMs-b.timeMs);
      const backwardCount=locations.filter(x=>x.repeat).length;
      const distinct=new Set(locations.map(x=>x.word)).size;
      if(distinct<2)throw Error("Too few distinct words were recognised.");
      smartAudioTracks.set(verseIndex,locations);
      repeatHelp.textContent=backwardCount
        ? "Repeat-aware alignment ready for "+meta.s+":"+ayah+
          " · "+backwardCount+" backwards phrase movement(s) detected"
        : "Quran model did not confirm a repeat in "+meta.s+":"+ayah+
          " · source-matched word timing stays active";
      showPlaybackPosition();
    }catch(e){
      const message=String(e?.message||e).slice(0,190);
      smartAudioErrors.set(verseIndex,message);
      repeatHelp.textContent="Repeat-aware analysis unavailable ("+message+
        "). Existing reciter playback remains available.";
    }finally{
      try{session?.dispose()}catch(_){}
      try{await ctx?.close()}catch(_){}
    }
  }
  function requestAudioAwareFollowing(verseIndex){
    if(!repeatAwareEnabled||live||smartAudioTracks.has(verseIndex)||
       smartAudioErrors.has(verseIndex))return Promise.resolve();
    if(audioAnalysisPending.has(verseIndex))return audioAnalysisPending.get(verseIndex);
    const job=audioAnalysisQueue.then(()=>buildAudioAwareTrack(verseIndex));
    audioAnalysisPending.set(verseIndex,job);
    audioAnalysisQueue=job.catch(()=>{});
    job.finally(()=>{audioAnalysisPending.delete(verseIndex)}).catch(()=>{});
    return job;
  }
  analyseRepeatBtn.onclick=async()=>{
    if(audioAnalysisPending.has(playingIndex))return;
    const idx=playingIndex;
    // A user-triggered retry should be possible after a temporary network
    // or model download error; never trap the interface in a failed state.
    smartAudioErrors.delete(idx);
    analyseRepeatBtn.disabled=true;
    analyseRepeatBtn.textContent="Analysing "+meta.s+":"+(Number(meta.a)+idx)+"...";
    try{await requestAudioAwareFollowing(idx)}
    finally{
      analyseRepeatBtn.disabled=false;
      analyseRepeatBtn.textContent=smartAudioTracks.has(idx)
        ?"✓ Audio analysis ready":"✧ Analyse repeats";
    }
  };
  repeatBtn.onclick=()=>{
    repeatAwareEnabled=!repeatAwareEnabled;
    repeatBtn.classList.toggle("am-on",repeatAwareEnabled);
    repeatBtn.setAttribute("aria-pressed",String(repeatAwareEnabled));
    repeatBtn.textContent=repeatAwareEnabled?"⟲ Follow repeated phrases":"⟲ Repeat-following off";
    analyseRepeatBtn.hidden=!repeatAwareEnabled;
    showPlaybackPosition();
    if(repeatAwareEnabled && !audio.paused)void requestAudioAwareFollowing(playingIndex);
  };
  const audioTimings=new Map();
  const wordsByAyah=new Map(),audioKeys=[];
  const keyToWord=new Map();
  words.forEach((word,index)=>{
    const ayah=Number(word.ayah);
    const row=wordsByAyah.get(ayah)||[];
    row.push({...word,index});wordsByAyah.set(ayah,row);
    audioKeys[index]=meta.s+":"+ayah+":"+row.length;
    keyToWord.set(audioKeys[index],{ayah,word:row.length-1});
  });
  for(const seg of audioSegments){
    const ayah=Number(seg.ayah),word=Number(seg.word_idx);
    const start=Number(seg.start),end=Number(seg.end);
    if(!Number.isInteger(ayah)||!Number.isInteger(word)||!Number.isFinite(start)||
       !Number.isFinite(end)||start<0||end<=start||word<0||word>=words.length)continue;
    const list=audioTimings.get(ayah)||[];
    list.push({word,start,end});
    audioTimings.set(ayah,list);
  }
  for(const [ayah,list] of audioTimings){
    list.sort((a,b)=>a.start-b.start);
    const row=wordsByAyah.get(ayah)||[];
    if(list.length!==row.length || list.some((segment,i)=>segment.word!==row[i].index))audioTimings.delete(ayah);
  }
  const selectCurrentAyah=()=>Number(meta.a)+playingIndex;
  function releaseSection(){
    sectionGeneration++;
    if(sectionClip)URL.revokeObjectURL(sectionClip.url);
    sectionClip=null;
    audio.hidden=false;
  }
  const sectionEnd=(timing,last)=>Math.min(timing[last].end,timing[last+1]?.start??Infinity);
  function makeSectionClip(buffer,timing,{first,last}){
    const {blob,start}=reciterClip(buffer,timing[first].start,sectionEnd(timing,last));
    return {url:URL.createObjectURL(blob),start,originalDuration:buffer.duration,first,last};
  }
  function getDecodedReciterTrack(index){
    if(decodedTrack?.index!==index){
      const task=decodeReciterTrack(index);
      decodedTrack={index,task};
      task.catch(()=>{if(decodedTrack?.task===task)decodedTrack=null});
    }
    return decodedTrack.task;
  }
  function releaseLinkedPractice(){
    if(!linkedPractice)return;
    clearTimeout(linkedPractice.prefetch);
    for(const clip of linkedPractice.clips.values())URL.revokeObjectURL(clip.url);
    linkedPractice=null;
    audio.hidden=false;
  }
  const linkedRange=({first,last})=>first===last?String(first+1):(first+1)+"–"+(last+1);
  function linkedProgress(){
    const practice=linkedPractice;
    const stage=practice?.stages[practice.position];
    if(!stage)return "Preparing linked practice…";
    if(practice.done)return "Complete · whole ayah played";
    if(stage.kind==="whole")return "Whole ayah · play "+reciterPass+" of "+stage.plays;
    const words=" · words "+linkedRange(stage);
    if(stage.kind==="bridge")return "Practise the join into section "+(stage.section+1)+words;
    if(stage.kind==="join")return "Link sections 1–"+(stage.section+1)+words;
    return "Section "+(stage.section+1)+" of "+practice.sections.length+words+" · play "+(stage.offset+reciterPass)+" of "+reciterRepeatTotal;
  }
  const linkedClipKey=stage=>stage&&stage.kind!=="whole"?stage.first+":"+stage.last:null;
  function cacheLinkedClip(practice,stage){
    const key=linkedClipKey(stage);
    if(key===null)return null;
    if(!practice.clips.has(key))practice.clips.set(key,makeSectionClip(practice.buffer,practice.timing,stage));
    return practice.clips.get(key);
  }
  function activateLinkedStage(play){
    const practice=linkedPractice;
    const stage=practice.stages[practice.position];
    const next=practice.stages[practice.position+1];
    clearTimeout(practice.prefetch);
    try{practice.clip=cacheLinkedClip(practice,stage)}catch{
      practiseWholeAyah(practice);
      resetLinkedPractice(play);
      return;
    }
    seekReciter(practice.index,play);
    const currentKey=linkedClipKey(stage),nextKey=linkedClipKey(next);
    for(const [key,clip] of practice.clips){
      if(key===currentKey||key===nextKey)continue;
      URL.revokeObjectURL(clip.url);practice.clips.delete(key);
    }
    // Keep the current and upcoming clips only. Repeated plays share one URL.
    if(nextKey&&!practice.clips.has(nextKey))practice.prefetch=setTimeout(()=>{
      if(linkedPractice!==practice)return;
      try{cacheLinkedClip(practice,next)}catch{/* Playback can fall back to the whole ayah. */}
    },0);
    for(const [index,chip] of Array.from(linkedSections.children).entries()){
      if(index===stage.section)chip.setAttribute("aria-current","step");else chip.removeAttribute("aria-current");
    }
  }
  function resetLinkedPractice(play){
    const practice=linkedPractice;
    practice.stages=linkedReciterStages(practice.sections,reciterRepeatTotal);
    practice.done=false;practice.position=0;reciterPass=1;
    linkedSections.replaceChildren(...practice.stages.filter(stage=>stage.kind==="section"&&!stage.offset)
      .map(stage=>CE("li","",linkedRange(stage))));
    linkedSections.hidden=practice.sections.length<2;
    activateLinkedStage(play);
  }
  function practiseWholeAyah(practice){
    practice.sections=[];practice.buffer=null;
    linkedMessage.textContent="Timed sections are unavailable for this recording. You can practise the whole ayah.";
  }
  async function prepareLinkedAyah(ayah){
    audio.pause();releaseLinkedPractice();
    linkedAyah.value=String(ayah);
    linkedSections.replaceChildren();linkedSections.hidden=true;
    const timing=audioTimings.get(ayah);
    const sections=timing?suggestReciterSections(wordsByAyah.get(ayah),timing):[];
    const practice={index:ayah-Number(meta.a),sections,timing,stages:[],position:0,clips:new Map()};
    linkedPractice=practice;
    audio.hidden=true;
    seekReciter(practice.index,false);
    linkedMessage.textContent="Preparing the reciter audio…";
    if(sections.length>1){
      try{
        const buffer=await getDecodedReciterTrack(practice.index);
        if(linkedPractice!==practice||reciterDisposed)return;
        const invalid=linkedReciterStages(sections,9).some(({kind,first,last})=>{
          if(kind==="whole")return false;
          const end=sectionEnd(timing,last);
          return end<=timing[first].start||end/1000>buffer.duration+.05;
        });
        if(invalid)practiseWholeAyah(practice);
        else{practice.buffer=buffer;linkedMessage.textContent="Neighbouring sections share a word to help you remember what comes next.";}
      }catch{
        if(linkedPractice!==practice||reciterDisposed)return;
        practiseWholeAyah(practice);
      }
    }else if(!timing)practiseWholeAyah(practice);
    else linkedMessage.textContent="This ayah fits in one section. Practise it straight through.";
    audio.hidden=false;resetLinkedPractice(false);
  }
  function populateSectionWords(ayah,prepareDefault=true){
    sectionAyah.value=String(ayah);
    const row=wordsByAyah.get(ayah)||[],timing=audioTimings.get(ayah);
    for(const select of [sectionFrom,sectionTo]){
      select.replaceChildren();
      row.forEach((word,index)=>{
        const option=CE("option","",String(index+1)+" · "+word.ar);
        option.value=String(index);
        select.appendChild(option);
      });
      select.disabled=!timing;
    }
    suggestionList.replaceChildren();
    const suggestions=suggestReciterSections(row,timing);
    for(const {first,last} of suggestions){
      const label="Words "+(first+1)+(first===last?"":"–"+(last+1));
      const choice=btn(label);choice.disabled=!timing;
      choice.dataset.range=first+":"+last;
      choice.onclick=()=>chooseSection(ayah,first,last);
      suggestionList.appendChild(choice);
    }
    if(!timing || !suggestions.length){
      audio.pause();releaseSection();audio.hidden=true;
      sectionMessage.textContent="This reciter has no reliable word timings for this ayah. Whole-ayah repeat is available.";
      paintRepeat();
      return;
    }
    const {first,last}=suggestions[0];
    if(prepareDefault)chooseSection(ayah,first,last);
  }
  async function decodeReciterTrack(index){
    const inline=inlineAudio[index];
    let bytes;
    if(inline)bytes=Uint8Array.from(atob(inline),character=>character.charCodeAt(0)).buffer;
    else{
      const response=await fetch(playlist[index],{signal:reciterAbort.signal});
      if(!response.ok || Number(response.headers.get("Content-Length"))>5_000_000)throw Error("Reciter audio is unavailable.");
      bytes=await response.arrayBuffer();
    }
    if(bytes.byteLength>5_000_000)throw Error("This recording is too large to trim.");
    const AudioContext=window.AudioContext||window.webkitAudioContext;
    if(!AudioContext)throw Error("This browser cannot prepare a section.");
    const context=new AudioContext({sampleRate:24000});
    try{return await context.decodeAudioData(bytes)}
    finally{await context.close().catch(()=>{})}
  }
  async function chooseSection(ayah,first,last){
    if(!Number.isInteger(first)||!Number.isInteger(last)||first<0||last<first)return;
    const timing=audioTimings.get(ayah);
    if(!timing?.[last])return;
    sectionFrom.value=String(first);sectionTo.value=String(last);
    for(const choice of suggestionList.children){
      choice.setAttribute("aria-pressed",String(choice.dataset.range===first+":"+last));
    }
    audio.pause();releaseSection();audio.hidden=true;reciterPass=1;
    syncNativeRepeat();paintRepeat();
    const generation=sectionGeneration,index=ayah-Number(meta.a);
    sectionMessage.textContent="Preparing words "+(first+1)+"–"+(last+1)+"…";
    try{
      const buffer=await getDecodedReciterTrack(index);
      if(reciterDisposed||reciterRepeatMode!=="section"||generation!==sectionGeneration)return;
      sectionClip=makeSectionClip(buffer,timing,{first,last});
      audio.hidden=false;syncNativeRepeat();seekReciter(index,false);
      sectionMessage.textContent="Ready · words "+(first+1)+"–"+(last+1)+" of ayah "+ayah+".";
    }catch{
      if(reciterDisposed||generation!==sectionGeneration)return;
      sectionMessage.textContent="This section could not load. Select it again to retry, or repeat the whole ayah.";
    }
  }
  for(const [ayah] of wordsByAyah){
    const option=CE("option","",String(ayah));option.value=String(ayah);sectionAyah.appendChild(option);
    const linkOption=CE("option","",String(ayah));linkOption.value=String(ayah);linkedAyah.appendChild(linkOption);
  }
  linkedAyah.onchange=()=>prepareLinkedAyah(Number(linkedAyah.value));
  sectionAyah.onchange=()=>populateSectionWords(Number(sectionAyah.value));
  sectionFrom.onchange=()=>{
    const first=Number(sectionFrom.value);
    void chooseSection(Number(sectionAyah.value),first,Math.max(first,Number(sectionTo.value)));
  };
  sectionTo.onchange=()=>{
    const last=Number(sectionTo.value);
    void chooseSection(Number(sectionAyah.value),Math.min(last,Number(sectionFrom.value)),last);
  };
  stage.addEventListener("click",event=>{
    if(!pickingWords || reciterRepeatMode!=="section")return;
    const node=event.target.closest?.("[data-audio-key]");
    const word=keyToWord.get(node?.dataset.audioKey);
    if(!word)return;
    event.preventDefault();event.stopPropagation();
    if(!audioTimings.has(word.ayah)){
      sectionMessage.textContent="This ayah has no reliable word timings for the selected reciter.";
      return;
    }
    if(pickAnchor?.ayah!==word.ayah){
      pickAnchor=word;
      sectionMessage.textContent="First word selected. Tap the last word in ayah "+word.ayah+".";
      return;
    }
    const {ayah}=word,first=Math.min(pickAnchor.word,word.word),last=Math.max(pickAnchor.word,word.word);
    pickingWords=false;pickAnchor=null;pickWords.setAttribute("aria-pressed","false");
    if(Number(sectionAyah.value)!==ayah)populateSectionWords(ayah,false);
    void chooseSection(ayah,first,last);
  },true);
  function timingForCurrentRecording(){
    const ayah=selectCurrentAyah();
    const segments=audioTimings.get(ayah)||[];
    if(!segments.length)return {segments:null,reason:"No source-matched word timing for this ayah"};
    const duration=activeClip()?.originalDuration??audio.duration;
    if(!Number.isFinite(duration)||duration<=0){
      return {segments:null,reason:"Waiting for audio metadata"};
    }
    const lastEnd=segments[segments.length-1].end;
    // The last aligned word often ends well before the MP3 does: a reciter
    // may leave a long trailing pause. Reject only impossible timings extending
    // materially past the recording, not legitimate trailing silence.
    if(lastEnd/1000>duration+0.75){
      return {segments:null,reason:"Word timing extends beyond this audio recording"};
    }
    return {segments,reason:"Source-matched automated word timing (approximate)"};
  }
  function showPlaybackPosition(){
    if(live||recitation.querySelector(".nurani-live"))return;
    const ayah=selectCurrentAyah();
    const {segments,reason}=timingForCurrentRecording();
    const clip=activeClip();
    const smart=!clip&&(repeatAwareEnabled||!segments)?smartAudioTracks.get(playingIndex):null;
    const clock=Math.max(0,Number(audio.currentTime)||0)*1000+(clip?.start||0);
    let index=-1;
    let playbackReason=reason;
    const smartHasRepeat=Boolean(smart?.some(item=>item.repeat));
    if(smart?.length && (smartHasRepeat || !segments)){
      // Preserve deliberate backward movements when the sheikh repeats words.
      let lo=0,hi=smart.length;
      while(lo<hi){const m=(lo+hi)>>1;if(smart[m].timeMs<=clock)lo=m+1;else hi=m}
      const event=smart[Math.max(0,lo-1)];
      if(event?.timeMs<=clock){
        index=event.word;
        playbackReason=event.repeat
          ?"Repeated phrase recognised · following the earlier word"
          :"Audio-aware Qur'an word following";
      }
    }
    if(index<0 && segments){
      index=timedReciterWord(segments,clock);
    }
    if(clip){
      const row=wordsByAyah.get(ayah);
      if(index<row[clip.first].index||index>row[clip.last].index)index=-1;
    }
    // Do not pretend alignment is precise when source-matched timings are absent.\n    // Avoid repainting every Arabic word 60 times per second on iPad.
    const displayKey=currentTab+":"+ayah+":"+index+":"+(smartHasRepeat?"repeat":"timed")+":"+Boolean(segments);
    const expectedKey=audioKeys[index];
    const painted=recitation.querySelector(".recite-audio-current");
    if(displayKey+":"+((currentTab==="read"||currentTab==="listen"||currentTab==="cover")&&!audio.paused)===lastPlaybackUiKey && playbackTimingWarning===playbackReason && (index<0||audio.paused||recitation.hidden||painted?.dataset.audioKey===expectedKey))return;
    lastPlaybackUiKey=displayKey+":"+((currentTab==="read"||currentTab==="listen"||currentTab==="cover")&&!audio.paused);
    // Critical: never colour an entire ayah as though every word is active.
    // Only show audio-following while playback is actually active in Listen.
    // Reader/Memorise words must not change merely because metadata loaded.
    const followAudio=currentTab!=="room"&&!audio.paused&&!audio.ended;
    for(const node of paintedAudioWords)node.classList.remove("recite-audio-current","am-active");
    paintedAudioWords=[];
    if(followAudio&&index>=0){
      const exact=recitation.querySelector('[data-audio-key="'+expectedKey+'"]');
      const review=verseRecallPanel.querySelector('[data-audio-word="'+index+'"]');
      for(const node of [exact,review])if(node){node.classList.add("recite-audio-current");paintedAudioWords.push(node)}
      if(wordNodes[index]){wordNodes[index].classList.add("am-active");paintedAudioWords.push(wordNodes[index])}
    }
    if(index!==currentAudioIdx && followAudio){
      currentAudioIdx=index;
      const actual=recitation.querySelector(".recite-audio-current");if(actual&&!recitation.hidden){const canvas=actual.closest(".recite-canvas");if(canvas){const v=canvas.getBoundingClientRect(),w=actual.getBoundingClientRect();if(w.bottom>v.bottom||w.top<v.top)canvas.scrollTop+=w.top-v.top-canvas.clientHeight*.25}}
      if(index>=0&&!layout.hidden)wordNodes[index]?.scrollIntoView({
        behavior:"auto",block:"nearest",inline:"nearest"
      });
    }
    const caption=(audio.paused?"Ready · ":"Playing ")+String(D.reciter||"reciter")+" · "+meta.s+":"+ayah+" · "+playbackReason+" · "+(segments?segments.length+" timed words": "No usable timing")+" / "+(wordsByAyah.get(ayah)?.length||0)+" words";
    if(playCaption.textContent!==caption)playCaption.textContent=caption;
    playbackTimingWarning=playbackReason;
  }
  function stopPlaybackFollow(){
    if(playbackFrame!==null){cancelAnimationFrame(playbackFrame);playbackFrame=null}
  }
  let lastPlaybackPaint=0,paintedAudioWords=[];
  function playbackFollowFrame(timestamp){
    playbackFrame=null;
    // Use the media clock at 30 Hz and repaint only the previous and next word.
    if(timestamp-lastPlaybackPaint>=32){
      lastPlaybackPaint=timestamp;
      if(!document.hidden)showPlaybackPosition();
    }
    if(!audio.paused&&!audio.ended&&!live){
      playbackFrame=requestAnimationFrame(playbackFollowFrame);
    }
  }
  function startPlaybackFollow(){
    stopPlaybackFollow();
    if(!live){
      playbackFrame=requestAnimationFrame(playbackFollowFrame);
      // Playback never starts expensive acoustic analysis automatically.
    }
  }
  const repaintPlayback=()=>{lastPlaybackUiKey="";showPlaybackPosition();};
  audio.onloadedmetadata=()=>{syncReciterRate();repaintPlayback()};
  audio.onseeked=repaintPlayback;
  audio.ontimeupdate=()=>{
    // Arm completion only after a real playback has advanced, not a stale
    // ended/playing event from the previous source on Safari.
    if(!audio.paused&&!audio.ended&&!audio.seeking&&audio.currentTime>0)reciterEndArmed=true;
    showPlaybackPosition();
  };
  audio.onplaying=()=>{if(!audio.paused&&!audio.ended){reciterEndArmed=true;repaintPlayback();if(playbackFrame===null)playbackFrame=requestAnimationFrame(playbackFollowFrame);}};
  audio.onerror=()=>{
    if(!reciterDisposed)playCaption.textContent="Reciter audio could not load. Tap Play to try again.";
  };
  // No subtree observer: updating the player caption inside the reader would
  // retrigger it indefinitely and starve Safari of rendering/audio events.
  const resumeVisiblePlayback=()=>{if(!document.hidden&&!audio.paused&&!audio.ended){repaintPlayback();if(playbackFrame===null)playbackFrame=requestAnimationFrame(playbackFollowFrame);}};
  document.addEventListener("visibilitychange",resumeVisiblePlayback);
  audio.onplay=async()=>{
    if(!audio.ended)reciterEndArmed=true;
    paintRepeat();
    playNow.textContent="Ⅱ Pause reciter";
    stopVowelPlayback();
    if(live)await stopLive();
    if(!audio.paused){lastPlaybackUiKey="";showPlaybackPosition();startPlaybackFollow();}
  };
  audio.onpause=()=>{
    playNow.textContent=playLabel();stage.querySelectorAll(".recite-audio-current").forEach(el=>el.classList.remove("recite-audio-current"));
    stopPlaybackFollow();
    if(currentTab==="listen"||currentTab==="read"||currentTab==="cover"){
      wordNodes.forEach(el=>el.classList.remove("am-active","am-ayah-playing"));
      lastPlaybackUiKey="";
    }
  };
  audio.onended=()=>{
    if(reciterDisposed||!playlist.length||audio.loop||!reciterEndArmed||!audio.ended||audio.seeking)return;
    // Native ended can arrive after Safari has already reset currentTime.
    reciterEndArmed=false;
    if(live||recitation.querySelector(".nurani-live,.nurani-starting")){clearReciterHighlight();return;}
    if(reciterRepeatMode==="linked"){
      const practice=linkedPractice;
      const stage=practice?.stages[practice.position];
      if(!stage||practice.done)return;
      if(reciterPass<stage.plays){
        reciterPass++;seekReciter(practice.index,true);
      }else if(practice.position+1<practice.stages.length){
        practice.position++;reciterPass=1;activateLinkedStage(true);
      }else{
        practice.done=true;seekReciter(practice.index,false);
        playCaption.textContent="Linked practice complete. Repeat the whole ayah when you’re ready.";
      }
      return;
    }
    const next=nextReciterPass(reciterRepeatMode,repeatLimit(),playingIndex,reciterPass,playlist.length);
    reciterPass=next.pass;
    seekReciter(next.index,!next.done);
    if(next.done){
      playNow.textContent=playLabel();
      playCaption.textContent=reciterRepeatMode==="off"?"Reciter passage finished.":"Repeat practice completed · "+reciterRepeatTotal+" plays.";
      repeatProgress.textContent="Completed · "+(reciterRepeatMode==="off"?"one passage":reciterRepeatTotal+" plays"+(reciterRepeatMode==="each"?" per ayah":""));
    }
  };
  function updateMeter(analyser,stopAt) {
    const buffer=new Uint8Array(analyser.fftSize);
    const measure=()=>{
      if(!stopAt())return;
      analyser.getByteTimeDomainData(buffer);
      let power=0;
      for(let i=0;i<buffer.length;i++){
        const x=(buffer[i]-128)/128;power+=x*x;
      }
      const rms=Math.sqrt(power/buffer.length);
      meterFill.style.width=Math.min(100,Math.floor(rms*800))+"%";
      meterAnimation=requestAnimationFrame(measure);
    };
    measure();
  }
  let watchdog=null,restartHandle=null;
  function clearTimers(){
    if(watchdog!==null)clearTimeout(watchdog);
    if(restartHandle!==null)clearTimeout(restartHandle);
    watchdog=restartHandle=null;
  }
  async function stopLive(){
    recordHint.textContent="🎙 Start live word tracking";
    live=false;starting=false;micButton.disabled=true;clearTimers();
    try{if(cleanupLive)await cleanupLive()}catch(_){}
    cleanupLive=null;
    micButton.disabled=false;
    micButton.textContent="🎙 Start listening";
    micButton.classList.remove("am-danger");
    micButton.classList.add("am-primary");
    wordNodes[acousticCursor]?.classList.remove("am-acoustic-cursor");
    acousticCursor=-1;
    updateMatchCount();
    renderAudioCues();
    wordNodes.forEach(el=>el.classList.remove("am-active"));
    engineSelect.disabled=false;
    setStatus("Listening stopped.");
    coaching.hidden=true;
  }
  async function browserLive(){
    const BrowserSpeech=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!BrowserSpeech)throw new Error("This browser does not support Arabic speech recognition. Use the recorded audio review below instead.");
    const apple=/iPad|iPhone|iPod/.test(navigator.userAgent)||
      (navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
    const r=new BrowserSpeech();
    r.lang="ar-SA";r.continuous=!apple;r.interimResults=true;r.maxAlternatives=1;
    let closed=false,received=false,started=0,cursor=Math.max(0,confirmedWord+1);
    let phraseBuffer=[];
    function armWatchdog(){
      if(watchdog!==null)clearTimeout(watchdog);
      watchdog=setTimeout(()=>{
        if(!closed&&!received){
          setStatus("Safari returned no speech results. Select Cloud Live or use recorded review.","error");
          transcript.textContent="No words recognised. This is a browser limitation, not evidence of a recitation mistake.";
        }
      },11500);
    }
    r.onstart=()=>{
      started++;setStatus("Microphone connected · waiting for Arabic speech...","active");armWatchdog();
    };
    r.onspeechstart=()=>setStatus("Speech detected · matching Qur'an words...","active");
    r.onresult=e=>{
      if(closed||!live||!audio.paused)return;
      received=true;
      if(watchdog!==null){clearTimeout(watchdog);watchdog=null}
      let final="",interim="";
      for(let i=e.resultIndex;i<e.results.length;i++){
        const item=e.results[i],v=item?.[0]?.transcript||"";
        if(item.isFinal)final+=" "+v;else interim+=" "+v;
      }
      let idx=-1;
      if(final.trim()){
        phraseBuffer.push(...normalized(final).split(" ").filter(Boolean));
        const result=matchFinalTokens(phraseBuffer,cursor);
        cursor=result.cursor;
        if(result.matched)idx=cursor-1;
      }
      if(interim.trim()||idx<0||phraseBuffer.length){
        previewTranscript([...phraseBuffer,...normalized(interim).split(" ").filter(Boolean)],cursor);
      }
      const heard=(final+" "+interim).trim();
      if(heard)transcript.textContent="Recognised Arabic (approximate): "+heard.slice(0,180);
      setStatus(idx>=0?"Following your recitation · "+Math.round(100*confirmedIndices.size/Math.max(1,words.length))+"% of passage":
        currentWord>=0?"Following provisional transcript · pronunciation ungraded":"Listening for a complete word…","active");
    };
    r.onerror=e=>{
      const err=e.error||"unknown";
      if(closed)return;
      setStatus(err==="no-speech"?"No clear speech heard. Try a short ayah.":
        "Speech recognition error: "+err+". Try Cloud Live or recorded review.", "error");
      if(err==="service-not-allowed"){
        closed=true;
        setStatus("Safari blocked its speech-recognition service. Your microphone works; choose Cloud Live (requires a configured Gemini API key).","error");
        micMessage.textContent="Safari service-not-allowed is not a Tajweed error. Select Cloud Live or use the recorded-audio review.";

      } else if(["not-allowed","audio-capture","language-not-supported"].includes(err)){
        closed=true;
      }
    };
    r.onend=()=>{
      clearTimers();
      if(closed){
        // Keep the actual Safari error visible instead of overwriting it
        // with the generic "Listening stopped" message.
        live=false;starting=false;engineSelect.disabled=false;clearTimers();
        cleanupLive=null;
        micButton.disabled=false;
        recordHint.textContent="🎙 Start live word tracking";
        micButton.textContent="🎙 Restart listener";
        micButton.classList.remove("am-danger");
        micButton.classList.add("am-primary");
        return;
      }
      if(started>=4&&!received){
        closed=true;
        setStatus("Safari ended recognition repeatedly without returning words. Use recorded review.","error");
        void stopLive();return;
      }
      restartHandle=setTimeout(()=>{
        if(closed||!live)return;
        try{r.start()}catch(e){setStatus("Could not restart speech recognition: "+String(e.message),"error");closed=true;void stopLive()}
      },520);
    };
    r.start();
    cleanupLive=async()=>{
      closed=true;clearTimers();
      try{r.abort()}catch(_){}
      r.onstart=r.onresult=r.onerror=r.onend=null;
    };
  }

  // Gemini Live transcription. Unlike WebKit SpeechRecognition this captures
  // real microphone samples and streams 16 kHz PCM to a dedicated STT model.
  // Permanent API keys never reach this component. A token lasts one session.
  const cloudSession=D.cloudSession||null;
  function tokenConsumed(){
    if(!cloudSession?.id)return true;
    try{return sessionStorage.getItem("amuallim:used-live:"+cloudSession.id)==="yes"}catch(_){return false}
  }
  async function requestCloudToken(){
    if(!D.cloudAvailable)throw Error("GEMINI_API_KEY is not configured in Streamlit secrets.");
    if(typeof component.setTriggerValue!=="function")throw Error("Streamlit live connection bridge is unavailable.");
    // Ask the device for microphone access while handling the actual button click.
    // This is necessary on iPads where permission may require a direct gesture.
    if(!navigator.mediaDevices?.getUserMedia)throw Error("Microphone capture is unavailable. Open the app via HTTPS in Safari.");
    setStatus("Requesting microphone permission...","active");
    const testStream=await navigator.mediaDevices.getUserMedia({audio:true});
    testStream.getTracks().forEach(t=>t.stop());
    const id=String(Date.now())+"-"+Math.random().toString(36).slice(2,8);
    micButton.textContent="Connecting securely...";
    setStatus("Requesting a one-session cloud transcription token...","active");
    try{sessionStorage.setItem("amuallim:pendingCloudRequest",id)}catch(_){}
    component.setTriggerValue("request_cloud",{
      id, tab:currentTab==="cover"?"cover":"read",
      cursor:confirmedWord
    });
  }
  function floatToPcm16Base64(input,originalRate){
    // Resample mono floats to 16,000 Hz using linear interpolation.
    // AudioContext sampleRate commonly differs from 16 kHz on iPad.
    const ratio=originalRate/16000;
    const outLen=Math.max(1,Math.floor(input.length/ratio));
    const bytes=new Uint8Array(outLen*2);
    for(let i=0;i<outLen;i++){
      const position=i*ratio;
      const a=Math.min(input.length-1,Math.floor(position));
      const b=Math.min(input.length-1,a+1);
      const f=position-a;
      const sample=Math.max(-1,Math.min(1,input[a]*(1-f)+input[b]*f));
      const value=sample<0?Math.round(sample*32768):Math.round(sample*32767);
      bytes[i*2]=value&255;
      bytes[i*2+1]=(value>>8)&255;
    }
    let binary="";
    for(let i=0;i<bytes.length;i++)binary+=String.fromCharCode(bytes[i]);
    return btoa(binary);
  }
  async function cloudLive(){
    if(!cloudSession?.token || tokenConsumed()){
      throw Error("The session token is missing or already used. Press Start to request a new one.");
    }
    if(!navigator.mediaDevices?.getUserMedia){
      throw Error("Microphone capture is unavailable on this browser.");
    }
    const token=cloudSession.token;
    try{sessionStorage.setItem("amuallim:used-live:"+cloudSession.id,"yes")}catch(_){}
    let socket=null,stream=null,audioContext=null,source=null,processor=null,mute=null;
    let closed=false,gotTranscript=false,maxRms=0;
    let cursor=Math.max(0,confirmedWord+1);
    let cloudAccum=[];
    let lastCloudFinal=[];
    let watchdogId=null;
    let cancelSetup=null;
    const cleanup=async()=>{
      closed=true;
      cancelSetup?.();
      if(watchdogId!==null)clearTimeout(watchdogId);
      try{if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify({realtimeInput:{audioStreamEnd:true}}))}catch(_){}
      try{processor && (processor.onaudioprocess=null)}catch(_){}
      try{source?.disconnect()}catch(_){}
      try{processor?.disconnect()}catch(_){}
      try{mute?.disconnect()}catch(_){}
      try{stream?.getTracks().forEach(t=>t.stop())}catch(_){}
      try{await audioContext?.close()}catch(_){}
      try{socket?.close(1000,"User stopped recording")}catch(_){}
      meterFill.style.width="0%";
    };
    cleanupLive=cleanup;
    const parseSpeech=(spoken,final)=>{
      const phrase=String(spoken||"").trim();
      if(closed||!live||!audio.paused||!phrase)return;
      // Arabic script check: Gemini may occasionally hallucinate a Hindi,
      // Japanese or other-language transcript despite Arabic recitation.
      const arabicLetters=(phrase.match(/[\u0621-\u064A]/g)||[]).length;
      const scriptLetters=(phrase.match(/[^\s\d\p{P}\p{S}]/gu)||[]).length;
      if(scriptLetters>0 && arabicLetters/Math.max(1,scriptLetters)<0.55){
        transcript.textContent="Incorrect transcription language: "+phrase.slice(0,160);
        setStatus("Cloud returned non-Arabic text. Waiting for Arabic Qur'an recognition; no words marked.","error");
        return;
      }
      gotTranscript=true;
      if(watchdogId!==null){clearTimeout(watchdogId);watchdogId=null}
      transcript.textContent=(final?"Recognised: ":"Listening: ")+phrase.slice(0,230);
      // Cloud responses often contain a full phrase. Never confirm only its
      // final word: process each consecutive word and preserve intermediate
      // progress. Partial transcripts may overlap previously heard words.
      const tokens=normalized(phrase).split(" ").filter(Boolean);
      if(!final){
        previewTranscript([...cloudAccum,...tokens],cursor);
        setStatus("Following provisional transcript · pronunciation ungraded","active");
        return;
      }
      // Some transcription services resend their cumulative final words.
      // Strip *only* exact, already-received overlaps before buffering the
      // next phrase; repeated identical events must not manufacture progress.
      let overlap=0;
      const max=Math.min(lastCloudFinal.length,tokens.length);
      for(let n=max;n>0;n--){
        if(lastCloudFinal.slice(-n).every((token,i)=>token===tokens[i])){
          overlap=n;break;
        }
      }
      let fresh=tokens.slice(overlap);
      if(lastCloudFinal.length>=tokens.length &&
         tokens.every((token,i)=>token===lastCloudFinal[i]))fresh=[];
      lastCloudFinal=tokens;
      if(!fresh.length)return;
      cloudAccum.push(...fresh);
      const result=matchFinalTokens(cloudAccum,cursor);
      cursor=result.cursor;
      if(!result.matched)previewTranscript(cloudAccum,cursor);
      setStatus(result.matched?"Phrase matched · "+liveCount.textContent+" words":
        "Arabic heard · waiting for a complete phrase","active");
    };
    setStatus("Connecting to Gemini's live transcription service...","active");
    const url="wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token="+encodeURIComponent(token);
    socket=new WebSocket(url);
    await new Promise((resolve,reject)=>{
      let setupStarted=false,settled=false;
      const handshakeTimeout=setTimeout(()=>{
        if(!settled){settled=true;reject(Error("Cloud connection timed out. Check network access."))}
      },18000);
      cancelSetup=()=>{
        clearTimeout(handshakeTimeout);
        if(!settled){settled=true;resolve()}
      };
      const fail=e=>{
        if(!settled){
          settled=true;
          clearTimeout(handshakeTimeout);
          reject(e instanceof Error?e:Error(String(e)));
        }
      };
      socket.onopen=()=>{
        socket.send(JSON.stringify({
          setup:{
            model:"models/gemini-3.5-transcribe-live",
            generationConfig:{responseModalities:["TEXT"]},
            // Force Arabic recognition instead of automatic multilingual detection.
            inputAudioTranscription:{languageCodes:["ar"]}
          }
        }));
      };
      socket.onmessage=async event=>{
        if(closed)return;
        let payload;
        try{payload=JSON.parse(typeof event.data==="string"?event.data:await event.data.text())}
        catch(_){return}
        if(closed)return;
        if(payload.error){
          fail(Error("Gemini Live response: "+String(payload.error.message||"Invalid session")));
          setStatus("Live transcription error: "+String(payload.error.message||"Invalid session"),"error");
          return;
        }
        if(payload.setupComplete || payload.setup_complete){
          if(setupStarted)return;
          setupStarted=true;clearTimeout(handshakeTimeout);
          try{
            stream=await navigator.mediaDevices.getUserMedia({
              audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},
              video:false
            });
            if(closed){
              stream.getTracks().forEach(track=>track.stop());
              return;
            }
            audioContext=new (window.AudioContext||window.webkitAudioContext)();
            await audioContext.resume();
            if(closed)return;
            source=audioContext.createMediaStreamSource(stream);
            processor=audioContext.createScriptProcessor(4096,1,1);
            mute=audioContext.createGain();
            mute.gain.value=0;
            source.connect(processor);processor.connect(mute);mute.connect(audioContext.destination);
            processor.onaudioprocess=evt=>{
              if(closed || socket.readyState!==WebSocket.OPEN)return;
              const samples=evt.inputBuffer.getChannelData(0);
              evt.outputBuffer.getChannelData(0).fill(0);
              let energy=0;
              for(let i=0;i<samples.length;i++)energy+=samples[i]*samples[i];
              const rms=Math.sqrt(energy/samples.length);
              maxRms=Math.max(maxRms,rms);
              meterFill.style.width=Math.min(100,Math.floor(rms*850))+"%";
              if(socket.bufferedAmount>512000) {
                micText.textContent="Network is catching up with the audio stream.";
                return;
              }
              socket.send(JSON.stringify({
                realtimeInput:{audio:{
                  mimeType:"audio/pcm;rate=16000",
                  data:floatToPcm16Base64(samples,audioContext.sampleRate)
                }}
              }));
            };
            micText.textContent="Cloud microphone is streaming. Recite a short passage clearly.";
            setStatus("Live microphone streaming · waiting for Arabic transcript...","active");
            watchdogId=setTimeout(()=>{
              if(closed||gotTranscript)return;
              setStatus(maxRms>0.012
                ? "Voice audio is being captured, but Gemini has not returned a transcript yet. Try a short pause or restart."
                : "The microphone connection is open but little sound is reaching it. Check Safari microphone permission.","error");
            },14000);
            settled=true;
            resolve();
          }catch(e){fail(Error("Microphone access after cloud connection failed: "+String(e?.message||e)))}
          return;
        }
        const content=payload.serverContent || payload.server_content;
        if(content){
          const interim=content.interimInputTranscription||content.interim_input_transcription;
          const finalized=content.inputTranscription||content.input_transcription;
          if(interim?.text)parseSpeech(interim.text,false);
          if(finalized?.text)parseSpeech(finalized.text,true);
        }
      };
      socket.onerror=()=>{
        if(!closed){
          fail(Error("Gemini Live WebSocket could not connect."));
          setStatus("Cloud connection failed. Check your API access and internet connection.","error");
        }
      };
      socket.onclose=event=>{
        if(!closed){
          fail(Error("Gemini Live closed: "+event.code+" "+(event.reason||"")));
          setStatus("Cloud transcription session ended ("+event.code+"). Start a new session to continue.","error");
          live=false;engineSelect.disabled=false;
          micButton.disabled=false;
          micButton.textContent="🎙 Start new session";
          micButton.classList.add("am-primary");
          micButton.classList.remove("am-danger");
          void cleanup();
        }
      };
    }).catch(async error=>{
      await cleanup();cleanupLive=null;
      throw error;
    });
  }

  // The current @tilawa/core 1.0 preview uses createTilawa(), not
  // the legacy createTilawaSession() SDK. Import once on page mount so
  // prepareMicrophone() can be called synchronously in the iPad tap handler.
  let sdkPromise=null,tilawaSdkReady=null;
  function loadSdk(){
    if(!sdkPromise){
      sdkPromise=loadNuraniSpeechSdk().then(mod=>{
        if(typeof mod.createTilawa!=="function"||typeof mod.prepareMicrophone!=="function")
          throw Error("Quran recognition SDK unavailable");
        tilawaSdkReady=mod;
        return mod;
      }).catch(error=>{sdkPromise=null;throw error});
    }
    return sdkPromise;
  }
  let sharedQuranEngine=null, sharedQuranEnginePromise=null;
  const engineAbort=new AbortController();
  async function ensureQuranEngine(purpose){
    if(sharedQuranEngine)return sharedQuranEngine;
    if(sharedQuranEnginePromise)return sharedQuranEnginePromise;
    sharedQuranEnginePromise=(async()=>{
      const sdk=tilawaSdkReady||await loadSdk();
      const created=await sdk.createTilawa({
        tier:"lite",
        providers:["wasm"],threads:1,signal:engineAbort.signal,
        onProgress:p=>{
          const stage=p.stage==="model"?"speech model":
            p.stage==="reference"?"Quran reference":"warm-up";
          const fraction=Number.isFinite(p.fraction)?Math.round(p.fraction*100):0;
          if(purpose==="live"){
            setStatus("Loading on-device Quran "+stage+" · "+fraction+"%","active");
          }else if(purpose==="reciter"&&!live){
            repeatHelp.textContent="Preparing audio-aware reciter following · "+
              stage+" "+fraction+"% (playback remains available)";
          }
        }
      });
      if(engineAbort.signal.aborted){
        await created.dispose();
        throw Error("The component was closed");
      }
      sharedQuranEngine=created;
      return created;
    })().catch(e=>{
      sharedQuranEnginePromise=null;
      throw e;
    });
    return sharedQuranEnginePromise;
  }
  function warmMemorisationModel(){
    // Reuse the same promise on Start. Warming never opens the microphone.
    if(navigator.connection?.saveData)return;
    void ensureQuranEngine("memorise").catch(()=>{});
  }
  function onDevice(){return engineSelect.value==="local"||engineSelect.value==="vowels"}
  function prepareSelectedListener(){
    if(!onDevice())return;
    micText.textContent="Loading the on-device listener…";
    loadSdk().then(()=>{
      if(typeof mountRecitation!=="function"&&currentTab==="cover"&&engineSelect.value==="local")warmMemorisationModel();
      if(!live&&onDevice())micText.textContent="On-device listener ready. Tap Start listening.";
    }).catch(()=>{
      if(!live&&onDevice())micText.textContent="On-device listener unavailable. Tap Start to retry.";
    });
  }
  engineSelect.onchange=()=>{
    updateMatchCount();
    clearVowelReview();
    if(onDevice()){
      micMessage.textContent=engineSelect.value==="vowels"?"Recite one word or a short phrase. Stop to see possible vowel sounds. Audio stays on this device.":"Audio stays on this device while using the Qur’an listener.";
      prepareSelectedListener();
    }else{
      micText.textContent="Tap Start listening to use the selected transcription service.";
      micMessage.textContent=engineSelect.value==="cloud"?"Cloud transcription streams your microphone audio to Gemini.":
        "Your browser provides Arabic transcription and may use its speech service.";
    }
  };
  prepareSelectedListener();
  function stopVowelPlayback(){
    if(vowelPlayback){
      const context=vowelPlayback;
      vowelPlayback=null;
      void context.close().catch(()=>{});
    }
  }
  function clearVowelReview(){
    stopVowelPlayback();
    vowelReport.replaceChildren();
  }
  async function replayVowel(pcm,time,button){
    const first=Math.max(0,Math.floor((time-0.35)*16000));
    const last=Math.min(pcm.length,Math.ceil((time+0.45)*16000));
    return replaySamples(pcm,first,last,button);
  }
  async function replaySamples(pcm,first,last,button){
    stopVowelPlayback();
    if(!audio.paused)audio.pause();
    if(first>=last)return;
    let context;
    try{
      context=new (window.AudioContext||window.webkitAudioContext)();
      vowelPlayback=context;
      await context.resume();
      if(vowelPlayback!==context)return;
      const buffer=context.createBuffer(1,last-first,16000);
      buffer.getChannelData(0).set(pcm.subarray(first,last));
      const player=context.createBufferSource();
      player.buffer=buffer;
      player.connect(context.destination);
      player.onended=()=>{if(vowelPlayback===context)stopVowelPlayback()};
      player.start();
    }catch(_){
      if(context&&vowelPlayback!==context)return;
      stopVowelPlayback();
      button.textContent="Playback unavailable";
    }
  }
  function showVowels(evidence,pcm){
    const names=new Map([["َ","Fatḥah /a/"],["ِ","Kasrah /i/"],["ُ","Ḍammah /u/"]]);
    const list=CE("ol","");
    for(const chunk of evidence){
      for(const phone of chunk.phonemes){
        const name=names.get(phone.p);
        if(!name)continue;
        const time=phone.start*chunk.frameMs/1000;
        if(!Number.isFinite(time)||time<0||time>=pcm.length/16000)continue;
        // A display threshold only; decoder scores are not calibrated correctness probabilities.
        const supported=Number.isFinite(phone.conf)&&phone.conf>=0.80&&phone.conf<=1;
        const label=supported?name:"Vowel unclear";
        const row=CE("li","",label+" · "+time.toFixed(2)+" s");
        const replay=btn("Hear clip","am-button");
        replay.setAttribute("aria-label","Hear your recitation around "+time.toFixed(2)+" seconds");
        replay.onclick=()=>replayVowel(pcm,time,replay);
        row.appendChild(replay);
        list.appendChild(row);
      }
    }
    clearVowelReview();
    if(!list.childNodes.length){
      vowelReport.textContent="No short vowel resolved in this recording.";
      return;
    }
    append(vowelReport,CE("p","","Possible short vowels in recording order. Tap Hear clip to hear the surrounding sounds in your recording. Weak predictions appear as “Vowel unclear”. The listener can miss vowels or misidentify even a strong prediction."),list);
  }
  async function vowelLive(prepared){
    let engine,session,mic,timer,closed=false,failed=false;
    const pcm=new Float32Array(12*16000);
    let recorded=0;
    const cleanup=async()=>{
      if(closed)return;
      closed=true;
      clearTimeout(timer);
      try{
        if(mic){
          await mic.stop();
          if(!failed&&!engineAbort.signal.aborted)showVowels(session.evidence(),pcm.subarray(0,recorded));
        }
      }catch(_){vowelReport.textContent="Vowel review could not finish. Try another short recording."}
      finally{
        prepared.release();
        session?.dispose();
        await engine?.dispose();
      }
    };
    cleanupLive=cleanup;
    try{
      setStatus("Loading the on-device vowel listener…","active");
      engine=await tilawaSdkReady.createTilawa({tier:"lite",providers:["wasm"],threads:1,
        recordEvidence:true,signal:engineAbort.signal});
      if(closed){await engine.dispose();return}
      session=engine.startFreeRecitation();
      session.onAudio((samples,startMs)=>{
        const offset=Math.round(startMs*16);
        if(offset<0||offset>=pcm.length)return;
        const part=samples.subarray(0,pcm.length-offset);
        pcm.set(part,offset);
        recorded=Math.max(recorded,offset+part.length);
      });
      mic=await engine.listen(session,{prepared,vad:false,onError:()=>{
        failed=true;
        vowelReport.textContent="Audio analysis was interrupted. Try recording again.";
        if(!closed)void stopLive();
      }});
      if(closed){await mic.stop();return}
      setStatus("Recite now · vowel review stops after 12 seconds.","active");
      timer=setTimeout(()=>{if(!closed)void stopLive()},12000);
    }catch(error){failed=true;await cleanup();throw error}
  }
  async function localLive(prepared){
    // prepareMicrophone() is invoked synchronously in the button event, before
    // asynchronous model downloads, to preserve Safari's user gesture.
    if(!prepared)throw Error("The Quran microphone was not prepared. Tap Start again.");
    setStatus("Loading Quran-specific model · first download may be 25 MB on iPad...","active");
    let engine=null,session=null,mic=null,disposed=false;
    const cleanup=async()=>{
      if(disposed)return;
      disposed=true;
      try{prepared.release()}catch(_){}
      try{
        const finalEvents=mic?await mic.stop():[];
        // A final decoder pass may withdraw a previously displayed cue.
        let changed=false;
        for(const event of finalEvents||[]){
          if(event.type==="checker"&&(event.state==="resolved"||event.state==="uncertain")){
            if(audioCues.delete(event.id))changed=true;
          }
        }
        if(changed)renderAudioCues();
      }catch(_){}
      try{session?.dispose()}catch(_){}
      meterFill.style.width="0%";
    };
    cleanupLive=cleanup;
    try{
      engine=await ensureQuranEngine("live");
      if(disposed)return;
      session=engine.startMemorization(
        {surah:Number(meta.s),fromAyah:Number(meta.a),toAyah:Number(meta.end)},
        // Preserve SDK-default confidence: lowering it would increase false
        // pronunciation warnings without teaching the model subtle vowels.
        {confirm:{after:"next-word"},minConfidence:0.60}
      );
      // Keep a bounded window in session-clock samples. Copy a clip only when
      // a suggestion has a recent, independently located occurrence of its word.
      const recent=[];
      const locatedAt=new Map();
      session.onAudio?.((samples,startMs)=>{
        if(disposed||!samples.length)return;
        const start=Math.round(startMs*16);
        const end=start+samples.length;
        recent.push({start,end,samples});
        while(recent.length&&recent[0].end<=end-16*16000)recent.shift();
      });
      function nearbyClip(index){
        const at=locatedAt.get(index);
        if(!Number.isFinite(at)||!recent.length)return null;
        const from=Math.max(0,Math.round(at*16)-24000);
        const to=Math.min(Math.round(at*16)+3200,recent[recent.length-1].end);
        if(from<recent[0].start||to<=from||to<Math.round(at*16))return null;
        const clip=new Float32Array(to-from);
        let written=0;
        for(const block of recent){
          const a=Math.max(from,block.start),b=Math.min(to,block.end);
          if(b<=a)continue;
          if(a!==from+written)return null;
          clip.set(block.samples.subarray(a-block.start,b-block.start),written);
          written+=b-a;
        }
        return written===clip.length?clip:null;
      }
      const counts=Array.isArray(D.trackWordCounts)?D.trackWordCounts:[];
      // Precompute verse offsets once; recognition events can arrive rapidly.
      const verseOffsets=[0];
      for(const count of counts)verseOffsets.push(verseOffsets[verseOffsets.length-1]+Number(count||0));
      const globalIndex=location=>{
        const surah=Number(location?.surah),ayah=Number(location?.ayah);
        const word=Number(location?.word);
        const verseIndex=ayah-Number(meta.a);
        if(!Number.isInteger(ayah)||surah!==Number(meta.s)||verseIndex<0||verseIndex>=counts.length)return -1;
        if(!Number.isInteger(word)||word<1||word>Number(counts[verseIndex]))return -1;
        return verseOffsets[verseIndex]+word-1;
      };
      // Fast-recitation tracking is independent of the memorisation cursor:
      // a recogniser may emit one locked event for several spoken words.
      // Skipped positions are UNKNOWN, never silently marked correct or wrong.
      function clearCursor(){
        wordNodes[acousticCursor]?.classList.remove("am-acoustic-cursor");
        acousticCursor=-1;
        currentWord=-1;
      }
      session.subscribe(event=>{
        if(!live||disposed||!event)return;
        if(event.type==="checker"){
          if(typeof event.id!=="string"||!event.id)return;
          if(event.state==="resolved"||event.state==="uncertain"){
            if(audioCues.delete(event.id))renderAudioCues();
            return;
          }
          const index=globalIndex(event.location);
          const label=cueLabels.get(event.errorClass);
          if(event.state!=="confirmed"||!label||!Number.isFinite(event.confidence)||event.confidence<0.60||
             !words[index]||!words[acousticCursor])return;
          // Confirmation may arrive several ayahs after the affected word.
          const previous=audioCues.get(event.id);
          if(previous?.index===index&&previous.label===label)return;
          const clip=event.errorClass==="wrong_word"&&audioCues.size<24?nearbyClip(index):null;
          audioCues.set(event.id,{index,label,clip});
          renderAudioCues();
          return;
        }
        if(event.type==="position"){
          // The SDK ranks alternatives best first, including out-of-passage
          // matches. Never substitute a weaker candidate inside the selection.
          const best=event.observed?.[0];
          const idx=globalIndex(best?.word);
          if(event.state!=="locked"||idx<0||event.hold){
            clearCursor();
            updateMatchCount();
            setStatus(event.state==="locked"&&idx<0?"Heard a different passage · check your selection":
              "Listening for a clear location…","active");
            return;
          }
          if(Number.isFinite(event.timeMs))locatedAt.set(idx,event.timeMs);
          if(acousticCursor!==idx){
            clearCursor();
            acousticCursor=currentWord=idx;
            updateMatchCount();
            wordNodes[idx]?.classList.add("am-acoustic-cursor");
            wordNodes[idx]?.scrollIntoView({behavior:"instant",block:"nearest",inline:"nearest"});
          }
          setStatus("Following ayah "+best.word.ayah+" · word "+best.word.word,"active");
        }
      });
      let lastMeterUpdate=0;
      mic=await engine.listen(session,{
        prepared,
        onLevel:db=>{
          if(disposed)return;
          const now=Date.now();
          if(now-lastMeterUpdate<70)return; // at most ~14 paint updates/sec
          lastMeterUpdate=now;
          const level=Number.isFinite(db)?Math.min(100,Math.max(0,(db+65)*1.8)):0;
          meterFill.style.width=level+"%";
          if(level<4 && now-lastCoachingAt>8500)coach("🎙 I can’t hear you clearly. Move a little closer to the microphone.","guide");
        },
        onError:error=>{
          if(disposed)return;
          setStatus("Quran model inference failed: "+String(error?.message||error),"error");
          void stopLive();
        }
      });
      if(disposed){await mic.stop();return}
      micText.textContent="On-device Quran recognition active · no recitation audio sent to Gemini.";
      setStatus("Quran model listening. Begin reciting the displayed ayahs...","active");
      coach("Recite naturally. The dashed gold outline follows the word the listener locates.","guide");
    }catch(error){
      await cleanup();
      cleanupLive=null;
      throw error;
    }
  }
  micButton.onclick=async()=>{
    if(live){await stopLive();return}
    if(starting)return;
    starting=true;micButton.disabled=true;
    setStatus("Preparing microphone...","idle");
    let preparedLocalMic=null;
    try{
      if(!audio.paused)audio.pause();
      if(onDevice()){
        if(!tilawaSdkReady){
          await loadSdk();
          micText.textContent="On-device listener ready.";
          setStatus("Tap Start listening to open the microphone.");
          micButton.disabled=false;
          return;
        }
        // MUST precede every await in this click handler for iPad Safari.
        preparedLocalMic=tilawaSdkReady.prepareMicrophone();
      }
      if(engineSelect.value==="cloud" && (!cloudSession?.token || tokenConsumed())){
        await requestCloudToken();
        return;
      }
      transcript.textContent="";
      engineSelect.disabled=true;
      clearAudioCues();
      clearVowelReview();
      live=true;
      if(engineSelect.value==="cloud")await cloudLive();
      else if(engineSelect.value==="vowels")await vowelLive(preparedLocalMic);
      else if(engineSelect.value==="local")await localLive(preparedLocalMic);
      else await browserLive();
      if(!live)return;
      recordHint.textContent="■ Stop live word tracking";
      micButton.textContent="■ Stop listening";
      micButton.classList.remove("am-primary");
      micButton.classList.add("am-danger");
      micButton.disabled=false;
    }catch(e){
      try{preparedLocalMic?.release()}catch(_){}
      live=false;engineSelect.disabled=false;
      setStatus("Live tracking unavailable: "+String(e?.message||e),"error");
      micButton.textContent="🎙 Retry listening";
      micButton.disabled=false;
      micButton.classList.add("am-primary");
    }finally{starting=false}
  };
  selectTab(currentTab);
  if(showTransliteration&&!referenceTask)void getPassageReference().catch(()=>{});
  let pendingCloudRequest=null;
  try{pendingCloudRequest=sessionStorage.getItem("amuallim:pendingCloudRequest")}catch(_){}
  if(cloudSession?.token && !tokenConsumed() &&
      pendingCloudRequest===cloudSession.id){
    // Only a freshly requested Cloud session may override the Quran listener.
    // An old token retained by Streamlit must never silently start Gemini.
    try{sessionStorage.removeItem("amuallim:pendingCloudRequest")}catch(_){}
    engineSelect.value="cloud";
    engineSelect.onchange();
    Promise.resolve().then(()=>{if(!live&&!starting)void micButton.onclick()});
  }
  return ()=>{
    reciterDisposed=true;reciterEndArmed=false;audio.loop=false;audio.onended=null;
    reciterAbort.abort();releaseSection();releaseLinkedPractice();decodedTrack=null;
    document.removeEventListener("visibilitychange",resumeVisiblePlayback);
    disposeRecitation?.();
    clearTimeout(revealTimer);
    prayerRoom.dispose();
    journeyPlanner.dispose();
    clearVowelReview();
    live=false;clearTimers();
    try{if(cleanupLive)void cleanupLive()}catch(_){}
    try{audio.pause()}catch(_){}
    stopPlaybackFollow();
    engineAbort.abort();
    if(sharedQuranEngine)void sharedQuranEngine.dispose();
    try{micStream?.getTracks().forEach(t=>t.stop())}catch(_){}
    try{void micContext?.close()}catch(_){}
    if(meterAnimation)cancelAnimationFrame(meterAnimation);
  };
}
