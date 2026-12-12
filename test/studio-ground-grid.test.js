import assert from "node:assert/strict";
import test from "node:test";
import { buildGroundGrid } from "../lidar/ground-grid.js";
import { TERRAIN_COUNT, terrainDifference, validateTerrain } from "../studio/ground-grid.js";

const frame = { axes:"east-up-south", units:"m", horizontalCrs:"EPSG:26916", verticalDatum:"NAVD88", origin:[500000,4700000,200] };
const flat = () => Array.from({length:41*41}, (_,i)=>({
  x:frame.origin[0]-20+i%41,
  y:frame.origin[1]+20-Math.floor(i/41),
  z:200,classification:2,
}));
test("flat classified ground produces 6561 zero heights",()=>{
  const data=buildGroundGrid([...flat(),{x:500000,y:4700000,z:230,classification:5}],frame,"synthetic",2);
  assert.equal(data.heights.length,TERRAIN_COUNT);
  assert.ok(data.heights.every(x=>x===0));
  assert.equal(data.groundPointCount,1681);
  assert.deepEqual(validateTerrain(JSON.parse(JSON.stringify(data))),data);
});
test("north-south row order and exact sampled elevations",()=>{
  const p=flat().map(v=>({...v,z:200+(4700000-v.y)*.1}));
  const data=buildGroundGrid(p,frame,"synthetic",2);
  assert.equal(data.heights[0],-2);
  assert.equal(data.heights.at(-1),2);
});
test("incomplete ground coverage and unknown reference are rejected",()=>{
  assert.throws(()=>buildGroundGrid(flat().slice(0,3),frame,"synthetic",2));
  const data=buildGroundGrid(flat(),frame,"synthetic",2);
  assert.throws(()=>validateTerrain({...data,frame:{...frame,verticalDatum:"unknown"}}));
  assert.throws(()=>validateTerrain({...data,frame:{...frame,horizontalCrs:"EPSG:3857"}}));
  assert.throws(()=>validateTerrain({...data,heights:data.heights.slice(1)}));
});
test("uniform cut and fill have known volume",()=>{
  const zero=Array(TERRAIN_COUNT).fill(0);
  const up=Array(TERRAIN_COUNT).fill(1);
  const down=Array(TERRAIN_COUNT).fill(-.5);
  const a=terrainDifference(zero,up),b=terrainDifference(zero,down);
  assert.ok(Math.abs(a.fill-1600)<1e-7);
  assert.equal(a.cut,0);
  assert.ok(Math.abs(b.cut-800)<1e-7);
  assert.equal(b.fill,0);
  assert.equal(terrainDifference(zero,zero).net,0);
});
