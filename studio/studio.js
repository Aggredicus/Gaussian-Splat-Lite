import { unzipSync, zipSync } from "fflate";
import {
  GaussianSplatRenderer,
  SplatEdit,
  SplatEditBlind,
  SplatEditBlindField,
  SplatEditRgbaBlendMode,
  SplatEditSdf,
  SplatEditSdfType,
  SplatMesh,
} from "gaussian-splat-lite";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { OBJExporter } from "three/addons/exporters/OBJExporter.js";
import { WebGPURenderer } from "three/webgpu";

import { semanticKey, semanticLabel, semanticOptions, upsertSemanticRecord, validateSemanticRecords } from "./semantic.js";

import { TERRAIN_SIZE, TERRAIN_SEGMENTS, TERRAIN_COUNT, terrainDifference, validateTerrain } from "./ground-grid.js";

const $ = (id) => document.getElementById(id);
const say = (message) => { $("status").textContent = message; };
const number = (id, min, max, fallback) => {
  const n = Number($(id).value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const SIZE = TERRAIN_SIZE;
const SEGMENTS = TERRAIN_SEGMENTS;
const COUNT = TERRAIN_COUNT;
const LIMIT = 150 * 1024 * 1024;
const scene = new THREE.Scene();
scene.background = new THREE.Color("#142126");
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 2000);
camera.position.set(20, 18, 24);
const renderer = new WebGPURenderer({ antialias: true });
try {
  await renderer.init();
} catch (error) {
  say("Renderer unavailable: " + error.message);
  throw error;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
$("viewport").prepend(renderer.domElement);
scene.add(new GaussianSplatRenderer({ renderer }));
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 0, 0);
controls.update();
const terrainGeometry = new THREE.PlaneGeometry(SIZE, SIZE, SEGMENTS, SEGMENTS);
terrainGeometry.rotateX(-Math.PI / 2);
const terrain = new THREE.Mesh(terrainGeometry, new THREE.MeshStandardMaterial({
  color: "#638456", transparent: true, opacity: 0.68, side: THREE.DoubleSide,
}));
const groundGeometry=terrainGeometry.clone();
const groundMesh=new THREE.Mesh(groundGeometry,new THREE.MeshBasicMaterial({color:0x75c5f0,wireframe:true,depthTest:false,transparent:true,opacity:.65}));
groundMesh.visible=false;
scene.add(groundMesh);
let groundBaseline=null;
scene.add(terrain, new THREE.HemisphereLight(0xffffff, 0x334433, 2.3));
const light = new THREE.DirectionalLight(0xffffff, 2);
light.position.set(12, 30, 8);
scene.add(light);
const drawings = new THREE.Group();
const masks = new THREE.Group();
scene.add(drawings, masks);
let grid;
let model;
let modelFile;
let semanticRecords = [];
let semanticSelection = null;
let semanticEdits = [];
let semanticHighlight;
let pickedIds = {};
let modelBusy = false;
let siteAddress = "";
let media = [];
let previewURL;
let strokes = [];
let maskSpecs = [];
let markers = [];
let history = [];
let activeStroke;
let drag;
let lastPoint;
const keys = new Set();
let previousTime = performance.now();
const raycaster = new THREE.Raycaster();
const pos = terrainGeometry.attributes.position;
const heights = () => Array.from({length: COUNT}, (_, i) => pos.getY(i));

function disposeGroup(group) {
  for (const child of [...group.children]) {
    child.removeFromParent();
    child.geometry?.dispose();
    child.material?.dispose();
  }
}
function applyHeights(values) {
  for (let i = 0; i < COUNT; i++) pos.setY(i, values[i]);
  pos.needsUpdate = true;
  terrainGeometry.computeVertexNormals();
  terrainGeometry.computeBoundingSphere();
  terrainGeometry.computeBoundingBox();
  updateEarthworks();
}
function updateEarthworks() {
  if (!groundBaseline) {
    $("earthworks").textContent="Cut / fill unavailable until baseline is loaded.";
    return;
  }
  const {cut,fill,net}=terrainDifference(groundBaseline.heights,heights());
  $("earthworks").textContent="Approx. cut "+cut.toFixed(2)+" m³ · fill "+fill.toFixed(2)+" m³ · net "+net.toFixed(2)+" m³";
}
function setGroundBaseline(data) {
  groundBaseline=data;
  if(data){
    const gp=groundGeometry.attributes.position;
    for(let i=0;i<COUNT;i++)gp.setY(i,data.heights[i]);
    gp.needsUpdate=true;
    groundGeometry.computeBoundingSphere();
    $("groundStatus").textContent=data.source+" · "+data.frame.horizontalCrs+" · "+data.frame.verticalDatum+" · "+data.groundPointCount+" ground returns";
  }else{
    $("groundStatus").textContent="No LiDAR baseline loaded. Terrain is nominal.";
  }
  groundMesh.visible=Boolean(data)&&$("showGround").checked;
  updateEarthworks();
}
function gridSettings() {
  return {spacing:number("spacing", .1, 10, 1), angle:number("angle",-3600,3600,0)};
}
function rebuildGrid() {
  if (grid) {
    grid.removeFromParent();
    grid.geometry.dispose();
    grid.material.dispose();
  }
  const {spacing, angle} = gridSettings();
  const divisions = Math.max(1, Math.floor(SIZE / (2 * spacing)));
  const points = [];
  const extent = divisions * spacing;
  for (let i = -divisions; i <= divisions; i++) {
    const p = i * spacing;
    points.push(-extent,0,p,extent,0,p,p,0,-extent,p,0,extent);
  }
  grid = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position",
    new THREE.Float32BufferAttribute(points,3)),new THREE.LineBasicMaterial({color:0x7caaa1,transparent:true,opacity:.65}));
  grid.position.y = .025;
  grid.rotation.y = angle * Math.PI / 180;
  grid.visible = $("showGrid").checked;
  scene.add(grid);
}
function rebuildDrawings() {
  disposeGroup(drawings);
  for (const stroke of strokes) {
    if (stroke.points.length < 2) continue;
    const points = stroke.points.map(p => new THREE.Vector3(...p));
    drawings.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({color:stroke.color,depthTest:false})));
  }
  for (const p of markers) {
    const pin = new THREE.Mesh(new THREE.SphereGeometry(.19,12,8),
      new THREE.MeshBasicMaterial({color:0xff9e55,depthTest:false}));
    pin.position.fromArray(p);
    drawings.add(pin);
  }
  drawings.visible = $("showDesign").checked;
}
function rebuildMasks() {
  for(const edit of [...masks.children])edit.removeFromParent();
  if (!model || !$("showMasks").checked) return;
  for (const spec of maskSpecs) {
    const edit = new SplatEdit({softEdge: .05});
    const shape = new SplatEditSdf({type:SplatEditSdfType.SPHERE,opacity:0,radius:spec.radius});
    shape.position.fromArray(spec.center);
    edit.add(shape);
    masks.add(edit);
  }
}
function clearSemanticRender() {
  for (const edit of semanticEdits) edit.removeFromParent();
  semanticEdits = [];
  semanticHighlight?.removeFromParent();
  semanticHighlight = undefined;
}
function rebuildSemantic() {
  clearSemanticRender();
  if (!model) return;
  if ($("showSemantic").checked) {
    // Color and visibility are independent so a part tint cannot reveal a hidden object.
    for (const field of ["object_id", "part_id"]) {
      const entries = semanticRecords.filter(r => r.field === field);
      const tint = entries.filter(r => r.tint).map(r => new SplatEditBlindField({
        field, value:r.value, color:new THREE.Color(r.tint),
      }));
      const hidden = entries.filter(r => r.hidden).map(r => new SplatEditBlindField({
        field, value:r.value, opacity:0,
      }));
      for (const [fields, mode] of [[tint,SplatEditRgbaBlendMode.SET_RGBA],[hidden,SplatEditRgbaBlendMode.MULTIPLY_RGBA]]) {
        if (!fields.length) continue;
        const edit = new SplatEditBlind({fields, rgbaBlendMode:mode});
        model.add(edit);
        semanticEdits.push(edit);
      }
    }
  }
  if (semanticSelection && $("showSemantic").checked) {
    semanticHighlight = new SplatEditBlind({rgbaBlendMode:SplatEditRgbaBlendMode.ADD_RGBA,fields:[
      new SplatEditBlindField({field:semanticSelection.field,value:semanticSelection.value,color:{r:.2,g:.2,b:.2}}),
    ]});
    model.add(semanticHighlight);
  }
}
function semanticMenu() {
  const select=$("semanticChoice");
  select.replaceChildren(new Option("Select an ID",""));
  const rows=new Map(semanticOptions(model?.splats).map(r=>[semanticKey(r.field,r.value),r]));
  for (const r of semanticRecords) rows.set(semanticKey(r.field,r.value),r);
  if (semanticSelection) rows.set(semanticKey(semanticSelection.field,semanticSelection.value),semanticSelection);
  for (const [key,r] of rows) select.add(new Option(r.field+" · "+r.label+" ("+r.value+")",key));
  select.value=semanticSelection?semanticKey(semanticSelection.field,semanticSelection.value):"";
}
function selectSemantic(field,value) {
  const key=semanticKey(field,value);
  const existing=semanticRecords.find(r=>semanticKey(r.field,r.value)===key);
  semanticSelection={field,value,label:existing?.label??semanticLabel(model?.splats,field,value)};
  $("semanticField").value=field;
  $("semanticName").value=semanticSelection.label;
  $("semanticCategory").value=existing?.category??"Unclassified";
  $("semanticSpecies").value=existing?.species??"";
  $("semanticNotes").value=existing?.notes??"";
  $("semanticHidden").checked=existing?.hidden??false;
  $("semanticTintEnabled").checked=Boolean(existing?.tint);
  $("semanticTint").value=existing?.tint??"#9cd37e";
  $("semanticStatus").textContent=semanticSelection.label+" · "+key;
  semanticMenu();
  rebuildSemantic();
}
function resetSemanticSelection() {
  semanticSelection=null;
  pickedIds={};
  $("semanticName").value="";
  $("semanticCategory").value="Unclassified";
  $("semanticSpecies").value="";
  $("semanticNotes").value="";
  $("semanticHidden").checked=false;
  $("semanticTintEnabled").checked=false;
  $("semanticStatus").textContent=model?"Tap a classified surface or choose a known ID.":"Load a classified SOG model.";
  semanticMenu();
  rebuildSemantic();
}
function inspectSemantic(event) {
  if (!model?.visible) {say("Show a classified capture first");return;}
  const intersection=hitResult(event,model);
  if (!intersection) {say("No Gaussian selected");return;}
  const blind=intersection.object.splats.getSplat(intersection.index,false,true).blind;
  pickedIds=Object.fromEntries(["object_id","part_id"].filter(f=>Number.isSafeInteger(blind?.[f])&&blind[f]>=0&&blind[f]<=0xffffffff).map(f=>[f,blind[f]]));
  const field=Object.hasOwn(pickedIds,$("semanticField").value)?$("semanticField").value:Object.keys(pickedIds)[0];
  if (!field) {say("This Gaussian has no categorical IDs");return;}
  selectSemantic(field,pickedIds[field]);
  say(Object.entries(pickedIds).map(([f,v])=>f+": "+semanticLabel(model.splats,f,v)+" ("+v+")").join(" · "));
}
function modelTransform() {
  if (!model) return;
  model.scale.setScalar(number("scale",.001,1000,1));
  model.rotation.set(Number($("orientation").value) * Math.PI / 180,
    number("yaw",-3600,3600,0) * Math.PI / 180,0,"YXZ");
  model.position.y = number("offset",-10000,10000,0);
  model.visible = $("showModel").checked;
  model.updateMatrixWorld(true);
}
async function loadModel(file) {
  if (!file || modelBusy) return;
  modelBusy = true;
  let next;
  say("Loading " + file.name);
  try {
    next = new SplatMesh({file});
    await next.initialized;
    clearSemanticRender();
    if (model) { model.removeFromParent(); model.dispose(); }
    semanticRecords=[];
    history=[];
    model = next;
    modelFile = file;
    scene.add(model);
    modelTransform();
    rebuildMasks();
    resetSemanticSelection();
    say("Loaded " + file.name + " · " + model.numSplats + " Gaussians");
    return true;
  } catch (error) {
    next?.dispose();
    say("Model load failed: " + error.message);
    return false;
  } finally {
    modelBusy = false;
  }
}
function frameModel() {
  if (!model) return;
  const box = model.getBoundingBox().applyMatrix4(model.matrixWorld);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3()).length();
  if (!Number.isFinite(size) || size <= 0) return;
  controls.target.copy(center);
  camera.position.copy(center).add(new THREE.Vector3(0.65,0.45,0.65).multiplyScalar(size));
  controls.update();
}
function snapshot() {
  history.push({heights:heights(),strokes:structuredClone(strokes),
    masks:structuredClone(maskSpecs),markers:structuredClone(markers),semanticRecords:structuredClone(semanticRecords)});
  if (history.length > 24) history.shift();
}
function applyEdits(state) {
  applyHeights(state.heights);
  strokes = state.strokes;
  maskSpecs = state.masks;
  markers = state.markers;
  semanticRecords=state.semanticRecords??[];
  rebuildDrawings();
  rebuildMasks();
  resetSemanticSelection();
}
function hitResult(event, target) {
  const rect = renderer.domElement.getBoundingClientRect();
  camera.updateWorldMatrix(true,false);
  target.updateWorldMatrix(true,false);
  raycaster.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,
    1-(event.clientY-rect.top)/rect.height*2),camera);
  return raycaster.intersectObject(target,false)[0];
}
function hit(event,target){return hitResult(event,target)?.point;}
function snapPoint(p) {
  if (!$("snap").checked) return p;
  const {spacing,angle}=gridSettings();
  const axis = new THREE.Vector3(0,1,0);
  p.applyAxisAngle(axis,-angle*Math.PI/180);
  p.x=Math.round(p.x/spacing)*spacing;
  p.z=Math.round(p.z/spacing)*spacing;
  p.applyAxisAngle(axis,angle*Math.PI/180);
  const downward = new THREE.Raycaster(new THREE.Vector3(p.x,1000,p.z),new THREE.Vector3(0,-1,0));
  const ground = downward.intersectObject(terrain,false)[0];
  if (ground) p.y=ground.point.y;
  return p;
}
function sculpt(p,tool) {
  const radius=number("radius",.1,10,1);
  const strength=number("strength",.01,2,.25);
  const old=heights();
  for(let i=0;i<COUNT;i++) {
    const dist=Math.hypot(pos.getX(i)-p.x,pos.getZ(i)-p.z);
    if(dist>=radius) continue;
    const weight=(1-dist/radius)**2;
    let y=old[i];
    if(tool==="smooth"){
      const row=Math.floor(i/(SEGMENTS+1)),col=i%(SEGMENTS+1);
      const adjacent=[];
      if(row>0) adjacent.push(old[i-SEGMENTS-1]);
      if(row<SEGMENTS) adjacent.push(old[i+SEGMENTS+1]);
      if(col>0) adjacent.push(old[i-1]);
      if(col<SEGMENTS) adjacent.push(old[i+1]);
      const mean=adjacent.reduce((a,b)=>a+b,0)/adjacent.length;
      y+=(mean-y)*Math.min(1,strength)*weight;
    } else y+=(tool==="raise"?1:-1)*strength*weight;
    pos.setY(i,Math.min(50,Math.max(-50,y)));
  }
  pos.needsUpdate=true;
  terrainGeometry.computeVertexNormals();
  terrainGeometry.computeBoundingSphere();
  terrainGeometry.computeBoundingBox();
  updateEarthworks();
}
function brush(event,tool) {
  const p=hit(event,terrain);
  if(!p) return;
  if(tool==="draw") snapPoint(p);
  if(lastPoint && p.distanceTo(lastPoint)<(tool==="draw"?.05:number("radius",.1,10,1)*.2)) return;
  lastPoint=p.clone();
  if(tool==="draw"){
    p.y+=.035;
    activeStroke.points.push(p.toArray());
    rebuildDrawings();
  } else sculpt(p,tool);
}
const canvas=renderer.domElement;
canvas.addEventListener("pointerdown",event=>{
  const tool=$("tool").value;
  if(tool==="orbit" || drag || event.button!==0) return;
  if(tool==="inspect"){inspectSemantic(event);return;}
  if(tool==="hide" || tool==="mark"){
    const p=(model && model.visible ? hit(event,model):undefined) || (tool==="mark"?hit(event,terrain):undefined);
    if(!p){say("No surface selected");return;}
    if(tool==="hide" && maskSpecs.length>=32){say("Mask limit: 32 regions");return;}
    snapshot();
    if(tool==="hide"){maskSpecs.push({center:p.toArray(),radius:number("radius",.1,10,1)});rebuildMasks();}
    else {markers.push(p.toArray());rebuildDrawings();}
    return;
  }
  drag={id:event.pointerId,x:event.clientX,y:event.clientY};
  canvas.setPointerCapture(event.pointerId);
  if(tool==="walk") return;
  if(!terrain.visible || !hit(event,terrain)){drag=undefined;return;}
  snapshot();
  lastPoint=undefined;
  if(tool==="draw"){activeStroke={color:$("color").value,points:[]};strokes.push(activeStroke);}
  brush(event,tool);
});
canvas.addEventListener("pointermove",event=>{
  if(!drag || drag.id!==event.pointerId) return;
  const tool=$("tool").value;
  if(tool==="walk"){
    const euler=new THREE.Euler().setFromQuaternion(camera.quaternion,"YXZ");
    euler.y-=(event.clientX-drag.x)*.004;
    euler.x=Math.max(-1.5,Math.min(1.5,euler.x-(event.clientY-drag.y)*.004));
    camera.quaternion.setFromEuler(euler);
    drag.x=event.clientX;drag.y=event.clientY;
  }else if(["draw","raise","lower","smooth"].includes(tool)) brush(event,tool);
});
function endDrag(event){
  if(drag?.id!==event.pointerId)return;
  drag=undefined;activeStroke=undefined;lastPoint=undefined;
}
canvas.addEventListener("pointerup",endDrag);
canvas.addEventListener("pointercancel",endDrag);
canvas.addEventListener("lostpointercapture",endDrag);
function mode(){
  drag=undefined;activeStroke=undefined;lastPoint=undefined;keys.clear();
  controls.enabled=$("tool").value==="orbit";
  if($("tool").value==="walk" && terrain.visible){
    const groundRay=new THREE.Raycaster(new THREE.Vector3(camera.position.x,1000,camera.position.z),new THREE.Vector3(0,-1,0));
    const ground=groundRay.intersectObject(terrain,false)[0];
    if(ground)camera.position.y=ground.point.y+1.65;
  }
  $("move").style.display=$("tool").value==="walk"?"grid":"none";
  if(controls.enabled){
    controls.target.copy(camera.position).add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(5));
    controls.update();
  }
}
window.addEventListener("keydown",e=>{
  if($("tool").value==="walk" && !["INPUT","TEXTAREA","SELECT","BUTTON"].includes(e.target?.tagName)){
    const key=e.key.toLowerCase();
    if("wasd".includes(key) && key.length===1){keys.add(key);e.preventDefault();}
  }
});
window.addEventListener("keyup",e=>keys.delete(e.key.toLowerCase()));
window.addEventListener("blur",()=>keys.clear());
for(const button of $("move").querySelectorAll("button")){
  button.addEventListener("pointerdown",e=>{button.setPointerCapture(e.pointerId);keys.add(button.dataset.key);});
  for(const type of ["pointerup","pointercancel","lostpointercapture"])
    button.addEventListener(type,()=>keys.delete(button.dataset.key));
}
function resize(){
  const {clientWidth:w,clientHeight:h}=$("viewport");
  if(!w||!h)return;
  renderer.setSize(w,h);
  camera.aspect=w/h;camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe($("viewport"));
renderer.setAnimationLoop(()=>{
  const now=performance.now();
  const dt=Math.min((now-previousTime)/1000,.05);
  previousTime=now;
  if(controls.enabled) controls.update();
  else if($("tool").value==="walk" && keys.size){
    const f=camera.getWorldDirection(new THREE.Vector3());f.y=0;f.normalize();
    const r=new THREE.Vector3().crossVectors(f,new THREE.Vector3(0,1,0));
    const direction=new THREE.Vector3();
    if(keys.has("w"))direction.add(f);if(keys.has("s"))direction.sub(f);
    if(keys.has("d"))direction.add(r);if(keys.has("a"))direction.sub(r);
    camera.position.addScaledVector(direction.normalize(),dt*2);
    const groundRay = new THREE.Raycaster(new THREE.Vector3(camera.position.x,1000,camera.position.z),new THREE.Vector3(0,-1,0));
    const ground=groundRay.intersectObject(terrain,false)[0];
    if(ground && terrain.visible)camera.position.y=ground.point.y+1.65;
  }
  renderer.render(scene,camera);
});
function preview(file){
  if(previewURL)URL.revokeObjectURL(previewURL);
  $("preview").pause();
  $("preview").removeAttribute("src");
  $("preview").load();
  $("photo").removeAttribute("src");
  $("preview").hidden=true;$("photo").hidden=true;
  if(!file)return;
  previewURL=URL.createObjectURL(file);
  const video=file.type.startsWith("video/");
  const el=video?$("preview"):$("photo");
  el.src=previewURL;el.hidden=false;
}
function mediaList(){
  $("mediaList").replaceChildren();
  for(const [i,file] of media.entries()){
    const row=document.createElement("div");
    const button=document.createElement("button");button.textContent=file.name;
    button.addEventListener("click",()=>preview(file));
    const remove=document.createElement("button");remove.textContent="Remove";
    remove.addEventListener("click",()=>{media.splice(i,1);preview();mediaList();});
    row.append(button,remove);$("mediaList").append(row);
  }
}
function download(name,data,type){
  const url=URL.createObjectURL(new Blob([data],{type}));
  const a=document.createElement("a");a.href=url;a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function addresses(){
  const value=$("address").value;
  $("address").replaceChildren(new Option("Select a site",""));
  for(const a of new Set($("addresses").value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)))
    $("address").add(new Option(a,a));
  $("address").value=value;
  street();
}
function street(){
  $("street").href="https://www.google.com/maps/search/?api=1&query="+encodeURIComponent($("address").value);
}
function manifest(){
  return {schema:"gsl-digital-twin",version:1,site:$("site").value,address:siteAddress,
    coordinateSystem:groundBaseline?{axes:"east-up-south",units:"m",georeferenced:true,frame:groundBaseline.frame,scope:"terrain only; capture registration not verified"}:{axes:"X right, Y up, Z depth",units:"nominal meters",georeferenced:false},
    terrain:{size:SIZE,segments:SEGMENTS,heights:heights(),provenance:"proposed, not surveyed",baseline:groundBaseline},
    strokes,markers,masks:maskSpecs,semanticRecords,grid:gridSettings(),
    visibility:Object.fromEntries(["showModel","showGrid","showTerrain","showDesign","showMasks","showSemantic","showGround"].map(id=>[id,$(id).checked])),
    model:modelFile?{name:modelFile.name,scale:number("scale",.001,1000,1),yaw:number("yaw",-3600,3600,0),offset:number("offset",-10000,10000,0),orientation:$("orientation").value}:null,
    captures:media.map(f=>({name:f.name,type:f.type})),camera:{position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),target:controls.target.toArray()}};
}
const validVec=(p,n=3)=>Array.isArray(p)&&p.length===n&&p.every(v=>Number.isFinite(v)&&Math.abs(v)<=1e7);
function validate(p){
  if (p?.terrain?.baseline != null) validateTerrain(p.terrain.baseline);
  if (p?.semanticRecords !== undefined) validateSemanticRecords(p.semanticRecords);
  if (p?.semanticRecords?.length && !p.model) throw new Error("Semantic records require a source model");
  if(p?.schema!=="gsl-digital-twin"||p.version!==1||p.terrain?.size!==SIZE||p.terrain?.segments!==SEGMENTS||
    !Array.isArray(p.terrain.heights)||p.terrain.heights.length!==COUNT||!p.terrain.heights.every(n=>Number.isFinite(n)&&Math.abs(n)<=50)||
    !Array.isArray(p.strokes)||p.strokes.length>10000||!p.strokes.every(s=>/^#[0-9a-f]{6}$/i.test(s.color)&&Array.isArray(s.points)&&s.points.length<=100000&&s.points.every(v=>validVec(v)))||
    !Array.isArray(p.markers)||p.markers.length>10000||!p.markers.every(v=>validVec(v))||
    !Array.isArray(p.masks)||p.masks.length>32||!p.masks.every(m=>validVec(m.center)&&Number.isFinite(m.radius)&&m.radius>=.1&&m.radius<=10)||
    !Array.isArray(p.captures)||p.captures.length>10000||!p.captures.every(f=>typeof f.name==="string"&&/^(image|video)\//.test(f.type))||
    (p.model && (typeof p.model.name!=="string"||!Number.isFinite(p.model.scale)||p.model.scale<.001||p.model.scale>1000||!Number.isFinite(p.model.yaw)||!Number.isFinite(p.model.offset)||!["0","180","-90"].includes(p.model.orientation)))||
    !validVec(p.camera?.position)||!validVec(p.camera?.quaternion,4)||!validVec(p.camera?.target))
    throw new Error("Unsupported or malformed project");
}
async function exportZip(captureOnly){
  if(modelBusy)throw new Error("Wait for model loading to finish");
  const files=media.map((file,i)=>({file,path:"captures/"+i}));
  if(!captureOnly&&modelFile)files.push({file:modelFile,path:"model"});
  if(files.reduce((n,x)=>n+x.file.size,0)>LIMIT)throw new Error("ZIP limit is 150 MiB. Export layers JSON and keep original large assets separately.");
  const p=manifest();
  const data={"project.json":new TextEncoder().encode(JSON.stringify(captureOnly?{schema:"gsl-capture",version:1,site:p.site,address:p.address,captures:p.captures}:p))};
  for(const {file,path} of files)data[path]=new Uint8Array(await file.arrayBuffer());
  download(captureOnly?"captures.zip":"digital-twin.zip",zipSync(data,{level:0}),"application/zip");
}
function removeModel(){
  clearSemanticRender();
  semanticRecords=[];
  if(model){model.removeFromParent();model.dispose();}
  model=undefined;modelFile=undefined;
  resetSemanticSelection();
}
async function restore(file){
  if(!file||modelBusy)return;
  if(file.size>LIMIT+16*1024*1024)throw new Error("Archive exceeds size limit");
  let total=0;
  const entries=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:entry=>{
    if(!/^(project\.json|model|captures\/\d+)$/.test(entry.name))return false;
    total+=entry.originalSize;
    if(total>LIMIT+16*1024*1024)throw new Error("Archive expands beyond size limit");
    return true;
  }});
  if(!entries["project.json"])throw new Error("Missing project manifest");
  const p=JSON.parse(new TextDecoder().decode(entries["project.json"]));validate(p);
  const restoredMedia=p.captures.map((f,i)=>{
    if(!entries["captures/"+i])throw new Error("Missing capture "+i);
    return new File([entries["captures/"+i]],f.name,{type:f.type});
  });
  if(p.model){
    if(!entries.model)throw new Error("Missing model file");
    if(!await loadModel(new File([entries.model],p.model.name)))throw new Error("Could not restore model");
  } else removeModel();
  $("site").value=String(p.site||"");
  if(p.address && ![...$("address").options].some(o=>o.value===p.address)){
    $("addresses").value+=($("addresses").value?"\n":"")+String(p.address);addresses();
  }
  siteAddress=String(p.address||"");
  $("address").value=siteAddress;street();
  media=restoredMedia;preview();mediaList();
  if(p.model)for(const id of ["scale","yaw","offset","orientation"])$(id).value=p.model[id];
  for(const id of ["spacing","angle"])$(id).value=p.grid?.[id]??(id==="spacing"?1:0);
  for(const id of ["showModel","showGrid","showTerrain","showDesign","showMasks","showSemantic","showGround"])$(id).checked=p.visibility?.[id]!==false;
  terrain.visible=$("showTerrain").checked;
  if(p.visibility?.showGround===undefined)$("showGround").checked=false;
  setGroundBaseline(p.terrain.baseline??null);
  history=[];applyEdits({heights:p.terrain.heights,strokes:p.strokes,masks:p.masks,markers:p.markers,semanticRecords:p.semanticRecords??[]});
  modelTransform();rebuildGrid();
  $("tool").value="orbit";mode();
  camera.position.fromArray(p.camera.position);camera.quaternion.fromArray(p.camera.quaternion).normalize();
  controls.target.fromArray(p.camera.target);controls.update();
  say("Project restored");
}
const run = fn => async () => {try{await fn();}catch(error){say(error.message||String(error));}};
$("applyAddresses").onclick=addresses;
$("address").onchange=()=>{
  street();
  if(!siteAddress && !modelFile && !media.length && !history.length){
    siteAddress=$("address").value;
    $("site").value=siteAddress;
  } else if($("address").value!==siteAddress) say("Reference changed. Save your current site, then choose New empty site to switch projects.");
};
$("newSite").onclick=()=>{
  if(modelBusy||!confirm("Start a new site? Save the current project first if needed."))return;
  removeModel();preview();media=[];mediaList();history=[];
  $("showGround").checked=false;setGroundBaseline(null);
  applyEdits({heights:Array(COUNT).fill(0),strokes:[],masks:[],markers:[]});
  siteAddress=$("address").value;
  $("site").value=siteAddress;
  for(const [id,value] of Object.entries({scale:1,yaw:0,offset:0,orientation:"0"}))$(id).value=value;
  say("New site: blank proposed terrain");
};
$("model").onchange=run(async()=>{const f=$("model").files[0];try{if(f&&(!model||confirm("Replace the capture? Model-specific semantic edits will reset."))&&await loadModel(f))frameModel();}finally{$("model").value="";}});
$("frame").onclick=frameModel;
$("demo").onclick=run(async()=>{
  if(modelBusy)return;
  if(model && !confirm("Replace the current capture? Model-specific semantic edits will reset. Save your project first."))return;
  const response=await fetch(new URL("../examples/JunkShop-SH3.sog",import.meta.url));
  if(!response.ok)throw new Error("Demo download failed");
  if(await loadModel(new File([await response.blob()],"JunkShop-SH3.sog"))){
    $("orientation").value="180";
    modelTransform();frameModel();
    $("showTerrain").checked=false;terrain.visible=false;
    $("showGrid").checked=false;rebuildGrid();
    $("tool").value="inspect";mode();
  }
});
$("inspectMode").onclick=()=>{$("tool").value="inspect";mode();say("Tap a classified object or part");};
$("semanticChoice").onchange=()=>{
  const key=$("semanticChoice").value;
  if(!key){resetSemanticSelection();return;}
  const [field,value]=key.split(":");
  pickedIds={};
  selectSemantic(field,Number(value));
};
$("semanticField").onchange=()=>{
  const field=$("semanticField").value;
  if(Object.hasOwn(pickedIds,field))selectSemantic(field,pickedIds[field]);
  else if(semanticSelection){$("semanticField").value=semanticSelection.field;say("Tap a surface to choose its "+field);}
};
$("semanticSave").onclick=run(()=>{
  if(!model || !semanticSelection)throw new Error("Choose a classified ID first");
  const next=upsertSemanticRecord(semanticRecords,{
    field:semanticSelection.field,value:semanticSelection.value,label:$("semanticName").value.trim()||semanticSelection.label,
    category:$("semanticCategory").value,species:$("semanticSpecies").value,
    notes:$("semanticNotes").value,hidden:$("semanticHidden").checked,
    tint:$("semanticTintEnabled").checked?$("semanticTint").value:null,
  });
  snapshot();semanticRecords=next;selectSemantic(semanticSelection.field,semanticSelection.value);
  say("Semantic edit saved locally");
});
$("semanticRemove").onclick=()=>{
  if(!semanticSelection)return;
  const {field,value}=semanticSelection;
  snapshot();semanticRecords=semanticRecords.filter(r=>semanticKey(r.field,r.value)!==semanticKey(field,value));
  selectSemantic(field,value);
};
$("showSemantic").onchange=rebuildSemantic;
$("semanticExport").onclick=()=>{
  // Prefix spreadsheet formula-like values before quoting user-provided text.
  const cell=value=>{
    let v=String(value??"");
    if(/^\s*[=+@-]|^[\t\r\n]/.test(v))v="'"+v;
    return '"'+v.replaceAll('"','""')+'"';
  };
  const columns=["field","value","label","category","species","notes","hidden","tint"];
  const rows=[columns.join(","),...semanticRecords.map(r=>columns.map(c=>cell(r[c])).join(","))];
  download("semantic-inventory.csv",rows.join("\r\n"),"text/csv");
};
for(const id of ["scale","yaw","offset","orientation","showModel"])$(id).onchange=modelTransform;
for(const id of ["spacing","angle","showGrid"])$(id).onchange=rebuildGrid;
$("showTerrain").onchange=()=>{terrain.visible=$("showTerrain").checked;};
$("showDesign").onchange=rebuildDrawings;
$("showMasks").onchange=rebuildMasks;
$("tool").onchange=mode;
$("undo").onclick=()=>{if(history.length)applyEdits(history.pop());};
$("clear").onclick=()=>{snapshot();applyEdits({heights:groundBaseline?.heights??Array(COUNT).fill(0),strokes:[],masks:[],markers:[]});};
$("media").onchange=()=>{
  if(!$("rights").checked){say("Confirm reconstruction rights first");$("media").value="";return;}
  media.push(...Array.from($("media").files).filter(f=>/^(image|video)\//.test(f.type)));
  $("media").value="";mediaList();say("Capture queue updated locally");
};
$("grab").onclick=run(async()=>{
  const v=$("preview");
  if(!$("rights").checked||v.hidden||!v.videoWidth||v.readyState<2)throw new Error("Select a permitted video with a loaded frame");
  const c=document.createElement("canvas");c.width=v.videoWidth;c.height=v.videoHeight;
  c.getContext("2d").drawImage(v,0,0);
  const blob=await new Promise(resolve=>c.toBlob(resolve,"image/jpeg",.94));
  if(!blob)throw new Error("Frame extraction failed");
  media.push(new File([blob],"frame-"+Date.now()+".jpg",{type:blob.type}));mediaList();
  say("Video frame added to local capture queue");
});
$("groundImport").onchange=run(async()=>{
  try {
    const file=$("groundImport").files[0];
    if(!file)return;
    if(file.size>2*1024*1024)throw new Error("Ground grid JSON exceeds size limit");
    if(modelBusy||model||strokes.length||markers.length||maskSpecs.length||history.length||groundBaseline)throw new Error("Save this project and start a new empty site before importing a new ground frame");
    const data=validateTerrain(JSON.parse(await file.text()));
    if(modelBusy||model||strokes.length||markers.length||maskSpecs.length||history.length||groundBaseline)throw new Error("Site changed while reading the grid");
    setGroundBaseline(data);applyHeights(data.heights);
    $("showTerrain").checked=true;terrain.visible=true;
    controls.target.set(0,data.heights[Math.floor(COUNT/2)],0);
    camera.position.copy(controls.target).add(new THREE.Vector3(25,24,25));
    $("tool").value="orbit";controls.enabled=true;controls.update();
    say("LiDAR ground imported. Proposed terrain initialized; source is immutable.");
  }finally{$("groundImport").value="";}
});
$("showGround").onchange=()=>{groundMesh.visible=Boolean(groundBaseline)&&$("showGround").checked;};
$("resetGround").onclick=()=>{if(groundBaseline){snapshot();applyHeights(groundBaseline.heights);}};
$("exportGround").onclick=()=>{if(groundBaseline)download("ground-baseline.json",JSON.stringify(groundBaseline),"application/json");else say("No ground baseline loaded");};
$("save").onclick=run(()=>exportZip(false));
$("exportCapture").onclick=run(()=>exportZip(true));
$("restore").onchange=run(async()=>{try{await restore($("restore").files[0]);}finally{$("restore").value="";}});
$("json").onclick=()=>download("digital-twin-layers.json",JSON.stringify(manifest(),null,2),"application/json");
$("obj").onclick=()=>download("proposed-terrain.obj",new OBJExporter().parse(terrain),"text/plain");
$("png").onclick=run(async()=>{
  renderer.render(scene,camera);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
  if(!blob)throw new Error("Screenshot unavailable");
  download("digital-twin.png",blob,"image/png");
});
rebuildGrid();mode();resize();say("Ready · import a splat or sketch on the proposed terrain");
