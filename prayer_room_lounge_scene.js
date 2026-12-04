/* Sanctuary Blue Hour — independent geometry, interactive collection.
   Procedural materials; no legacy scene or raster room backdrop. */
let prayerBabylonPromise;
function loadPrayerBabylon(){
 if(window.BABYLON)return Promise.resolve(window.BABYLON);
 if(!prayerBabylonPromise)prayerBabylonPromise=new Promise((resolve,reject)=>{
 const el=document.createElement("script");el.src="https://cdn.babylonjs.com/babylon.js";
 const timer=setTimeout(()=>reject(Error("3D renderer timed out")),20000);
 el.onload=()=>{clearTimeout(timer);window.BABYLON?resolve(window.BABYLON):reject(Error("Renderer unavailable"))};
 el.onerror=()=>{clearTimeout(timer);reject(Error("Renderer unavailable"))};document.head.append(el);
 }).catch(e=>{prayerBabylonPromise=null;throw e});
 return prayerBabylonPromise;
}
async function createPrayerRoomScene(canvas,config={}){
 const B=await loadPrayerBabylon();if(!canvas.isConnected)throw Error("Viewer closed");
 const mobile=navigator.maxTouchPoints>1, V=(x,y,z)=>new B.Vector3(x,y,z), C=h=>B.Color3.FromHexString(h);
 const engine=new B.Engine(canvas,true,{stencil:true,preserveDrawingBuffer:false,powerPreference:"high-performance"});
 engine.setHardwareScalingLevel(mobile?Math.max(.85,devicePixelRatio/1.65):1);
 const scene=new B.Scene(engine);scene.clearColor=new B.Color4(.015,.035,.065,1);
 let disposed=false,running=false,observer;
 const camera=new B.ArcRotateCamera("Blue hour camera",-1.57,1.22,12.4,V(0,1.7,1),scene);
 camera.lowerRadiusLimit=2.2;camera.upperRadiusLimit=16;camera.lowerBetaLimit=.45;camera.upperBetaLimit=1.48;
 camera.lowerAlphaLimit=-2.65;camera.upperAlphaLimit=-.48;camera.fov=.85;camera.panningSensibility=0;camera.wheelPrecision=50;camera.pinchPrecision=75;camera.attachControl(canvas,true);
 const ambient=new B.HemisphericLight("Moon bounce",V(0,1,0),scene);ambient.intensity=.55;ambient.diffuse=C("#b1cedf");ambient.groundColor=C("#253832");
 const moon=new B.DirectionalLight("Blue hour",V(-.3,-.6,-1),scene);moon.position=V(2,7,5);moon.intensity=.65;moon.diffuse=C("#b1d6ef");
 const warm=new B.PointLight("Warm library",V(-3,3,2),scene);warm.diffuse=C("#ffc17c");warm.intensity=2.3;warm.range=9;
 const glow=new B.GlowLayer("Lantern bloom",scene,{mainTextureFixedSize:mobile?256:512});glow.intensity=.38;
 function mat(name,color,rough=.7,metal=0){const m=new B.PBRMaterial(name,scene);m.albedoColor=C(color);m.roughness=rough;m.metallic=metal;return m}
 const gold=mat("Champagne brass","#dbb373",.28,.65),wood=mat("Dark walnut","#4a2920",.42),wall=mat("Emerald limewash","#173b37",.8),ivory=mat("Ivory linen","#e9dfc9",.94),jade=mat("Deep velvet","#164a39",.85),leaf=mat("Olive foliage","#637b3e",.6),pot=mat("Glazed ceramic","#9b8763",.54);
 const flame=mat("Amber glass","#ffda8a",.35);flame.emissiveColor=C("#ffb44c").scale(.8);
 function texture(name,w,h,paint){const t=new B.DynamicTexture(name,{width:w,height:h},scene,true);paint(t.getContext(),w,h);t.update();return t}
 const rand=n=>{const x=Math.sin(n*91.73+17)*43758.54;return x-Math.floor(x)};
 wood.albedoTexture=texture("Walnut grain",512,1024,(g,w,h)=>{g.fillStyle="#543425";g.fillRect(0,0,w,h);for(let i=0;i<1100;i++){let x=rand(i)*w;g.strokeStyle=i%2?"#b47a4333":"#170e0a55";g.lineWidth=.4+rand(i+8)*1.6;g.beginPath();g.moveTo(x,0);g.bezierCurveTo(x+12,h*.3,x-16,h*.7,x+4,h);g.stroke()}});
 function box(n,w,h,d,x,y,z,m,p){const o=B.MeshBuilder.CreateBox(n,{width:w,height:h,depth:d},scene);o.position.set(x,y,z);o.material=m;if(p)o.parent=p;return o}
 function ball(n,x,y,z,a,b,c,m,p){const o=B.MeshBuilder.CreateSphere(n,{diameter:1,segments:mobile?16:28},scene);o.position.set(x,y,z);o.scaling.set(a,b,c);o.material=m;if(p)o.parent=p;return o}
 function tube(n,pts,r,m,p){const o=B.MeshBuilder.CreateTube(n,{path:pts.map(a=>V(...a)),radius:r,tessellation:mobile?8:16},scene);o.material=m;if(p)o.parent=p;return o}
 function cyl(n,r,h,x,y,z,m,p,top=1,bottom=1){const o=B.MeshBuilder.CreateCylinder(n,{height:h,diameterTop:2*r*top,diameterBottom:2*r*bottom,tessellation:32},scene);o.position.set(x,y,z);o.material=m;if(p)o.parent=p;return o}
 function arch(x,y,z,w,h,m,r){let pts=[[x-w/2,.25,z],[x-w/2,y,z]];for(let i=0;i<=64;i++){let a=Math.PI-i*Math.PI/64;pts.push([x+w*.5*Math.cos(a),y+h*Math.sin(a),z])}pts.push([x+w/2,.25,z]);return tube("Sculpted arch",pts,r,m)}
 const floor=mat("Polished walnut floor","#ffffff",.38);
 floor.albedoTexture=texture("Walnut parquet",1024,1024,(g,w,h)=>{g.fillStyle="#281b17";g.fillRect(0,0,w,h);for(let row=0;row<12;row++)for(let col=-1;col<6;col++){let x=col*205+(row%2)*100,y=row*85;let a=45+Math.floor(rand(row*9+col)*40);g.fillStyle="rgb("+a+","+Math.floor(a*.66)+","+Math.floor(a*.43)+")";g.fillRect(x+1,y+1,203,83);for(let k=0;k<12;k++){g.strokeStyle="#d6a16d17";g.beginPath();g.moveTo(x,y+k*7);g.bezierCurveTo(x+70,y+k*7+3,x+130,y+k*7-2,x+203,y+k*7);g.stroke()}}});
 const ground=B.MeshBuilder.CreateGround("Polished floor",{width:11,height:11},scene);ground.material=floor;ground.receiveShadows=true;
 box("Left wall",.24,5.8,11,-5.5,2.9,0,wall);box("Rear wall",11,5.8,.22,0,2.9,5.4,wall);
 // Recessed arched window: alpha-masked texture with a layered moonlit river.
 const vista=texture("Blue hour river",1536,1024,(g,w,h)=>{g.clearRect(0,0,w,h);g.save();g.beginPath();g.moveTo(0,h);g.lineTo(0,350);g.bezierCurveTo(0,95,420,0,w/2,0);g.bezierCurveTo(1116,0,w,95,w,350);g.lineTo(w,h);g.closePath();g.clip();const sky=g.createLinearGradient(0,0,0,h);sky.addColorStop(0,"#10263d");sky.addColorStop(.52,"#46768b");sky.addColorStop(1,"#122e3f");g.fillStyle=sky;g.fillRect(0,0,w,h);for(let i=0;i<200;i++){g.fillStyle="#f5e8bd";g.globalAlpha=.15+rand(i)*.45;g.fillRect(rand(i+20)*w,rand(i+60)*400,1.3,1.3)}g.globalAlpha=1;g.fillStyle="#ffe8aa";g.beginPath();g.arc(1040,220,43,0,7);g.fill();g.fillStyle="#243e56";g.beginPath();g.arc(1056,206,40,0,7);g.fill();g.fillStyle="#123d3b";g.fillRect(450,485,640,160);for(let i=0;i<5;i++){let x=510+i*125;g.fillRect(x-9,370,18,240);g.beginPath();g.moveTo(x-16,370);g.lineTo(x,320);g.lineTo(x+16,370);g.fill();g.fillRect(x-45,505,90,90);g.beginPath();g.ellipse(x,505,49,65,0,Math.PI,0);g.fill()}for(let i=0;i<240;i++){let y=650+rand(i)*370,x=rand(i+83)*w;g.fillStyle=i%3?"#8bb9c02b":"#e7c48c45";g.fillRect(x,y,15+rand(i+1)*95,1+rand(i+2)*2)}g.restore()});vista.hasAlpha=true;
 const glass=new B.StandardMaterial("River window",scene);glass.diffuseTexture=vista;glass.emissiveTexture=vista;glass.useAlphaFromDiffuseTexture=true;glass.disableLighting=true;glass.backFaceCulling=false;
 const win=B.MeshBuilder.CreatePlane("Arched view",{width:7.6,height:5},scene);win.position.set(1.05,2.8,5.18);win.material=glass;
 arch(1.05,3.55,5.02,7.65,1.65,wood,.16);arch(1.05,3.55,4.90,7.45,1.58,gold,.045);
 for(let i=0;i<3;i++)box("Brass glazing bar",.035,3.1,.04,-1.4+i*2.35,1.96,4.92,gold);
 for(let j=0;j<6;j++){let y=.55+j*.77;box("Library shelf",2.5,.10,.55,-4.05,y,4.55,wood);box("Brass shelf trim",2.5,.025,.04,-4.05,y,4.24,gold);for(let i=0;i<13;i++){let h=.36+rand(j*13+i)*.25;box("Bound volume",.12,h,.29,-5.12+i*.168,y+.05+h/2,4.55,[jade,wood,ivory,gold][(j+i)%4]);}}
 arch(-4.05,4.15,4.21,2.6,.72,gold,.045);
 const shelfLight=new B.PointLight("Shelf gold wash",V(-4,3.7,3.8),scene);shelfLight.diffuse=C("#ffd199");shelfLight.intensity=1.2;shelfLight.range=4;
 const groups=new Map(),movingLeaves=[];
 function group(id,x,y,z){const g=new B.TransformNode(id,scene);g.position.set(x,y,z);groups.set(id,g);return g}
 function star(g,cx,cy,r){g.beginPath();for(let i=0;i<16;i++){let a=i*Math.PI/8-Math.PI/2,rr=i%2?r*.42:r;let x=cx+Math.cos(a)*rr,y=cy+Math.sin(a)*rr;i?g.lineTo(x,y):g.moveTo(x,y)}g.closePath();g.stroke()}
 const rugM=mat("Handwoven emerald carpet","#ffffff",.96);
 rugM.albedoTexture=texture("Fine gold carpet embroidery",1024,1536,(g,w,h)=>{g.fillStyle="#0d4436";g.fillRect(0,0,w,h);for(let i=0;i<h;i+=2){g.strokeStyle=i%4?"#ffffff0d":"#00000012";g.beginPath();g.moveTo(0,i);g.lineTo(w,i);g.stroke()}g.strokeStyle="#d8bb79";g.lineWidth=7;for(let i=20;i<86;i+=22)g.strokeRect(i,i,w-2*i,h-2*i);g.lineWidth=4;star(g,w/2,h/2,330);star(g,w/2,h/2,245);star(g,w/2,h/2,115);for(let y=135;y<h-100;y+=100){star(g,115,y,32);star(g,w-115,y,32)}for(let x=150;x<w-100;x+=120){star(g,x,120,28);star(g,x,h-120,28)}});
 const rug=group("rug_emerald",-.6,.035,-.5);const rugMesh=B.MeshBuilder.CreateGround("Emerald prayer rug",{width:3.2,height:4.7},scene);rugMesh.parent=rug;rugMesh.material=rugM;for(let i=0;i<48;i++){let x=-1.55+i*.066;tube("Silk fringe",[[x,0,-2.35],[x,0,-2.47]],.006,ivory,rug)}
 const rehal=group("stand_walnut",-.6,.04,-.6);for(const angle of [-.65,.65]){let m=box("Carved rehal wing",.86,.065,.63,0,.35,0,wood,rehal);m.rotation.z=angle}for(let j of [-1,1]){let p=box("Open book pages",.47,.045,.65,j*.23,.66,0,ivory,rehal);p.rotation.z=-j*.19;for(let k=0;k<5;k++)box("Page gilt edge",.43,.003,.008,j*.23,.636+k*.005,-.32,gold,rehal)}
 for(let i=0;i<3;i++){ball("Soft round floor cushion",2.2+i*.68,.18,-1.3+(i%2)*.7,.86,.36,.83,ivory);cyl("Cushion piping",.39,.025,2.2+i*.68,.12,-1.3+(i%2)*.7,gold)}
 const plant=group("plant_olive",3.9,0,1.1);cyl("Hand thrown planter",.43,.58,0,.29,0,pot,plant,1,.75);cyl("Dark soil",.39,.025,0,.59,0,wood,plant);tube("Twisted trunk",[[0,.5,0],[.12,1,0],[-.09,1.6,.06],[.04,2.5,0]],.085,wood,plant);
 for(let i=0;i<14;i++){let a=i*2.4,x=Math.cos(a)*(.65+rand(i)*.6),z=Math.sin(a)*.62,y=1.65+rand(i+44)*1.25;tube("Olive bough",[[0,1.3+rand(i)*.8,0],[x*.5,y-.1,z*.5],[x,y,z]],.022,wood,plant);for(let j=0;j<10;j++){let o=ball("Olive leaf",x+(rand(i*17+j)-.5)*.5,y+(rand(i*18+j+70)-.5)*.5,z+(rand(i*19+j+90)-.5)*.5,.19,.035,.08,leaf,plant);o.rotation.y=a+j;o.rotation.z=rand(j)*.8;movingLeaves.push([o,o.rotation.z])}}
 const lantern=group("lantern_brass",2.9,0,-2);cyl("Lantern plinth",.27,.1,0,.05,0,gold,lantern);cyl("Amber core",.18,.78,0,.53,0,flame,lantern);
 for(let i=0;i<8;i++){let a=i*Math.PI/4,x=Math.sin(a)*.24,z=Math.cos(a)*.24;tube("Filigree frame",[[x,.12,z],[x,.9,z],[x*.52,1.12,z*.52]],.022,gold,lantern);for(let k=0;k<3;k++)tube("Pierced diamond",[[x,.22+k*.22,z],[x+.035,.32+k*.22,z],[x,.42+k*.22,z],[x-.035,.32+k*.22,z],[x,.22+k*.22,z]],.009,gold,lantern)}
 cyl("Lantern crown",.27,.19,0,1.04,0,gold,lantern,.35,1);const lamp=new B.PointLight("Lantern light",V(0,.65,0),scene);lamp.parent=lantern;lamp.diffuse=C("#ffbc62");lamp.intensity=1.8;lamp.range=4.5;
 const art=group("art_geometry",-3.7,3.2,4.98);box("Carved wall panel",1.3,1.3,.07,0,0,0,jade,art);for(let n=0;n<3;n++){let p=[];for(let i=0;i<=16;i++){let a=i*Math.PI/8,r=(i%2?.28:.59)*(1-n*.25);p.push([Math.cos(a)*r,Math.sin(a)*r,-.06])}tube("Geometric gilded inlay",p,.014,gold,art)}
 const rainTex=new B.DynamicTexture("Moving window rain",{width:768,height:512},scene,false);rainTex.hasAlpha=true;const rainMat=new B.StandardMaterial("Rain glazing",scene);rainMat.diffuseTexture=rainTex;rainMat.emissiveTexture=rainTex;rainMat.useAlphaFromDiffuseTexture=true;rainMat.disableLighting=true;rainMat.backFaceCulling=false;rainMat.disableDepthWrite=true;
 const rainPlane=B.MeshBuilder.CreatePlane("Moving rain",{width:7.2,height:3.2},scene);rainPlane.position.set(1.05,2.0,4.96);rainPlane.material=rainMat;rainPlane.isPickable=false;
 let intensity=0,lastRain=0,selected=config.previewItem||null;
 function setRain(level){intensity=({off:0,drizzle:.25,steady:.6,storm:1})[level]||0;rainPlane.setEnabled(intensity>0)}
 setRain(config.rainLevel||"steady");
 function focusItem(id){const g=groups.get(id);if(!g)return;selected=id;camera.setTarget(g.position.add(V(0,id==="plant_olive"?1.5:id==="rug_emerald"?0:.5,0)));camera.radius=id==="rug_emerald"?6:4.3;camera.beta=id==="rug_emerald"?.65:1.13}
 const defaults=new Map([...groups].map(([id,g])=>[id,g.position.clone()]));
 function resetCamera(){camera.setTarget(V(0,1.7,1));camera.alpha=-1.57;camera.beta=1.22;camera.radius=12.4}
 function moveItem(dx,dz){const g=groups.get(selected);if(!g)return;g.position.x=Math.max(-4.5,Math.min(4.5,g.position.x+dx));g.position.z=Math.max(-4,Math.min(4.4,g.position.z+dz))}
 const click=scene.onPointerObservable.add(info=>{if(info.type!==B.PointerEventTypes.POINTERTAP)return;let m=info.pickInfo?.pickedMesh;while(m&&!groups.has(m.name))m=m.parent;if(m){selected=m.name;config.onSelect?.(selected)}});
 function render(){if(!running||disposed)return;const now=performance.now();if(now-lastRain>45&&intensity){lastRain=now;const g=rainTex.getContext();g.clearRect(0,0,768,512);for(let i=0;i<220*intensity;i++){let x=rand(i)*768,y=(rand(i+303)*512+now*(.08+rand(i+2)*.15))%540-14;g.strokeStyle="rgba(190,222,239,"+(.12+rand(i+8)*.22)+")";g.lineWidth=.6+rand(i+4);g.beginPath();g.moveTo(x,y);g.lineTo(x+2,y+9+rand(i+9)*19);g.stroke()}rainTex.update()}lamp.intensity=1.8+.12*Math.sin(now/210);if(!matchMedia("(prefers-reduced-motion: reduce)").matches)for(const [o,z] of movingLeaves)o.rotation.z=z+.035*Math.sin(now/900+o.position.x*3);scene.render()}
 const resize=()=>{if(!disposed)engine.resize()};window.addEventListener("resize",resize);if(window.ResizeObserver){observer=new ResizeObserver(resize);observer.observe(canvas.parentElement)}
 const ctl={setRain,setMood(m){ambient.intensity=m==="day"?.95:.55},focusItem,resetCamera,moveItem,rotateItem(a){const g=groups.get(selected);if(g)g.rotation.y+=a},resetItem(){const g=groups.get(selected);if(g){g.position.copyFrom(defaults.get(selected));g.rotation.y=0}},moveView(d){camera.radius=Math.max(2.2,Math.min(16,camera.radius-d*.65))},start(){if(!running&&!disposed){running=true;resize();engine.runRenderLoop(render)}},stop(){running=false;engine.stopRenderLoop(render)},dispose(){if(disposed)return;ctl.stop();disposed=true;observer?.disconnect();window.removeEventListener("resize",resize);scene.onPointerObservable.remove(click);scene.dispose();engine.dispose()}};
 ctl.start();return ctl;
}
