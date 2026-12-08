(() => {
  "use strict";
  const canvas = document.getElementById("shell-water");
  const wakeLayer = document.getElementById("shell-wakes");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const pending = new Map();
  const surfaceWakes = [];
  const waterUniforms = new Float32Array(24);
  const wakeTime = 1100;
  const turn = Math.PI*2;
  let gl = null, uniforms = null;
  let request = 0, lastTap = null, covered = false, resizing = true, surfaceSleep = false;
  let viewWidth = 1, viewHeight = 1;

  const vertex = `
    attribute vec2 aPosition;
    void main() { gl_Position=vec4(aPosition,0.0,1.0); }
  `;
  const fragment = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform vec2 uResolution;
    uniform vec4 uFlow;
    uniform vec4 uWakes[6];

    void main() {
      vec2 uv=gl_FragCoord.xy/uResolution;
      vec2 q=vec2((uv.x-.5)*uResolution.x/uResolution.y,uv.y);
      float kick=0.0;
      float rim=0.0;
      for(int i=0;i<6;i++){
        vec4 tap=uWakes[i];
        if(tap.z>0.0){
          float edge=length(q-tap.xy)-tap.z*.47;
          float envelope=1.0-smoothstep(.017,.076,abs(edge));
          kick+=envelope*cos(edge*73.0)*tap.w;
          rim+=max(0.0,1.0-abs(edge-.006)*78.0)*tap.w;
        }
      }
      vec2 p=q*8.0;
      float swell=sin(p.y*1.9+p.x*.72+uFlow.y+.68*sin(p.x*1.57-uFlow.x));
      p+=vec2(.49*sin(p.y*1.17+uFlow.x),.39*sin(p.x*1.8-uFlow.z));
      p+=kick*vec2(.71,-.53);
      // Intersect two refracted wave families to form soft ribbons of light.
      float a=sin(p.x*1.83+p.y*.78+uFlow.x+.71*sin(p.y*1.49-uFlow.z));
      float b=sin(p.y*2.35-p.x*.56-uFlow.z+.57*sin(p.x*1.94+uFlow.x));
      float focus=abs(a*.50+b*.50+.13*swell);
      float ribbons=1.0-smoothstep(.025,.17,focus);
      float bloom=1.0-smoothstep(.035,.38,focus);
      float shallows=clamp(.29+.47*uv.y+.16*swell+.11*a,0.0,1.0);
      vec3 ocean=mix(vec3(.20,.55,.59),vec3(.66,.85,.78),shallows);
      ocean+=vec3(.10,.10,.068)*bloom+vec3(.119,.107,.074)*ribbons;
      ocean+=vec3(.17,.215,.20)*min(rim,.66);
      gl_FragColor=vec4(ocean,1.0);
    }
  `;

  function compile(kind, source) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      throw new Error("Water shader unavailable");
    }
    return shader;
  }
  function startGpu() {
    if (!canvas || reduce.matches) return;
    try {
      const context = canvas.getContext("webgl",{
        alpha:false,antialias:false,depth:false,stencil:false,powerPreference:"low-power"
      });
      if (!context) return;
      gl=context;
      const v=compile(gl.VERTEX_SHADER,vertex), f=compile(gl.FRAGMENT_SHADER,fragment);
      const program=gl.createProgram();
      gl.attachShader(program,v);gl.attachShader(program,f);gl.linkProgram(program);
      gl.deleteShader(v);gl.deleteShader(f);
      if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error("Water rendering unavailable");
      gl.useProgram(program);
      const positionBuffer=gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,positionBuffer);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
      const position=gl.getAttribLocation(program,"aPosition");
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
      uniforms={
        size:gl.getUniformLocation(program,"uResolution"),
        flow:gl.getUniformLocation(program,"uFlow"),
        wakes:gl.getUniformLocation(program,"uWakes[0]")
      };
      resizing=true;
      canvas.classList.add("shell-water-live");
    } catch (failure) {
      gl=null;
    }
  }
  function stop() {
    if (request) cancelAnimationFrame(request);
    request=0;
  }
  function active() {
    return gl&&!document.hidden&&!covered&&!reduce.matches&&!surfaceSleep;
  }
  function schedule() {
    if(active()) {
      if(!request)request=requestAnimationFrame(draw);
    } else stop();
  }
  function fit() {
    const w=viewWidth=Math.max(1,canvas.clientWidth),h=viewHeight=Math.max(1,canvas.clientHeight);
    const pitch=Math.max(1.6,Math.sqrt(w*h/43000));
    const width=Math.max(1,Math.round(w/pitch)),height=Math.max(1,Math.round(h/pitch));
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    gl.viewport(0,0,width,height);
    gl.uniform2f(uniforms.size,width,height);
    resizing=false;
  }
  function draw(stamp) {
    request=0;
    if(!active())return;
    if(resizing)fit();
    const w=viewWidth,h=viewHeight;
    waterUniforms.fill(0);
    for(let i=surfaceWakes.length-1;i>=0;i--){
      const hit=surfaceWakes[i];
      const age=stamp-hit.time;
      if(age>=wakeTime){
        surfaceWakes.splice(i,1);
        continue;
      }
      const phase=Math.max(.001,age*.001);
      const k=i*4;
      waterUniforms[k]=(hit.x-w*.5)/h;
      waterUniforms[k+1]=1-hit.y/h;
      waterUniforms[k+2]=phase;
      waterUniforms[k+3]=(1-age/wakeTime)**1.7*.95;
    }
    const t=stamp*.001;
    gl.uniform4f(uniforms.flow,t*.36%turn,t*1.04%turn,t*.41%turn,0);
    gl.uniform4fv(uniforms.wakes,waterUniforms);
    gl.drawArrays(gl.TRIANGLES,0,3);
    schedule();
  }

  function topDialog() {
    const atoll=document.querySelector("#atoll-dialog[open]");
    if(atoll)return atoll;
    const dialogs=document.querySelectorAll("dialog[open]");
    return dialogs[dialogs.length-1]||document.body;
  }
  function placeLayer() {
    const target=topDialog();
    if(wakeLayer.parentElement!==target)target.appendChild(wakeLayer);
  }
  function showWake(x,y) {
    if(!Number.isFinite(x)||!Number.isFinite(y)||document.hidden)return;
    const now=performance.now();
    lastTap={x,y,now};
    if(surfaceWakes.length===6)surfaceWakes.shift();
    surfaceWakes.push({x,y,time:now});
    if(!wakeLayer)return;
    placeLayer();
    while(wakeLayer.childElementCount>=10)wakeLayer.firstElementChild.remove();
    const wake=document.createElement("span");
    wake.className="shell-wake";
    wake.style.left=x.toFixed(1)+"px";
    wake.style.top=y.toFixed(1)+"px";
    wake.addEventListener("animationend",()=>wake.remove(),{once:true});
    wakeLayer.appendChild(wake);
    // A tap can synchronously open or close a modal in its button handler.
    requestAnimationFrame(placeLayer);
    schedule();
  }

  const passiveCapture={passive:true,capture:true};
  document.addEventListener("pointerdown",event=>{
    if(event.isPrimary===false||event.button!==0)return;
    pending.set(event.pointerId,{x:event.clientX,y:event.clientY});
  },passiveCapture);
  document.addEventListener("pointermove",event=>{
    const tap=pending.get(event.pointerId);
    if(tap&&Math.hypot(event.clientX-tap.x,event.clientY-tap.y)>13)pending.delete(event.pointerId);
  },passiveCapture);
  document.addEventListener("pointercancel",event=>pending.delete(event.pointerId),passiveCapture);
  document.addEventListener("pointerup",event=>{
    const tap=pending.get(event.pointerId);
    pending.delete(event.pointerId);
    if(tap&&Math.hypot(event.clientX-tap.x,event.clientY-tap.y)<=13)showWake(event.clientX,event.clientY);
  },passiveCapture);
  document.addEventListener("click",event=>{
    if(event.detail!==0)return;
    const control=event.target.closest?.("button,a[href],input,select,summary,[role='button']");
    if(!control||control.disabled)return;
    const rect=control.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    if(lastTap&&performance.now()-lastTap.now<120&&lastTap.x>=rect.left&&lastTap.x<=rect.right&&lastTap.y>=rect.top&&lastTap.y<=rect.bottom)return;
    showWake(rect.left+rect.width*.5,rect.top+rect.height*.5);
  },passiveCapture);
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden){pending.clear();surfaceWakes.length=0;}
    schedule();
  });
  window.addEventListener("resize",()=>{resizing=true;schedule();},{passive:true});
  window.addEventListener("atoll-view",event=>{covered=Boolean(event.detail);schedule();});
  window.addEventListener("pagehide",()=>{surfaceSleep=true;stop();});
  window.addEventListener("pageshow",()=>{surfaceSleep=false;resizing=true;schedule();});
  reduce.addEventListener?.("change",()=>{
    if(reduce.matches){
      canvas.classList.remove("shell-water-live");
      stop();
    }else{
      if(!gl)startGpu();
      if(gl)canvas.classList.add("shell-water-live");
      schedule();
    }
  });
  canvas.addEventListener("webglcontextlost",event=>{
    event.preventDefault();stop();gl=null;uniforms=null;
    canvas.classList.remove("shell-water-live");
  });
  canvas.addEventListener("webglcontextrestored",()=>{startGpu();schedule();});
  startGpu();
  schedule();
})();
