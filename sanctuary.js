function mountSanctuary(host, items, navigate, profile, equipped = {}, wallet = {}, onRoomAction = null, roomMessage = "") {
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
  const owned=new Set(Array.isArray(wallet.owned)?wallet.owned:[]);
  const xp=Math.max(0,Number(wallet.xp)||0),coins=Math.max(0,Number(wallet.coins)||0);
  let pendingAction=false;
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
  let animationVisible=true;
  function animate(now){
    frame=0;
    if(!animationVisible||!shell.isConnected)return;
    frame=requestAnimationFrame(animate);
    if(document.hidden||reduced||now-last<33)return;last=now;
    const w=rainLayer.clientWidth,h=rainLayer.clientHeight;if(!w||!h||rain==="off")return;
    if(rainLayer.width!==w||rainLayer.height!==h){rainLayer.width=w;rainLayer.height=h}
    const g=rainLayer.getContext("2d");g.clearRect(0,0,w,h);
    const count={drizzle:35,steady:85,storm:160}[rain]||0;
    for(let i=0;i<count;i++){const x=((i*73.71)%w),y=(i*41.7+now*(.12+(i%7)*.025))%h;g.strokeStyle="rgba(190,222,247,"+(.12+(i%5)*.045)+")";g.lineWidth=.6+(i%3)*.3;g.beginPath();g.moveTo(x,y);g.lineTo(x-3,y+8+(i%7)*3);g.stroke()}
  }
  function resumeAnimation(){animationVisible=true;last=0;if(!frame)frame=requestAnimationFrame(animate);}
  function pauseAnimation(){animationVisible=false;if(frame)cancelAnimationFrame(frame);frame=0;}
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
  const walletBar=node("div","sl-wallet");
  walletBar.append(node("span","sl-wallet-chip","✦ "+xp+" XP"),node("span","sl-wallet-chip","◈ "+coins+" coins"),node("span","sl-wallet-chip",owned.size+" owned"));
  const expandRoom=button("⛶ Expand lounge",()=>{const expanded=shell.classList.toggle("sl-expanded");expandRoom.textContent=expanded?"↙ Collection beside room":"⛶ Expand lounge";expandRoom.setAttribute("aria-pressed",String(expanded));if(expanded)room.scrollIntoView({block:"start"});},"sl-pill");expandRoom.setAttribute("aria-pressed","false");
  walletBar.append(expandRoom);bar.append(name,nav);
  const walletStatus=node("p","sl-wallet-status",roomMessage||"");walletStatus.setAttribute("role","status");walletStatus.hidden=!roomMessage;
  collection.append(node("h2","sl-title","✧  Room Collection"),walletStatus);
  collection.append(node("p","sl-included-note","Furnishings shown in this furnished artwork are included in the view. Inspect them for free."));
  for(const [id,meaning,y] of gallery){
    const item=items.find(i=>i.id===id);if(!item)continue;
    const card=node("article","sl-card");art(card,1668,y+4,560,140);
    const info=node("div","sl-info"); info.append(node("h3","",item.name),node("small","",meaning));
    const controls=node("div","sl-controls"), price=node("span","sl-price","On display");
    const preview=button("Inspect",()=>{open3D(item);if(matchMedia("(max-width:760px)").matches)room.scrollIntoView({block:"center"});},"sl-pill");preview.setAttribute("aria-label","Preview "+item.name);
    controls.append(price,preview);card.append(info,controls);collection.append(card);
  }
  // Photo-based layers: the original high-resolution render is never stretched
  // into a new room. Colour studies reuse its pixels and preserve its shadows.
  const displayed=new Map(Object.entries(equipped||{}).filter(([category,id])=>owned.has(id)&&items.some(item=>item.id===id&&item.category===category)));
  let temporary=null, paintGeneration=0, failed=false, disposed=false;
  const previewNote=node("div","sl-decor-note");previewNote.hidden=true;room.append(previewNote);
  const W=1585,H=903;
  const photo=node("canvas","sl-photo-finish");photo.width=W;photo.height=H;photo.hidden=true;stage.insertBefore(photo,rainLayer);
  const photos=new Map();
  const spriteDefinitions={
    pendant_moon:[["data:image/webp;base64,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",74,0,9.5,false]],
    curtains_linen:[["data:image/webp;base64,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",23,0,15,false],["data:image/webp;base64,UklGRlwGAABXRUJQVlA4WAoAAAAQAAAANQAAhgAAQUxQSNICAAARoDptn1rJHtdPtImJStWpOmoULfMOuFQtMyjeVRHLII9aZr7MuMwD9vJdaBF1US1j1EDMr6rN5Jfu7xcRE0Bic9mhnpN1v0EZXis76VBftIsaFuZ6LMoY5iRJzbcOdXixqK+AKSaIDjjYvClpWJxPSLqNYXiXJH7gYIdnSfoKnAcNgfnW4X5Lwub/OJxJdjFO2S2IfnW4DxJBWgCdpGrzrcMtU8lPQA8SQdtfQNdJuJiBtup4MkHHHSM54HC3ktAM4ZTzRP04D2IdB0g69QXM8DzRPIbJY1FawlyPRIsZZiuJP3GoT9pld2AuR7LrKMPzSBwNodhE1l2gHCF5XwkyPE9HnqjgXaTiTbuO65EK3kYqbFPHOVJRztNhGzrOkYo33TruGBWckYoHiY6MVFxPVBTdpOJLo+JJN/mdVYThbeTZ9IexDV90PUgxj1R8a/xlHOD/WeQ/Lf3xLgo4j/3lzRBTn3grd1FI0+/tcqRiOKUwQ57KlglDB/yULUOBF7OXI4ZCr/DyoI2C9xUe7AQKH/1Uz04gQFPPTiCIL+u8mUWYa2uU+wl0BYu4RaiNXGQTmOiBhDOCNZckNsGhTQLOCHhFWWUTpCSv4IyQY1thEyhzcjzOCDsbzzZ0DJGOvA3LnBuPF2PFecU8MFvR0uH6ldxR8n87VFpUcAq11VWWWJuq3Ekl15Vchsp0RP2COwbpgeDNVB1lt45hqF91NHMda1kyC8kJy7U63JdA63SYy0p+El02MPGvohftMOmwaLgPZgWL3EmYxTUuG5STTv6iHcQM1eBMhzsHMvVFHdvASLnOm3aMbbV4G8Z1V/tyhNC09V60Iywu63GGcMl5PAIQ3fGRJ+GmFj6GF4fbzz7ckWDRHefVxqHaCz9PJoRawX5cFmrdt/3FsAe+HAUiiqbOan3yybdPiqLgcYZ//WRTO6G2T5gwYdu5k5fuHOlLSGFMiFZQOCBkAwAAUBQAnQEqNgCHAD7JVqVMp6SjoinUbWjwGQljAM6oudD4//EsU9dGv6ss/ZbNeGe4X+g45aFu462HZKQPKpmv09GuuDHWp1HtAt2KS451urTWvi68l7YAUApnpNydaIITZ+9K38nURZKT2zvbOvbexGd5s0GFFBGSZtcbD6+NG/TZ3hrLQYp2mHD3V5V1dV2r2OUFjtRLZuvaKCPKaD7mAOkVx6/lh3FHjjQAAP773Sraj0f1/Up/hUkuD9YgXfng+u/HIevf1k/YMZLoQUwKtuMmYCuSK6EYxWkSLAXt1waaUBEnuNJGEwIOiv7Bl3UWD3kK4OToH8p112uLU72BOngqmt6F1Lc8ZRPWYZIm+DNKNtVrmC6PL/rht5GdulGKZLZUcaE7ASxHkJ3W0DIL90u0DfkiT9lwaq/KPlfGDpiXN/apIj4C8tEBUdQZbdVkn+iXiOkj7Ds//9InJUyvgNrJg4Fe+PmcuyaUal7QYPayCd6jmqD/40ZdLzUG/x/x8Ep+xZkBWNKKzO9HWH2XA6xwmd5kfzj2Gu2xxQAeb7qX0BMvsZnmelWK1KK+bOWqZmplC/H/ofW+tB4nkZrVhtEPkV8gNFDTRXAGA0PtCv2ygrRMvsJi9y4SEw34hOMBnfdGB5/r5InscQuBv8Wsy3WybBbO+RD4P42g1jqZ2N9tAQILgvfzDAyaTcwdicE21KIOWkKdTxPdQk82dCZlFRwwVI8LECQ5/IKRQvU2hI+zhfYZd82zK0hKvcIVR/mxkWZ4ldQrleCajtaRJmoxhfQjlEUzidfG0fKdgGnneY5EwzldYJ3L6IO/5vZK/LVmctGd1HlNYHB3hbPohjTXcvE9cm6K3y+Rqe6VX3LxtzIW7MogtIoHmP2j7HOiQG294qaHDkqKRa2x2a24DVf8u2gYmoERWDH/oSUUclOJpIevJ3fsi/neZNnSnZc+Mjtkp0xliK1iAuM/c3zeieGYyIneuRDNe2I9+CPK46X6PIBOhrSKzGtD9h0e8Dx0g2PHQA+9bkMHz2i5EMlBBnxKN1xGplH7d7Bl6rmTDEAUahedDNE3je70qn7SUTcB1rjNfoFpkAE2hxNkFmdVgDDLv3KH+ZB6qz+V77zoD4ZTr3oCIMtgA9Sr34IcF6c3iRbQQAAAAA==",60.5,0,15,true]],
    mihrab_marble:[["data:image/webp;base64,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",88,10,10,false]]
  };
  const sprites=new Map();
  for(const [id,defs] of Object.entries(spriteDefinitions)){
    sprites.set(id,defs.map(([url,x,y,w,flip])=>{
      const img=node("img","sl-photo-decoration");img.alt="";img.draggable=false;img.hidden=true;
      Object.assign(img.style,{left:x+"%",top:y+"%",width:w+"%",transform:flip?"scaleX(-1)":"none"});
      img.dataset.decorId=id;
      img.src=url;stage.insertBefore(img,marker);return img;
    }));
  }
  // Polygon masks are calibrated against the original room artwork (0..100).
  // Pixel colour gates preserve the actual gold embroidery, book spines,
  // tree foliage, window and architectural details.
  const regions={
    wallpaper:[[[76,0],[100,0],[100,69],[90,69],[90,37],[84,29],[78,36],[76,54]]],
    rug:[[[38,79],[66,79],[77,100],[30,100]]],
    floor:[[[0,88],[31,73],[67,73],[66,78],[38,78],[30,100],[0,100]],[[76,77],[86,69],[90,71],[89,89],[94,100],[78,100]]],
    shelf:[[[0,0],[22,0],[22,67],[0,79]]],
    cushion:[[[63,76],[67,73],[72,75],[75,78],[78,76],[85,79],[88,83],[92,86],[94,93],[88,98],[77,97],[72,89],[65,85]]]
  };
  const finishes={
    wallpaper_sage:{region:"wallpaper",rgb:[120,155,132],gain:1.55,amount:.82},
    wallpaper_almond:{region:"wallpaper",rgb:[216,199,164],gain:2.1,amount:.85},
    wallpaper_midnight:{region:"wallpaper",rgb:[65,82,143],gain:1.05,amount:.85},
    rug_rose:{region:"rug",rgb:[166,83,112],gain:1.25,amount:.94},
    rug_ivory:{region:"rug",rgb:[231,218,191],gain:2.45,amount:.92},
    rug_midnight:{region:"rug",rgb:[48,77,145],gain:.9,amount:.94},
    floor_marble:{region:"floor",rgb:[194,201,195],gain:1.75,amount:.8},
    floor_onyx:{region:"floor",rgb:[41,61,64],gain:.52,amount:.85},
    floor_travertine:{region:"floor",rgb:[205,177,135],gain:1.55,amount:.8},
    shelf_walnut:{region:"shelf",rgb:[145,90,54],gain:1.28,amount:.48},
    cushions_sage:{region:"cushion",rgb:[132,158,126],gain:.9,amount:.85}
  };
  const supported=id=>Boolean(finishes[id]||sprites.has(id)||id==="window_rain"||id==="light_evening");
  const masks=new Map();
  function maskFor(region){
    if(masks.has(region))return masks.get(region);
    const c=document.createElement("canvas");c.width=W;c.height=H;
    const g=c.getContext("2d");g.fillStyle="#fff";g.shadowColor="#fff";g.shadowBlur=3;
    for(const points of regions[region]){g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x*W/100,y*H/100):g.moveTo(x*W/100,y*H/100));g.closePath();g.fill();}
    const data=g.getImageData(0,0,W,H).data;masks.set(region,data);return data;
  }
  let sourceTask=null;
  function getSource(){
    if(!sourceTask)sourceTask=(async()=>{
      if(!original.complete||!original.naturalWidth)await new Promise((resolve,reject)=>{
        original.addEventListener("load",resolve,{once:true});original.addEventListener("error",reject,{once:true});
        if(original.complete)original.naturalWidth?resolve():reject(Error("Room artwork could not load"));
      });
      const c=document.createElement("canvas");c.width=W;c.height=H;const g=c.getContext("2d",{willReadFrequently:true});
      const sx=original.naturalWidth/2288,sy=original.naturalHeight/1088;
      g.drawImage(original,10*sx,96*sy,1585*sx,903*sy,0,0,W,H);
      return g.getImageData(0,0,W,H);
    })().catch(error=>{sourceTask=null;throw error});
    return sourceTask;
  }
  const clamp=(n,lo=0,hi=1)=>Math.max(lo,Math.min(hi,n));
  function weight(region,r,g,b){
    if(region==="rug")return clamp((g-r-3)/19)*clamp((g-b+8)/20);
    if(region==="wallpaper")return clamp((Math.max(g,b)-r+8)/24)*clamp((155-Math.max(r,g,b))/45);
    if(region==="floor"||region==="shelf")return clamp((r-b-5)/25)*clamp((r-g+8)/28)*clamp((245-r)/30);
    if(region==="cushion")return clamp((r-65)/35)*clamp((b-35)/35)*clamp((65-(r-b))/30);
    return 0;
  }
  function finishLayer(id,src){
    if(photos.has(id))return photos.get(id);
    const f=finishes[id], mask=maskFor(f.region);
    const c=document.createElement("canvas");c.width=W;c.height=H;
    const ctx=c.getContext("2d");const out=ctx.createImageData(W,H),p=out.data,raw=src.data;
    const base=.2126*f.rgb[0]+.7152*f.rgb[1]+.0722*f.rgb[2];
    for(let i=0;i<raw.length;i+=4){
      if(!mask[i+3])continue;
      const r=raw[i],g=raw[i+1],b=raw[i+2];
      const alpha=mask[i+3]/255*weight(f.region,r,g,b)*f.amount;
      if(alpha<.012)continue;
      const lum=(r*.2126+g*.7152+b*.0722)*f.gain;
      const t=lum/Math.max(1,base);
      p[i]=clamp(f.rgb[0]*t,0,255);p[i+1]=clamp(f.rgb[1]*t,0,255);p[i+2]=clamp(f.rgb[2]*t,0,255);p[i+3]=alpha*255;
    }
    ctx.putImageData(out,0,0);
    // Keep at most five transformed surfaces in memory for mobile Safari.
    if(photos.size>=5)photos.delete(photos.keys().next().value);
    photos.set(id,c);return c;
  }
  function activeItems(){
    const map=new Map(displayed);
    if(temporary){const item=items.find(i=>i.id===temporary);if(item)map.set(item.category,item.id);}
    return new Set(map.values());
  }
  let baseRain=rain;
  weather.addEventListener("change",()=>{baseRain=weather.value;void paintDecor()});
  async function paintDecor(){
    const generation=++paintGeneration, active=activeItems();
    for(const [id,imgs] of sprites)for(const img of imgs)img.hidden=!active.has(id);
    rain=active.has("window_rain")?"storm":baseRain;weather.value=rain;rainLayer.hidden=rain==="off";
    stage.classList.toggle("sl-evening-light",active.has("light_evening"));
    const ids=[...active].filter(id=>finishes[id]);
    if(!ids.length){photo.hidden=true;return true;}
    try{
      const src=await getSource();
      if(disposed||generation!==paintGeneration)return false;
      const ctx=photo.getContext("2d");ctx.putImageData(src,0,0);
      for(const id of ids)ctx.drawImage(finishLayer(id,src),0,0);
      photo.hidden=false;failed=false;return true;
    }catch(error){
      if(generation===paintGeneration&&!disposed){photo.hidden=true;failed=true;previewNote.replaceChildren(node("span","","Room image processing failed: "+String(error?.message||error)),button("Retry",()=>void paintDecor(),"sl-pill"));previewNote.hidden=false;}
      return false;
    }
  }
  function note(message){
    previewNote.replaceChildren(node("span","",message),button("Clear preview",()=>{temporary=null;void paintDecor();previewNote.hidden=true;renderUpgrades()},"sl-pill"),button("Clear temporary preview",()=>{temporary=null;void paintDecor();previewNote.hidden=true;renderUpgrades()},"sl-pill"));
    previewNote.hidden=false;
  }
  function showDecor(item,persist){
    if(!supported(item.id))return;
    if(persist){requestAction("equip",item);return;}else temporary=item.id;
    resetView();controls.hidden=true;
    const description=finishes[item.id]?" · photographic colour study":sprites.has(item.id)?" · rendered decoration":" · live atmosphere";
    note(item.name+description+(persist?" · displayed":" · preview"));
    void paintDecor();renderUpgrades();
    if(matchMedia("(max-width:760px)").matches)room.scrollIntoView({block:"center"});
  }
  function removeDecor(item){
    if(temporary===item.id)temporary=null;
    if(displayed.get(item.category)===item.id){requestAction("unequip",item);return;}
    void paintDecor();previewNote.hidden=true;renderUpgrades();
  }
  function requestAction(action,item){
    if(pendingAction)return;
    const message=action==="buy"?(xp<item.unlock_xp?"Reach "+item.unlock_xp+" XP to unlock "+item.name+".":coins<item.price?"You need "+(item.price-coins)+" more coins.":null):action==="equip"&&!owned.has(item.id)?"Purchase this item before displaying it.":null;
    if(message||typeof onRoomAction!=="function"){walletStatus.textContent=message||"Wallet connection unavailable. Reopen Sanctuary and retry.";walletStatus.hidden=false;return;}
    pendingAction=true;walletStatus.textContent="Saving "+item.name+"…";walletStatus.hidden=false;renderUpgrades();
    try{onRoomAction(action,{item_id:item.id,category:item.category});}catch(error){pendingAction=false;walletStatus.textContent="Could not save. "+String(error?.message||error);renderUpgrades();}
  }
  const upgrades=items.filter(item=>!gallery.some(([id])=>id===item.id));
  const upgradeSection=node("section","sl-upgrade-section");
  upgradeSection.append(node("h2","sl-title","✧  Discover upgrades"),node("p","sl-included-note","Preview any upgrade for free. Purchase with earned coins after reaching the required lifetime XP. Purchased decorations are saved to your room."));
  const search=node("input","sl-weather");search.placeholder="Find an upgrade…";search.setAttribute("aria-label","Search reward catalogue");
  const category=node("select","sl-weather");category.setAttribute("aria-label","Filter reward category");
  const all=node("option","","All categories");all.value="all";category.append(all);
  const names={wallpaper:"Wall finishes",rug:"Prayer rugs",floor:"Flooring",shelf:"Libraries",cushion:"Cushions",curtain:"Curtains",pendant:"Lighting",window:"Windows",mihrab:"Prayer niches",ambience:"Atmosphere"};
  for(const key of new Set(upgrades.map(i=>i.category))){const opt=node("option","",names[key]||key);opt.value=key;category.append(opt)}
  const list=node("div","sl-upgrade-list");
  function renderUpgrades(){list.replaceChildren();const q=search.value.trim().toLowerCase();for(const item of upgrades){if(category.value!=="all"&&category.value!==item.category)continue;if(q&&!((item.name+" "+item.description).toLowerCase().includes(q)))continue;
    const card=node("article","sl-upgrade-card");card.append(node("small","sl-upgrade-category",names[item.category]||item.category),node("h3","",item.name),node("p","",item.description),node("span","sl-upgrade-price",item.price+" coins · "+item.unlock_xp+" XP required"));const actions=node("div","sl-decor-actions");if(supported(item.id)){
      const shown=displayed.get(item.category)===item.id;
      if(finishes[item.id])card.append(node("small","sl-included-note","Photo-based colour preview · existing geometry"));
      const preview=button(temporary===item.id?"Previewing":"✧ Preview",()=>showDecor(item,false),"sl-gold-action");preview.disabled=pendingAction;actions.append(preview);
      if(owned.has(item.id)){
        const display=button(shown?"✓ Displayed":"Display",()=>showDecor(item,true),"sl-gold-action");display.disabled=pendingAction||shown;actions.append(display);
        if(shown){const remove=button("Remove",()=>removeDecor(item),"sl-pill");remove.disabled=pendingAction;actions.append(remove);}
      }else{
        const unlocked=xp>=item.unlock_xp,affordable=coins>=item.price;
        const buy=button("◈ Buy · "+item.price,()=>requestAction("buy",item),"sl-gold-action");buy.disabled=pendingAction||!unlocked||!affordable;actions.append(buy);
        if(!unlocked||!affordable)card.append(node("p","sl-lock-note",!unlocked?"Unlock at "+item.unlock_xp+" XP · "+(item.unlock_xp-xp)+" XP to go":(item.price-coins)+" more coins needed"));
      }
      if(temporary===item.id)actions.append(button("Clear preview",()=>{temporary=null;void paintDecor();previewNote.hidden=true;renderUpgrades()},"sl-pill"));
    }else actions.append(node("small","sl-included-note","Artwork is not available for this item."));card.append(actions);list.append(card)}
    if(!list.children.length)list.append(node("p","sl-included-note","No matching upgrades."));}
  search.oninput=category.onchange=renderUpgrades;upgradeSection.append(search,category,list);renderUpgrades();collection.append(upgradeSection);
  collection.append(button("Explore furnished lounge",()=>open3D(null),"sl-custom"));
  room.append(panel);main.append(room,collection);shell.append(bar,walletBar,main);host.append(shell);resumeAnimation();void paintDecor();
  return {show(){if(disposed)return;resumeAnimation();void paintDecor();},hide(){pauseAnimation();pause();close(false);},dispose(){disposed=true;paintGeneration++;pauseAnimation();pause();close(false);photos.clear();masks.clear();shell.remove();}};
}
