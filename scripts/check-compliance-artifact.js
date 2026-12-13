import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { resolve, relative, sep } from "node:path";
const root=resolve("site-dist"), dir=resolve(root,"licenses");
const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
const readJson=path=>JSON.parse(readFileSync(path,"utf8"));
const pairs={"LICENSE":"LICENSE.txt","NOTICE":"NOTICE.txt","THIRD_PARTY_LICENSES.md":"THIRD_PARTY_LICENSES.txt","docs/LicensingCompliance.md":"LicensingCompliance.txt","licenses/release-rights.json":"release-rights.json","rust/Cargo.lock":"Cargo.lock.txt"};
for(const [source,target] of Object.entries(pairs))assert.deepEqual(readFileSync(resolve(dir,target)),readFileSync(source),"Packaged notice differs: "+target);
const html=readFileSync(resolve(dir,"index.html"),"utf8");
assert.match(html,/William Liu/);
assert.match(html,/Data Organization Format originated from XGRIDS/);
for(const m of html.matchAll(/href="\.\/([^"]+)"/g))assert.ok(existsSync(resolve(dir,m[1])),"Broken credits link: "+m[1]);
for(const path of ["index.html","studio/index.html","explorer/index.html","examples/index.html","converter/index.html","examples/examples/basic-viewer/index.html","examples/examples/blind-data/index.html"]){
  const body=readFileSync(resolve(root,path),"utf8");
  assert.match(body,/href="(?:\.\/|(?:\.\.\/)+)licenses\/"/,"Missing credits link: "+path);
}
const inv=readJson(resolve(dir,"dependency-inventory.json"));
for(const name of ["three","fflate","@jspm/core"])assert.ok(inv.packages.some(p=>p.name===name&&p.installed&&p.noticeFiles.length),"Missing notice evidence: "+name);
const evidence=readJson(resolve(dir,"release-evidence.json"));
assert.deepEqual(evidence.rights,readJson("licenses/release-rights.json"));
const names=new Set();
for(const item of evidence.files){
  const path=resolve(root,item.path);
  assert.ok(path.startsWith(root+sep)&&!names.has(item.path),"Invalid artifact evidence path");
  names.add(item.path);
  const bytes=readFileSync(path);
  assert.equal(bytes.length,item.size,"Artifact size mismatch: "+item.path);
  assert.equal(digest(bytes),item.sha256,"Artifact hash mismatch: "+item.path);
}
function walk(path){return readdirSync(path,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(resolve(path,e.name)):e.isFile()?[relative(root,resolve(path,e.name)).split(sep).join("/")]:[]);}
assert.deepEqual([...names].sort(),walk(root).filter(p=>p!=="licenses/release-evidence.json").sort(),"Incomplete artifact inventory");
console.log("Verified exact source notices, credits route, dependency evidence and all candidate artifact hashes.");
