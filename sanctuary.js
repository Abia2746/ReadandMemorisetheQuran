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
  const explore=button("Explore in 3D",()=>open3D(null),"sl-pill");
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
  let rain="steady";
  async function open3D(item){
    openPanel(item?item.name:"Explore the Blue Hour lounge");
    const id=generation;
    const canvas=node("canvas","sl-canvas sl-live-room");
    canvas.tabIndex=0;canvas.setAttribute("aria-label","Interactive 3D sanctuary. Drag to look around and pinch to zoom.");
    const status=node("p","sl-status","Building the interactive sanctuary…");
    const controls=node("div","sl-inspect-controls");
    const weather=node("select","sl-weather");weather.setAttribute("aria-label","Rain intensity");
    for(const [value,label] of [["off","Clear sky"],["drizzle","Gentle rain"],["steady","Steady rain"],["storm","Heavy rain"]]){const opt=node("option","",label);opt.value=value;weather.append(opt);}
    weather.value=rain;weather.onchange=()=>{rain=weather.value;scene?.setRain(rain);};
    controls.append(button("Walk forward",()=>scene?.moveView?.(1),"sl-pill"),button("Step back",()=>scene?.moveView?.(-1),"sl-pill"),button("Room view",()=>scene?.resetCamera(),"sl-pill"),weather);
    const edit=node("div","sl-inspect-controls");
    const selection=node("select","sl-weather");selection.setAttribute("aria-label","Object to move");
    for(const [key] of gallery){const entry=items.find(i=>i.id===key);if(entry){const option=node("option","",entry.name);option.value=key;selection.append(option)}}
    if(item)selection.value=item.id;
    selection.onchange=()=>scene?.focusItem(selection.value);
    edit.append(selection,button("Inspect",()=>scene?.focusItem(selection.value),"sl-pill"),button("←",()=>scene?.moveItem(-.2,0),"sl-pill"),button("→",()=>scene?.moveItem(.2,0),"sl-pill"),button("↑",()=>scene?.moveItem(0,.2),"sl-pill"),button("↓",()=>scene?.moveItem(0,-.2),"sl-pill"),button("Rotate",()=>scene?.rotateItem(Math.PI/12),"sl-pill"),button("Reset object",()=>scene?.resetItem(),"sl-pill"));
    panel.append(canvas,controls,edit,status);
    try{
      const decor={rug:"rug_emerald",rehal:"stand_walnut",plant:"plant_olive",lamp:"lantern_brass",shelf:"shelf_walnut",art:"art_geometry",...equipped};
      if(item)decor[item.category]=item.id;
      const view=await createPrayerRoomScene(canvas,{equipped:decor,mood:"night",rainLevel:rain,blueHour:true,previewItem:item?.id||selection.value,onSelect:key=>{selection.value=key},onStatus:message=>{if(id===generation)status.textContent=message}});
      if(id!==generation){view.dispose();return;}
      scene=view;scene.start();if(item)scene.focusItem(item.id);
      status.textContent=item?"Live 3D preview · no coins spent · drag or pinch to inspect":"Live 3D · drag to look around · pinch to zoom";
    }catch(error){if(id!==generation)return;status.textContent="3D could not start: "+String(error?.message||error);controls.append(button("Retry",()=>open3D(item),"sl-pill"));}
    if(matchMedia("(max-width:760px)").matches)room.scrollIntoView({block:"center"});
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
  collection.append(button("Customize your room",()=>open3D(null),"sl-custom"));
  room.append(panel);main.append(room,collection);shell.append(bar,main);host.append(shell);
  return {hide(){pause();close(false);},dispose(){pause();close(false);shell.remove();}};
}
