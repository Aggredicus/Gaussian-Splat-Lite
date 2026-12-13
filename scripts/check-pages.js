import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";

const root=resolve("site-dist");
const base=process.env.GSL_SITE_BASE||"/";
const routes=["","studio/","explorer/","converter/","examples/","examples/examples/basic-viewer/","examples/examples/blind-data/"];
assert.ok(base.startsWith("/")&&base.endsWith("/"),"Invalid public base");
for(const route of routes){
  const file=resolve(root,route,"index.html");
  assert.ok(existsSync(file),"Missing built route "+route);
  const html=readFileSync(file,"utf8");
  assert.match(html,/<script\b[^>]*type=["']module["'][^>]*src=["'][^"']+["']/i,"No bundled module on "+route);
  const page=new URL("https://pages.invalid"+base+route);
  for(const match of html.matchAll(/<(script|link)\b[^>]*?\b(?:src|href)=["']([^"']+)["'][^>]*>/gi)){
    const url=new URL(match[2],page);
    if(url.origin!==page.origin)continue;
    assert.ok(url.pathname.startsWith(base),"Asset escapes project base: "+url.pathname);
    const asset=resolve(root,decodeURIComponent(url.pathname.slice(base.length)));
    assert.ok(asset.startsWith(root+sep)&&existsSync(asset)&&statSync(asset).isFile(),"Missing asset: "+url.pathname);
  }
}
assert.ok(existsSync(resolve(root,"converter/preview.html")),"Missing converter preview");
assert.ok(existsSync(resolve(root,"converter/isolate-sw.js")),"Missing converter isolation worker");
console.log("Verified built Pages routes and linked assets for "+routes.length+" entry points.");
