import assert from "node:assert/strict";
import test from "node:test";
import { advance, decodeElevation, sampleTiles, stickVector, terrainHeight, tilePlan } from "../explorer/navigation.js";

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7, `${a} != ${b}`);
const grid={size:100,segments:1,heights:[0,10,20,30]};
const state={x:0,z:0,y:0,yaw:0,pitch:0,agl:1.65,mode:"walk"};
const input={right:0,forward:0,lookX:0,lookY:0,lift:0};
test("Terrarium RGB decoding includes fractional and negative heights",()=>{
  close(decodeElevation(128,100,128),100.5);
  close(decodeElevation(127,255,0),-1);
});
test("DEM tile plan is bounded, covers interpolation edges, and uses local scale",()=>{
  const p=tilePlan(42.9634,-85.6681,800);
  assert.ok(p.tiles.length>0&&p.tiles.length<=64);
  assert.ok(p.metresPerPixel>3&&p.metresPerPixel<4);
  assert.ok(p.tiles.every(t=>t.z===15));
  assert.throws(()=>tilePlan(90,0,800));
  assert.throws(()=>tilePlan(0,0,2000));
});
test("tile sampling keeps origin and continuous elevations",()=>{
  const p=tilePlan(42,-85,100,10);
  const s=sampleTiles(p,()=>200);
  assert.equal(s.origin,200);assert.ok(s.heights.every(v=>Math.abs(v)<1e-10));
  const ramp=sampleTiles(p,(x,y)=>x*.01+y*.02);
  assert.ok(ramp.heights[0]<0&&ramp.heights.at(-1)>0);
  assert.throws(()=>sampleTiles(p,()=>NaN));
});
test("height interpolation matches mesh triangles",()=>{
  close(terrainHeight(grid,0,0),15);
  close(terrainHeight({...grid,heights:[0,0,0,40]},-25,-25),0);
  close(terrainHeight({...grid,heights:[0,0,0,40]},25,25),20);
});
test("walking forward is north, right is east, and clearance follows terrain",()=>{
  const n=advance(state,{...input,forward:1},grid,.05);
  close(n.z,-.11);close(n.x,0);close(n.y,terrainHeight(grid,n.x,n.z)+1.65);
  const e=advance(state,{...input,right:1},grid,.05);
  close(e.x,.11);close(e.z,0);
});
test("turning right faces east and forward follows heading",()=>{
  const a=advance(state,{...input,lookX:1},grid,.05);
  assert.ok(a.yaw<0);
  const east=advance({...state,yaw:-Math.PI/2},{...input,forward:1},grid,.05);
  close(east.x,.11);close(east.z,0);
});
test("drone lift, bounds, time clamp and joystick normalization",()=>{
  const a=advance({...state,mode:"drone",agl:20},{...input,lift:1,forward:1},grid,10);
  close(a.agl,20.4);close(a.z,-.6);
  close(a.y,terrainHeight(grid,a.x,a.z)+20.4);
  const edge=advance({...state,x:49.49},{...input,right:1},grid,.05);
  close(edge.x,49.5);
  assert.deepEqual(stickVector(1,1,50),{x:0,y:0});
  const s=stickVector(100,100,50);close(Math.hypot(s.x,s.y),1);
});
