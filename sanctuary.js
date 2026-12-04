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
  // Premium artwork inspection stays on the same visual asset as the lounge.
  // This is a pan/zoom image viewer, not a reconstructed 3D model.
  function open3D(item){
    openPanel(item?item.name:"Explore the Blue Hour lounge");
    const viewport=node("div","sl-premium-view");
    const picture=node("div","sl-premium-picture");
    const frames={plant_olive:[1830,192,179,139],lantern_brass:[1880,353,147,135],rug_emerald:[1850,506,189,62],stand_walnut:[1825,659,207,111],art_geometry:[1816,824,180,100]};
    const frame=item?frames[item.id]:[10,96,1585,903];
    if(!frame){close();return;}
    picture.style.aspectRatio=frame[2]+"/"+frame[3];
    art(picture,...frame);viewport.append(picture);
    let zoom=1,x=0,y=0;
    const points=new Map();
    let pinch=null;
    const paint=()=>{
      const limitX=Math.max(0,(picture.offsetWidth*zoom-viewport.clientWidth)/2);
      const limitY=Math.max(0,(picture.offsetHeight*zoom-viewport.clientHeight)/2);
      x=Math.max(-limitX,Math.min(limitX,x));y=Math.max(-limitY,Math.min(limitY,y));
      picture.style.transform="translate("+x+"px,"+y+"px) scale("+zoom+")";
    };
    const change=z=>{zoom=Math.min(3,Math.max(1,z));paint()};
    viewport.onpointerdown=e=>{viewport.setPointerCapture(e.pointerId);points.set(e.pointerId,{x:e.clientX,y:e.clientY});if(points.size===2){const [a,b]=points.values();pinch={distance:Math.hypot(a.x-b.x,a.y-b.y),zoom};}};
    viewport.onpointermove=e=>{const prev=points.get(e.pointerId);if(!prev)return;points.set(e.pointerId,{x:e.clientX,y:e.clientY});if(points.size===2&&pinch){const [a,b]=points.values();change(pinch.zoom*Math.hypot(a.x-b.x,a.y-b.y)/Math.max(1,pinch.distance));}else if(points.size===1){x+=e.clientX-prev.x;y+=e.clientY-prev.y;paint();}};
    const release=e=>{points.delete(e.pointerId);pinch=null;};
    viewport.onpointerup=release;viewport.onpointercancel=release;
    viewport.onwheel=e=>{e.preventDefault();change(zoom*(e.deltaY<0?1.12:.89));};
    const controls=node("div","sl-inspect-controls");
    controls.append(button("−",()=>change(zoom-.25),"sl-pill"),button("Reset view",()=>{zoom=1;x=0;y=0;paint()},"sl-pill"),button("+",()=>change(zoom+.25),"sl-pill"));
    panel.append(viewport,controls,node("p","sl-status",item?"Artwork detail · pinch or zoom to inspect · no coins spent":"Panoramic artwork · zoom and drag to explore"));
    if(item)panel.append(node("p","sl-detail-caption",item.price+" coins · "+(item.description||"Collection preview")));
    requestAnimationFrame(paint);
  }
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
  bar.append(name,nav);collection.append(node("h2","sl-title","✧  Curated Collection"));
  for(const [id,meaning,y] of gallery){
    const item=items.find(i=>i.id===id);if(!item)continue;
    const card=node("article","sl-card");art(card,1668,y+4,560,140);
    const info=node("div","sl-info"); info.append(node("h3","",item.name),node("small","",meaning));
    const controls=node("div","sl-controls"), price=node("span","sl-price",String(item.price));price.prepend(node("i","sl-coin","✵"));price.setAttribute("aria-label",item.price+" coins");
    const preview=button("Preview",()=>{open3D(item);if(matchMedia("(max-width:760px)").matches)room.scrollIntoView({block:"center"});},"sl-pill");preview.setAttribute("aria-label","Preview "+item.name);
    controls.append(price,preview);card.append(info,controls);collection.append(card);
  }
  collection.append(button("Customize room · classic 3D editor",()=>navigate("customize"),"sl-custom"));
  room.append(panel);main.append(room,collection);shell.append(bar,main);host.append(shell);
  return {hide(){pause();close(false);},dispose(){pause();close(false);shell.remove();}};
}
