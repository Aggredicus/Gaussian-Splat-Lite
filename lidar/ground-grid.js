import { createReadStream, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { TERRAIN_SIZE, TERRAIN_SEGMENTS, gridCount, validateTerrain } from "../studio/ground-grid.js";

// Source CSV must have metric projected X/Y and documented metric vertical Z.
// Preserve the original full-resolution LAZ separately.
export function buildGroundGrid(points, frame, source, radius = 2, size = TERRAIN_SIZE, segments = TERRAIN_SEGMENTS) {
  gridCount(size,segments);
  if (!Number.isFinite(radius) || radius <= 0 || radius > 5 ||
      !Array.isArray(frame?.origin) || frame.origin.length !== 3 ||
      !frame.origin.every(Number.isFinite)) throw new Error("Invalid frame or search radius");
  const [east,north,elev] = frame.origin;
  const half = size / 2;
  const bins = new Map();
  let count = 0;
  for (const p of points) {
    if (p.classification !== 2) continue;
    if (![p.x,p.y,p.z].every(Number.isFinite)) throw new Error("Invalid ground point");
    const x=p.x-east, z=north-p.y, y=p.z-elev;
    if (Math.abs(x)>half+radius || Math.abs(z)>half+radius) continue;
    const key=Math.floor(x/radius)+","+Math.floor(z/radius);
    if (!bins.has(key)) bins.set(key,[]);
    bins.get(key).push([x,z,y]);
    count++;
  }
  const heights=[];
  let missing=0;
  const step=size/segments;
  for (let row=0;row<=segments;row++) {
    for (let col=0;col<=segments;col++) {
      const x=-half+col*step,z=-half+row*step;
      const bx=Math.floor(x/radius),bz=Math.floor(z/radius);
      let sum=0,weights=0,exactSum=0,exactCount=0;
      for (let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) {
        for (const [px,pz,py] of bins.get((bx+i)+","+(bz+j))??[]) {
          const d2=(px-x)**2+(pz-z)**2;
          if(d2>radius**2)continue;
          if(d2<1e-12){exactSum+=py;exactCount++;continue;}
          const w=1/d2;sum+=w*py;weights+=w;
        }
      }
      if(exactCount)heights.push(exactSum/exactCount);
      else if(weights)heights.push(sum/weights);
      else {heights.push(null);missing++;}
    }
  }
  if(missing)throw new Error("Ground coverage incomplete: "+missing+" grid vertices lack class-2 returns within "+radius+" m. Use a larger buffered acquisition or inspect the gaps.");
  return validateTerrain({schema:"gsl-ground-grid",version:size===40&&segments===80?1:2,size,
    segments,heights,frame,source,method:"class-2 IDW",
    maxSearchRadius:radius,groundPointCount:count});
}

async function main(args) {
  if(![8,9,11].includes(args.length))throw new Error("Usage: node lidar/ground-grid.js INPUT.csv OUTPUT.json E N Z HORIZONTAL_CRS VERTICAL_DATUM SOURCE_ID [RADIUS_M [SIZE_M SEGMENTS]]");
  const [input,output,e,n,z,crs,datum,source,radius="2",sizeArg="40",segmentsArg="80"]=args;
  const size=Number(sizeArg),segments=Number(segmentsArg);
  gridCount(size,segments);
  const origin=[e,n,z].map(x=>x.trim()?Number(x):NaN);
  if(!origin.every(Number.isFinite))throw new Error("Invalid origin");
  const points=[];
  const stream=createInterface({input:createReadStream(input),crlfDelay:Infinity});
  let header;
  const r=Number(radius);
  if(!Number.isFinite(r)||r<=0||r>5)throw new Error("Radius must be >0 and ≤5 m");
  for await(const line of stream) {
    if(!line.trim())continue;
    const fields=line.split(",").map(v=>v.trim().replace(/^"|"$/g,""));
    if(!header){
      header=["X","Y","Z","Classification"].map(k=>fields.indexOf(k));
      if(header.some(i=>i<0))throw new Error("CSV requires X,Y,Z,Classification columns");
      continue;
    }
    const [x,y,zz,classification]=header.map(i=>fields[i]?.trim()?Number(fields[i]):NaN);
    if(classification!==2)continue;
    if(![x,y,zz].every(Number.isFinite))throw new Error("Invalid CSV ground coordinates");
    if(Math.abs(x-origin[0])>size/2+r||Math.abs(y-origin[1])>size/2+r)continue;
    points.push({x,y,z:zz,classification});
    if(points.length>2_000_000)throw new Error("Too many local points; crop source with PDAL first");
  }
  const result=buildGroundGrid(points,{axes:"east-up-south",units:"m",horizontalCrs:crs,
    verticalDatum:datum,origin},source,r,size,segments);
  writeFileSync(output,JSON.stringify(result)+"\n",{flag:"wx",mode:0o600});
  process.stdout.write("Wrote ground grid with "+result.groundPointCount+" contributing candidate returns\n");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  main(process.argv.slice(2)).catch(error=>{process.stderr.write(error.message+"\n");process.exitCode=1;});
}
