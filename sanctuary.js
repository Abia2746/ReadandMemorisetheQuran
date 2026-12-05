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
  function paintView(){const limit=(zoom-1)*50;panX=Math.max(-limit,Math.min(limit,panX));panY=Math.max(-limit,Math.min(limit,panY));stage.style.transform="translate3d("+panX+"%,"+panY+"%,0) scale("+zoom+")";}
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
  // Bind gestures to a stationary hit surface, never to the moving artwork.
  const touchSurface=node("div","sl-touch-surface");
  touchSurface.tabIndex=0;touchSurface.setAttribute("aria-label","Explore lounge: drag to pan, pinch to zoom");
  room.append(touchSurface);
  let gesture=null;
  function snapshot(touches){return Array.from(touches,t=>({x:t.clientX,y:t.clientY}));}
  function begin(points){if(!points.length){gesture=null;return}
    const p=points[0],q=points[1];gesture={x:q?(p.x+q.x)/2:p.x,y:q?(p.y+q.y)/2:p.y,d:q?Math.max(1,Math.hypot(p.x-q.x,p.y-q.y)):0,zoom,panX,panY,n:points.length};}
  function move(points){if(!points.length)return;if(!gesture||gesture.n!==points.length){begin(points);return}
    const p=points[0],q=points[1],x=q?(p.x+q.x)/2:p.x,y=q?(p.y+q.y)/2:p.y;
    if(q){zoom=Math.max(1,Math.min(2.5,gesture.zoom*Math.hypot(p.x-q.x,p.y-q.y)/gesture.d));}
    else if(zoom===1){zoom=1.35;}
    const bounds=touchSurface.getBoundingClientRect();
    panX=gesture.panX+(x-gesture.x)/Math.max(1,bounds.width)*100;
    panY=gesture.panY+(y-gesture.y)/Math.max(1,bounds.height)*100;
    paintView();
  }
  touchSurface.addEventListener("touchstart",e=>{e.preventDefault();begin(snapshot(e.touches));},{passive:false});
  touchSurface.addEventListener("touchmove",e=>{e.preventDefault();move(snapshot(e.touches));},{passive:false});
  touchSurface.addEventListener("touchend",e=>{begin(snapshot(e.touches));},{passive:false});
  touchSurface.addEventListener("touchcancel",()=>{gesture=null});
  touchSurface.addEventListener("gesturestart",e=>e.preventDefault(),{passive:false});
  touchSurface.addEventListener("gesturechange",e=>e.preventDefault(),{passive:false});
  touchSurface.onpointerdown=e=>{if(e.pointerType==="touch")return;touchSurface.setPointerCapture(e.pointerId);begin([{x:e.clientX,y:e.clientY}])};
  touchSurface.onpointermove=e=>{if(e.pointerType!=="touch"&&gesture)move([{x:e.clientX,y:e.clientY}])};
  touchSurface.onpointerup=touchSurface.onpointercancel=()=>{gesture=null};
  touchSurface.addEventListener("wheel",e=>{e.preventDefault();zoom=Math.max(1,Math.min(2.5,zoom*(e.deltaY<0?1.12:.9)));paintView()},{passive:false});
  touchSurface.onkeydown=e=>{const directions={ArrowLeft:[8,0],ArrowRight:[-8,0],ArrowUp:[0,8],ArrowDown:[0,-8]};if(directions[e.key]){e.preventDefault();step(...directions[e.key])}};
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
  frame=requestAnimationFrame(animate);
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
  // Photograph-based room preset: never place flat CSS furniture over the scene.
  const displayed=new Map();
  const preset=node("img","sl-approved-render");preset.alt="Photorealistic furnished Blue Hour lounge";preset.hidden=true;stage.insertBefore(preset,rainLayer);
  const presetKey="muallim:sanctuary:approved-render:v1";
  let presetData="",previewing=false;
  const previewNote=node("div","sl-decor-note");previewNote.hidden=true;room.append(previewNote);
  const presetItems=new Set(["shelf_walnut","curtains_linen","pendant_moon"]);
  function setPreset(active){
    preset.hidden=!active;original.hidden=active;
    if(active)preset.src=presetData;
    resetView();
  }
  function showDecor(item,persist){
    if(item.category==="window"){rain="storm";weather.value=rain;rainLayer.hidden=false;return}
    if(item.category==="ambience"){lanternGlow.style.opacity=".95";return}
    if(!presetItems.has(item.id)||!presetData){previewNote.replaceChildren(node("span","","A matching rendered asset is not installed for "+item.name+". No flat placeholder will be displayed."),button("Close",()=>previewNote.hidden=true,"sl-pill"));previewNote.hidden=false;return}
    setPreset(true);previewing=!persist;
    if(persist){for(const id of presetItems)displayed.set(id,true)}
    previewNote.replaceChildren(node("span","","Rendered interior bundle · "+(persist?"displayed":"preview")),button("Clear preview",()=>{previewing=false;setPreset(displayed.size>0);previewNote.hidden=true;renderUpgrades()},"sl-pill"),button("Restore original",()=>{displayed.clear();previewing=false;setPreset(false);previewNote.hidden=true;renderUpgrades()},"sl-pill"));
    previewNote.hidden=false;renderUpgrades();
  }
  const install=node("input","sl-weather");install.type="file";install.accept="image/webp,image/png,image/jpeg";install.setAttribute("aria-label","Install approved Sanctuary room artwork");
  const installStatus=node("p","sl-included-note","Install the cropped approved room artwork once on this device.");
  function loadArtwork(data){
    const image=new Image();image.onload=()=>{presetData=data;installStatus.textContent="Rendered interior installed. Preview or display the room bundle.";setPreset(true);renderUpgrades()};image.onerror=()=>{installStatus.textContent="Image could not be decoded."};image.src=data;
  }
  try{const saved=localStorage.getItem(presetKey);if(saved)loadArtwork(saved)}catch{}
  install.onchange=()=>{const f=install.files?.[0];if(!f)return;if(f.size>4000000){installStatus.textContent="Choose an image under 4 MB.";return}const reader=new FileReader();reader.onload=()=>{const data=String(reader.result);loadArtwork(data);try{localStorage.setItem(presetKey,data)}catch{installStatus.textContent="Storage unavailable; artwork lasts for this session."}};reader.readAsDataURL(f)};
  const upgrades=items.filter(item=>!gallery.some(([id])=>id===item.id));
  const upgradeSection=node("section","sl-upgrade-section");
  upgradeSection.append(node("h2","sl-title","✧  Discover upgrades"),node("p","sl-included-note","Photorealistic room bundle and atmosphere controls. Other furnishings require separate rendered assets."));
  const search=node("input","sl-weather");search.placeholder="Find an upgrade…";search.setAttribute("aria-label","Search reward catalogue");
  const category=node("select","sl-weather");category.setAttribute("aria-label","Filter reward category");
  const all=node("option","","All categories");all.value="all";category.append(all);
  const names={wallpaper:"Wall finishes",rug:"Prayer rugs",floor:"Flooring",shelf:"Libraries",cushion:"Cushions",curtain:"Curtains",pendant:"Lighting",window:"Windows",mihrab:"Prayer niches",ambience:"Atmosphere"};
  for(const key of new Set(upgrades.map(i=>i.category))){const opt=node("option","",names[key]||key);opt.value=key;category.append(opt)}
  const list=node("div","sl-upgrade-list");
  function renderUpgrades(){list.replaceChildren();const q=search.value.trim().toLowerCase();for(const item of upgrades){if(category.value!=="all"&&category.value!==item.category)continue;if(q&&!((item.name+" "+item.description).toLowerCase().includes(q)))continue;
    const card=node("article","sl-upgrade-card");card.append(node("small","sl-upgrade-category",names[item.category]||item.category),node("h3","",item.name),node("p","",item.description),node("span","sl-upgrade-price",item.price+" coins · "+item.unlock_xp+" XP required"));const actions=node("div","sl-decor-actions");if(presetItems.has(item.id)||item.category==="window"||item.category==="ambience"){actions.append(button("✧ Preview",()=>showDecor(item,false),"sl-gold-action"),button(displayed.has(item.id)?"✓ Displayed":"Display",()=>showDecor(item,true),"sl-gold-action"));}else actions.append(node("small","sl-included-note","Matching artwork not installed"));card.append(actions);list.append(card)}
    if(!list.children.length)list.append(node("p","sl-included-note","No matching upgrades."));}
  search.oninput=category.onchange=renderUpgrades;upgradeSection.append(installStatus,install,search,category,list);renderUpgrades();collection.append(upgradeSection);
  collection.append(button("Explore furnished lounge",()=>open3D(null),"sl-custom"));
  room.append(panel);main.append(room,collection);shell.append(bar,main);host.append(shell);
  return {hide(){pause();close(false);},dispose(){cancelAnimationFrame(frame);pause();close(false);shell.remove();}};
}
