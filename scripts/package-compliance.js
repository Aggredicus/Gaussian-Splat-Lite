import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, copyFileSync } from "node:fs";
import { join, resolve, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const textFiles = {
  LICENSE: "LICENSE.txt",
  NOTICE: "NOTICE.txt",
  "THIRD_PARTY_LICENSES.md": "THIRD_PARTY_LICENSES.txt",
  "docs/LicensingCompliance.md": "LicensingCompliance.txt",
};
const requiredPackages = ["node_modules/three", "node_modules/fflate", "node_modules/@jspm/core"];
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const readJson = path => JSON.parse(readFileSync(path, "utf8"));
const writeJson = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
function walk(dir) {
  return readdirSync(dir, {withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name)).flatMap(entry=>{
    const path=join(dir,entry.name);
    return entry.isDirectory()?walk(path):entry.isFile()?[path]:[];
  });
}

export function packageCompliance(outDir = resolve(root,"site-dist")) {
  const out=resolve(outDir), dir=join(out,"licenses");
  if(out===root||!existsSync(join(out,"index.html"))||!existsSync(join(dir,"index.html")))throw new Error("Build the site including the credits route first");
  mkdirSync(dir,{recursive:true});
  for(const [src,dest] of Object.entries(textFiles))copyFileSync(join(root,src),join(dir,dest));
  copyFileSync(join(root,"licenses/release-rights.json"),join(dir,"release-rights.json"));
  const lock=readJson(join(root,"package-lock.json"));
  const inventory=[],notices=[];
  for(const [path,metadata] of Object.entries(lock.packages??{}).sort(([a],[b])=>a.localeCompare(b))){
    if(!path)continue;
    const location=resolve(root,path);
    if(!location.startsWith(resolve(root,"node_modules")+sep))continue;
    const installed=existsSync(join(location,"package.json"));
    const actual=installed?readJson(join(location,"package.json")):{};
    const files=installed?readdirSync(location,{withFileTypes:true}).filter(e=>e.isFile()&&/^(license|licence|notice|copying|copyright)([._-]|$)/i.test(e.name)).map(e=>e.name).sort():[];
    if(requiredPackages.includes(path)&&(!installed||actual.version!==metadata.version||!files.length))throw new Error("Missing or mismatched installed dependency notices: "+path);
    const evidence=files.map(file=>{
      const bytes=readFileSync(join(location,file));
      notices.push("==== "+path+" @ "+(actual.version??metadata.version)+" / "+file+" ====\n"+bytes.toString("utf8"));
      return {file,sha256:digest(bytes)};
    });
    inventory.push({path,name:actual.name??metadata.name??path.split("node_modules/").at(-1),version:actual.version??metadata.version??null,declaredLicense:actual.license??metadata.license??null,installed,dev:!!metadata.dev,integrity:metadata.integrity??null,noticeFiles:evidence});
  }
  for(const path of requiredPackages)if(!inventory.some(item=>item.path===path&&item.noticeFiles.length))throw new Error("Required dependency absent: "+path);
  writeFileSync(join(dir,"dependency-notices.txt"),"Installed JavaScript package notices (includes build dependencies; not a verified shipped-component list).\n\n"+notices.join("\n\n"));
  copyFileSync(join(root,"rust/Cargo.lock"),join(dir,"Cargo.lock.txt"));
  const inventoryFile=join(dir,"dependency-inventory.json");
  writeJson(inventoryFile,{schema:"gsl-dependency-inventory",version:1,scope:"npm lock entries and installed notices; Rust lock supplied separately; not a complete shipped-component SBOM",npmLockSha256:digest(readFileSync(join(root,"package-lock.json"))),rustLockSha256:digest(readFileSync(join(root,"rust/Cargo.lock"))),rustLock:"Cargo.lock.txt",packages:inventory});
  const evidenceFile=join(dir,"release-evidence.json");
  const files=walk(out).filter(path=>path!==evidenceFile).map(path=>({path:relative(out,path).split(sep).join("/"),size:statSync(path).size,sha256:digest(readFileSync(path))}));
  writeJson(evidenceFile,{schema:"gsl-release-evidence",version:1,sourceCommit:process.env.GITHUB_SHA??null,rights:readJson(join(root,"licenses/release-rights.json")),scope:"candidate site artifact only; not legal approval",files});
  console.log("Packaged license texts, dependency evidence and "+files.length+" artifact hashes.");
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))packageCompliance();
