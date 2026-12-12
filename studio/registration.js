// Fit an upright similarity: known X-axis orientation, then yaw, uniform scale and translation.
// Uses horizontal least squares for yaw/scale; vertical translation is centroid aligned.
const finiteVec=v=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e7);
export function validatePairs(pairs){
  if(!Array.isArray(pairs)||pairs.length>32||!pairs.every(p=>p&&finiteVec(p.source)&&finiteVec(p.target)))throw new Error("Invalid registration pairs");
  return pairs;
}
function upright(p,orientation){
  const r=Number(orientation)*Math.PI/180,c=Math.cos(r),s=Math.sin(r);
  return [p[0],c*p[1]-s*p[2],s*p[1]+c*p[2]];
}
export function transformPoint(point,fit){
  const [x,y,z]=upright(point,fit.orientation);
  const a=fit.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a),k=fit.scale;
  return [k*(c*x+s*z)+fit.translation[0],k*y+fit.translation[1],k*(-s*x+c*z)+fit.translation[2]];
}
export function fitRegistration(pairs,orientation="0"){
  validatePairs(pairs);
  if(!["0","180","-90"].includes(String(orientation)))throw new Error("Select the correct source up axis first");
  if(pairs.length<3)throw new Error("Select at least three widely spaced noncollinear control pairs");
  const a=pairs.map(p=>upright(p.source,orientation)),b=pairs.map(p=>p.target),n=a.length;
  const centroid=arr=>[0,1,2].map(k=>arr.reduce((sum,p)=>sum+p[k],0)/n);
  const ca=centroid(a),cb=centroid(b);
  let dot=0,cross=0,xx=0,zz=0,xz=0,txx=0,tzz=0,txz=0;
  for(let i=0;i<n;i++){
    const x=a[i][0]-ca[0],z=a[i][2]-ca[2],u=b[i][0]-cb[0],v=b[i][2]-cb[2];
    dot+=x*u+z*v;cross+=z*u-x*v;xx+=x*x;zz+=z*z;xz+=x*z;
    txx+=u*u;tzz+=v*v;txz+=u*v;
  }
  const spread=xx+zz,ts=txx+tzz;
  if(spread<1e-8||ts<1e-8||(xx*zz-xz*xz)/(spread*spread)<1e-5||(txx*tzz-txz*txz)/(ts*ts)<1e-5)
    throw new Error("Control points are coincident or nearly collinear");
  const scale=Math.hypot(dot,cross)/spread,yaw=Math.atan2(cross,dot)*180/Math.PI;
  if(!Number.isFinite(scale)||scale<.001||scale>1000)throw new Error("Computed scale is outside supported range");
  const r=yaw*Math.PI/180,c=Math.cos(r),s=Math.sin(r);
  const translation=[cb[0]-scale*(c*ca[0]+s*ca[2]),cb[1]-scale*ca[1],cb[2]-scale*(-s*ca[0]+c*ca[2])];
  if(translation.some(x=>Math.abs(x)>10000))throw new Error("Computed translation is outside supported local range");
  const fit={orientation:String(orientation),scale,yaw,translation};
  const residuals=pairs.map(p=>Math.hypot(...transformPoint(p.source,fit).map((v,i)=>v-p.target[i])));
  return {...fit,residuals,rmse:Math.sqrt(residuals.reduce((s,v)=>s+v*v,0)/n),maxError:Math.max(...residuals)};
}
