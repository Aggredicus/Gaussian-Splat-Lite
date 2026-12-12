import assert from "node:assert/strict";
import test from "node:test";
import { gridCount, terrainDifference, validateTerrain } from "../studio/ground-grid.js";
import { buildGroundGrid } from "../lidar/ground-grid.js";
import { analyzeTerrain, contours, traceCatchment } from "../studio/terrain-analysis.js";
import { parseLas } from "../studio/las-reader.js";
import { preparePlans } from "../lidar/prepare-site.js";
import { makeSyntheticSite } from "../studio/synthetic-site.js";
import { fitRegistration, transformPoint } from "../studio/registration.js";

const reference={axes:"east-up-south",units:"m",horizontalCrs:"EPSG:26916",verticalDatum:"NAVD88",origin:[500000,4700000,200]};
const close=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol, a+" != "+b);
test("variable tile accepts v2 and preserves dimensions; old v1 rejects changed dimensions",()=>{
  const points=Array.from({length:21*21},(_,i)=>({x:500000-10+i%21,y:4700000+10-Math.floor(i/21),z:200,classification:2}));
  const tile=buildGroundGrid(points,reference,"synthetic",2,20,20);
  assert.equal(tile.version,2);assert.equal(tile.heights.length,441);assert.ok(tile.heights.every(v=>v===0));
  assert.throws(()=>validateTerrain({...tile,version:1}));
  assert.throws(()=>gridCount(500,200));
  close(terrainDifference(tile.heights,tile.heights.map(()=>2),20,20).fill,800);
});
test("slope and D8 preserve area and drain a sloping plane to boundary",()=>{
  const n=11,h=Array.from({length:n*n},(_,i)=>(i%n)*.2);
  const a=analyzeTerrain(h,10,10);
  close(a.slope[60],Math.atan(.2)*180/Math.PI,1e-5);
  assert.equal(a.summary.interiorSinks,0);
  assert.equal(a.summary.edgeOutlets,11);
  close(a.summary.terminalArea,100);
  assert.equal(a.downstream[60],59);
});
test("closed depression receives all tile area; flat remains unresolved",()=>{
  const n=11,h=Array.from({length:n*n},(_,i)=>Math.hypot(i%n-5,Math.floor(i/n)-5));
  const a=analyzeTerrain(h,10,10);
  assert.equal(a.summary.interiorSinks,1);assert.equal(a.downstream[60],-1);close(a.accumulation[60],100);
  const flat=analyzeTerrain(h.map(()=>0),10,10);
  assert.equal(flat.summary.interiorSinks,81);close(flat.summary.terminalArea,100);
});
test("contours intersect expected coordinates and retain absolute elevation",()=>{
  const h=Array.from({length:121},(_,i)=>(i%11)/2);
  const lines=contours(h,10,10,1,200);
  const line=lines.find(v=>v.elevation===202);
  assert.ok(line);assert.ok(line.points.every(p=>Math.abs(p[0]+1)<1e-7&&p[1]===2));
});
function fixtureLas(format=0){
  const modern=format===6,header=modern?375:227,length=modern?30:20;
  const buffer=new ArrayBuffer(header+length*2),d=new DataView(buffer);
  d.setUint32(0,0x4c415346,false);d.setUint8(24,1);d.setUint8(25,modern?4:2);
  d.setUint16(94,header,true);d.setUint32(96,header,true);d.setUint8(104,format);d.setUint16(105,length,true);
  if(modern)d.setBigUint64(247,2n,true);else d.setUint32(107,2,true);
  for(const off of [131,139,147])d.setFloat64(off,.01,true);
  [500000,4700000,200].forEach((x,i)=>d.setFloat64(155+i*8,x,true));
  for(let i=0;i<2;i++){
    const p=header+i*length;
    d.setInt32(p,100+i*100,true);d.setInt32(p+4,-200,true);d.setInt32(p+8,300,true);
    d.setUint8(p+(modern?16:15),modern?(i===0?2:6):(i===0?0x82:5));
  }
  return buffer;
}
test("LAS legacy and modern classifications and local coordinates retain every point",()=>{
  for(const format of [0,6]){
    const a=parseLas(fixtureLas(format),reference);
    assert.equal(a.count,2);assert.deepEqual(Array.from(a.positions),[1,3,2,2,3,2]);
    assert.deepEqual(Array.from(a.classes),format===0?[2,5]:[2,6]);
  }
});
test("LAS rejects compressed, truncated, malformed and oversized count",()=>{
  const a=fixtureLas(),d=new DataView(a);
  assert.throws(()=>parseLas(a.slice(0,-1),reference));
  d.setUint8(104,128);assert.throws(()=>parseLas(a,reference));
  d.setUint8(104,0);d.setUint32(107,2000001,true);assert.throws(()=>parseLas(a,reference));
  assert.throws(()=>parseLas(fixtureLas(),{...reference,units:"ft"}));
});
test("registration exactly recovers a known similarity including source orientation",()=>{
  const truth={orientation:"-90",scale:2.4,yaw:37,translation:[12,-3,7]};
  const pairs=[[0,0,0],[3,1,0],[0,4,2],[5,6,1]].map(source=>({source,target:transformPoint(source,truth)}));
  const fit=fitRegistration(pairs,"-90");
  close(fit.scale,truth.scale);close(fit.yaw,truth.yaw);
  fit.translation.forEach((v,i)=>close(v,truth.translation[i]));
  assert.ok(fit.rmse<1e-9);
});
test("registration rejects degenerate control geometry and exposes residuals",()=>{
  assert.throws(()=>fitRegistration([0,1,2].map(x=>({source:[x,0,0],target:[x,0,0]}))));
  const pairs=[[0,0,0],[3,0,0],[0,0,3],[2,0,2]].map((source,i)=>({source,target:[source[0],i===3?1:0,source[2]]}));
  const fit=fitRegistration(pairs);
  assert.ok(fit.rmse>0);assert.ok(fit.maxError>=fit.rmse);
});

test("catchment follows the same D8 graph and preserves upstream area",()=>{
  const h=Array.from({length:121},(_,i)=>(i%11)*.2);
  const a=analyzeTerrain(h,10,10),r=traceCatchment(a.downstream,60,10,10);
  close(r.area,a.accumulation[60]);
  assert.deepEqual(r.path,[60,59,58,57,56,55]);
  assert.equal(r.terminalType,"boundary");assert.equal(r.mask[60],1);assert.equal(r.mask[59],0);
  const bad=Array.from(a.downstream);bad[59]=60;
  assert.throws(()=>traceCatchment(bad,60,10,10));
});
test("preparation plans crop with buffer and retain all original point classes",()=>{
  const p=preparePlans("/input.laz","/private/site",[500000,4700000,200],40,80,2);
  assert.equal(p.crop.pipeline[1].bounds,"([499978,500022],[4699978,4700022])");
  assert.equal(p.crop.pipeline[2].compression,false);
  assert.equal(p.crop.pipeline[2].extra_dims,"all");
  assert.equal(p.ground.pipeline[1].expression,"Classification == 2");
  assert.throws(()=>preparePlans("/input.laz","/private/site",[0,0,0],500,80,2));
});
test("synthetic demo is marked non-geographic and has matching ground and LAS samples",()=>{
  const {grid,buffer}=makeSyntheticSite(),data=parseLas(buffer,grid.frame);
  assert.equal(grid.frame.synthetic,true);
  assert.equal(data.histogram[2],6561);
  assert.ok(data.histogram[5]>0&&data.histogram[6]>0);
  for(let i=0;i<grid.heights.length;i++)close(data.positions[i*3+1],grid.heights[i],1e-6);
  assert.equal(data.count,data.histogram[2]+data.histogram[5]+data.histogram[6]);
});
