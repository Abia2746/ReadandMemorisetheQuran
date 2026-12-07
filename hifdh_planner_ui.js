/* Noor's Hifdh journey — original, editable, client UI.
 * Rewards and completion state remain server-authoritative.
 * Reminders are calendar exports; no false background push promises.
 */
function attachHifdhJourney(component,D,ui){
  const {panel,stage,CE,btn,append,tabBtns,navigate}=ui;
  const state=D.hifdhPlan||{},config=state.config||{};
  const saved=Boolean(state.configured);
  const days=new Set(config.weekdays||[0,1,2,3,4,5]);
  let alertTimer=null,focusBypassed=false;
  const root=CE("section","am-hifdh");
  if(typeof panel.prepend==="function")panel.prepend(root);
  else panel.appendChild(root);
  const header=CE("div","am-hifdh-heading");
  append(header,CE("div","am-hifdh-overline","Your Qur'an · your pace"),
    CE("h2","","Noor's Hifdh Journey"),
    CE("p","","A gentle, adaptive plan for memorisation, revision and consistency. Shape it around school, family and your daily routine."));
  root.appendChild(header);
  const status=CE("div","am-hifdh-toast",String(D.planMessage||""));
  status.hidden=!D.planMessage;root.appendChild(status);
  const columns=CE("div","am-hifdh-grid"),left=CE("div","am-hifdh-column"),right=CE("div","am-hifdh-column");
  append(columns,left,right);root.appendChild(columns);
  const noor=CE("div","am-hifdh-card am-hifdh-noor");
  const noorHeader=CE("div","am-hifdh-noor-heading");
  const avatar=CE("img","am-hifdh-noor-photo");
  if(D.avatar){avatar.src=D.avatar;avatar.alt="Ustadha Noor, study companion";noorHeader.appendChild(avatar)}
  const noorTitle=CE("div","");
  append(noorTitle,CE("span","am-hifdh-overline","Your learning companion"),
    CE("h3","","A plan with Noor"),CE("span","am-hifdh-pill","Adaptive · Editable"));
  noorHeader.appendChild(noorTitle);noor.appendChild(noorHeader);
  noor.appendChild(CE("p","am-hifdh-noor-message",state.teacher_message||"Assalamu alaikum. Let's plan your next step."));
  noor.appendChild(CE("p","am-hifdh-note","This guidance is calculated from your goals and completed verses, not a certified Hifdh or Tajweed assessment. Some ayahs take much longer than others."));
  left.appendChild(noor);
  const schedule=state.verseReview;
  if(schedule){
    const review=CE("section","am-hifdh-card");
    review.appendChild(CE("h3","","Spaced verse review"));
    const next=schedule.next[0];
    if(next){
      const start=btn("Review "+next.surah+":"+next.ayah,"am-button am-primary");
      start.onclick=()=>send("open_review");
      append(review,CE("p","",schedule.dueCount+" due · oldest first"),start);
    }else{
      const study=btn("Open verse review","am-button");
      study.onclick=()=>navigate("review");
      append(review,CE("p","",schedule.nextDue?"Next review on "+schedule.nextDue+".":"Add an ayah after recalling its words and meaning."),study);
    }
    left.appendChild(review);
  }
  const editor=CE("div","am-hifdh-card");
  append(editor,CE("h3","","Build your personal plan"),
    CE("p","am-hifdh-note","Update your goal or routine at any time. Saved memorisation progress stays intact."));
  const form=CE("div","am-hifdh-form");
  const field=(label,control)=>{
    const wrapper=CE("label","am-hifdh-field");
    append(wrapper,CE("span","",label),control);form.appendChild(wrapper);return wrapper;
  };
  const option=(select,value,label)=>{
    const opt=CE("option","",label);opt.value=String(value);select.appendChild(opt);
  };
  const goal=CE("select","");
  option(goal,"surah","One surah");option(goal,"whole","The whole Qur'an");
  goal.value=config.goal||"surah";field("What would you like to memorise?",goal);
  const surah=CE("select","");
  for(const chapter of state.surahs||[])option(surah,chapter.n,chapter.n+" · "+chapter.name+" ("+chapter.count+" ayahs)");
  surah.value=String(config.surah||2);
  const surahLabel=field("Choose your surah",surah);
  const showSurah=()=>{surahLabel.hidden=goal.value==="whole"};
  goal.onchange=showSurah;showSurah();
  const order=CE("select","");
  option(order,"mushaf","Mushaf order · Al-Fatihah onwards");option(order,"short_first","From An-Nas towards Al-Fatihah");
  order.value=config.order||"mushaf";field("Memorisation order",order);
  const months=CE("select","");
  for(const m of [1,2,3,6,9,12,18,24,30,36,48,60,72,120])
    option(months,m,m<12?m+" months":m%12===0?m/12+" years":m+" months");
  months.value=String(config.months||24);field("When would you like to finish?",months);
  const time=CE("input","");time.type="time";time.value=config.time||"18:30";
  field("Best time for your session",time);
  const newMins=CE("select","");
  for(const m of [10,15,20,25,30,35,40,45,60,75,90,120])option(newMins,m,m+" min");
  newMins.value=String(config.minutes||35);field("New memorisation time",newMins);
  const reviewMins=CE("select","");
  for(const m of [0,5,10,15,20,25,30,40,45,60,75,90,120,150,180])option(reviewMins,m,m+" min");
  reviewMins.value=String(config.review_minutes??15);field("Revision time",reviewMins);
  const newPace=CE("select",""),reviewPace=CE("select","");
  for(let n=1;n<=30;n++)option(newPace,n,n+" min / ayah");
  for(const n of [10,15,20,30,45,60,90,120,180,240,300,420,600])option(reviewPace,n,n<60?n+" sec / ayah":(n/60)+" min / ayah");
  newPace.value=String(config.new_pace||5);reviewPace.value=String(config.review_seconds||45);
  field("Estimated time to learn one ayah",newPace);field("Estimated time to recall one ayah",reviewPace);
  const estimate=CE("p","am-hifdh-note am-hifdh-live-estimate");form.appendChild(estimate);
  function paintEstimate(){
    const total=goal.value==="whole"?6236:Number((state.surahs||[]).find(c=>c.n===Number(surah.value))?.count||0);
    const known=goal.value==="whole"?Number(state.total_memorised||0):(state.inventory||[]).filter(r=>r.surah===Number(surah.value)).reduce((n,r)=>n+r.to-r.from+1,0);
    const left=Math.max(0,total-known),start=new Date((config.start||state.today||new Date().toISOString().slice(0,10))+"T12:00:00Z");
    const deadline=new Date(start);deadline.setUTCDate(1);deadline.setUTCMonth(deadline.getUTCMonth()+Number(months.value));
    const maxDay=new Date(Date.UTC(deadline.getUTCFullYear(),deadline.getUTCMonth()+1,0)).getUTCDate();
    deadline.setUTCDate(Math.min(start.getUTCDate(),maxDay));
    let count=0;const day=new Date((state.today||new Date().toISOString().slice(0,10))+"T12:00:00Z");
    for(let i=0;day<=deadline&&i<3700;i++,day.setUTCDate(day.getUTCDate()+1))if(days.has((day.getUTCDay()+6)%7))count++;
    const required=left?Math.ceil(left/Math.max(1,count)):0,cap=Math.min(30,Math.floor(Number(newMins.value)/Number(newPace.value)));
    estimate.textContent=left+" ayahs remaining · "+count+" study days · "+required+" new ayahs needed per study day. Your estimated capacity: "+cap+". "+(left&&(!count||required>cap)?"Consider extending the deadline or adjusting your routine.":"Revision may reduce this pace.");
  }
  for(const control of [goal,surah,months,newMins,reviewMins,newPace,reviewPace])control.addEventListener("change",paintEstimate);
  const lead=CE("select","");
  for(const m of [0,5,10,15,20,30,45,60])option(lead,m,m===0?"At the start":m+" min beforehand");
  lead.value=String(config.remind_before??10);field("Reminder before study",lead);
  const week=CE("div","am-hifdh-days");
  week.appendChild(CE("span","am-hifdh-form-label","Which days are free?"));
  const weekButtons=CE("div","am-hifdh-weekdays");
  ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].forEach((label,i)=>{
    const button=btn(label,"am-hifdh-day");
    button.setAttribute("aria-pressed",String(days.has(i)));
    button.onclick=()=>{
      if(days.has(i)&&days.size===1){notify("Choose at least one study day.");return}
      days.has(i)?days.delete(i):days.add(i);
      button.setAttribute("aria-pressed",String(days.has(i)));paintEstimate();
    };
    weekButtons.appendChild(button);
  });
  week.appendChild(weekButtons);form.appendChild(week);
  const focus=CE("label","am-hifdh-focus-toggle");
  const check=CE("input","");check.type="checkbox";check.checked=Boolean(config.focus);
  append(focus,check,CE("span","","Focus Companion · gently encourage study before visiting the Prayer Room"));
  form.appendChild(focus);
  form.appendChild(CE("p","am-hifdh-note","Optional, reversible and within Al-Mu'allim only. It cannot lock other iPad apps."));
  const saveBtn=btn(saved?"Save my updated plan":"Create my plan","am-button am-primary am-hifdh-save");
  saveBtn.onclick=()=>send("save",{settings:{
    goal:goal.value,surah:Number(surah.value)||2,months:Number(months.value)||24,
    weekdays:[...days].sort((a,b)=>a-b),time:time.value||"18:30",
    minutes:Number(newMins.value)||35,review_minutes:Number(reviewMins.value),
    remind_before:Number(lead.value),focus:Boolean(check.checked),order:order.value,new_pace:Number(newPace.value),review_seconds:Number(reviewPace.value)
  }});
  form.appendChild(saveBtn);editor.appendChild(form);left.appendChild(editor);paintEstimate();

  const inventory=CE("section","am-hifdh-card am-hifdh-inventory");
  append(inventory,CE("div","am-hifdh-overline","Your existing Hifdh"),CE("h3","","What have you memorised?"),
    CE("p","am-hifdh-note","Add entire surahs or exact ayah ranges. Overlaps are counted once. This is self-reported, not a certificate of mastery."),
    CE("strong","am-hifdh-inventory-total",String(state.total_memorised||0)+" / 6,236 ayahs recorded"));
  const inventoryForm=CE("div","am-hifdh-form");
  const invSurah=CE("select",""),invFirst=CE("input",""),invLast=CE("input",""),invStrength=CE("select","");
  for(const c of state.surahs||[])option(invSurah,c.n,c.n+" · "+c.name+" ("+c.count+")");
  invSurah.value=String(config.surah||2);
  for(const el of [invFirst,invLast]){el.type="number";el.min="1";el.step="1";el.inputMode="numeric";}
  for(const [v,label] of [["weak","Needs rebuilding"],["steady","Mostly retained"],["strong","Confident recall"]])option(invStrength,v,label);
  invStrength.value="steady";
  function invBounds(){const count=Number((state.surahs||[]).find(c=>c.n===Number(invSurah.value))?.count||1);invFirst.max=invLast.max=String(count);invFirst.value="1";invLast.value="1";}
  invSurah.onchange=invBounds;invBounds();
  for(const [label,control] of [["Surah",invSurah],["From ayah",invFirst],["To ayah",invLast],["Current familiarity",invStrength]]){
    const wrapper=CE("label","am-hifdh-field");append(wrapper,CE("span","",label),control);inventoryForm.appendChild(wrapper);
  }
  const whole=btn("Select entire surah","am-button"),addInv=btn("✧ Add memorised passage","am-button am-primary");
  const removeSelected=btn("Remove selected ayahs","am-button am-hifdh-remove");
  const confirmation=CE("div","am-hifdh-remove-confirm");
  confirmation.hidden=true;confirmation.setAttribute("role","group");
  confirmation.setAttribute("aria-label","Confirm removal of memorised passage");
  const question=CE("p","am-hifdh-remove-text");
  const confirmActions=CE("div","am-hifdh-actions");
  const cancel=btn("Cancel","am-button"),confirmRemove=btn("Confirm removal","am-button am-hifdh-remove");
  let pendingRemoval=null;
  function cancelRemoval(){pendingRemoval=null;confirmation.hidden=true;}
  cancel.onclick=cancelRemoval;
  confirmRemove.onclick=()=>{
    if(!pendingRemoval)return;
    const target=pendingRemoval;
    cancelRemoval();
    send("remove_inventory",{...target,confirmed:true});
  };
  append(confirmActions,cancel,confirmRemove);
  append(confirmation,question,confirmActions);
  function askRemoval(surah,first,last){
    const chapter=(state.surahs||[]).find(c=>c.n===surah);
    if(!chapter||!Number.isInteger(first)||!Number.isInteger(last)||first<1||last<first||last>chapter.count){
      notify("Select a valid ayah range.");return;
    }
    const count=(state.inventory||[]).filter(r=>r.surah===surah)
      .reduce((n,r)=>n+Math.max(0,Math.min(last,r.to)-Math.max(first,r.from)+1),0);
    if(!count){notify("There are no recorded ayahs in this range.");return;}
    pendingRemoval={surah,first,last};
    question.textContent="Remove "+count+" recorded ayah"+(count===1?"":"s")+" from "+chapter.name+" "+surah+":"+first+(last===first?"":"–"+last)+"? These ayahs will return to your unmemorised list. Other progress stays safe.";
    confirmation.hidden=false;
    if(typeof confirmation.scrollIntoView==="function")confirmation.scrollIntoView({block:"nearest"});
  }
  whole.onclick=()=>{invBounds();invLast.value=invLast.max;cancelRemoval();};
  for(const control of [invSurah,invFirst,invLast])control.addEventListener("change",cancelRemoval);
  addInv.onclick=()=>{const first=Number(invFirst.value),last=Number(invLast.value);
    if(!Number.isInteger(first)||!Number.isInteger(last)||first<1||last<first||last>Number(invLast.max)){notify("Select a valid ayah range.");return;}
    cancelRemoval();send("inventory",{surah:Number(invSurah.value),first,last,strength:invStrength.value});};
  removeSelected.onclick=()=>askRemoval(Number(invSurah.value),Number(invFirst.value),Number(invLast.value));
  append(inventoryForm,whole,addInv,removeSelected);inventory.appendChild(inventoryForm);
  const known=CE("details","am-hifdh-known");
  known.appendChild(CE("summary","","View all memorised passages · "+(state.inventory||[]).length+" ranges"));
  const knownList=CE("div","am-hifdh-known-list");
  for(const r of state.inventory||[]){
    const row=CE("div","am-hifdh-known-row");
    const edit=btn("Edit range","am-button am-hifdh-edit-range");
    edit.setAttribute("aria-label","Edit recorded passage "+r.label);
    edit.onclick=()=>{cancelRemoval();invSurah.value=String(r.surah);invBounds();invFirst.value=String(r.from);invLast.value=String(r.to);
      if(typeof invFirst.focus==="function")invFirst.focus();notify("Adjust the from/to ayahs, then choose Remove selected ayahs.");};
    const remove=btn("Remove","am-button am-hifdh-remove");
    remove.setAttribute("aria-label","Remove recorded passage "+r.label);
    remove.onclick=()=>askRemoval(r.surah,r.from,r.to);
    const actions=CE("div","am-hifdh-known-actions");
    append(actions,edit,remove);append(row,CE("p","",r.label),actions);knownList.appendChild(row);
  }
  if(!knownList.children.length)knownList.appendChild(CE("p","am-hifdh-note","No passages recorded yet."));
  known.appendChild(knownList);inventory.appendChild(known);inventory.appendChild(confirmation);left.insertBefore(inventory,editor);
  const today=CE("div","am-hifdh-card am-hifdh-today");
  append(today,CE("div","am-hifdh-overline","Every day is a fresh beginning"),
    CE("h3","","Today's study plan"));
  const metrics=CE("div","am-hifdh-metrics");
  for(const [label,value] of [
    ["Self-reported",(state.done||0)+" / "+(state.goal_total||0)],
    ["Progress",(state.progress_pct||0)+"%"],
    ["Required pace",String(state.required_ayahs_per_day||0)+" ayahs / day"],
    ["Today’s new target",String(state.recommended_ayahs||0)+" ayahs"],
    ["Review due",String(state.due_count||0)+" ayahs"],
    ["Review capacity",String(state.review_capacity||0)+" ayahs"]
  ]){
    const cell=CE("div","am-hifdh-metric");
    append(cell,CE("strong","",value),CE("span","",label));metrics.appendChild(cell);
  }
  today.appendChild(metrics);
  const track=CE("div","am-hifdh-progress"),bar=CE("div","am-hifdh-progress-fill");
  bar.style.width=Math.max(0,Math.min(100,Number(state.progress_pct)||0))+"%";
  track.appendChild(bar);today.appendChild(track);
  today.appendChild(CE("p","am-hifdh-note","Target: "+(state.deadline||"not set")+" · "+(state.days_left||0)+" planned study days remaining."));
  if(state.overload)today.appendChild(CE("p","am-hifdh-warning",
    "This deadline may require too much per study day, especially for long ayahs. Consider extending your timeline rather than rushing."));
  if(state.maintenance_needed>state.maintenance_capacity)today.appendChild(CE("p","am-hifdh-warning","To revisit your recorded Hifdh within about 30 days, aim for a capacity of "+state.maintenance_needed+" ayahs per study day (currently "+state.maintenance_capacity+"). Adjust your time or pace based on actual recall; this is a minimum maintenance estimate."));
  if(state.unplanned_reviews)today.appendChild(CE("p","am-hifdh-warning",state.unplanned_reviews+" reviews will carry forward. "+(state.revision_priority?"New memorisation has been reduced to protect recall.":"Older due dates remain prioritised.")));
  const steps=CE("div","am-hifdh-steps");
  function step(num,description){
    const row=CE("div","am-hifdh-step");
    append(row,CE("span","am-hifdh-step-num",num),CE("span","",description));
    steps.appendChild(row);
  }
  if(!saved){
    step("✧","Save your plan to see tomorrow's and today's personal ayah targets.");
  }else if(state.finished_today){
    step("✓","Alhamdulillah. Today's plan has been marked complete. Feel free to revise or rest.");
  }else if(!state.study_today){
    step("☾","Today is a rest or catch-up day. You can listen or review without pressure.");
  }else{
    
    step("01","Begin with the scheduled Sabqi and Manzil below. Then listen to a trusted reciter and learn the new passage in small parts.");
    step("03","Recite without hints and review difficult sounds with a qualified teacher.");
  }
  function passageCard(r,kind,interactive=true){
    const card=CE("div","am-hifdh-passage am-hifdh-"+kind);
    append(card,CE("span","am-hifdh-overline",kind==="new"?"SABAQ · NEW":kind==="sabqi"?"SABQI · RECENT / WEAK":"MANZIL · OLDER / STABLE"),CE("strong","",r.label));
    if(interactive){
      // Split navigation into exact reader-sized portions (maximum 10 ayahs).
      for(let a=r.from;a<=r.to;a+=10){
        const end=Math.min(r.to,a+9),open=btn((kind==="new"?"Memorise ":"Open ")+a+(a===end?"":"–"+end),"am-button");
        open.onclick=()=>send("open_passage",{surah:r.surah,first:a,last:end,mode:kind==="new"?"memorise":"read"});card.appendChild(open);
      }
      if(kind!=="new"){
        const ratings=CE("div","am-hifdh-ratings");
        for(const [value,label] of [["meaning","Relearn"],["prompt","Needed help"],["recalled","Recalled unaided"]]){
          const b=btn(label,"am-button");b.onclick=()=>send("review_range",{surah:r.surah,first:r.from,last:r.to,rating:value});ratings.appendChild(b);
        }card.appendChild(ratings);
      }
    }return card;
  }
  // Revision before new work: preserve exact passage references.
  const tasks=CE("div","am-hifdh-task-list");
  for(const r of state.sabqi_ranges||[])tasks.appendChild(passageCard(r,"sabqi"));
  for(const r of state.manzil_ranges||[])tasks.appendChild(passageCard(r,"manzil"));
  if(!state.finished_today)for(const r of state.today_ranges||[])tasks.appendChild(passageCard(r,"new"));
  today.appendChild(tasks);
  today.appendChild(steps);
  const done=btn("✓ I completed today's planned passage","am-button am-primary am-hifdh-done");
  done.disabled=!saved||state.finished_today||!state.study_today||!(state.today_ranges||[]).length;
  done.onclick=()=>send("done");today.appendChild(done);
  today.appendChild(CE("p","am-hifdh-note","Completion is self-reported. Missed days are recalculated without penalties, and finishing a plan never certifies Tajweed accuracy."));
  right.appendChild(today);

  const visualCalendar=CE("section","am-hifdh-card am-hifdh-calendar");
  append(visualCalendar,CE("div","am-hifdh-overline","Your revision map"),CE("h3","","Hifdh calendar"),
    CE("p","am-hifdh-note","90-day rolling forecast. Future dates assume you finish the scheduled work and recall successfully. The plan recalculates after each result."));
  const forecasts=state.calendar_days||[],byDate=new Map(forecasts.map(d=>[d.date,d]));
  if(forecasts.length){
    const first=forecasts[0].date,last=forecasts.at(-1).date;
    let selected=first,month=first.slice(0,7);
    const nav=CE("div","am-hifdh-calendar-nav"),prev=btn("‹","am-button"),next=btn("›","am-button"),title=CE("strong","","");
    prev.setAttribute("aria-label","Previous month");next.setAttribute("aria-label","Next month");
    append(nav,prev,title,next);visualCalendar.appendChild(nav);
    const grid=CE("div","am-hifdh-calendar-grid"),detail=CE("div","am-hifdh-calendar-detail");
    append(visualCalendar,grid,detail);
    function draw(){
      grid.replaceChildren();detail.replaceChildren();
      const start=new Date(month+"-01T12:00:00Z"),year=start.getUTCFullYear(),m=start.getUTCMonth();
      title.textContent=start.toLocaleDateString("en-GB",{month:"long",year:"numeric",timeZone:"UTC"});
      prev.disabled=month<=first.slice(0,7);next.disabled=month>=last.slice(0,7);
      for(const d of ["M","T","W","T","F","S","S"])grid.appendChild(CE("span","am-hifdh-week-label",d));
      for(let i=0;i<(start.getUTCDay()+6)%7;i++)grid.appendChild(CE("span","am-hifdh-calendar-empty"));
      const n=new Date(Date.UTC(year,m+1,0)).getUTCDate();
      for(let i=1;i<=n;i++){
        const key=month+"-"+String(i).padStart(2,"0"),d=byDate.get(key),cell=btn(String(i),"am-hifdh-calendar-day");
        cell.disabled=!d;cell.setAttribute("aria-pressed",String(key===selected));
        cell.setAttribute("aria-label",key+(d?": "+d.new_count+" new, "+d.review_count+" review ayahs":" outside forecast"));
        if(d){cell.classList.toggle("am-calendar-rest",!d.study);cell.classList.toggle("am-calendar-complete",d.completed_today);
          const markers=CE("span","am-calendar-dots");if(d.new_count)markers.appendChild(CE("i","am-dot-new"));if(d.review_count)markers.appendChild(CE("i","am-dot-review"));cell.appendChild(markers);}
        cell.onclick=()=>{selected=key;draw();};grid.appendChild(cell);
      }
      const d=byDate.get(selected);if(!d)return;
      append(detail,CE("h3","",new Date(selected+"T12:00:00Z").toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"})),CE("p","am-hifdh-note",d.completed_today?"New passage completed":d.study?d.new_count+" new · "+d.review_count+" review":"Rest / catch-up day"));
      if(d.deferred)detail.appendChild(CE("p","am-hifdh-note",d.deferred+" due reviews carried forward"));
      for(const [kind,ranges] of [["sabqi",d.sabqi],["manzil",d.manzil],["new",d.new]])for(const r of ranges)detail.appendChild(passageCard(r,kind,false));
      if(!d.new_count&&!d.review_count)detail.appendChild(CE("p","am-hifdh-note","No scheduled passages. You may rest or listen."));
    }
    function shift(delta){const d=new Date(month+"-01T12:00:00Z");d.setUTCMonth(d.getUTCMonth()+delta);month=d.toISOString().slice(0,7);selected=forecasts.find(d=>d.date.startsWith(month))?.date||first;draw();}
    prev.onclick=()=>shift(-1);next.onclick=()=>shift(1);draw();
  }else visualCalendar.appendChild(CE("p","am-hifdh-note","Create your plan to see exact daily assignments."));
  right.appendChild(visualCalendar);
  const method=CE("div","am-hifdh-card");
  append(method,CE("h3","","Revision before new memorisation"),
    CE("p","am-hifdh-note","Sabaq, Sabqi and Manzil are established Hifdh teaching practices. This app adds a due-date scheduler: next day, then 3, 7, 14 and up to 30 days after successful reviews. A prompted or failed recall returns to next-day revision. The intervals are app-designed, not attributed to a particular imam."));
  for(const [label,url] of [["Al-Haramain Maqraa · personalised teaching","https://maqraa.prh.gov.sa/en/about"],["Traditional Hifdh framework","https://thehifzproject.com/articles/sabaq-sabqi-manzil"]]){const link=CE("a","am-hifdh-source",label);link.href=url;link.target="_blank";link.rel="noopener noreferrer";method.appendChild(link);}
  right.appendChild(method);
  const calendar=CE("div","am-hifdh-card");
  append(calendar,CE("h3","","Gentle device reminders"),
    CE("p","am-hifdh-note","Import a 90-day schedule into Apple Calendar and enable its alerts for device notifications. You control all reminders."));
  const actions=CE("div","am-hifdh-actions");
  const exportBtn=btn("◷ Download Calendar reminders","am-button am-primary");
  exportBtn.disabled=!saved||!D.hifdhCalendar;
  exportBtn.onclick=()=>{
    try{
      const blob=new Blob([D.hifdhCalendar],{type:"text/calendar;charset=utf-8"});
      const uri=URL.createObjectURL(blob);
      const anchor=document.createElement("a");
      anchor.href=uri;anchor.download="al-muallim-hifdh-calendar.ics";
      document.body.appendChild(anchor);anchor.click();anchor.remove();
      setTimeout(()=>URL.revokeObjectURL(uri),30000);
      notify("Calendar file prepared. Import it and enable Apple Calendar alerts. Re-importing can duplicate events.");
    }catch(e){notify("Calendar download unavailable: "+String(e?.message||e))}
  };
  const notifyBtn=btn("Allow alerts while open","am-button");
  notifyBtn.onclick=async()=>{
    if(typeof Notification==="undefined"){
      notify("Notifications aren't supported in this browser view. Use the Calendar export.");
      return;
    }
    try{
      const p=await Notification.requestPermission();
      notify(p==="granted"
        ?"Enabled while the app is open. Use Calendar for reminders after closing Safari."
        :"Permission not enabled. Apple Calendar remains available.");
    }catch(e){notify("Browser notifications unavailable; use Apple Calendar.")}
  };
  append(actions,exportBtn,notifyBtn);calendar.appendChild(actions);
  calendar.appendChild(CE("p","am-hifdh-note",
    "Web browsers cannot send background alerts while closed—export your 90-day schedule to Apple or Google Calendar for reliable device notifications."));
  const screenTime=CE("div","am-hifdh-device-explain");
  append(screenTime,CE("strong","","Want genuine app limits?"),
    CE("p","","A website cannot block other apps on iPad. If you want limits, configure Settings → Screen Time → App Limits on your own device. Focus Companion only adds a gentle prompt inside Al-Mu'allim."));
  calendar.appendChild(screenTime);right.appendChild(calendar);

  const gate=CE("div","am-hifdh-gate");gate.hidden=true;
  const gateCard=CE("div","am-hifdh-gate-panel");
  append(gateCard,CE("div","am-hifdh-overline","Focus Companion"),
    CE("h3","","A quiet invitation to practise"),
    CE("p","","You enabled Focus Companion and today's plan isn't yet marked complete. Would you like to return to it first?"));
  const gateActions=CE("div","am-hifdh-actions");
  const goBack=btn("Return to My Journey","am-button am-primary");
  goBack.onclick=()=>{gate.hidden=true;navigate("journey")};
  const continueBtn=btn("Continue anyway","am-button");
  continueBtn.onclick=()=>{gate.hidden=true;focusBypassed=true;navigate("room")};
  append(gateActions,goBack,continueBtn);
  gateCard.appendChild(gateActions);gate.appendChild(gateCard);stage.appendChild(gate);
  const priorRoomClick=tabBtns.room?.onclick;
  if(tabBtns.room && typeof priorRoomClick==="function"){
    tabBtns.room.onclick=()=>{
      if(saved&&config.focus&&state.study_today&&!state.finished_today&&!focusBypassed){
        gate.hidden=false;
      }else priorRoomClick();
    };
  }
  function notify(s){status.hidden=false;status.textContent=String(s||"")}
  function send(action,more={}){
    if(typeof component.setTriggerValue!=="function"){
      notify("This app build cannot save changes.");return;
    }
    notify("Updating Noor's plan…");
    component.setTriggerValue("plan_action",{
      id:String(Date.now())+"-"+Math.random().toString(36).slice(2,8),
      action,tab:"journey",...more
    });
  }
  function checkOpenReminder(){
    if(!saved||!state.study_today||state.finished_today||
       typeof Notification==="undefined"||Notification.permission!=="granted")return;
    try{
      const hm=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date());
      const [h,m]=hm.split(":").map(Number);
      const [hour,minute]=String(config.time||"18:30").split(":").map(Number);
      const start=hour*60+minute-(Number(config.remind_before)||0);
      if(h*60+m<start||h*60+m>start+1)return;
      const key="am:hifdh-notification:"+state.today+":"+config.time;
      if(sessionStorage.getItem(key))return;
      sessionStorage.setItem(key,"sent");
      new Notification("A quiet moment with the Qur'an",{
        body:"Your Noor revision and memorisation session is ready."
      });
    }catch(_){}
  }
  function setVisible(visible){
    root.hidden=!visible;
    if(!visible)gate.hidden=true;
    // While the app is open, an enabled notification permission can deliver
    // reminders even if the student is Reading, not only in My Journey.
    // Browser suspension/background delivery is NOT guaranteed.
    if(saved && alertTimer===null)
      alertTimer=setInterval(checkOpenReminder,60000);
  }
  return {setVisible,dispose(){
    if(alertTimer!==null)clearInterval(alertTimer);
    if(priorRoomClick&&tabBtns.room)tabBtns.room.onclick=priorRoomClick;
  }};
}
