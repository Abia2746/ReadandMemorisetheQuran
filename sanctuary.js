function mountSanctuary(host, items, navigate, profile, equipped = {}) {
  const node = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  };
  const button = (label, action, cls) => {
    const b = node("button",cls,label);
    b.type = "button"; b.onclick = action;
    return b;
  };
  const gallery = [
    ["plant_olive","Growth",187],["lantern_brass","Light",348],
    ["rug_emerald","Focus",501],["stand_walnut","Reverence",654],
    ["art_geometry","Harmony",819]
  ];
  // Frame the supplied architectural rendering directly at its native coordinates.
  const art = (container, x,y,w,h) => {
    const image=node("img","sl-art");
    image.alt=""; image.draggable=false;
    image.src=new URL("app/static/sanctuary-blue-hour.webp",document.baseURI).href;
    Object.assign(image.style,{width:(2288/w*100)+"%",height:(1088/h*100)+"%",left:(-x/w*100)+"%",top:(-y/h*100)+"%"});
    container.append(image);
  };
  const shell=node("section","sl-shell");
  shell.setAttribute("aria-label","Sanctuary Lounge");
  const bar=node("header","sl-bar"), name=node("div","sl-name","✵  SANCTUARY");
  name.append(node("small","","LOUNGE COLLECTION II"));
  const nav=node("nav","sl-nav"); nav.setAttribute("aria-label","Sanctuary navigation");
  const main=node("div","sl-grid"), room=node("div","sl-scene"), collection=node("aside","sl-collection");
  art(room,10,96,1585,903);
  room.setAttribute("aria-label","Arched walnut library overlooking a mosque and river at dusk");
  const base=node("div","sl-bottom");
  const clock=node("span","","00:00");
  const timer=node("button","sl-clock","☾  Blue Hour "); timer.type="button";timer.append(clock);
  let elapsed=0, start=null, interval=null;
  function tick(){
    const t=Math.floor((elapsed+(start===null?0:Date.now()-start))/1000);
    clock.textContent=String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0");
  }
  timer.title="Start or pause your reflection timer";
  timer.setAttribute("aria-pressed","false");
  function pause(){if(start!==null){elapsed+=Date.now()-start;start=null;}clearInterval(interval);timer.setAttribute("aria-pressed","false");tick();}
  timer.onclick=()=>{if(start!==null)pause();else{start=Date.now();interval=setInterval(tick,500);timer.setAttribute("aria-pressed","true");}};
  const verse=node("div","sl-verse");const ar=node("span","","أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ");ar.lang="ar";ar.dir="rtl";
  verse.append(ar,node("small","","In the remembrance of Allah hearts find rest. · 13:28"));
  const explore=button("Explore lounge",()=>open3D(null),"sl-pill");
  base.append(timer,verse,explore);room.append(base);
  const panel=node("div","sl-panel");panel.hidden=true;
  let scene=null, generation=0, opener=null;
  function close(restore=true){
    generation++;scene?.dispose();scene=null;panel.replaceChildren();panel.hidden=true;
    if(restore)opener?.focus();
  }
  function openPanel(title){
    close(false);opener=document.activeElement;panel.hidden=false;
    const head=node("div","sl-panel-head");
    const dismiss=button("Close",()=>close(),"sl-pill");head.append(node("h2","",title),dismiss);panel.append(head);dismiss.focus();
  }
  panel.onkeydown=e=>{if(e.key==="Escape")close();};
  // Animate the original artwork in place. No alternate room or WebGL overlay.
  const original=room.querySelector(".sl-art");
  const stage=node("div","sl-original-stage");room.prepend(stage);stage.append(original);
  const rainLayer=node("canvas","sl-original-rain");stage.append(rainLayer);
  const shimmer=node("div","sl-water-shimmer");stage.append(shimmer);
  const lanternGlow=node("div","sl-lantern-glow");stage.append(lanternGlow);
  let rain="steady",frame=0,last=0,zoom=1,panX=0,panY=0,selected=null;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
  const hotspots={plant_olive:[83,55],lantern_brass:[94,85],rug_emerald:[55,85],stand_walnut:[55,86],art_geometry:[20,28]};
  const marker=node("div","sl-object-marker");marker.hidden=true;stage.append(marker);
  function paintView(){const limit=(zoom-1)*50;panX=Math.max(-limit,Math.min(limit,panX));panY=Math.max(-limit,Math.min(limit,panY));stage.style.transform="translate("+panX+"%,"+panY+"%) scale("+zoom+")";}
  const controls=node("div","sl-original-controls");controls.hidden=true;
  const weather=node("select","sl-weather");weather.setAttribute("aria-label","Rain intensity");
  for(const [key,label] of [["off","Clear sky"],["drizzle","Gentle rain"],["steady","Steady rain"],["storm","Heavy rain"]]){const o=node("option","",label);o.value=key;weather.append(o)}
  weather.value=rain;weather.onchange=()=>{rain=weather.value;rainLayer.hidden=rain==="off";};
  const description=node("span","sl-original-caption","Explore your original sanctuary");
  function resetView(){zoom=1;panX=panY=0;marker.hidden=true;selected=null;paintView();description.textContent="Explore your original sanctuary";}
  const step=(x,y)=>{if(zoom<1.25)zoom=1.25;panX+=x;panY+=y;paintView()};
  controls.append(description,weather,button("←",()=>step(8,0),"sl-pill"),button("→",()=>step(-8,0),"sl-pill"),button("↑",()=>step(0,8),"sl-pill"),button("↓",()=>step(0,-8),"sl-pill"),button("−",()=>{zoom=Math.max(1,zoom-.2);paintView()},"sl-pill"),button("+",()=>{zoom=Math.min(1.8,zoom+.2);paintView()},"sl-pill"),button("Reset",resetView,"sl-pill"),button("Done",()=>{resetView();controls.hidden=true;stage.classList.remove("sl-exploring");},"sl-pill"));
  room.append(controls);
  function open3D(item){
    close(false);controls.hidden=false;stage.classList.add("sl-exploring");
    if(item){selected=item.id;const pos=hotspots[selected];if(pos){marker.hidden=false;marker.style.left=pos[0]+"%";marker.style.top=pos[1]+"%";marker.textContent=item.name;zoom=1.4;panX=(50-pos[0])*zoom;panY=(50-pos[1])*zoom;paintView();}description.textContent=item.name+" · original artwork preview";}
    else resetView();
  }
  const pointers=new Map();let pinch=null;
  stage.onpointerdown=e=>{if(controls.hidden)return;stage.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size===2){const [a,b]=pointers.values();pinch={distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),zoom}}};
  stage.onpointermove=e=>{const prev=pointers.get(e.pointerId);if(!prev)return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size===2&&pinch){const [a,b]=pointers.values();zoom=Math.max(1,Math.min(2.5,pinch.zoom*Math.hypot(a.x-b.x,a.y-b.y)/pinch.distance))}else if(pointers.size===1){if(zoom===1)zoom=1.25;panX+=(e.clientX-prev.x)/Math.max(1,room.clientWidth)*100;panY+=(e.clientY-prev.y)/Math.max(1,room.clientHeight)*100}paintView()};
  stage.onpointerup=stage.onpointercancel=e=>{pointers.delete(e.pointerId);pinch=null};
  stage.onwheel=e=>{if(controls.hidden)return;e.preventDefault();zoom=Math.max(1,Math.min(2.5,zoom*(e.deltaY<0?1.12:.9)));paintView()};
  function animate(now){
    if(!shell.isConnected)return;
    frame=requestAnimationFrame(animate);
    if(document.hidden||reduced||now-last<33)return;last=now;
    const w=rainLayer.clientWidth,h=rainLayer.clientHeight;if(!w||!h||rain==="off")return;
    if(rainLayer.width!==w||rainLayer.height!==h){rainLayer.width=w;rainLayer.height=h}
    const g=rainLayer.getContext("2d");g.clearRect(0,0,w,h);
    const count={drizzle:35,steady:85,storm:160}[rain]||0;
    for(let i=0;i<count;i++){const x=((i*73.71)%w),y=(i*41.7+now*(.12+(i%7)*.025))%h;g.strokeStyle="rgba(190,222,247,"+(.12+(i%5)*.045)+")";g.lineWidth=.6+(i%3)*.3;g.beginPath();g.moveTo(x,y);g.lineTo(x-3,y+8+(i%7)*3);g.stroke()}
  }
  requestAnimationFrame(()=>{frame=requestAnimationFrame(animate)});
  function journal(){
    openPanel("Reflection journal");
    const key="muallim:sanctuary:journal:"+profile;
    const input=node("textarea","sl-entry"); input.placeholder="Write a reflection…";input.setAttribute("aria-label","Your reflection");
    const status=node("p","sl-status","Saved on this device");
    try{input.value=localStorage.getItem(key)||"";}catch{status.textContent="Device storage is unavailable.";}
    input.oninput=()=>{try{localStorage.setItem(key,input.value);status.textContent="Saved on this device";}catch{status.textContent="Could not save this reflection.";}};panel.append(input,status);input.focus();
  }
  for(const [label,mark,target] of [["Sanctuary","⌂","room"],["Memorise","♧","cover"],["Review","☾","review"],["Journal","✎","journal"],["Progress","▥","journey"]]){
    const b=button(label,()=>target==="journal"?journal():target==="room"?close(false):navigate(target),"sl-navbtn");
    b.prepend(node("i","",mark));if(target==="room")b.setAttribute("aria-current","page");nav.append(b);
  }
  bar.append(name,nav);collection.append(node("h2","sl-title","✧  Room Collection"));
  collection.append(node("p","sl-included-note","Furnishings shown in this furnished artwork are included in the view. Inspect them for free."));
  for(const [id,meaning,y] of gallery){
    const item=items.find(i=>i.id===id);if(!item)continue;
    const card=node("article","sl-card");art(card,1668,y+4,560,140);
    const info=node("div","sl-info"); info.append(node("h3","",item.name),node("small","",meaning));
    const controls=node("div","sl-controls"), price=node("span","sl-price","On display");
    const preview=button("Inspect",()=>{open3D(item);if(matchMedia("(max-width:760px)").matches)room.scrollIntoView({block:"center"});},"sl-pill");preview.setAttribute("aria-label","Preview "+item.name);
    controls.append(price,preview);card.append(info,controls);collection.append(card);
  }
  collection.append(button("Explore furnished lounge",()=>open3D(null),"sl-custom"));
  room.append(panel);main.append(room,collection);shell.append(bar,main);host.append(shell);
  return {hide(){pause();close(false);},dispose(){cancelAnimationFrame(frame);pause();close(false);shell.remove();}};
}
