// Local uncompressed LAS reader. Coordinates are supplied in the verified ground frame.
// This does not interpret VLR CRS metadata, decompress LAZ, or change source records.
export const MAX_POINTS = 2_000_000;
export const MAX_LAS_BYTES = 150 * 1024 * 1024;
const MIN_LENGTH=[20,28,26,34,57,63,30,36,38,59,67];
export const CLASS_NAMES={0:"Created / never classified",1:"Unclassified",2:"Ground",3:"Low vegetation",4:"Medium vegetation",5:"High vegetation",6:"Building",7:"Low noise",9:"Water",10:"Rail",11:"Road surface",13:"Wire guard",14:"Wire conductor",15:"Transmission tower",16:"Wire connector",17:"Bridge deck",18:"High noise"};
export const CLASS_COLORS={0:0xa0a6ad,1:0xa0a6ad,2:0xb18b61,3:0xb6d96a,4:0x65bd67,5:0x268b45,6:0xbfa8dc,7:0xd55a64,9:0x4baadf,11:0xb3b3b3,17:0xddb17a,18:0xd55a64};
export function parseLas(buffer,frame){
  if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<227||buffer.byteLength>MAX_LAS_BYTES)throw new Error("Invalid or oversized LAS");
  if(!Array.isArray(frame?.origin)||frame.origin.length!==3||!frame.origin.every(Number.isFinite)||frame.units!=="m"||frame.axes!=="east-up-south")throw new Error("Load a verified metric ground frame first");
  const d=new DataView(buffer);
  if(d.getUint32(0,false)!==0x4c415346)throw new Error("Not a LAS file");
  const major=d.getUint8(24),minor=d.getUint8(25);
  if(major!==1||minor>4)throw new Error("Supported LAS versions: 1.0–1.4");
  const header=d.getUint16(94,true),start=d.getUint32(96,true),format=d.getUint8(104),length=d.getUint16(105,true);
  if(format>10)throw new Error("Compressed LAZ or unsupported format. Convert to uncompressed LAS with PDAL.");
  const minHeader=minor===4?375:minor===3?235:227;
  if(header<minHeader||start<header||start>buffer.byteLength||length<MIN_LENGTH[format]||(format>=6&&minor<4))throw new Error("Malformed LAS header");
  let count=d.getUint32(107,true);
  if(minor===4){
    const extended=d.getBigUint64(247,true);
    if(extended>BigInt(MAX_POINTS))throw new Error("Point limit exceeded; crop the property without thinning");
    if(extended>0n)count=Number(extended);
    else if(format>=6)throw new Error("Missing LAS 1.4 extended point count");
  }
  if(count<1||count>MAX_POINTS||start+count*length>buffer.byteLength)throw new Error("Missing, truncated or oversized LAS point records");
  const scales=[131,139,147].map(i=>d.getFloat64(i,true));
  const offsets=[155,163,171].map(i=>d.getFloat64(i,true));
  if(!scales.every(x=>Number.isFinite(x)&&x>0)||!offsets.every(Number.isFinite))throw new Error("Invalid LAS scales or offsets");
  const positions=new Float32Array(count*3),classes=new Uint8Array(count),histogram={};
  const [east,north,elev]=frame.origin;
  for(let i=0;i<count;i++){
    const p=start+i*length;
    const x=d.getInt32(p,true)*scales[0]+offsets[0]-east;
    const y=d.getInt32(p+8,true)*scales[2]+offsets[2]-elev;
    const z=north-(d.getInt32(p+4,true)*scales[1]+offsets[1]);
    if(![x,y,z].every(v=>Number.isFinite(v)&&Math.abs(v)<=10000))throw new Error("LAS coordinates do not match local ground frame");
    positions.set([x,y,z],i*3);
    const cls=format<6?d.getUint8(p+15)&31:d.getUint8(p+16);
    classes[i]=cls;histogram[cls]=(histogram[cls]??0)+1;
  }
  return {positions,classes,histogram,count,format,version:major+"."+minor};
}
export function className(cls){return CLASS_NAMES[cls]??"Class "+cls;}
export function classColor(cls){return CLASS_COLORS[cls]??0x8e9ca3;}
