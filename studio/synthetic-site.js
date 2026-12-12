import { validateTerrain } from "./ground-grid.js";

// Deterministic test data only. No real-world coordinates or actual survey measurements.
export function makeSyntheticSite(){
  const size=40,segments=80,n=segments+1,step=size/segments;
  const frame={axes:"east-up-south",units:"m",horizontalCrs:"LOCAL:SYNTHETIC-METRIC",
    verticalDatum:"synthetic local height; not geographic",origin:[0,0,0],synthetic:true};
  const height=(x,z)=>Math.round((.06*x+.035*z-1.4*Math.exp(-((x+6)**2+(z-5)**2)/28))*100)/100;
  const points=[],heights=[];
  for(let row=0;row<n;row++)for(let col=0;col<n;col++){
    const x=-20+col*step,z=-20+row*step,y=height(x,z);
    heights.push(y);points.push([x,-z,y,2]);
  }
  for(let row=0;row<=20;row++)for(let col=0;col<=24;col++){
    const x=5+col*.25,z=-13+row*.25;
    points.push([x,-z,height(x,z)+3,6]);
  }
  for(const [x,z] of [[-12,-10],[-7,-12],[12,11]]){
    const y=height(x,z);
    for(let level=0;level<=16;level++){
      const a=level*Math.PI/16,r=2.2*Math.sin(a);
      for(let j=0;j<36;j++){
        const b=j*Math.PI/18;
        points.push([x+r*Math.cos(b),-(z+r*Math.sin(b)),y+5+2*Math.cos(a),5]);
      }
    }
  }
  const header=227,length=20,buffer=new ArrayBuffer(header+length*points.length),d=new DataView(buffer);
  d.setUint32(0,0x4c415346,false);d.setUint8(24,1);d.setUint8(25,2);
  for(const [offset,value] of [[26,"GSL synthetic fixture"],[58,"GSL deterministic test"]])
    for(let i=0;i<value.length;i++)d.setUint8(offset+i,value.charCodeAt(i));
  d.setUint16(94,header,true);d.setUint32(96,header,true);d.setUint8(104,0);d.setUint16(105,length,true);
  d.setUint32(107,points.length,true);d.setUint32(111,points.length,true);
  for(const off of [131,139,147])d.setFloat64(off,.01,true);
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  points.forEach((p,i)=>{
    const off=header+i*length;
    for(let k=0;k<3;k++){
      const raw=Math.round(p[k]*100);
      d.setInt32(off+4*k,raw,true);min[k]=Math.min(min[k],raw*.01);max[k]=Math.max(max[k],raw*.01);
    }
    d.setUint8(off+14,9);d.setUint8(off+15,p[3]);
  });
  for(let k=0;k<3;k++){d.setFloat64(179+16*k,max[k],true);d.setFloat64(187+16*k,min[k],true);}
  const grid=validateTerrain({schema:"gsl-ground-grid",version:1,size,segments,heights,frame,
    source:"SYNTHETIC TEST SITE — NOT REAL PROPERTY",method:"class-2 IDW",maxSearchRadius:.5,groundPointCount:heights.length});
  return {grid,buffer};
}
