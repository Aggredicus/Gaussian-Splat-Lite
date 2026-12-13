import { readFileSync } from "node:fs";
import { releaseBlockers } from "./release-rights.js";
const register=JSON.parse(readFileSync(new URL("../licenses/release-rights.json",import.meta.url),"utf8"));
const blockers=releaseBlockers(register);
if(blockers.length){
  console.error("Publication withheld: unresolved rights review.\n"+blockers.map(x=>"- "+x).join("\n"));
  process.exitCode=1;
}else console.log("Recorded rights dispositions present; human legal and artifact review remain required.");
