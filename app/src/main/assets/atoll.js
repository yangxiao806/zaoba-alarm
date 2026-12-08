(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const dialog=$("atoll-dialog"), stage=$("atoll-stage"), opener=$("atoll-open");
  const poster=$("atoll-poster"), badge=$("atoll-engine"), fallback=$("atoll-fallback-note");
  const planeButton=$("atoll-plane"), feedButton=$("atoll-feed"), ringButton=$("atoll-ring");
  const resetButton=$("atoll-reset"), pauseButton=$("atoll-pause"), viewButton=$("atoll-view-reset");
  const drawer=$("atoll-drawer"), progress=$("atoll-progress"), progressFill=progress.firstElementChild;
  const settings=["hardness","damping","tide"];
  const flavors=[...dialog.querySelectorAll("[data-atoll-flavor]")];
  const cameraHome={yaw:.64,pitch:.53,zoom:1};
  const view={...cameraHome,flavor:0,tiltX:0,tiltZ:0};
  const slots=new Map();
  const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
  const meters=()=>typeof sim?.tide==="number"?sim.tide:0;
  const stageActive=()=>dialog.open&&!document.hidden;
  const waterLevel=()=>1.3+meters();
  let canvas=$("atoll-canvas"), sim=null, renderer=null, rendererMode="idle", boot=null, animation=0;
  let lastTime=0, lastPanel=0, tiltTargetX=0, tiltTargetZ=0, gesture=null, lastCost=0, drawnFrames=0;
  const phaseNames={
    wait:"停泊浮台",waiting:"停泊浮台",parked:"停泊浮台",dock:"停泊浮台",turn:"掉头",turnOut:"掉头",
    taxi:"滑行",taxiOut:"滑行",takeoff:"起飞滑跑",climb:"爬升",flight:"环礁巡航",cruise:"环礁巡航",
    circuit:"环礁巡航",approach:"进近",splashdown:"接水",rollout:"着水滑跑",
    turnBack:"回转",return:"滑回浮台",taxiBack:"滑回浮台",taxiIn:"滑回浮台"
  };

  function data() {
    if (!sim) sim=new window.AtollSim();
    return sim;
  }
  function makeCanvas() {
    const next=canvas.cloneNode(false);
    canvas.replaceWith(next);
    canvas=next;
    watchCanvas(next);
  }
  function watchCanvas(node) {
    node.addEventListener("webglcontextlost",event=>{
      if(node!==canvas||rendererMode!=="gl")return;
      event.preventDefault();
      renderer=null;
      rendererMode="still";
      availability(rendererMode);
      stopFrame();
    });
    node.addEventListener("webglcontextrestored",()=>{
      if(node!==canvas||rendererMode!=="still"||boot)return;
      availability("loading");
      boot=fallbackRenderer(false).finally(()=>{boot=null;requestFrame();});
    });
  }
  watchCanvas(canvas);
  function availability(value) {
    const usable=value==="gpu"||value==="gl";
    for (const control of [planeButton,feedButton,ringButton,resetButton,pauseButton,viewButton,
      ...settings.map(key=>$("atoll-"+key)),...flavors]) control.disabled=!usable;
    poster.hidden=value!=="still";
    canvas.hidden=value==="still";
    fallback.hidden=value!=="gl"&&value!=="still";
    if(value==="gl")fallback.textContent="WebGPU 当前不可用，已切换到 WebGL 2 兼容渲染。";
    if(value==="still")fallback.textContent="当前环境无法创建 WebGPU 或 WebGL 2，显示静态预览。";
    badge.dataset.mode=value;
    badge.textContent=value==="gpu"?"WEBGPU · 运行中":value==="gl"?"WEBGL 2 · 兼容模式":value==="still"?"静态预览":"正在启动渲染";
  }
  async function fallbackRenderer(fromGpu) {
    if (fromGpu) makeCanvas();
    try {
      renderer=await window.AtollFallback.create(canvas);
      rendererMode="gl";
    } catch (error) {
      renderer=null;
      rendererMode="still";
    }
    availability(rendererMode);
  }
  function loseRenderer(current) {
    if (renderer!==current || rendererMode!=="gpu") return;
    renderer=null;
    rendererMode="loading";
    availability(rendererMode);
    boot=fallbackRenderer(true).finally(()=>{boot=null;requestFrame();});
  }
  function bootRenderer() {
    if (boot||renderer||rendererMode==="still") return;
    data();
    writeSettings();
    availability("loading");
    boot=(async()=>{
      try {
        if (!window.AtollRenderer||!navigator.gpu) throw new Error("WebGPU unavailable");
        const current=await window.AtollRenderer.create(canvas);
        renderer=current;
        rendererMode="gpu";
        availability(rendererMode);
        if(current.device?.lost) current.device.lost.then(()=>loseRenderer(current),()=>loseRenderer(current));
      } catch (error) {
        await fallbackRenderer(Boolean(navigator.gpu));
      }
    })().finally(()=>{boot=null;requestFrame();});
  }

  function changeOpen(on) {
    document.documentElement.classList.toggle("atoll-active",on);
    window.dispatchEvent(new CustomEvent("atoll-view",{detail:on}));
  }
  function open() {
    if (dialog.open) return;
    dialog.showModal();
    changeOpen(true);
    bootRenderer();
    requestFrame();
    $("atoll-close").focus({preventScroll:true});
  }
  function close() {
    if (dialog.open) dialog.close();
  }
  function stopFrame() {
    if(animation)cancelAnimationFrame(animation);
    animation=0;
    lastTime=0;
  }
  function requestFrame() {
    if(!animation&&renderer&&stageActive())animation=requestAnimationFrame(frame);
  }
  function orbit(dx,dy) {
    view.yaw-=dx*.008;
    view.pitch=clamp(view.pitch+dy*.007,.16,1.29);
  }
  function zoom(factor) {
    view.zoom=clamp(view.zoom*factor,.62,1.87);
  }
  function resetView() {
    Object.assign(view,cameraHome);
    tiltTargetX=0;tiltTargetZ=0;
    rememberTilt(0,0);
  }
  function targetTilt(dx,dy) {
    tiltTargetX=clamp(tiltTargetX+dy*.0038,-.20,.20);
    tiltTargetZ=clamp(tiltTargetZ+dx*.0038,-.20,.20);
  }
  function rememberTilt(x,z) {
    view.tiltX=x;view.tiltZ=z;
    sim?.setTilt(-z,x);
  }

  function setPause(on) {
    data().paused=Boolean(on);
    pauseButton.setAttribute("aria-pressed",String(on));
    pauseButton.textContent=on?"继续":"暂停";
    if (rendererMode==="gpu") badge.textContent=on?"WEBGPU · 已暂停":"WEBGPU · 运行中";
    if (rendererMode==="gl") badge.textContent=on?"WEBGL 2 · 已暂停":"WEBGL 2 · 兼容模式";
  }
  function selectFlavor(value) {
    view.flavor=clamp(Number(value)||0,0,2);
    for(const button of flavors)button.setAttribute("aria-pressed",String(Number(button.dataset.atollFlavor)===view.flavor));
  }
  function updateSlider(key) {
    const input=$("atoll-"+key), range=$("atoll-"+key+"-value");
    const v=Number(input.value);
    if(key==="tide")range.textContent=(v>0?"+":"")+v+" cm";
    else range.textContent=Math.round(v*100)+"%";
  }
  function writeSettings() {
    const s=data();
    for(const key of settings){
      const input=$("atoll-"+key);
      if(key!=="tide"){input.min="0";input.max="1";input.step=".01";}
      input.value=String(key==="tide"?Math.round(s.tide*100):s[key]);
      updateSlider(key);
    }
  }
  function planeCaption(phase) {
    return phaseNames[phase]||phaseNames[String(phase).toLowerCase()]||"航行中";
  }
  function renderStats() {
    if(!sim)return;
    const counts=sim.stats;
    $("atoll-plane-state").textContent=planeCaption(sim.plane.phase);
    $("atoll-landings").textContent=counts.landings;
    $("atoll-fed").textContent=counts.fed;
    $("atoll-floating").textContent=counts.floating;
    const p=clamp(sim.plane.progress||0,0,1);
    progressFill.style.transform="scaleX("+p+")";
    progress.setAttribute("aria-valuenow",String(Math.round(p*100)));
  }
  function draw() {
    if(!renderer)return;
    try {
      renderer.draw(data(),{...view,time:data().time,paused:data().paused});
      drawnFrames++;
    } catch (error) {
      if (rendererMode==="gpu") loseRenderer(renderer);
      else {
        renderer=null;
        rendererMode="still";
        availability(rendererMode);
      }
    }
  }
  function frame(t) {
    animation=0;
    if (!stageActive()||!renderer) return;
    const dt=lastTime?clamp((t-lastTime)/1000,0,.06):1/60;
    lastTime=t;
    const ease=1-Math.exp(-dt*7.5);
    rememberTilt(view.tiltX+(tiltTargetX-view.tiltX)*ease,view.tiltZ+(tiltTargetZ-view.tiltZ)*ease);
    const start=performance.now();
    if(!data().paused)data().step(dt);
    lastCost=performance.now()-start;
    draw();
    if(t-lastPanel>100){renderStats();lastPanel=t;}
    requestFrame();
  }

  function at(e,y=waterLevel()){
    return renderer?.pick(e.clientX,e.clientY,y)??null;
  }
  function inWater(p){
    return p&&Math.abs(p.x)<2.6&&Math.abs(p.z)<2.6&&data().depth(p.x,p.z)>.055;
  }
  function ringAt(e) {
    const p=at(e,waterLevel()+.14);
    return p&&data().pickRing(p.x,p.z,.29);
  }
  function release(ring,vx=0,vz=0,vy=0) {
    if(ring)sim.releaseGrab(vx,vz,vy);
  }
  function pair() {
    const [a,b]=slots.values();
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,span:Math.hypot(a.x-b.x,a.y-b.y)};
  }
  function letGo() {
    if(gesture?.ring)release(gesture.ring);
    slots.clear();
    gesture=null;
    tiltTargetX=0;tiltTargetZ=0;
  }
  stage.addEventListener("pointerdown",e=>{
    if (!renderer||slots.size>=2||(e.pointerType==="mouse"&&e.button!==0))return;
    stage.setPointerCapture(e.pointerId);
    const p=at(e);
    slots.set(e.pointerId,{x:e.clientX,y:e.clientY,t:e.timeStamp});
    if(slots.size===2){
      if(gesture?.ring)release(gesture.ring);
      gesture={mode:"pinch",previous:pair()};
      return;
    }
    const ring=e.altKey||e.shiftKey||sim.paused?null:ringAt(e);
    if(ring){
      sim.beginGrab(ring.x,ring.z,ring.y+.15);
      gesture={mode:"ring",ring,previous:at(e),vx:0,vz:0};
    }else if(e.altKey)gesture={mode:"tilt"};
    else if(!e.shiftKey&&!sim.paused&&inWater(p)){
      gesture={mode:"stir",previous:p};
      sim.stir(p.x,p.z,0,0,.42);
    }else gesture={mode:"orbit"};
  });
  stage.addEventListener("pointermove",e=>{
    const previous=slots.get(e.pointerId);
    if(!previous||!gesture)return;
    const dx=e.clientX-previous.x,dy=e.clientY-previous.y;
    slots.set(e.pointerId,{x:e.clientX,y:e.clientY,t:e.timeStamp});
    if(gesture.mode==="pinch"&&slots.size===2) {
      const now=pair(), then=gesture.previous;
      if(now.span>10&&then.span>10)zoom(now.span/then.span);
      targetTilt(now.x-then.x,now.y-then.y);
      gesture.previous=now;
    }else if(gesture.mode==="tilt")targetTilt(dx,dy);
    else if(gesture.mode==="orbit")orbit(dx,dy);
    else if(gesture.mode==="stir"){
      const p=at(e);
      if(inWater(p)){
        const prev=gesture.previous||p;
        const strength=clamp(Math.hypot(dx,dy)*.038,.04,1.1);
        sim.stir(p.x,p.z,p.x-prev.x,p.z-prev.z,strength);
      }
      gesture.previous=p;
    }else if(gesture.mode==="ring"){
      const p=at(e);
      if(p){
        const prev=gesture.previous||p, dt=clamp((e.timeStamp-previous.t)/1000,.012,.10);
        gesture.vx=clamp((p.x-prev.x)/dt,-3.2,3.2);gesture.vz=clamp((p.z-prev.z)/dt,-3.2,3.2);
        sim.dragGrab(p.x,p.z);
        gesture.previous=p;
        gesture.movedAt=e.timeStamp;
      }
    }
  });
  for(const type of ["pointerup","pointercancel","lostpointercapture"])stage.addEventListener(type,e=>{
    if(!slots.delete(e.pointerId))return;
    if(gesture?.ring){
      const flying=type==="pointerup"&&e.timeStamp-(gesture.movedAt||0)<105;
      release(gesture.ring,flying?gesture.vx:0,flying?gesture.vz:0,flying?.24:0);
    }
    gesture=slots.size?{mode:"orbit"}:null;
    tiltTargetX=0;tiltTargetZ=0;
  });
  stage.addEventListener("wheel",e=>{
    if(!renderer)return;
    e.preventDefault();zoom(Math.exp(-clamp(e.deltaY,-420,420)*.0018));
  },{passive:false});
  stage.addEventListener("keydown",e=>{
    if(!renderer)return;
    const orbitKeys={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]};
    if(orbitKeys[e.key])orbit(...orbitKeys[e.key]);
    else if(e.key==="+"||e.key==="=")zoom(1.12);
    else if(e.key==="-")zoom(1/1.12);
    else return;
    e.preventDefault();
  });

  opener.addEventListener("click",open);
  $("atoll-close").addEventListener("click",close);
  dialog.addEventListener("close",()=>{
    changeOpen(false);
    letGo();stopFrame();
    opener.focus({preventScroll:true});
  });
  document.addEventListener("visibilitychange",()=>{
    if(!stageActive()){letGo();stopFrame();}
    else requestFrame();
  });
  drawer.addEventListener("click",()=>{
    const on=dialog.classList.toggle("atoll-drawer-open");
    drawer.setAttribute("aria-expanded",String(on));
    drawer.firstChild.textContent=on?"收起控制 ":"展开控制 ";
  });
  planeButton.addEventListener("click",()=>{data().commandPlane();renderStats();});
  feedButton.addEventListener("click",()=>{data().feed();renderStats();});
  ringButton.addEventListener("click",()=>{data().addRing();renderStats();});
  pauseButton.addEventListener("click",()=>setPause(!data().paused));
  resetButton.addEventListener("click",()=>{
    letGo();data().reset();selectFlavor(0);setPause(false);writeSettings();renderStats();
  });
  viewButton.addEventListener("click",resetView);
  for(const button of flavors)button.addEventListener("click",()=>selectFlavor(Number(button.dataset.atollFlavor)));
  for(const key of settings)$("atoll-"+key).addEventListener("input",e=>{
    const value=Number(e.target.value);
    data()[key]=key==="tide"?value/100:value;
    updateSlider(key);
  });

  window.__aj={
    version:"1.21",
    open,close,resetView,
    get sim(){return data();},
    get mode(){return rendererMode;},
    get renderer(){return renderer;},
    get view(){return {...view};},
    get lastStepMs(){return lastCost;},
    get frames(){return drawnFrames;},
    step(seconds=1/120){
      const s=data();
      const dt=clamp(seconds,0,120);
      for(let left=dt;left>0;left-=1/120)s.step(Math.min(left,1/120));
      renderStats();return this.state();
    },
    state(){
      const s=data();
      return {stats:{...s.stats},plane:{...s.plane},time:s.time,paused:s.paused,
        gauges:{hardness:s.hardness,damping:s.damping,tide:s.tide},
        surface:{rms:s.rms(),peakFoam:s.maxFoam(),stepMs:s.lastStepMs,fluidMs:s.lastFluidMs},
        view:{...view},mode:rendererMode};
    },
    stir(x,z,dx=.24,dz=.06,strength=1){data().stir(x,z,dx,dz,strength);},
    tilt(x,z){tiltTargetX=clamp(x,-.20,.20);tiltTargetZ=clamp(z,-.20,.20);rememberTilt(tiltTargetX,tiltTargetZ);},
    commandPlane(){data().commandPlane();},
    feed(){data().feed();},
    ring(){data().addRing();},
    pause:setPause,
    flavor:selectFlavor,
    zoom
  };
})();
