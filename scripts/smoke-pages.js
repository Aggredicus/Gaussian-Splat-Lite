import assert from "node:assert/strict";
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const base=process.env.GSL_SITE_BASE||"/";
const root=resolve("site-dist");
const playwrightRoot=process.env.GSL_PLAYWRIGHT_ROOT;
if(!playwrightRoot)throw new Error("GSL_PLAYWRIGHT_ROOT must point to the isolated Playwright installation");
const { chromium }=await import(pathToFileURL(resolve(playwrightRoot,"node_modules/playwright/index.mjs")).href);
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".wasm":"application/wasm",".svg":"image/svg+xml",".webp":"image/webp",".json":"application/json"};
const server=createServer((req,res)=>{
  try{
    const path=decodeURIComponent(new URL(req.url,"http://127.0.0.1").pathname);
    if(!path.startsWith(base)){res.writeHead(404).end();return;}
    let file=resolve(root,path.slice(base.length));
    if(file!==root&&!file.startsWith(root+sep)){res.writeHead(403).end();return;}
    if(existsSync(file)&&statSync(file).isDirectory())file=resolve(file,"index.html");
    if(!existsSync(file)||!statSync(file).isFile()){res.writeHead(404).end();return;}
    res.writeHead(200,{"Content-Type":types[extname(file)]||"application/octet-stream","Content-Length":statSync(file).size});
    createReadStream(file).pipe(res);
  }catch{res.writeHead(500).end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const url="http://127.0.0.1:"+server.address().port+base;
let browser;
try{
  browser=await chromium.launch({headless:true,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"]});
  const page=await browser.newPage({viewport:{width:412,height:870},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("response",response=>{if(response.url().startsWith(url)&&response.status()>=400)errors.push(response.status()+" "+response.url());});
  assert.equal((await page.goto(url,{waitUntil:"domcontentloaded"})).status(),200);
  await page.getByRole("link", { name: "Open Studio →", exact: true }).waitFor({state:"visible",timeout:20000});
  await page.getByRole("link", { name: "Explore terrain · Walk or fly →", exact: true }).waitFor({state:"visible",timeout:20000});
  assert.equal(await page.locator(".studio-entry").evaluate(e=>getComputedStyle(e).display),"grid");
  await page.goto(url+"studio/?webgl",{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>document.getElementById("boot").hidden,undefined,{timeout:60000}).catch(async error=>{
    throw new Error("Studio failed to initialize: "+await page.locator("#boot").innerText()+"; "+error.message);
  });
  await page.locator("#quickDemo").click();
  await page.waitForFunction(()=>document.getElementById("lasStatus").textContent.replace(/[^0-9]/g,"").startsWith("8922"));
  assert.equal(await page.locator("#sceneLabel").innerText(),"SYNTHETIC TEST SITE");
  assert.ok(await page.locator("#viewport canvas").isVisible(),"Canvas not visible");
  await page.locator('[data-tab="analysis"]').click();
  await page.locator("#analysisMode").selectOption("contours");
  await page.locator("#analyze").click();
  assert.match(await page.locator("#analysisStatus").innerText(),/max slope 16\.7/);
  await page.locator("#quickWalk").click();
  assert.equal(await page.locator("#quickWalk").getAttribute("aria-pressed"),"true");
  assert.ok(await page.locator("#move").isVisible(),"Walk controls hidden");
  await page.locator("#quickOrbit").click();
  assert.equal(await page.locator("#move").isVisible(),false);
  await page.goto(url+"explorer/",{waitUntil:"domcontentloaded"});
  await page.locator("#viewport canvas").waitFor({state:"visible",timeout:20000});
  await page.waitForFunction(()=>document.getElementById("status").textContent.includes("800 m square"));
  await page.locator("#drone").click();
  await page.waitForFunction(()=>document.getElementById("altitude").textContent==="20.0 m");
  assert.ok(await page.locator("#up").isVisible());
  const left=await page.locator("#move").boundingBox();
  await page.mouse.move(left.x+left.width/2,left.y+left.height/2);
  await page.mouse.down();
  await page.mouse.move(left.x+left.width/2,left.y+left.height*.15);
  await page.waitForTimeout(150);
  await page.mouse.up();
  const right=await page.locator("#look").boundingBox();
  await page.mouse.move(right.x+right.width/2,right.y+right.height/2);
  await page.mouse.down();
  await page.mouse.move(right.x+right.width*.9,right.y+right.height/2);
  await page.waitForFunction(()=>!document.getElementById("heading").textContent.includes("000°"));
  await page.mouse.up();
  await page.locator("#walk").click();
  await page.waitForFunction(()=>document.getElementById("altitude").textContent==="1.65 m");
  assert.equal(await page.locator("#lift").isVisible(),false);
  await page.goto(url+"licenses/",{waitUntil:"domcontentloaded"});
  await page.getByRole("heading",{name:"Licenses & data sources",exact:true}).waitFor({state:"visible"});
  assert.ok(await page.getByText("Data Organization Format originated from XGRIDS",{exact:true}).isVisible());
  for(const name of ["Apache 2.0","NOTICE","Third-party notices","Dependency inventory","Release evidence and status"]){
    const link=page.getByRole("link",{name,exact:true});
    assert.ok(await link.isVisible());
    const href=await link.getAttribute("href");
    assert.equal((await page.request.get(new URL(href,page.url()).href)).status(),200);
  }
  assert.deepEqual(errors,[],"Browser errors or broken assets");
  console.log("Mobile Pages smoke test passed: styled home, studio renderer, 8,922-point sample, contours, walk controls and dual-stick Explorer.");
}finally{
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
