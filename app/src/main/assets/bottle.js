(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const canvas=$("bottle-canvas"), card=$("bottle-card"), dock=$("bottle-dock"), dialog=$("bottle-dialog");
  const frame=$("bottle-frame"), fallback=$("bottle-fallback"), announce=$("bottle-status");
  const stormButton=$("bottle-storm"), expand=$("bottle-expand");
  const zoomOut=$("bottle-zoom-out"), zoomIn=$("bottle-zoom-in"), reset=$("bottle-reset");
  const sceneControls=[zoomOut,zoomIn,reset,stormButton];
  const G=window.BottleGraphics, M=window.BottleModels;
  const TAU=Math.PI*2, DAY_MS=86400000, BEIJING_OFFSET=8*3600000;
  const limits={near:.41,far:2.90};
  const homeView={yaw:.19,pitch:.156,zoom:1};
  const reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let engine=null, models=null, request=0, visible=false, broken=false, staticClock=0, atollOpen=false;
  let sim=0, storm=0, flash=0, stormHold=false, spaceHold=false;
  let {yaw,pitch,zoom}=homeView;
  let lastInteract=performance.now()-3600, lastDraw=0;
  let lastTimestamp=0, stormTick=0, strikeX=-.8, lightStatus="", zoomSpan=0, slow=0, density=1;
  const contact=new Map();
  const rand=M.stable(2371), bubbles=[], spray=[], splashSeeds=[];
  for(let i=0;i<70;i++){
    bubbles.push([(rand()-.5)*9.9,(rand()-.5)*3.4,rand(),.016+rand()*.048,rand()]);
  }
  for(let i=0;i<132;i++) spray.push([rand(),rand(),rand(),rand(),rand()]);
  for(let i=0;i<25;i++) splashSeeds.push([rand(),rand(),rand(),rand()]);
  const storming=()=>stormHold||spaceHold;
  const active=()=>visible&&!document.hidden&&!broken&&!atollOpen;
  const at=(x,z)=>G.tide(x,z,sim,storm);
  const inside=(root,x,y,z,rx=0,ry=0,rz=0,size=1)=>G.mul(root,G.pose(x,y,z,rx,ry,rz,size));
  const tideParticle=(x,z,shift=0)=>G.tide(x,z,sim+shift,storm);

  function daylight() {
    const stamp=Date.now()+BEIJING_OFFSET;
    const millis=((stamp%DAY_MS)+DAY_MS)%DAY_MS;
    const cycle=millis/DAY_MS;
    const minutes=Math.floor(millis/60000);
    const clock=String(Math.floor(minutes/60)).padStart(2,"0")+":"+String(minutes%60).padStart(2,"0");
    const angle=(cycle-.25)*TAU;
    const altitude=Math.sin(angle);
    const day=G.clamp((altitude+.24)/.76,0,1);
    const amber=Math.exp(-((altitude-.05)**2)/.07);
    const color=[.78+.31*day+.25*amber,.91+.13*day,1.22-.26*day-.20*amber];
    const phase=altitude<-.125?"夜晚":altitude<.35?(minutes<720?"黎明":"黄昏"):(minutes>=660&&minutes<840?"正午":"白昼");
    const sun=G.normal([-.40*Math.cos(angle),Math.max(.27,altitude),.52]);
    return {cycle,clock,phase,day,color,sun};
  }
  function updateStatus(light) {
    const status="北京时间 "+light.clock+" · "+light.phase+(storm>.34?" · 风暴":"");
    if(status!==lightStatus){
      lightStatus=status;announce.textContent=status;
      frame.dataset.sky=light.day<.11?"night":light.day<.61?"twilight":"day";
    }
  }
  function framing(dpr) {
    const bounds=canvas.getBoundingClientRect();
    const fit=Math.min(1,930/(bounds.width*dpr||1));
    const w=Math.max(1,Math.round(bounds.width*dpr*fit));
    const h=Math.max(1,Math.round(bounds.height*dpr*fit));
    if(w!==canvas.width||h!==canvas.height){canvas.width=w;canvas.height=h;}
    const aspect=w/h;
    const distance=Math.max(14.1,15.17*1.55/aspect)*zoom;
    const aim=[.52,-.47,0];
    const vertical=G.clamp(pitch,-Math.asin(Math.min(.90,2.64/distance)),.86);
    const eye=[aim[0]+distance*Math.sin(yaw)*Math.cos(vertical),
      aim[1]+distance*Math.sin(vertical),distance*Math.cos(yaw)*Math.cos(vertical)];
    const camera=G.lookAt(eye,aim);
    const view=G.mul(G.perspective(aspect,.63),camera);
    return {w,h,eye,view,skyRight:[camera[0],camera[4],camera[8]],
      skyUp:[camera[1],camera[5],camera[9]],skyForward:[-camera[2],-camera[6],-camera[10]]};
  }
  function shipPose() {
    const a=1.73+sim*.147;
    const x=-.52+3.26*Math.cos(a),z=1.49*Math.sin(a);
    const forward=G.normal([-3.26*Math.sin(a),0,1.49*Math.cos(a)]);
    const right=[-forward[2],0,forward[0]];
    const sample=(long,side)=>at(x+forward[0]*long+right[0]*side,z+forward[2]*long+right[2]*side);
    const fp=sample(.88,.27),fs=sample(.88,-.27),rp=sample(-.88,.27),rs=sample(-.88,-.27);
    const height=(fp+fs+rp+rs)*.25+.025;
    const pitch=Math.atan2((fp+fs-rp-rs)*.5,1.76);
    const roll=Math.atan2((rp+fp-fs-rs)*.5,.54);
    const heading=Math.atan2(-forward[2],forward[0]);
    const rot=G.mul(G.pose(x,height,z,0,heading),G.pose(0,0,0,-roll*.76,0,pitch*.83));
    return {x,z,forward,right,rot};
  }
  function drawLife(s,bottle,ship){
    const draw=(mesh,transform)=>engine.blocksDraw(mesh,transform);
    draw(models.ship,ship.rot);
    draw(models.dinghy,G.pose(2.020,at(2.02,.83)+.058,.82,Math.sin(sim*2)*.11,1.52,Math.sin(sim*2.6)*.09,.94));
    draw(models.buoy,G.pose(-.51,at(-.51,1.75)+.026,1.75,Math.sin(sim*2.3)*.14,.42,Math.cos(sim*2.1)*.11,.95));
    draw(models.buoy,G.pose(-3.78,at(-3.78,-.84)+.030,-.84,-.04,0,-.08,.75));
    draw(models.crab,inside(bottle,.78+Math.sin(sim*.73)*.20,-.045,.36+Math.sin(sim*.89)*.055,0,.62*Math.sin(sim*.55),0,.87));
    const wildlife=new G.Blocks();
    for(let k=0;k<10;k++){
      const a=sim*.59-k*.35, q=Math.sin(k*3.2);
      const x=-1.20+Math.cos(a)*1.90+q*.29,z=.92+Math.sin(a)*.76+(k%3)*.10;
      const y=-1.25+(k%4)*.13+Math.sin(a+k)*.105;
      wildlife.append(models.fish,G.pose(x,y,z,Math.sin(a*2)*.23,Math.atan2(-.76*Math.cos(a),-1.90*Math.sin(a)),Math.sin(a)*.14,.82+(k%3)*.10));
    }
    for(let i=0;i<6;i++){
      const a=sim*(.34+i*.022)+i*TAU/6, x=-.55+2.71*Math.cos(a),z=.04+.75*Math.sin(a);
      const y=1.77+Math.sin(a*2.34+i)*.17;
      const heading=Math.atan2(-.75*Math.cos(a),-2.71*Math.sin(a));
      const bird=G.pose(x,y,z,.11*Math.cos(a),heading,.035,.75+i*.037);
      const flap=.53*Math.sin(sim*7+i*1.87)+.06*Math.sin(a);
      wildlife.append(models.gull.body,bird);
      wildlife.append(models.gull.wing,G.mul(bird,G.pose(0,0,0,flap,0,0)));
      wildlife.append(models.gull.wing,G.mul(bird,G.pose(0,0,0,-flap,Math.PI,0)));
    }
    models.wildlife.update(wildlife.data);draw(models.wildlife);
    const cloudModel=storm>.4?models.stormCloud:models.cloud;
    for(const [x,y,z,sz] of [[-3.48,2.10,-.39,1.13],[-1.63,2.22,-.31,.81],[.44,2.25,-.29,.87],[2.12,2.16,-.23,.83]]){
      draw(cloudModel,G.pose(x+Math.sin(sim*.165+x)*.15,y-storm*.16,z,.04,x*.086,0,sz+.13*storm));
    }
    const age=(sim+5.8)%25;
    if(age>=12&&age<15.4) {
      const u=(age-12)/3.4;
      const x=-3.67+2.9*u,y=-.91+2.25*Math.sin(u*Math.PI),z=-.86+.36*Math.sin(u*Math.PI);
      draw(models.whale,G.pose(x,y,z,.20*Math.sin(u*TAU),-.23,Math.sin((.5-u)*Math.PI)*.82,1.01));
    } else {
      const u=((age<12?age+25:age)-15.4)/21.6;
      const curve=Math.sin(Math.PI*u),x=G.mix(-.77,-3.67,u)+curve*.26,z=-.86-curve*.42;
      const bank=(u*2-1)*Math.pow(Math.abs(u*2-1),9)*.82;
      draw(models.whale,G.pose(x,-.91-.84*Math.pow(curve,.71),z,curve*.17,-.23+Math.PI*Math.pow(curve,.55),bank,1.01));
    }
    if(s.flash>.25) draw(models.lightning,inside(bottle,strikeX,1.92,-.68,.04,-.24,.10,1.19));
  }
  function particleGeometry(ship){
    const b=new G.Blocks();
    const {x,z,forward,right}=ship;
    const foam=[0xa2dfd7,0xf3f5da,0xd1f2e6,0x77c3c4];
    for(const [bx,bz,p,sz,drift] of bubbles){
      const u=(sim*(.21+.13*drift)+p)%1;
      const x=bx+Math.sin(u*5+bx)*.115,z=bz+Math.cos(u*6+bz)*.10;
      const y=G.mix(-2.18,at(x,z)-.08,u);
      b.box(x,y,z,sz*(.6+u*.4),sz,sz,0x9fd6cf,5,u*3);
    }
    for(let i=0;i<spray.length;i++){
      const [u,v,q,seed,phase]=spray[i];
      if(i>74&&storm<.15)continue;
      if(i<42){
        const t=(sim*1.28+phase)%1,ss=(v-.5)*(1.01+2*t);
        const dx=x-forward[0]*(1.31+2.34*t)+right[0]*ss,dz=z-forward[2]*(1.31+2.34*t)+right[2]*ss;
        const width=.022+q*.07*(1-t*.67);
        b.box(dx,tideParticle(dx,dz,.12)+.032,dz,width*(1.25+u),.016,width,foam[i%4],5,phase*9);
      }else if(i<91){
        const t=(sim*(1.42+q*.44)+phase)%1, ss=(u-.5)*t*(.97+storm*.72), length=1.22+t*(.68+q*.49);
        const dx=x+forward[0]*length+right[0]*ss,dz=z+forward[2]*length+right[2]*ss;
        const h=(.24+seed*.23+storm*.59)*Math.sin(t*Math.PI);
        const sz=.027+v*.043*(1-t*.70);
        b.box(dx,at(dx,dz)+h,dz,sz,sz,sz,foam[i%4],5,t*7);
      }else{
        const t=(sim*1.07+phase)%1,dx=(u-.5)*9.4+(v-.5)*t,dz=(q-.5)*4.7;
        const h=Math.sin(t*Math.PI)*(.27+seed*.51)*storm;
        if(h>.06) b.box(dx,at(dx,dz)+h,dz,.052,.038,.051,foam[i%4],5,phase*11);
      }
    }
    const whaleAge=(sim+5.8)%25;
    for(const hit of [12.24,15.05]){
      const t=whaleAge-hit;
      if(t<0||t>1.25)continue;
      const cx=hit<13?-3.52:-.97;
      for(const [u,v,q,phase] of splashSeeds){
        const a=u*TAU,rad=.12+t*(.35+v*.62);
        const x=cx+Math.cos(a)*rad,z=-.71+Math.sin(a)*rad;
        const y=at(x,z)+Math.sin(t/1.25*Math.PI)*(.20+q*.67);
        const size=.036+phase*.052;
        b.box(x,y,z,size,size,size,foam[Math.floor(u*4)],5,a);
      }
    }
    for(const [u,v,q,phase] of splashSeeds.slice(0,13)){
      const p=(sim*.42+phase)%1;
      const x=-2.53+(u-.5)*.52+p*.17,z=1.155+(v-.5)*.3;
      const size=.021+q*.037;
      b.box(x,-1.69+p*.46,z,size,size,size,0xffbf54,5,p*5);
    }
    models.particles.update(b.data);
  }
  function render(timestamp,delta=0){
    const speed=storming()?1:0;
    storm=G.mix(storm,speed,Math.min(1,delta*(speed?2.5:1.5)));
    sim+=delta;
    if(storm>.56&&!reduced){
      stormTick-=delta;
      if(stormTick<=0){flash=.92;stormTick=3+rand()*4;strikeX=-2.9+rand()*4.5;}
    }else stormTick=Math.min(stormTick,.63);
    flash=Math.max(0,flash-delta*3.9);
    if(!contact.size&&!reduced&&timestamp-lastInteract>4150) yaw+=delta*.093;
    const bottle=G.pose(0,0,0,storm*Math.sin(sim*3.0)*.098,0,storm*Math.sin(sim*2.35+.8)*.058);
    const f=framing(Math.min(window.devicePixelRatio||1,1.72)*density);
    const light=daylight();
    const s={...f,bottle,inverse:G.inverseRotation(bottle),time:sim,storm,flash,cycle:light.cycle,
      day:light.day,light:light.color,sun:light.sun};
    const ship=shipPose();
    engine.begin(s,f.w,f.h);
    engine.blocksDraw(models.seaAround,undefined,false);
    engine.blocksDraw(models.coast,undefined,false);
    engine.blocksDraw(models.bench,undefined,false);
    engine.blocksDraw(models.atollStand,undefined,false);
    engine.blocksDraw(models.telescope,G.pose(4.24,-3.220,2.34,0,-.28,-.008,1.02),false);
    engine.blocksDraw(models.seal,bottle,false);
    engine.blocksDraw(models.underwater,bottle);
    engine.blocksDraw(models.island,bottle);
    drawLife(s,bottle,ship);
    engine.transparent();
    engine.shells(true);
    engine.requireBlocks();
    engine.blocksDraw(models.sea);
    particleGeometry(ship);
    engine.blocksDraw(models.particles);
    for(const angle of [sim*.88,sim*.88+Math.PI]) {
      engine.blocksDraw(models.beacon,inside(bottle,1.91,1.389,-.58,0,angle,0,1.23));
    }
    engine.shells(false,false,true);
    engine.shells(false,true,false);
    engine.requireBlocks();
    engine.blocksDraw(models.atollWater,undefined,false);
    engine.end();
    updateStatus(light);
  }

  function fail(error){
    cancelAnimationFrame(request);request=0;broken=true;
    console.warn("瓶中沧海：",error);
    frame.classList.add("is-static");fallback.hidden=false;
    sceneControls.forEach(button=>{button.disabled=true;});
    sync();
  }
  function boot(){
    const gl=canvas.getContext("webgl2",{alpha:false,antialias:true,premultipliedAlpha:false,powerPreference:"low-power"});
    if(!gl) throw Error("需要 WebGL 2");
    engine=new G.Renderer(gl);
    models=M.build(engine);
  }
  function animate(timestamp){
    request=0;
    if(!active())return;
    try {
      if(!engine)boot();
      const elapsed=lastTimestamp?timestamp-lastTimestamp:16;
      const delta=Math.min(.075,Math.max(0,elapsed/1000));
      lastTimestamp=timestamp;
      // Lower pixel density if the renderer repeatedly misses the display refresh.
      slow=.92*slow+.08*elapsed;
      if(lastDraw>=40 && lastDraw%48===0 && slow>26) density=Math.max(.72,density-.10);
      if(lastDraw>=40 && lastDraw%96===0 && slow<18) density=Math.min(1,density+.05);
      lastDraw++;
      render(timestamp,delta);
      if(active())request=requestAnimationFrame(animate);
    } catch(error){fail(error);}
  }
  function sync(){
    const showing=visible&&!document.hidden;
    if(showing) updateStatus(daylight());
    if(showing&&broken&&!staticClock) staticClock=setInterval(()=>updateStatus(daylight()),1000);
    if(staticClock&&(!showing||!broken)){clearInterval(staticClock);staticClock=0;}
    if(active()){
      if(!request){lastTimestamp=0;request=requestAnimationFrame(animate);}
    }else{
      if(request)cancelAnimationFrame(request);
      request=0; lastTimestamp=0;
      if(document.hidden){stormHold=false;spaceHold=false;setStorm();}
    }
  }
  const intersect=new IntersectionObserver(entries=>{
    visible=entries.some(entry=>entry.isIntersecting);
    sync();
  },{threshold:0});
  intersect.observe(frame);
  document.addEventListener("visibilitychange",sync);
  window.addEventListener("atoll-view",event=>{atollOpen=Boolean(event.detail);sync();});
  window.addEventListener("pagehide",()=>{visible=false;sync();});
  window.addEventListener("pageshow",()=>{intersect.unobserve(frame);intersect.observe(frame);});
  canvas.addEventListener("webglcontextlost",event=>{
    event.preventDefault();engine=null;models=null;fail("WebGL 上下文暂不可用");
  });
  canvas.addEventListener("webglcontextrestored",()=>{
    broken=false;frame.classList.remove("is-static");fallback.hidden=true;
    sceneControls.forEach(button=>{button.disabled=false;});
    refreshZoomControls();sync();
  });
  function resized(){
    intersect.unobserve(frame);intersect.observe(frame);
  }
  expand.addEventListener("click",()=>{
    if(dialog.open){dialog.close();return;}
    dialog.append(card);dialog.showModal();
    expand.textContent="收起 ×";
    expand.setAttribute("aria-label","收起瓶中沧海");
    resized();
  });
  dialog.addEventListener("close",()=>{
    dock.append(card);
    expand.textContent="展开 ⤢";
    expand.setAttribute("aria-label","展开瓶中沧海");
    expand.focus({preventScroll:true});
    resized();
  });
  const orbit=(dx,dy)=>{
    yaw-=dx*.008;pitch=G.clamp(pitch+dy*.006,-.25,.86);
    lastInteract=performance.now();
  };
  function refreshZoomControls(){
    zoomOut.disabled=broken||zoom>=limits.far;
    zoomIn.disabled=broken||zoom<=limits.near;
  }
  const scale=(factor)=>{
    zoom=G.clamp(zoom*factor,limits.near,limits.far);
    lastInteract=performance.now();
    refreshZoomControls();
  };
  zoomOut.addEventListener("click",()=>scale(1.28));
  zoomIn.addEventListener("click",()=>scale(1/1.28));
  reset.addEventListener("click",()=>{
    ({yaw,pitch,zoom}=homeView);
    lastInteract=performance.now();
    refreshZoomControls();
  });
  function fingerSpan(){
    if(contact.size!==2)return 0;
    const [a,b]=[...contact.values()];
    return Math.hypot(a.x-b.x,a.y-b.y);
  }
  canvas.addEventListener("pointerdown",e=>{
    if(e.pointerType==="mouse"&&e.button!==0)return;
    if(contact.size>=2)return;
    canvas.setPointerCapture(e.pointerId);
    contact.set(e.pointerId,{x:e.clientX,y:e.clientY});
    zoomSpan=fingerSpan();
    lastInteract=performance.now();
  });
  canvas.addEventListener("pointermove",e=>{
    const prev=contact.get(e.pointerId);
    if(!prev)return;
    contact.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(contact.size===1)orbit(e.clientX-prev.x,e.clientY-prev.y);
    else if(contact.size===2){
      const distance=fingerSpan();
      if(zoomSpan>10&&distance>10)scale(zoomSpan/distance);
      zoomSpan=distance;
    }
  });
  for(const event of ["pointerup","pointercancel","lostpointercapture"]){
    canvas.addEventListener(event,e=>{contact.delete(e.pointerId);zoomSpan=0;lastInteract=performance.now();});
  }
  canvas.addEventListener("wheel",e=>{e.preventDefault();scale(Math.exp(G.clamp(e.deltaY,-300,300)*.0016));},{passive:false});
  canvas.addEventListener("keydown",e=>{
    if(e.key==="ArrowLeft")orbit(-11,0);
    else if(e.key==="ArrowRight")orbit(11,0);
    else if(e.key==="ArrowUp")orbit(0,-11);
    else if(e.key==="ArrowDown")orbit(0,11);
    else if(e.key==="+"||e.key==="=")scale(.92);
    else if(e.key==="-")scale(1.08);
    else return;
    e.preventDefault();
  });
  function setStorm(){stormButton.setAttribute("aria-pressed",String(storming()));}
  stormButton.addEventListener("pointerdown",e=>{
    if(e.button!==0)return;
    e.preventDefault();
    stormButton.setPointerCapture(e.pointerId);stormHold=true;setStorm();
  });
  for(const event of ["pointerup","pointercancel","lostpointercapture"]){
    stormButton.addEventListener(event,()=>{stormHold=false;setStorm();});
  }
  window.addEventListener("keydown",e=>{
    if(e.code!=="Space"||!active())return;
    const field=e.target.closest?.("input,textarea,select,button,a,[contenteditable]");
    if(field&&field!==stormButton)return;
    e.preventDefault();
    spaceHold=true;setStorm();
  });
  window.addEventListener("keyup",e=>{if(e.code==="Space"){spaceHold=false;setStorm();}});
  window.addEventListener("blur",()=>{spaceHold=false;stormHold=false;contact.clear();setStorm();});
})();
