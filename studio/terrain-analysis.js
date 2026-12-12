import { gridCount } from "./ground-grid.js";

function requireGrid(h,size,segments){
  if(h.length!==gridCount(size,segments)||!h.every(v=>Number.isFinite(v)&&Math.abs(v)<=50))throw new Error("Invalid terrain samples");
}

export function analyzeTerrain(h,size,segments){
  requireGrid(h,size,segments);
  const n=segments+1, step=size/segments, count=h.length;
  const slope=new Float32Array(count), downstream=new Int32Array(count).fill(-1);
  const accumulation=new Float64Array(count);
  let min=Infinity,max=-Infinity,interiorSinks=0,edgeOutlets=0;
  // Samples represent vertex-centred areas, clipped at the tile boundary.
  for(let r=0;r<n;r++)for(let c=0;c<n;c++){
    const i=r*n+c,edge=r===0||c===0||r===segments||c===segments;
    accumulation[i]=step*step*((r===0||r===segments)?0.5:1)*((c===0||c===segments)?0.5:1);
    min=Math.min(min,h[i]);max=Math.max(max,h[i]);
    const l=Math.max(0,c-1),rr=Math.min(segments,c+1),u=Math.max(0,r-1),d=Math.min(segments,r+1);
    const dx=(h[r*n+rr]-h[r*n+l])/((rr-l)*step);
    const dz=(h[d*n+c]-h[u*n+c])/((d-u)*step);
    slope[i]=Math.atan(Math.hypot(dx,dz))*180/Math.PI;
    let best=0;
    for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){
      if((dr===0&&dc===0)||r+dr<0||r+dr>=n||c+dc<0||c+dc>=n)continue;
      const j=(r+dr)*n+c+dc,gradient=(h[i]-h[j])/(step*Math.hypot(dr,dc));
      if(gradient>best+1e-10){best=gradient;downstream[i]=j;}
    }
    if(downstream[i]<0){if(edge)edgeOutlets++;else interiorSinks++;}
  }
  const order=Array.from({length:count},(_,i)=>i).sort((a,b)=>h[b]-h[a]||a-b);
  for(const i of order)if(downstream[i]>=0)accumulation[downstream[i]]+=accumulation[i];
  let maxSlope=0,maxArea=0,terminalArea=0;
  for(let i=0;i<count;i++){
    maxSlope=Math.max(maxSlope,slope[i]);maxArea=Math.max(maxArea,accumulation[i]);
    if(downstream[i]<0)terminalArea+=accumulation[i];
  }
  return {slope,downstream,accumulation,summary:{min,max,maxSlope,maxArea,interiorSinks,edgeOutlets,terminalArea}};
}

export function contours(h,size,segments,interval=.5,offset=0){
  requireGrid(h,size,segments);
  if(!Number.isFinite(interval)||interval<.1||interval>10||!Number.isFinite(offset)||Math.abs(offset)>1e7)throw new Error("Invalid contour interval or datum offset");
  const n=segments+1,step=size/segments,lines=[];
  const vertex=i=>[-size/2+(i%n)*step,h[i],-size/2+Math.floor(i/n)*step];
  function triangle(a,b,c){
    const pts=[vertex(a),vertex(b),vertex(c)];
    const lo=Math.min(...pts.map(p=>p[1])),hi=Math.max(...pts.map(p=>p[1]));
    for(let k=Math.ceil((lo+offset)/interval);k<=(hi+offset)/interval;k++){
      const level=k*interval-offset, hits=[];
      for(let e=0;e<3;e++){
        const p=pts[e],q=pts[(e+1)%3];
        // Half-open edge interval avoids duplicate intersections at vertices.
        if((p[1]<=level&&q[1]>level)||(q[1]<=level&&p[1]>level)){
          const t=(level-p[1])/(q[1]-p[1]);
          hits.push([p[0]+t*(q[0]-p[0]),level,p[2]+t*(q[2]-p[2])]);
        }
      }
      if(hits.length===2 && Math.hypot(hits[0][0]-hits[1][0],hits[0][2]-hits[1][2])>1e-9){
        lines.push({elevation:level+offset,points:hits});
        if(lines.length>200000)throw new Error("Too many contour segments; increase contour interval");
      }
    }
  }
  for(let r=0;r<segments;r++)for(let c=0;c<segments;c++){
    const a=r*n+c,b=a+n,d=a+1;
    triangle(a,b,d);triangle(b,b+1,d);
  }
  return lines;
}

export function traceCatchment(downstream, index, size, segments) {
  const count=gridCount(size,segments),n=segments+1,step=size/segments;
  if(downstream.length!==count||!Number.isInteger(index)||index<0||index>=count)throw new Error("Invalid catchment selection");
  const heads=new Int32Array(count).fill(-1),next=new Int32Array(count).fill(-1);
  for(let i=0;i<count;i++){
    const d=downstream[i];
    if(!Number.isInteger(d)||d< -1||d>=count||d===i)throw new Error("Invalid flow graph");
    if(d>=0){next[i]=heads[d];heads[d]=i;}
  }
  const path=[],pathSeen=new Uint8Array(count);
  let terminal=index;
  for(let i=index;i>=0;i=downstream[i]){
    if(pathSeen[i])throw new Error("Cyclic flow graph");
    pathSeen[i]=1;path.push(i);terminal=i;
  }
  const mask=new Uint8Array(count),stack=[index];
  mask[index]=1;
  let area=0,samples=0;
  while(stack.length){
    const i=stack.pop(),r=Math.floor(i/n),c=i%n;
    area+=step*step*((r===0||r===segments)?0.5:1)*((c===0||c===segments)?0.5:1);samples++;
    for(let j=heads[i];j>=0;j=next[j]){
      if(mask[j])throw new Error("Cyclic flow graph");
      mask[j]=1;stack.push(j);
    }
  }
  const row=Math.floor(terminal/n),col=terminal%n;
  return {mask,path,area,samples,terminal,terminalType:row===0||row===segments||col===0||col===segments?"boundary":"interior"};
}
