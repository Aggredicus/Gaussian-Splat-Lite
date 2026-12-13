import * as THREE from "three";
import { validateTerrain } from "../studio/ground-grid.js";
import { advance, decodeElevation, sampleTiles, stickVector, terrainHeight, tilePlan } from "./navigation.js";

const $ = id => document.getElementById(id);
const say = message => { $("status").textContent = message; $("panelStatus").textContent = message; };
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa9cddd);
scene.fog = new THREE.FogExp2(0xa9cddd, .0011);
const camera = new THREE.PerspectiveCamera(68, 1, .08, 3500);
let renderer;
let grid, mesh, texture, generation = 0, textureGeneration = 0, request;
let state = {x:0,z:0,y:1.65,yaw:0,pitch:0,agl:1.65,mode:"walk"};
const keys = new Set();
let lift = 0;
const sticks = {};
function bindStick(id) {
  const el=$(id), knob=el.firstElementChild;
  let pointer=null;
  const value={x:0,y:0};
  const update=e=>{
    const rect=el.getBoundingClientRect(),radius=rect.width*.33;
    const v=stickVector(e.clientX-rect.left-rect.width/2,e.clientY-rect.top-rect.height/2,radius);
    Object.assign(value,v);
    knob.style.transform="translate("+v.x*radius+"px,"+v.y*radius+"px)";
  };
  const reset=()=>{
    const p=pointer;pointer=null;
    if(p!==null&&el.hasPointerCapture(p))el.releasePointerCapture(p);
    value.x=0;value.y=0;knob.style.transform="";
  };
  el.addEventListener("pointerdown",e=>{
    if(pointer!==null)return;
    e.preventDefault();pointer=e.pointerId;el.setPointerCapture(pointer);update(e);
  });
  el.addEventListener("pointermove",e=>{if(e.pointerId===pointer)update(e);});
  for(const event of ["pointerup","pointercancel","lostpointercapture"])el.addEventListener(event,e=>{if(e.pointerId===pointer)reset();});
  return {value,reset};
}
sticks.move=bindStick("move");sticks.look=bindStick("look");
function clearControls(){keys.clear();sticks.move.reset();sticks.look.reset();lift=0;}
window.addEventListener("blur",clearControls);
document.addEventListener("visibilitychange",()=>{if(document.hidden)clearControls();});
function panel(open){
  $("panel").hidden=!open;$("settings").setAttribute("aria-expanded",String(open));clearControls();
}
$("settings").onclick=()=>panel($("panel").hidden);
$("close").onclick=()=>panel(false);
window.addEventListener("keydown",e=>{
  if(e.key==="Escape"){panel(false);return;}
  if(!$("panel").hidden||["INPUT","BUTTON","SELECT","TEXTAREA"].includes(e.target.tagName))return;
  const k=e.key.toLowerCase();
  if(["w","a","s","d","q","e","arrowup","arrowdown","arrowleft","arrowright"].includes(k)){keys.add(k);e.preventDefault();}
});
window.addEventListener("keyup",e=>keys.delete(e.key.toLowerCase()));
for(const [id,dir] of [["up",1],["down",-1]]){
  const button=$(id);
  button.addEventListener("pointerdown",e=>{e.preventDefault();button.setPointerCapture(e.pointerId);lift=dir;});
  for(const ev of ["pointerup","pointercancel","lostpointercapture"])button.addEventListener(ev,()=>{if(lift===dir)lift=0;});
}
function mode(value){
  state.mode=value;state.agl=value==="drone"?20:1.65;
  $("walk").setAttribute("aria-pressed",String(value==="walk"));
  $("drone").setAttribute("aria-pressed",String(value==="drone"));
  $("lift").hidden=value!=="drone";
  $("modeText").textContent=value==="drone"?"Drone":"Walk";
  lift=0;
}
$("walk").onclick=()=>mode("walk");
$("drone").onclick=()=>mode("drone");
function reset(){
  state.x=0;state.z=0;state.yaw=0;state.pitch=state.mode==="drone"?-.3:0;
  state.agl=state.mode==="drone"?20:1.65;
}
$("reset").onclick=reset;
function clearTexture(){
  textureGeneration++;
  if(texture){texture.dispose();texture=undefined;}
  if(mesh){mesh.material.map=null;mesh.material.vertexColors=true;mesh.material.needsUpdate=true;}
  $("textureFile").value="";
}
function applyGrid(next){
  clearTexture();
  if(mesh){scene.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();}
  grid=next;
  const geometry=new THREE.PlaneGeometry(grid.size,grid.size,grid.segments,grid.segments);
  geometry.rotateX(-Math.PI/2);
  const p=geometry.attributes.position, colors=new Float32Array(p.count*3), color=new THREE.Color();
  let min=Infinity,max=-Infinity;
  for(const h of grid.heights){min=Math.min(min,h);max=Math.max(max,h);}
  for(let i=0;i<p.count;i++){
    const h=grid.heights[i];p.setY(i,h);
    const t=(h-min)/Math.max(1,max-min);
    color.setHSL(.22-.13*t,.33,.29+.26*t);color.toArray(colors,i*3);
  }
  geometry.setAttribute("color",new THREE.BufferAttribute(colors,3));geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));
  scene.add(mesh);
  scene.fog.density=1/Math.max(300,grid.size*1.5);
  $("source").textContent=grid.source;
  $("share").disabled=!grid.location;
  reset();say(grid.source+" · "+grid.size+" m square");
}
function synthetic(){
  request?.abort();generation++;$("load").disabled=false;
  const size=800,segments=96,heights=[];
  for(let r=0;r<=segments;r++)for(let c=0;c<=segments;c++){
    const x=(c/segments-.5)*size,z=(r/segments-.5)*size;
    heights.push(12*Math.sin(x/95)*Math.cos(z/150)+24*Math.exp(-((x-125)**2+(z+160)**2)/18000));
  }
  applyGrid({size,segments,heights,origin:0,source:"Synthetic terrain · not real measurements"});
}
$("demo").onclick=()=>{synthetic();panel(false);};
async function loadOpen(){
  const lat=Number($("lat").value),lon=Number($("lon").value),size=Number($("size").value);
  if(![$("lat"),$("lon"),$("size")].every(el=>el.value.trim()))throw new Error("Enter all coordinates and size.");
  const plan=tilePlan(lat,lon,size);
  request?.abort();const abort=new AbortController();request=abort;
  const epoch=++generation,tiles=new Map();
  $("load").disabled=true;say("Loading "+plan.tiles.length+" open elevation tiles…");
  const timer=setTimeout(()=>abort.abort(),45000);
  try{
    let done=0;
    for(let i=0;i<plan.tiles.length;i+=6){
      await Promise.all(plan.tiles.slice(i,i+6).map(async tile=>{
        const url="https://s3.amazonaws.com/elevation-tiles-prod/terrarium/"+tile.z+"/"+tile.x+"/"+tile.y+".png";
        const response=await fetch(url,{signal:abort.signal,credentials:"omit",referrerPolicy:"no-referrer"});
        if(!response.ok)throw new Error("Elevation tile HTTP "+response.status);
        const bitmap=await createImageBitmap(await response.blob(),{colorSpaceConversion:"none"});
        try{
          if(bitmap.width!==256||bitmap.height!==256)throw new Error("Unexpected elevation tile size");
          const canvas=document.createElement("canvas");canvas.width=256;canvas.height=256;
          const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(bitmap,0,0);
          tiles.set(tile.x+","+tile.y,ctx.getImageData(0,0,256,256).data);
        }finally{bitmap.close();}
        if(epoch===generation)say("Elevation tiles "+(++done)+"/"+plan.tiles.length);
      }));
    }
    if(epoch!==generation)return;
    const values=sampleTiles(plan,(x,y)=>{
      const data=tiles.get(Math.floor(x/256)+","+Math.floor(y/256));
      if(!data)return NaN;
      const i=((y%256)*256+x%256)*4;
      return data[i+3]===255?decodeElevation(data[i],data[i+1],data[i+2]):NaN;
    });
    applyGrid({...values,size,segments:plan.segments,source:"Mapzen / AWS Terrain Tiles · regional DEM",location:{lat,lon,size},sampleMetres:plan.metresPerPixel});
    panel(false);
    say("Open DEM loaded · approx. "+plan.metresPerPixel.toFixed(1)+" m source pixel spacing · regional reference only");
  }finally{clearTimeout(timer);if(epoch===generation)$("load").disabled=false;}
}
$("locationForm").onsubmit=async e=>{
  e.preventDefault();
  try{await loadOpen();}catch(error){say("DEM load failed: "+error.message+". Existing terrain retained.");}
  finally{$("load").disabled=false;}
};
$("gridFile").onchange=async()=>{
  const file=$("gridFile").files[0];if(!file)return;
  request?.abort();const epoch=++generation;
  try{
    if(file.size>4*1024*1024)throw new Error("Grid file exceeds 4 MiB.");
    const data=validateTerrain(JSON.parse(await file.text()));
    if(epoch!==generation)return;
    applyGrid({size:data.size,segments:data.segments,heights:data.heights,origin:data.frame.origin[2],frame:data.frame,source:data.source});
    panel(false);
  }catch(error){say("Grid import failed: "+error.message);}
  finally{$("gridFile").value="";$("load").disabled=false;}
};
$("textureFile").onchange=async()=>{
  const file=$("textureFile").files[0];if(!file)return;
  const target=mesh,epoch=++textureGeneration;
  try{
    if(!$("rights").checked)throw new Error("Confirm rights and matching terrain extent first.");
    if(file.size>30*1024*1024)throw new Error("Texture exceeds 30 MiB.");
    if(!mesh)throw new Error("Load terrain first.");
    if(!["image/jpeg","image/png","image/webp"].includes(file.type))throw new Error("Choose a JPEG, PNG or WebP image.");
    const url=URL.createObjectURL(file);
    try{
      const image=new Image();image.src=url;await image.decode();
      if(image.width>4096||image.height>4096)throw new Error("Use an image no larger than 4096 × 4096.");
      if(epoch!==textureGeneration||target!==mesh)return;
      texture?.dispose();texture=new THREE.Texture(image);texture.colorSpace=THREE.SRGBColorSpace;texture.needsUpdate=true;
      mesh.material.map=texture;mesh.material.vertexColors=false;mesh.material.needsUpdate=true;
      say("Local aerial texture applied · user-attested rights");
      panel(false);
    }finally{URL.revokeObjectURL(url);}
  }catch(error){say("Texture import failed: "+error.message);}
  finally{$("textureFile").value="";}
};
$("clearTexture").onclick=clearTexture;
$("share").onclick=async()=>{
  if(!grid?.location)return;
  const url=new URL(location.href);url.search="";
  for(const [k,v] of Object.entries(grid.location))url.searchParams.set(k,v);
  try{await navigator.clipboard.writeText(url.href);say("DEM location link copied.");}
  catch{say("Clipboard unavailable. Use the location fields to recreate this view.");}
};
$("save").onclick=()=>{
  if(!grid)return;
  const data={schema:"gsl-explorer-viewpoint",version:1,source:grid.source,location:grid.location??null,frame:grid.frame??null,origin:grid.origin,size:grid.size,state:{...state},textureAttached:Boolean(texture)};
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="explorer-viewpoint.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
function hud(){
  const heading=((Math.round(-state.yaw*180/Math.PI)%360)+360)%360;
  $("heading").textContent=["N","NE","E","SE","S","SW","W","NW"][Math.round(heading/45)%8]+" · "+String(heading).padStart(3,"0")+"°";
  $("altitude").textContent=state.agl.toFixed(state.mode==="walk"?2:1)+" m";
}
try{
  renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:"high-performance"});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
  $("viewport").append(renderer.domElement);
  renderer.domElement.addEventListener("webglcontextlost",e=>{e.preventDefault();renderer.setAnimationLoop(null);say("Graphics context lost. Reload Explorer to recover.");});
  const ambient=new THREE.HemisphereLight(0xeaf7ff,0x6d7054,2.2);
  const sun=new THREE.DirectionalLight(0xffefca,2.4);sun.position.set(-200,400,-100);scene.add(ambient,sun);
  const resize=()=>{const w=$("viewport").clientWidth,h=$("viewport").clientHeight;renderer.setSize(w,h,false);camera.aspect=w/Math.max(1,h);camera.updateProjectionMatrix();};
  new ResizeObserver(resize).observe($("viewport"));resize();
  synthetic();
  let last=performance.now();
  renderer.setAnimationLoop(()=>{
    const now=performance.now(),dt=(now-last)/1000;last=now;
    const k=name=>keys.has(name)?1:0;
    const clamp=n=>Math.max(-1,Math.min(1,n));
    if($("panel").hidden)state=advance(state,{right:clamp(sticks.move.value.x+k("d")-k("a")),forward:clamp(-sticks.move.value.y+k("w")-k("s")),lookX:clamp(sticks.look.value.x+k("arrowright")-k("arrowleft")),lookY:clamp(sticks.look.value.y+k("arrowdown")-k("arrowup")),lift:clamp(lift+k("q")-k("e"))},grid,dt);
    else state.y=terrainHeight(grid,state.x,state.z)+state.agl;
    camera.position.set(state.x,state.y,state.z);camera.rotation.set(state.pitch,state.yaw,0,"YXZ");
    hud();renderer.render(scene,camera);
  });
  const params=new URLSearchParams(location.search);
  if(["lat","lon","size"].every(k=>params.has(k))){
    // Shared location links intentionally load only public DEM coordinates.
    for(const id of ["lat","lon","size"])$(id).value=params.get(id);
    loadOpen().catch(error=>say("Shared DEM load failed: "+error.message+". Synthetic fallback retained.")).finally(()=>{$("load").disabled=false;});
  }
}catch(error){say("Graphics could not start: "+error.message+". Try another browser with WebGL2.");}
