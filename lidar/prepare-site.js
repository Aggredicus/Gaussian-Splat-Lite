import { createReadStream, existsSync, mkdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename, dirname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { gridCount } from "../studio/ground-grid.js";

export function preparePlans(input,output,origin,size=40,segments=80,radius=2){
  gridCount(size,segments);
  if(!Array.isArray(origin)||origin.length!==3||!origin.every(Number.isFinite)||!Number.isFinite(radius)||radius<=0||radius>5)throw new Error("Invalid metric origin or radius");
  const [e,n]=origin,half=size/2+radius;
  const bounds="(["+(e-half)+","+(e+half)+"],["+(n-half)+","+(n+half)+"])";
  const las=resolve(output,"points.las");
  return {
    crop:{pipeline:[{type:"readers.las",filename:input},{type:"filters.crop",bounds},
      {type:"writers.las",filename:las,compression:false,forward:"all",extra_dims:"all"}]},
    ground:{pipeline:[{type:"readers.las",filename:las},
      {type:"filters.expression",expression:"Classification == 2"},
      {type:"writers.text",filename:resolve(output,"ground.csv"),order:"X,Y,Z,Classification",keep_unspecified:false}]},
  };
}
async function digest(file){
  const hash=createHash("sha256");
  for await(const chunk of createReadStream(file))hash.update(chunk);
  return hash.digest("hex");
}
function execute(cmd,args){
  const r=spawnSync(cmd,args,{stdio:"inherit"});
  if(r.error||r.status!==0)throw new Error(cmd+" failed: "+(r.error?.message??r.status));
}
async function main(args){
  const usage="Usage: node lidar/prepare-site.js INPUT.las_or_laz NEW_PRIVATE_DIR E N Z HORIZONTAL_CRS VERTICAL_DATUM SOURCE_ID SIZE_M SEGMENTS RADIUS_M --metric-confirmed [--plan-only]";
  if(![12,13].includes(args.length)||args[11]!=="--metric-confirmed"||(args[12]&&args[12]!=="--plan-only"))throw new Error(usage);
  const [inputArg,outputArg,e,n,z,crs,datum,source,sizeArg,segmentsArg,radiusArg]=args;
  if(!/\.la[sz]$/i.test(inputArg))throw new Error("Input must be LAS or LAZ");
  if(!crs.trim()||/3857|4326/i.test(crs)||!datum.trim()||/unknown|unverified/i.test(datum)||!source.trim())throw new Error("Provide verified metric projected CRS, vertical datum and source ID");
  const input=realpathSync(inputArg);
  if(!statSync(input).isFile())throw new Error("Input is not a file");
  const output=resolve(realpathSync(dirname(resolve(outputArg))),basename(outputArg));
  const repo=resolve(dirname(fileURLToPath(import.meta.url)),"..");
  if(output===repo||output.startsWith(repo+sep))throw new Error("Keep property files outside the repository");
  if(existsSync(output))throw new Error("Choose a new output directory");
  const origin=[e,n,z].map(v=>v.trim()?Number(v):NaN);
  const size=Number(sizeArg),segments=Number(segmentsArg),radius=Number(radiusArg);
  const plans=preparePlans(input,output,origin,size,segments,radius);
  process.umask(0o077);
  mkdirSync(output,{mode:0o700});
  const cropPath=resolve(output,"crop.json"),groundPath=resolve(output,"ground.json");
  for(const [path,plan] of [[cropPath,plans.crop],[groundPath,plans.ground]])writeFileSync(path,JSON.stringify(plan,null,2)+"\n",{flag:"wx",mode:0o600});
  const metadata={schema:"gsl-site-preparation",version:1,source,sourceFilename:basename(input),frame:{axes:"east-up-south",units:"m",horizontalCrs:crs,verticalDatum:datum,origin},size,segments,radius,sourceMetricAttestation:true,sourceSha256:null,status:"planned"};
  const metaPath=resolve(output,"preparation.json");
  const save=()=>writeFileSync(metaPath,JSON.stringify(metadata,null,2)+"\n",{mode:0o600});
  save();
  if(args[12]==="--plan-only"){process.stdout.write("Wrote preparation plans: "+output+"\n");return;}
  try{
    metadata.sourceSha256=await digest(input);
    metadata.status="cropping";save();execute("pdal",["pipeline",cropPath]);
    const las=resolve(output,"points.las");
    if(statSync(las).size>150*1024*1024)throw new Error("Cropped LAS exceeds browser limit; choose a smaller site, do not thin the source");
    metadata.status="extracting-ground";save();execute("pdal",["pipeline",groundPath]);
    metadata.status="interpolating";save();
    execute(process.execPath,[fileURLToPath(new URL("./ground-grid.js",import.meta.url)),resolve(output,"ground.csv"),resolve(output,"ground-grid.json"),...origin.map(String),crs,datum,source,String(radius),String(size),String(segments)]);
    metadata.pointCloudSha256=await digest(las);
    metadata.groundGridSha256=await digest(resolve(output,"ground-grid.json"));
    metadata.status="completed; inspect source and point coverage before use";save();
    process.stdout.write("Studio inputs: "+resolve(output,"ground-grid.json")+" and "+las+"\n");
  }catch(error){metadata.status="failed";metadata.error=error.message;save();throw error;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  main(process.argv.slice(2)).catch(error=>{process.stderr.write(error.message+"\n");process.exitCode=1;});
}
