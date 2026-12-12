const $=id=>document.getElementById(id);
const main=document.querySelector("main");
const mobile=matchMedia("(max-width:850px)");
const titles={site:"Site & project",lidar:"LiDAR & terrain",capture:"Capture & alignment",design:"Landscape design",analysis:"Terrain analysis",objects:"Object inventory"};
let active="site",ready=false;
function panel(open){
  main.classList.toggle("panel-closed",!open);
  $("togglePanel").setAttribute("aria-expanded",String(open));
}
function tab(name){
  if(!Object.hasOwn(titles,name))return;
  active=name;
  for(const section of document.querySelectorAll("[data-panel]"))section.hidden=section.dataset.panel!==name;
  for(const button of document.querySelectorAll("[data-tab]"))button.setAttribute("aria-pressed",String(button.dataset.tab===name));
  $("panelTitle").textContent=titles[name];
  $("panelScroll").scrollTop=0;
  panel(true);
}
for(const button of document.querySelectorAll("[data-tab]"))button.addEventListener("click",()=>{
  if(active===button.dataset.tab&&!main.classList.contains("panel-closed"))panel(false);
  else tab(button.dataset.tab);
});
$("closePanel").onclick=()=>panel(false);
$("togglePanel").onclick=()=>panel(main.classList.contains("panel-closed"));
mobile.addEventListener("change",()=>panel(!mobile.matches));
function requireReady(action){
  if(!ready){$("status").textContent="Graphics are not ready yet.";return;}
  action();
}
function click(id,collapse=false){
  requireReady(()=>{$(id).click();if(collapse&&mobile.matches)panel(false);});
}
$("quickSave").onclick=()=>click("save");
$("quickDemo").onclick=()=>click("syntheticDemo",true);
$("bootRetry").onclick=()=>location.reload();
function mode(name){
  requireReady(()=>{$("tool").value=name;$("tool").dispatchEvent(new Event("change"));if(mobile.matches)panel(false);});
}
$("quickOrbit").onclick=()=>mode("orbit");
$("quickWalk").onclick=()=>mode("walk");
$("quickFrame").onclick=()=>requireReady(()=>window.dispatchEvent(new Event("gsl-frame")));
for(const id of ["inspectMode","regSource","regTarget","traceCatchment","syntheticDemo"]){
  $(id).addEventListener("click",()=>{if(ready&&mobile.matches)panel(false);});
}
$("tool").addEventListener("change",()=>{if(ready&&mobile.matches)panel(false);});
function failed(error){
  ready=false;
  $("boot").hidden=false;
  $("boot").querySelector("strong").textContent="Graphics could not start";
  $("boot").querySelector("p").textContent=(error?.message||String(error||"Unknown error"))+". Try Chrome or another browser with WebGPU/WebGL2 support, then reload.";
  $("bootRetry").hidden=false;
  $("backendLabel").textContent="Graphics unavailable";
  $("status").textContent="Studio startup failed";
}
window.addEventListener("gsl-mode",()=>{
  const value=$("tool").value;
  $("quickOrbit").setAttribute("aria-pressed",String(value==="orbit"));
  $("quickWalk").setAttribute("aria-pressed",String(value==="walk"));
});
window.addEventListener("gsl-scene",e=>{$("sceneLabel").textContent=e.detail;});
window.addEventListener("gsl-render-error",e=>failed(e.detail));
const timer=setTimeout(()=>{
  if(!ready){$("boot").querySelector("p").textContent="Graphics initialization is taking longer than expected. You can reload or return to the viewer."; $("bootRetry").hidden=false;}
},20000);
try{
  await import("./studio.js");
  ready=true;$("boot").hidden=true;
}catch(error){failed(error);console.error(error);}
finally{clearTimeout(timer);}
