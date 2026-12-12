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

import { TERRAIN_SIZE, TERRAIN_SEGMENTS, TERRAIN_COUNT, gridCount, terrainDifference, validateTerrain } from "./ground-grid.js";

import { analyzeTerrain, contours, traceCatchment } from "./terrain-analysis.js";
import { parseLas, className, classColor, MAX_LAS_BYTES } from "./las-reader.js";

import { fitRegistration, transformPoint, validatePairs } from "./registration.js";

import { makeSyntheticSite } from "./synthetic-site.js";

const $ = (id) => document.getElementById(id);
const say = (message) => { $("status").textContent = message; };
const number = (id, min, max, fallback) => {
  const n = Number($(id).value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
let SIZE = TERRAIN_SIZE;
let SEGMENTS = TERRAIN_SEGMENTS;
let COUNT = TERRAIN_COUNT;
const LIMIT = 150 * 1024 * 1024;
const scene = new THREE.Scene();
scene.background = new THREE.Color("#142126");
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 2000);
camera.position.set(20, 18, 24);
let renderer;
try {
  renderer=new WebGPURenderer({antialias:true,powerPreference:"high-performance",forceWebGL:new URLSearchParams(location.search).has("webgl")});
  await renderer.init();
} catch(error) {
  renderer?.dispose();
  renderer=new WebGPURenderer({antialias:false,forceWebGL:true});
  await renderer.init();
}
$("backendLabel").textContent=renderer.backend?.isWebGPUBackend?"WebGPU":"WebGL2";
renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia("(max-width:850px)").matches?1.5:2));
$("viewport").prepend(renderer.domElement);
scene.add(new GaussianSplatRenderer({ renderer }));
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 0, 0);
controls.update();
let terrainGeometry = new THREE.PlaneGeometry(SIZE, SIZE, SEGMENTS, SEGMENTS);
terrainGeometry.rotateX(-Math.PI / 2);
const terrain = new THREE.Mesh(terrainGeometry, new THREE.MeshStandardMaterial({
  color: "#638456", transparent: true, opacity: 0.68, side: THREE.DoubleSide,
}));
let groundGeometry=terrainGeometry.clone();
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
let pos = terrainGeometry.attributes.position;
const heights = () => Array.from({length: COUNT}, (_, i) => pos.getY(i));
const analysisGroup=new THREE.Group(),catchmentGroup=new THREE.Group();
scene.add(analysisGroup,catchmentGroup);
let analysisResult=null;
let lasData=null,lasFile=null,lasMesh=null;
let projectEpoch=0;
let registrationPairs=[],pendingControl=null;
function updateSceneLabel(){
  const label=groundBaseline?.frame.synthetic?"SYNTHETIC TEST SITE":groundBaseline?"LiDAR workspace":model?"Gaussian capture":"Empty workspace";
  window.dispatchEvent(new CustomEvent("gsl-scene",{detail:label}));
}
window.addEventListener("gsl-frame",()=>{
  if(lasMesh?.visible)frameLas();
  else if(model?.visible){$("tool").value="orbit";mode();frameModel();}
  else frameTerrain();
});

function invalidateAnalysis(){
  analysisResult=null;
  disposeGroup(analysisGroup);disposeGroup(catchmentGroup);
  $("catchmentStatus").textContent="No catchment selected.";
  $("analysisStatus").textContent="Analysis not calculated or terrain changed. Recalculate.";
}
function setTerrainDimensions(size,segments){
  const count=gridCount(size,segments);
  if(size!==SIZE||segments!==SEGMENTS){
    terrainGeometry.dispose();groundGeometry.dispose();
    SIZE=size;SEGMENTS=segments;COUNT=count;
    terrainGeometry=new THREE.PlaneGeometry(size,size,segments,segments);
    terrainGeometry.rotateX(-Math.PI/2);
    terrain.geometry=terrainGeometry;pos=terrainGeometry.attributes.position;
    groundGeometry=terrainGeometry.clone();groundMesh.geometry=groundGeometry;
    invalidateAnalysis();
    rebuildGrid();
  }
  $("siteSize").value=size;$("siteSegments").value=segments;
}
function freshGroundFrame(){
  return !modelBusy&&!model&&!lasData&&!strokes.length&&!markers.length&&!maskSpecs.length&&!history.length&&!groundBaseline&&!drag;
}
function frameTerrain(){
  $("tool").value="orbit";mode();
  controls.target.set(0,pos.getY(Math.floor(COUNT/2)),0);
  camera.position.copy(controls.target).add(new THREE.Vector3(SIZE*.65,SIZE*.6,SIZE*.65));
  camera.lookAt(controls.target);controls.update();
}
function analysisHeights(){
  if($("analysisSurface").value==="baseline"){
    if(!groundBaseline)throw new Error("Load a ground baseline first");
    return groundBaseline.heights.slice();
  }
  return heights();
}
function runAnalysis(){
  invalidateAnalysis();
  const samples=analysisHeights(), mode=$("analysisMode").value;
  const result=analyzeTerrain(samples,SIZE,SEGMENTS);
  const interval=number("contourInterval",.1,10,.5);
  const offset=groundBaseline?.frame.origin[2]??0;
  const lines=mode==="contours"?contours(samples,SIZE,SEGMENTS,interval,offset):[];
  const n=SEGMENTS+1,step=SIZE/SEGMENTS;
  const xyz=i=>[-SIZE/2+(i%n)*step,samples[i]+.06,-SIZE/2+Math.floor(i/n)*step];
  if(mode==="contours"){
    const vertices=[];
    for(const line of lines)for(const p of line.points)vertices.push(p[0],p[1]+.06,p[2]);
    const geom=new THREE.BufferGeometry().setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
    analysisGroup.add(new THREE.LineSegments(geom,new THREE.LineBasicMaterial({color:0xf1d68c,depthTest:false})));
  }else if(mode==="slope"||mode==="flow"){
    const geom=terrainGeometry.clone(),p=geom.attributes.position,colors=new Float32Array(COUNT*3);
    const color=new THREE.Color();
    for(let i=0;i<COUNT;i++){
      p.setY(i,samples[i]+.055);
      const t=mode==="slope"?Math.min(1,result.slope[i]/45):Math.log1p(result.accumulation[i]/(step*step))/Math.log1p(Math.max(1,result.summary.maxArea/(step*step)));
      color.setHSL(mode==="slope"?.33*(1-t):.53+.16*t,.8,.25+.35*t);
      color.toArray(colors,i*3);
    }
    p.needsUpdate=true;geom.setAttribute("color",new THREE.BufferAttribute(colors,3));geom.computeBoundingSphere();
    analysisGroup.add(new THREE.Mesh(geom,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,transparent:true,opacity:.82,depthWrite:false})));
  }else if(mode==="sinks"){
    const vertices=[],colors=[],color=new THREE.Color();
    for(let i=0;i<COUNT;i++)if(result.downstream[i]<0){
      const r=Math.floor(i/n),c=i%n;
      vertices.push(...xyz(i));
      color.set(r===0||c===0||r===SEGMENTS||c===SEGMENTS?0x79d3ff:0xff824c);
      colors.push(color.r,color.g,color.b);
    }
    const geom=new THREE.BufferGeometry().setAttribute("position",new THREE.Float32BufferAttribute(vertices,3)).setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
    analysisGroup.add(new THREE.Points(geom,new THREE.PointsMaterial({size:Math.max(.15,step*.35),vertexColors:true,depthTest:false})));
  }
  const q=result.summary;
  $("analysisStatus").textContent=(groundBaseline?"Metric":"Nominal")+" · max slope "+q.maxSlope.toFixed(1)+"° · largest contributing area "+q.maxArea.toFixed(1)+" m² · "+q.interiorSinks+" interior terminals · "+q.edgeOutlets+" boundary terminals";
  analysisResult={schema:"gsl-terrain-analysis",version:1,size:SIZE,segments:SEGMENTS,frame:groundBaseline?.frame??null,
    surface:$("analysisSurface").value,method:"strict downhill D8, clipped local tile",summary:q,
    slopeDegrees:Array.from(result.slope),downstream:Array.from(result.downstream),contributingArea:Array.from(result.accumulation),
    contourInterval:interval,contours:lines};
}
function pickCatchment(event){
  try{
    if(!analysisResult)runAnalysis();
    const target=analysisResult.surface==="baseline"?groundMesh:terrain;
    if(!target.visible){say("Show the selected terrain surface first");return;}
    const p=hit(event,target);
    if(!p){say("No terrain point selected");return;}
    const n=SEGMENTS+1,step=SIZE/SEGMENTS;
    const col=Math.max(0,Math.min(SEGMENTS,Math.round((p.x+SIZE/2)/step)));
    const row=Math.max(0,Math.min(SEGMENTS,Math.round((p.z+SIZE/2)/step)));
    const index=row*n+col,result=traceCatchment(analysisResult.downstream,index,SIZE,SEGMENTS);
    const samples=analysisHeights(), xyz=i=>[-SIZE/2+(i%n)*step,samples[i]+.12,-SIZE/2+Math.floor(i/n)*step];
    const vertices=[],indices=[];
    for(let i=0;i<COUNT;i++)if(result.mask[i]){vertices.push(...xyz(i));indices.push(i);}
    disposeGroup(catchmentGroup);
    catchmentGroup.add(new THREE.Points(new THREE.BufferGeometry().setAttribute("position",new THREE.Float32BufferAttribute(vertices,3)),
      new THREE.PointsMaterial({size:Math.max(.13,step*.4),color:0x48c1ff,depthTest:false})));
    const path=result.path.map(i=>new THREE.Vector3(...xyz(i)));
    catchmentGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(path),new THREE.LineBasicMaterial({color:0xffd16f,depthTest:false})));
    const pin=new THREE.Mesh(new THREE.SphereGeometry(Math.max(.15,step*.3),12,8),new THREE.MeshBasicMaterial({color:0xffd16f,depthTest:false}));
    pin.position.fromArray(xyz(index));catchmentGroup.add(pin);
    analysisResult.catchment={index,area:result.area,terminal:result.terminal,terminalType:result.terminalType,upstreamIndices:indices,path:result.path};
    $("catchmentStatus").textContent=(groundBaseline?"":"Nominal · ")+result.area.toFixed(1)+" m² upstream · "+result.path.length+" path samples · "+result.terminalType+" terminal. Blue: contributing samples; gold: downstream path.";
  }catch(error){say(error.message||String(error));}
}
function clearLas(){
  clearRegistration();
  if(lasMesh){lasMesh.removeFromParent();lasMesh.geometry.dispose();lasMesh.material.dispose();}
  lasData=null;lasFile=null;lasMesh=null;
  $("lasClass").replaceChildren(new Option("All classifications","all"));
  $("lasStatus").textContent="No point cloud loaded.";
  $("lasConfirm").checked=false;
}
function applyLasFilter(){
  if(!lasMesh)return;
  const choice=$("lasClass").value;
  if(choice==="all")lasMesh.geometry.setIndex(null);
  else{
    const indices=new Uint32Array(lasData.histogram[choice]??0);
    let j=0;for(let i=0;i<lasData.count;i++)if(lasData.classes[i]===Number(choice))indices[j++]=i;
    lasMesh.geometry.setIndex(new THREE.BufferAttribute(indices,1));
  }
  lasMesh.material.size=number("lasSize",.01,1,.07);
  lasMesh.visible=$("showLas").checked;
  $("lasStatus").textContent=lasData.count.toLocaleString()+" source points · "+(choice==="all"?lasData.count:lasData.histogram[choice]??0).toLocaleString()+" shown · LAS "+lasData.version;
}
function setLas(data,file){
  clearLas();lasData=data;lasFile=file;
  const geom=new THREE.BufferGeometry().setAttribute("position",new THREE.BufferAttribute(data.positions,3));
  const colors=new Float32Array(data.count*3),palette=new Map();
  for(const key of Object.keys(data.histogram))palette.set(Number(key),new THREE.Color(classColor(Number(key))));
  for(let i=0;i<data.count;i++)palette.get(data.classes[i]).toArray(colors,i*3);
  geom.setAttribute("color",new THREE.BufferAttribute(colors,3));geom.computeBoundingSphere();
  lasMesh=new THREE.Points(geom,new THREE.PointsMaterial({size:.07,vertexColors:true}));
  scene.add(lasMesh);
  for(const key of Object.keys(data.histogram).sort((a,b)=>Number(a)-Number(b)))$("lasClass").add(new Option(className(Number(key))+" ("+data.histogram[key]+")",key));
  applyLasFilter();
}
function frameLas(){
  if(!lasMesh)return;
  const sphere=lasMesh.geometry.boundingSphere;
  $("tool").value="orbit";mode();
  controls.target.copy(sphere.center);
  camera.position.copy(sphere.center).add(new THREE.Vector3(1,.7,1).multiplyScalar(Math.max(1,sphere.radius)*1.6));
  camera.lookAt(controls.target);controls.update();
}
function inspectLas(event){
  if(!lasMesh?.visible||!groundBaseline){say("Show LiDAR points first");return;}
  raycaster.params.Points.threshold=Math.max(.08,number("lasSize",.01,1,.07)*1.5);
  const hit=hitResult(event,lasMesh);
  if(!hit||!Number.isInteger(hit.index)){say("No LiDAR point selected");return;}
  const i=hit.index,[e,n,z]=groundBaseline.frame.origin;
  const x=lasData.positions[i*3],y=lasData.positions[i*3+1],s=lasData.positions[i*3+2];
  say(className(lasData.classes[i])+" · point "+i+" · E "+(e+x).toFixed(2)+" N "+(n-s).toFixed(2)+" Z "+(z+y).toFixed(2)+" m");
}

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
  invalidateAnalysis();
}
function updateEarthworks() {
  if (!groundBaseline) {
    $("earthworks").textContent="Cut / fill unavailable until baseline is loaded.";
    return;
  }
  const {cut,fill,net}=terrainDifference(groundBaseline.heights,heights(),SIZE,SEGMENTS);
  $("earthworks").textContent="Approx. cut "+cut.toFixed(2)+" m³ · fill "+fill.toFixed(2)+" m³ · net "+net.toFixed(2)+" m³";
}
function setGroundBaseline(data) {
  groundBaseline=data;
  updateSceneLabel();
  invalidateAnalysis();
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
function currentTransform(){
  return {orientation:$("orientation").value,scale:number("scale",.001,1000,1),yaw:number("yaw",-3600,3600,0),
    translation:[number("offsetX",-10000,10000,0),number("offset",-10000,10000,0),number("offsetZ",-10000,10000,0)]};
}
function registrationStatus(){
  if(!registrationPairs.length){
    $("regStatus").textContent=pendingControl?"Capture landmark selected. Pick matching LiDAR point.":"No control pairs. Capture is not registered.";
    return;
  }
  const t=currentTransform();
  const residuals=registrationPairs.map(p=>Math.hypot(...transformPoint(p.source,t).map((v,i)=>v-p.target[i])));
  const rms=Math.sqrt(residuals.reduce((a,v)=>a+v*v,0)/residuals.length);
  $("regStatus").textContent=registrationPairs.length+" control pairs · current RMS "+rms.toFixed(3)+" m · max "+Math.max(...residuals).toFixed(3)+" m"+(pendingControl?" · pick matching LiDAR point":"")+" · not independently verified";
}
function clearRegistration(){registrationPairs=[];pendingControl=null;registrationStatus();}
function pickRegistration(event,tool){
  if(!groundBaseline||!lasMesh||!model){say("Load both the ground LAS and Gaussian capture first");return;}
  if(tool==="regSource"){
    if(!model.visible){say("Show Gaussian capture first");return;}
    const p=hit(event,model);
    if(!p){say("No capture landmark selected");return;}
    if(registrationPairs.length>=32){say("Control pair limit: 32");return;}
    pendingControl=model.worldToLocal(p.clone()).toArray();
    $("tool").value="regTarget";mode();registrationStatus();
    say("Now pick the corresponding LiDAR point");return;
  }
  if(!pendingControl){say("Pick a capture landmark first");return;}
  if(!lasMesh.visible){say("Show LiDAR points first");return;}
  raycaster.params.Points.threshold=Math.max(.08,number("lasSize",.01,1,.07)*1.5);
  const result=hitResult(event,lasMesh);
  if(!result||!Number.isInteger(result.index)){say("No matching LiDAR point selected");return;}
  const i=result.index*3,target=Array.from(lasData.positions.subarray(i,i+3));
  const next=[...registrationPairs,{source:pendingControl,target}];
  validatePairs(next);registrationPairs=next;pendingControl=null;
  registrationStatus();say("Control pair recorded. Pick another widely spaced landmark.");
  $("tool").value="regSource";mode();
}
function modelTransform() {
  if (!model) return;
  model.scale.setScalar(number("scale",.001,1000,1));
  model.rotation.set(Number($("orientation").value) * Math.PI / 180,
    number("yaw",-3600,3600,0) * Math.PI / 180,0,"YXZ");
  model.position.set(...currentTransform().translation);
  model.visible = $("showModel").checked;
  model.updateMatrixWorld(true);
  registrationStatus();
}
async function loadModel(file) {
  if (!file || modelBusy) return;
  modelBusy = true;
  let next;
  say("Loading " + file.name);
  try {
    next = new SplatMesh({file,blindData:true});
    await next.initialized;
    clearSemanticRender();
    if (model) { model.removeFromParent(); model.dispose(); }
    semanticRecords=[];
    clearRegistration();
    history=[];
    for(const [id,value] of Object.entries({scale:1,yaw:0,offset:0,offsetX:0,offsetZ:0,orientation:"0"}))$(id).value=value;
    model = next;
    modelFile = file;
    updateSceneLabel();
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
  invalidateAnalysis();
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
  if(tool==="inspectLas"){inspectLas(event);return;}
  if(tool==="regSource"||tool==="regTarget"){pickRegistration(event,tool);return;}
  if(tool==="catchment"){pickCatchment(event);return;}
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
  $("move").hidden=$("tool").value!=="walk";
  window.dispatchEvent(new Event("gsl-mode"));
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
  try{renderer.render(scene,camera);}catch(error){renderer.setAnimationLoop(null);window.dispatchEvent(new CustomEvent("gsl-render-error",{detail:error}));}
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
  return {schema:"gsl-digital-twin",version:SIZE===40&&SEGMENTS===80&&!lasFile&&number("offsetX",-10000,10000,0)===0&&number("offsetZ",-10000,10000,0)===0?1:2,site:$("site").value,address:siteAddress,
    coordinateSystem:groundBaseline?{axes:"east-up-south",units:"m",georeferenced:!groundBaseline.frame.synthetic,frame:groundBaseline.frame,scope:"terrain only; capture registration not verified"}:{axes:"X right, Y up, Z depth",units:"nominal meters",georeferenced:false},
    terrain:{size:SIZE,segments:SEGMENTS,heights:heights(),provenance:"proposed, not surveyed",baseline:groundBaseline},
    strokes,markers,masks:maskSpecs,semanticRecords,grid:gridSettings(),
    lidar:lasFile?{name:lasFile.name,count:lasData.count,classification:$("lasClass").value,pointSize:number("lasSize",.01,1,.07)}:null,
    registrationPairs,
    visibility:Object.fromEntries(["showModel","showGrid","showTerrain","showDesign","showMasks","showSemantic","showGround","showLas"].map(id=>[id,$(id).checked])),
    model:modelFile?{name:modelFile.name,scale:number("scale",.001,1000,1),yaw:number("yaw",-3600,3600,0),offset:number("offset",-10000,10000,0),offsetX:number("offsetX",-10000,10000,0),offsetZ:number("offsetZ",-10000,10000,0),orientation:$("orientation").value}:null,
    captures:media.map(f=>({name:f.name,type:f.type})),camera:{position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),target:controls.target.toArray()}};
}
const validVec=(p,n=3)=>Array.isArray(p)&&p.length===n&&p.every(v=>Number.isFinite(v)&&Math.abs(v)<=1e7);
function validate(p){
  if (p?.terrain?.baseline != null) {
    validateTerrain(p.terrain.baseline);
    if(p.terrain.baseline.size!==p.terrain.size||p.terrain.baseline.segments!==p.terrain.segments)throw new Error("Ground and proposal grid mismatch");
  }
  if(p?.lidar&&(!p.terrain?.baseline||typeof p.lidar.name!=="string"||!Number.isSafeInteger(p.lidar.count)||p.lidar.count<1||p.lidar.count>2000000||!Number.isFinite(p.lidar.pointSize)||p.lidar.pointSize<.01||p.lidar.pointSize>1))throw new Error("Invalid LiDAR archive metadata");
  if(p?.registrationPairs!==undefined){validatePairs(p.registrationPairs);if(p.registrationPairs.length&&(!p.model||!p.lidar))throw new Error("Registration pairs require both source assets");}
  if(p?.model&&["offsetX","offsetZ"].some(k=>p.model[k]!==undefined&&(!Number.isFinite(p.model[k])||Math.abs(p.model[k])>10000)))throw new Error("Invalid model translation");
  if (p?.semanticRecords !== undefined) validateSemanticRecords(p.semanticRecords);
  if (p?.semanticRecords?.length && !p.model) throw new Error("Semantic records require a source model");
  if(p?.schema!=="gsl-digital-twin"||![1,2].includes(p.version)||!p.terrain||(p.version===1&&(p.terrain.size!==40||p.terrain.segments!==80||p.lidar))||
    !Array.isArray(p.terrain.heights)||p.terrain.heights.length!==gridCount(p.terrain.size,p.terrain.segments)||!p.terrain.heights.every(n=>Number.isFinite(n)&&Math.abs(n)<=50)||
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
  if(!captureOnly&&lasFile)files.push({file:lasFile,path:"lidar.las"});
  if(files.reduce((n,x)=>n+x.file.size,0)>LIMIT)throw new Error("ZIP limit is 150 MiB. Export layers JSON and keep original large assets separately.");
  const p=manifest();
  const data={"project.json":new TextEncoder().encode(JSON.stringify(captureOnly?{schema:"gsl-capture",version:1,site:p.site,address:p.address,captures:p.captures}:p))};
  if(data["project.json"].byteLength>16*1024*1024)throw new Error("Project manifest exceeds 16 MiB; simplify the design or export layers separately");
  for(const {file,path} of files)data[path]=new Uint8Array(await file.arrayBuffer());
  download(captureOnly?"captures.zip":"digital-twin.zip",zipSync(data,{level:0}),"application/zip");
}
function removeModel(){
  clearSemanticRender();
  semanticRecords=[];clearRegistration();
  if(model){model.removeFromParent();model.dispose();}
  model=undefined;modelFile=undefined;
  updateSceneLabel();resetSemanticSelection();
}
async function restore(file){
  if(!file||modelBusy)return;
  const epoch=++projectEpoch;
  if(file.size>LIMIT+16*1024*1024)throw new Error("Archive exceeds size limit");
  let total=0;
  const entries=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:entry=>{
    if(!/^(project\.json|model|lidar\.las|captures\/\d+)$/.test(entry.name))return false;
    total+=entry.originalSize;
    if(total>LIMIT+16*1024*1024)throw new Error("Archive expands beyond size limit");
    return true;
  }});
  if(!entries["project.json"])throw new Error("Missing project manifest");
  const p=JSON.parse(new TextDecoder().decode(entries["project.json"]));validate(p);
  if(epoch!==projectEpoch)throw new Error("Site changed during restore");
  let restoredLas,restoredLasFile;
  if(p.lidar){
    if(!entries["lidar.las"])throw new Error("Missing original LAS");
    restoredLasFile=new File([entries["lidar.las"]],p.lidar.name);
    restoredLas=parseLas(await restoredLasFile.arrayBuffer(),p.terrain.baseline.frame);
    if(restoredLas.count!==p.lidar.count)throw new Error("LAS point count mismatch");
  }
  if(epoch!==projectEpoch)throw new Error("Site changed during restore");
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
  if(p.model)for(const id of ["scale","yaw","offset","offsetX","offsetZ","orientation"])$(id).value=p.model[id]??0;
  for(const id of ["spacing","angle"])$(id).value=p.grid?.[id]??(id==="spacing"?1:0);
  for(const id of ["showModel","showGrid","showTerrain","showDesign","showMasks","showSemantic","showGround","showLas"])$(id).checked=p.visibility?.[id]!==false;
  terrain.visible=$("showTerrain").checked;
  if(p.visibility?.showGround===undefined)$("showGround").checked=false;
  clearLas();groundBaseline=null;setTerrainDimensions(p.terrain.size,p.terrain.segments);
  setGroundBaseline(p.terrain.baseline??null);
  if(restoredLas){setLas(restoredLas,restoredLasFile);$("lasClass").value=p.lidar.classification??"all";if(!$("lasClass").value)$("lasClass").value="all";$("lasSize").value=p.lidar.pointSize;applyLasFilter();}
  registrationPairs=p.registrationPairs??[];registrationStatus();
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
  if(!siteAddress && !modelFile && !media.length && !history.length && !groundBaseline){
    siteAddress=$("address").value;
    $("site").value=siteAddress;
  } else if($("address").value!==siteAddress) say("Reference changed. Save your current site, then choose New empty site to switch projects.");
};
$("newSite").onclick=()=>{
  if(modelBusy||!confirm("Start a new site? Save the current project first if needed."))return;
  projectEpoch++;removeModel();preview();media=[];mediaList();history=[];
  clearLas();$("showGround").checked=false;setGroundBaseline(null);setTerrainDimensions(40,80);
  applyEdits({heights:Array(COUNT).fill(0),strokes:[],masks:[],markers:[]});
  siteAddress=$("address").value;
  $("site").value=siteAddress;
  for(const [id,value] of Object.entries({scale:1,yaw:0,offset:0,offsetX:0,offsetZ:0,orientation:"0"}))$(id).value=value;
  say("New site: blank proposed terrain");
};
$("model").onchange=run(async()=>{const f=$("model").files[0];try{if(f&&(!model||confirm("Replace the capture? Model-specific semantic edits will reset."))&&await loadModel(f))frameModel();}finally{$("model").value="";}});
$("frame").onclick=frameModel;
$("demo").onclick=run(async()=>{
  if(modelBusy)return;
  if(model && !confirm("Replace the current capture? Model-specific semantic edits will reset. Save your project first."))return;
  const epoch=projectEpoch;
  say("Downloading classified example…");
  const response=await fetch(new URL("../examples/JunkShop-SH3.sog",import.meta.url));
  if(!response.ok)throw new Error("Demo download failed (HTTP "+response.status+")");
  const blob=await response.blob();
  if(epoch!==projectEpoch||modelBusy)throw new Error("Site changed while example was loading");
  if(await loadModel(new File([blob],"JunkShop-SH3.sog"))){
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
for(const id of ["scale","yaw","offset","offsetX","offsetZ","orientation","showModel"])$(id).onchange=modelTransform;
for(const id of ["regSource","regTarget"])$(id).onclick=()=>{$("tool").value=id;mode();say(id==="regSource"?"Pick a capture landmark":"Pick corresponding LiDAR point");};
$("regFit").onclick=run(()=>{
  if(!model||!lasData)throw new Error("Load both captures first");
  const fit=fitRegistration(registrationPairs,$("orientation").value);
  if(!confirm("Apply estimated alignment? RMS "+fit.rmse.toFixed(3)+" m; max "+fit.maxError.toFixed(3)+" m. Existing design layers stay fixed."))return;
  $("scale").value=fit.scale;$("yaw").value=fit.yaw;
  [$("offsetX").value,$("offset").value,$("offsetZ").value]=fit.translation;
  modelTransform();say("Estimated alignment applied. Verify independent checkpoints.");
});
$("regUndo").onclick=()=>{registrationPairs.pop();pendingControl=null;registrationStatus();};
$("regClear").onclick=clearRegistration;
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
    if(file.size>4*1024*1024)throw new Error("Ground grid JSON exceeds size limit");
    const epoch=projectEpoch;
    if(!freshGroundFrame())throw new Error("Save this project and start a new empty site before importing a new ground frame");
    const data=validateTerrain(JSON.parse(await file.text()));
    if(epoch!==projectEpoch||!freshGroundFrame())throw new Error("Site changed while reading the grid");
    projectEpoch++;setTerrainDimensions(data.size,data.segments);setGroundBaseline(data);applyHeights(data.heights);
    $("showTerrain").checked=true;terrain.visible=true;
    frameTerrain();
    say("LiDAR ground imported. Proposed terrain initialized; source is immutable.");
  }finally{$("groundImport").value="";}
});
$("syntheticDemo").onclick=run(()=>{
  if(!freshGroundFrame()||media.length||siteAddress||$("address").value)throw new Error("Start a new empty site without an address or captures before loading synthetic data");
  const {grid:demo,buffer}=makeSyntheticSite();
  const data=parseLas(buffer,demo.frame);
  projectEpoch++;setTerrainDimensions(demo.size,demo.segments);setGroundBaseline(demo);applyHeights(demo.heights);
  $("site").value="SYNTHETIC TEST SITE";
  $("showTerrain").checked=true;terrain.visible=true;
  $("showLas").checked=true;setLas(data,new File([buffer],"synthetic-site.las"));
  frameTerrain();say("Synthetic test site loaded; these are not real property measurements");
});
$("resizeSite").onclick=run(()=>{
  if(!freshGroundFrame())throw new Error("Resize only an empty site; save or start a new site first");
  const size=Number($("siteSize").value),segments=Number($("siteSegments").value);
  gridCount(size,segments);projectEpoch++;setTerrainDimensions(size,segments);frameTerrain();
});
$("lasImport").onchange=run(async()=>{
  try{
    const file=$("lasImport").files[0];if(!file)return;
    if(!groundBaseline||!$("lasConfirm").checked)throw new Error("Import a metric ground grid and verify matching LAS CRS/datum/units first");
    if(file.size>MAX_LAS_BYTES)throw new Error("LAS exceeds 150 MiB; crop at native detail");
    if(lasFile&&!confirm("Replace the point cloud? Existing control pairs will clear. Save the current project first."))return;
    const baseline=groundBaseline,epoch=++projectEpoch;
    const data=parseLas(await file.arrayBuffer(),baseline.frame);
    if(groundBaseline!==baseline||epoch!==projectEpoch)throw new Error("Site changed during LAS import");
    setLas(data,file);frameLas();
  }finally{$("lasImport").value="";}
});
for(const id of ["showLas","lasClass","lasSize"])$(id).onchange=applyLasFilter;
$("lasFrame").onclick=frameLas;
$("lasExport").onclick=()=>{if(lasFile)download(lasFile.name,lasFile,"application/octet-stream");else say("No LAS loaded");};
$("lasRemove").onclick=()=>{if(lasFile&&confirm("Remove point cloud and control pairs from this project? Original file is unchanged.")){projectEpoch++;clearLas();}};
for(const id of ["analysisSurface","analysisMode","contourInterval"])$(id).onchange=invalidateAnalysis;
$("analyze").onclick=run(runAnalysis);
$("traceCatchment").onclick=run(()=>{if(!analysisResult)runAnalysis();$("tool").value="catchment";mode();say("Tap the selected terrain to trace its local upstream area");});
$("analysisExport").onclick=run(()=>{if(!analysisResult)throw new Error("Calculate current analysis before export");download("terrain-analysis.json",JSON.stringify(analysisResult),"application/json");});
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
