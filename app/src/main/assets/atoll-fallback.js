(() => {
  "use strict";

  const HALF = 2.6;
  const SPAN = 2 * HALF;
  const BASE_WATER = 1.3;
  const TARGET = [0, .68, 0];
  const FOV = .76;
  const COLORS = [[.052,.72,.68], [.11,.47,.89], [.48,.73,.18]];

  const chamber = `
    uniform highp sampler2D uFields;
    uniform float uWater;
    const float HALF = 2.6;
    const float SPAN = 5.2;
    vec4 fields(vec2 p){
      vec2 s = vec2(textureSize(uFields,0));
      vec2 q = clamp((p + HALF)/SPAN * s - .5, vec2(0.),s-1.);
      ivec2 i = ivec2(q), j = min(i+1,ivec2(s)-1);
      vec2 w = fract(q);
      return mix(mix(texelFetch(uFields,i,0),texelFetch(uFields,ivec2(j.x,i.y),0),w.x),
                 mix(texelFetch(uFields,ivec2(i.x,j.y),0),texelFetch(uFields,j,0),w.x),w.y);
    }
    float hash(vec2 p){return fract(sin(dot(p,vec2(153.17,293.17)))*43758.54);}
    float lace(vec2 p,float t){
      vec2 q = p*16. + vec2(sin(p.y*8.+t*.35),cos(p.x*10.-t*.29))*.8;
      float a = abs(sin(q.x + q.y*.67) * sin(q.y - q.x*.3));
      float b = abs(sin(q.x*.77 - q.y*.49 + t*.25));
      return 1.-smoothstep(.06,.23,a) + .32*(1.-smoothstep(.04,.14,b));
    }`;
  const objectV = `#version 300 es
    precision highp float;
    layout(location=0) in vec3 aPos;
    layout(location=1) in vec3 aNormal;
    layout(location=2) in vec4 aColor;
    layout(location=3) in vec2 aMat;
    layout(location=4) in vec4 aM0;
    layout(location=5) in vec4 aM1;
    layout(location=6) in vec4 aM2;
    layout(location=7) in vec4 aM3;
    layout(location=8) in vec2 aInstance;
    uniform mat4 uView, uRoot;
    uniform float uTime;
    out vec3 vLocal,vPos,vNorm,vNormalBase;
    out vec4 vColor;
    flat out float vMat;
    void main(){
      mat4 model = mat4(aM0,aM1,aM2,aM3);
      vec3 p=aPos, n=aNormal;
      float weight=aMat.y, phase=aInstance.x;
      int mat=int(round(aMat.x));
      if(mat==7){
        p.z += .042*weight*sin(uTime*12. + phase - aPos.x*9.);
      } else if(mat==8){
        p.y += .14*weight*sin(uTime*3.9 + phase - abs(aPos.z)*4.8);
      } else if(mat==9){
        float c=cos(phase), s=sin(phase);
        mat2 turn=mat2(c,s,-s,c);
        p.yz=turn*p.yz;
        n.yz=turn*n.yz;
      } else if(mat==10){
        p.x += .029*weight*sin(aPos.z*2.4+uTime*1.30);
        p.z += .023*weight*cos(aPos.x*2.6+uTime*.91);
      }
      vLocal=(model*vec4(p,1.)).xyz;
      vec4 world=uRoot*vec4(vLocal,1.);
      vPos=world.xyz;
      vNorm=normalize(mat3(uRoot*model)*n);
      vNormalBase=aNormal;
      vMat=aMat.x;
      vColor=vec4(aColor.rgb,aColor.a*aInstance.y);
      gl_Position=uView*world;
    }`;
  const objectF = `#version 300 es
    precision highp float;
    ${chamber}
    uniform vec3 uEye,uFlavor;
    uniform float uTime;
    in vec3 vLocal,vPos,vNorm,vNormalBase;
    in vec4 vColor;
    flat in float vMat;
    out vec4 outColor;
    void main(){
      if(vColor.a < .08)discard;
      vec3 n=normalize(vNorm), v=normalize(uEye-vPos);
      vec3 sun=normalize(vec3(-.50,.83,-.31));
      float hemi=.64+.11*n.y+.19*max(0.,dot(n,sun));
      float h=max(0.,dot(n,normalize(sun+v)));
      vec3 c=vColor.rgb;
      vec3 q=vLocal;
      int m=int(round(vMat));
      if(m==1){
        float streak=sin(470.*q.y+4.*sin(q.x*10.+q.z*9.));
        streak*=sin((q.x+q.z)*156.);
        c *= .97+.12*streak;
      } else if(m==2){
        float straws=abs(sin(q.x*186.+q.z*122.+3.*sin(q.y*41.)));
        c*=.79+.27*sqrt(straws);
      } else if(m==4){
        float speck=hash(floor(q.xz*210.));
        c*=.95+.09*speck;
      }
      if(m==3){
        float sheen=pow(1.-abs(dot(n,v)),2.4);
        c=mix(c,vec3(.76,.91,.87),.29+sheen*.38);
        c+=.26*pow(h,19.);
      } else if(m==5){
        c=mix(c,vec3(1.,.91,.73),.32);
        hemi=1.;
      } else if(m==6){
        c=mix(c,vec3(.85,.89,.87),.24);
        c+=.55*pow(h,21.);
      }
      vec3 lit=c*hemi + vec3(.09,.085,.072)*pow(h,14.);
      float depth=uWater+fields(vLocal.xz).r-vLocal.y;
      if(depth>.01 && vLocal.y>.15 && max(abs(vLocal.x),abs(vLocal.z))<2.595){
        float caustic=lace(vLocal.xz,uTime)*exp(-depth*2.2)*max(0.,vNormalBase.y);
        vec3 litWater=mix(vec3(.76,.94,.96),uFlavor,.26);
        lit=lit*(.87+.13*exp(-depth))*litWater + vec3(.66,.92,.86)*caustic*.23;
        lit+=vec3(.01,.032,.03);
      }
      outColor=vec4(clamp(lit,0.,1.),vColor.a);
    }`;
  const sheetV = `#version 300 es
    precision highp float;
    ${chamber}
    layout(location=0) in vec3 aPos;
    layout(location=1) in vec3 aNormal;
    uniform mat4 uView,uRoot;
    uniform float uBottom;
    out vec3 vPos,vN,vLocal;
    flat out vec3 vWall;
    void main(){
      vec3 p = aPos;
      p.y=mix(uBottom,uWater+fields(aPos.xz).r,aPos.y);
      vLocal=p;
      vec3 n=aNormal;
      if(n.y>.5){
        float d=SPAN/float(textureSize(uFields,0).x);
        float x=fields(p.xz+vec2(d,0.)).r-fields(p.xz-vec2(d,0.)).r;
        float z=fields(p.xz+vec2(0.,d)).r-fields(p.xz-vec2(0.,d)).r;
        n=normalize(vec3(-x/(2.*d),1.,-z/(2.*d)));
      }
      vWall=aNormal;
      vN=normalize(mat3(uRoot)*n);
      vec4 world=uRoot*vec4(p,1.);
      vPos=world.xyz;
      gl_Position=uView*world;
    }`;
  const sheetF = `#version 300 es
    precision highp float;
    ${chamber}
    uniform sampler2D uColor;
    uniform vec2 uFrame;
    uniform vec3 uEye,uFlavor;
    uniform float uTime,uBottom;
    in vec3 vPos,vN,vLocal;
    flat in vec3 vWall;
    out vec4 outColor;
    void main(){
      vec4 data=fields(vLocal.xz);
      bool top=vWall.y>.5;
      float bed=data.b;
      if(top && bed>vLocal.y+.006)discard;
      if(!top && (vLocal.y<bed-.018 || vLocal.y<uBottom-.005))discard;

      vec3 v=normalize(uEye-vPos), normal=normalize(vN);
      if(top) {
        vec2 fine=vec2(cos(vLocal.x*80.+sin(vLocal.z*38.) + uTime*.63),
                        sin(vLocal.z*67.-sin(vLocal.x*28.) - uTime*.54));
        normal=normalize(normal + vec3(fine.x,0.,fine.y)*.024);
      }
      float facing=clamp(dot(v,normal),0.,1.);
      float grazing=pow(1.-facing,3.3);
      float depth = max(0.,vLocal.y-bed);
      float dist = top ? depth/(.59+.41*facing) : max(0.,uWater-vLocal.y)*.95+.24;
      vec2 pos=gl_FragCoord.xy/uFrame;
      float inset=2.6-max(abs(vLocal.x),abs(vLocal.z));
      vec2 ref = (normal.xz + vec2(sin(vLocal.x*9.+uTime),cos(vLocal.z*11.-uTime))*.18)
                 * (.004+.009*depth) * smoothstep(.003,.15,inset);
      vec3 background=texture(uColor,clamp(pos+ref,vec2(.001),vec2(.999))).rgb;
      vec3 absorption=.13+(1.-uFlavor)*1.84;
      vec3 trans=exp(-absorption*min(2.1,dist));
      vec3 tint=.19+uFlavor*.59;
      vec3 c=background*trans + tint*(1.-trans);
      vec3 blue=vec3(.043,.24,.33)+uFlavor*vec3(.13,.28,.34);
      c=mix(c,blue,smoothstep(.16,.91,dist)*(top?.40:.48));
      float caustic = lace(vLocal.xz,uTime)*exp(-depth*2.3);
      c += caustic * vec3(.20,.38,.33) * (top?.17:.26);
      float sun = pow(max(0.,dot(normal,normalize(normalize(vec3(-.5,.83,-.31))+v))),65.);
      float rim = (1.-smoothstep(.008,.063,inset)) * (top?.45:.3);
      float corner=1.-smoothstep(.016,.06,(2.60-min(abs(vLocal.x),abs(vLocal.z))));
      float lip=1.-smoothstep(.005,.046,uWater+data.r-vLocal.y);
      float foam = smoothstep(.10,.70,data.g)*(.55+.45*caustic);
      if(top) {
        float shore=1.-smoothstep(.017,.108,max(0.,vLocal.y-bed));
        float frill=sin(vLocal.x*47.+vLocal.z*31.+cos(vLocal.z*13.))*sin(vLocal.z*45.-vLocal.x*27.);
        foam=max(foam,shore*smoothstep(-.14,.72,frill)*.71);
      }
      vec3 pale=vec3(.88,1.,.98);
      c=mix(c,pale,grazing*.22+rim*.29 + (top?0.:lip*.31+corner*.30));
      c=mix(c,pale,min(.79,foam*(top?.71:.43)+sun*.35));
      outColor=vec4(clamp(c,0.,1.),1.);
    }`;
  const screenV = `#version 300 es
    out vec2 vUv;
    void main(){
      vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
      vUv=p; gl_Position=vec4(p*2.-1.,0.,1.);
    }`;
  const backdropF = `#version 300 es
    precision highp float;
    uniform vec3 uEye,uRight,uUp,uForward;
    uniform vec2 uFrame;
    uniform float uLens;
    in vec2 vUv;
    out vec4 outColor;
    float hash(vec2 p){return fract(sin(dot(p,vec2(43.89,187.223)))*43758.5453);}
    float square(vec2 p,vec2 w){vec2 q=abs(p)-w;return length(max(q,0.))+min(max(q.x,q.y),0.);}
    void main(){
      vec2 s=vUv*2.-1.;
      vec3 ray=uForward + uRight*s.x*uLens*uFrame.x/uFrame.y + uUp*s.y*uLens;
      vec2 floorPos=uEye.xz + ray.xz * max(0.,(-.25-uEye.y)/min(-.01,ray.y));
      float contact=(1.-smoothstep(-.23,1.10,square(floorPos-vec2(.30,.24),vec2(2.65))));
      contact*=.12+(1.-smoothstep(-.43,.20,square(floorPos,vec2(2.59))))*.17;
      float halo=exp(-dot(s-vec2(-.34,.29),s-vec2(-.34,.29))*.70);
      vec3 c=vec3(.925,.912,.889)+vec3(.04,.037,.03)*halo-contact*vec3(.37,.34,.31);
      c+=vec3(.027,.044,.032)*exp(-dot(floorPos,floorPos)*.08)*contact;
      c+=(hash(gl_FragCoord.xy)-.5)*.013;
      outColor=vec4(c,1.);
    }`;
  const finishF = `#version 300 es
    precision highp float;
    uniform sampler2D uColor;
    uniform vec2 uFrame;
    in vec2 vUv;
    out vec4 outColor;
    void main(){
      vec2 pixel=1./uFrame;
      vec3 c=texture(uColor,vUv).rgb;
      vec3 a=texture(uColor,vUv+vec2(pixel.x,0.)).rgb, b=texture(uColor,vUv-vec2(pixel.x,0.)).rgb;
      vec3 d=texture(uColor,vUv+vec2(0.,pixel.y)).rgb, e=texture(uColor,vUv-vec2(0.,pixel.y)).rgb;
      vec3 axisX=(a+b)*.5, axisY=(d+e)*.5;
      float gx=distance(a,b), gy=distance(d,e);
      vec3 blend = gx>gy ? axisX : axisY;
      outColor=vec4(mix(c,blend,smoothstep(.18,.51,max(gx,gy))*.28),1.);
    }`;

  const vector = (a,b) => a.map((n,i) => n-b[i]);
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit = a => {const d=Math.hypot(...a)||1;return a.map(x=>x/d);};
  function multiply(a,b) {
    const m=new Float32Array(16);
    for(let c=0;c<4;c++) for(let r=0;r<4;r++) {
      m[c*4+r] = a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];
    }
    return m;
  }

  function pose(x=0,y=0,z=0, rx=0,ry=0,rz=0, scale=1) {
    const cx=Math.cos(rx), sx=Math.sin(rx),cy=Math.cos(ry),sy=Math.sin(ry),cz=Math.cos(rz),sz=Math.sin(rz);
    return new Float32Array([
      cy*cz*scale,cy*sz*scale,-sy*scale,0,
      (cz*sy*sx-sz*cx)*scale,(sz*sy*sx+cz*cx)*scale,cy*sx*scale,0,
      (cz*sy*cx+sz*sx)*scale,(sz*sy*cx-cz*sx)*scale,cy*cx*scale,0,x,y,z,1
    ]);
  }

  function transformTranspose(rotation, direction) {
    return [dot(rotation.subarray(0,3),direction),dot(rotation.subarray(4,7),direction),dot(rotation.subarray(8,11),direction)];
  }

  function scenePose(eye, aspect, tiltX, tiltZ) {
    const forward=unit(vector(TARGET,eye)), right=unit(cross(forward,[0,1,0])), up=cross(right,forward);
    const view=new Float32Array([
      right[0],up[0],-forward[0],0,right[1],up[1],-forward[1],0,right[2],up[2],-forward[2],0,
      -dot(right,eye),-dot(up,eye),dot(forward,eye),1
    ]);
    const f=1/Math.tan(FOV*.5), near=.15, far=100;
    const projection=new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)/(near-far),-1,0,0,2*far*near/(near-far),0]);
    const root=pose(0,0,0,tiltX,0,tiltZ);
    root[12]=-.70*root[4]; root[13]=.70-.70*root[5]; root[14]=-.70*root[6];
    return { eye,forward,right,up,view:multiply(projection,view),aspect,root };
  }

  const controls = ["uWater","uFields","uColor","uFrame","uEye","uFlavor","uView","uRoot","uTime","uBottom",
    "uLens","uRight","uUp","uForward"];

  function link(gl, vertex, fragment) {
    const program=gl.createProgram();
    for(const [target,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader=gl.createShader(target);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) {
        const error=gl.getShaderInfoLog(shader);
        gl.deleteShader(shader);
        gl.deleteProgram(program);
        throw new Error(error);
      }
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) {
      const error=gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(error);
    }
    return { program, locations:Object.fromEntries(controls.map(name=>[name,gl.getUniformLocation(program,name)])) };
  }

  function texture(gl, filter) {
    const handle=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,handle);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    return handle;
  }

  function staticBuffer(gl,target,data) {
    const buffer=gl.createBuffer();
    gl.bindBuffer(target,buffer);
    gl.bufferData(target,data,gl.STATIC_DRAW);
    return buffer;
  }

  function objectMesh(gl, vertices) {
    if(!vertices?.length)return null;
    const vao=gl.createVertexArray();
    gl.bindVertexArray(vao);
    const geometry=staticBuffer(gl,gl.ARRAY_BUFFER,vertices);
    for(const [i,count,offset] of [[0,3,0],[1,3,12],[2,4,24],[3,2,40]]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,count,gl.FLOAT,false,48,offset);
    }
    const instances=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,instances);
    for(let i=4;i<9;i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,i===8?2:4,gl.FLOAT,false,72,(i-4)*16);
      gl.vertexAttribDivisor(i,1);
    }
    gl.bindVertexArray(null);
    return {vao,geometry,instances,vertices:vertices.length/12,data:new Float32Array(18*128)};
  }

  function surfaceGeometry(squares=100) {
    const verts=[], indices=[], stride=squares+1;
    for(let z=0;z<=squares;z++)for(let x=0;x<=squares;x++) {
      verts.push(x/squares*SPAN-HALF,1,z/squares*SPAN-HALF,0,1,0);
    }
    for(let z=0;z<squares;z++)for(let x=0;x<squares;x++) {
      const i=z*stride+x;
      indices.push(i,i+stride,i+1,i+1,i+stride,i+stride+1);
    }
        function wall(dx,dz) {
      const start=verts.length/6;
      for(let j=0;j<=squares;j++) {
        const s=j/squares*SPAN-HALF;
        const x=dx ? dx*HALF : s*dz, z=dz ? dz*HALF : -s*dx;
        verts.push(x,0,z,dx,0,dz,x,1,z,dx,0,dz);
      }
      for(let j=0;j<squares;j++){
        const i=start+j*2;
        indices.push(i,i+2,i+1,i+1,i+2,i+3);
      }
    }
    wall(0,1);wall(1,0);wall(0,-1);wall(-1,0);
    return {verts:new Float32Array(verts),indices:new Uint16Array(indices)};
  }

  function surfaceMesh(gl) {
    const {verts,indices}=surfaceGeometry();
    const vao=gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo=staticBuffer(gl,gl.ARRAY_BUFFER,verts);
    const ebo=staticBuffer(gl,gl.ELEMENT_ARRAY_BUFFER,indices);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0);
    gl.vertexAttribPointer(1,3,gl.FLOAT,false,24,12);
    gl.bindVertexArray(null);
    return {vao,vbo,ebo,count:indices.length};
  }

  function transform(o) {
    return pose(o.x,o.y,o.z,o.roll||0,o.yaw||0,o.pitch||0,o.scale||1);
  }

  class AtollFallback {
    static create(canvas) {
      const gl=canvas.getContext("webgl2",{alpha:false,antialias:false,powerPreference:"low-power",desynchronized:true});
      if(!gl)throw new Error("WebGL 2 is unavailable");
      return new AtollFallback(canvas,gl);
    }

    constructor(canvas, gl) {
      this.canvas=canvas;
      this.gl=gl;
      this.object=link(gl,objectV,objectF);
      this.sheet=link(gl,sheetV,sheetF);
      this.backdrop=link(gl,screenV,backdropF);
      this.finish=link(gl,screenV,finishF);
      this.fullscreen=gl.createVertexArray();
      this.surface=surfaceMesh(gl);
      this.fb=gl.createFramebuffer();
      this.depth=gl.createRenderbuffer();
      this.main=texture(gl,gl.LINEAR);
      this.snapshot=texture(gl,gl.LINEAR);
      this.fields=texture(gl,gl.NEAREST);
      this.models=window.AtollModels.build(window.AtollSim.terrain);
      this.buffers=[];
      const mesh=data=>{
        const b=objectMesh(gl,data);
        if(b)this.buffers.push(b);
        return b;
      };
      const m=this.models;
      this.objects={
        terrain:mesh(m.terrain),static:mesh(m.static ?? m.scene),plane:mesh(m.plane),
        propeller:mesh(m.propeller),fish:m.fish.map(mesh),ray:mesh(m.ray),rings:m.rings.map(mesh),
        food:mesh(m.food ?? m.pellets),bubble:mesh(m.bubble ?? m.food)
      };
      this.minY=0.15;
      this.identity=[{matrix:pose(),phase:0,alpha:1}];
      for(const o of [this.objects.terrain,this.objects.static]) {
        this.uploadObjects(o,this.identity,gl.STATIC_DRAW);
        if(o)o.static=true;
      }
      this.size=[0,0];
      this.n=0;
      this.fieldData=null;
    }

    resize() {
      const {canvas,gl}=this;
      const cssWidth=canvas.clientWidth||canvas.width||1, cssHeight=canvas.clientHeight||canvas.height||1;
      const amount=Math.min(devicePixelRatio||1,1.8,1024/Math.max(cssWidth,cssHeight));
      const w=Math.max(1,Math.round(cssWidth*amount)), h=Math.max(1,Math.round(cssHeight*amount));
      if(this.size[0]===w && this.size[1]===h)return;
      this.size=[w,h];
      canvas.width=w; canvas.height=h;
      gl.activeTexture(gl.TEXTURE0);
      for(const target of [this.main,this.snapshot]){
        gl.bindTexture(gl.TEXTURE_2D,target);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER,this.fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.main,0);
      gl.bindRenderbuffer(gl.RENDERBUFFER,this.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,w,h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,this.depth);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw new Error("WebGL framebuffer is unavailable");
    }

    updateFields(sim) {
      const gl=this.gl, n=Math.round(Math.sqrt(sim.height.length));
      const reallocate=this.n!==n;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D,this.fields);
      if(reallocate) {
        this.n=n;
        this.fieldData=new Float32Array(n*n*4);
        for(let i=0;i<n*n;i++){
          const x=(i%n+.5)*SPAN/n-HALF, z=(Math.floor(i/n)+.5)*SPAN/n-HALF;
          this.fieldData[i*4+2]=sim.ground(x,z);
        }
      }
      for(let i=0;i<n*n;i++){
        this.fieldData[i*4]=sim.height[i];
        this.fieldData[i*4+1]=sim.foam[i];
      }
      if(reallocate)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,n,n,0,gl.RGBA,gl.FLOAT,this.fieldData);
      else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,n,n,gl.RGBA,gl.FLOAT,this.fieldData);
    }

    use(shader, time, water, flavor) {
      const gl=this.gl,u=shader.locations,c=this.camera;
      gl.useProgram(shader.program);
      gl.uniform1i(u.uFields,0); gl.uniform1i(u.uColor,1);
      gl.uniform2f(u.uFrame,...this.size);
      gl.uniform1f(u.uTime,time);
      gl.uniform1f(u.uWater,water);
      gl.uniform1f(u.uBottom,this.minY);
      gl.uniform3fv(u.uEye,c.eye); gl.uniform3fv(u.uFlavor,flavor);
      gl.uniformMatrix4fv(u.uView,false,c.view); gl.uniformMatrix4fv(u.uRoot,false,c.root);
      return u;
    }

    uploadObjects(mesh,items,usage) {
      if(!mesh||!items.length)return;
      const gl=this.gl;
      const required=items.length*18;
      if(mesh.data.length<required)mesh.data=new Float32Array(required*2);
      let offset=0;
      for(const item of items){
        mesh.data.set(item.matrix,offset);
        mesh.data[offset+16]=item.phase||0;mesh.data[offset+17]=item.alpha??1;
        offset+=18;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER,mesh.instances);
      gl.bufferData(gl.ARRAY_BUFFER,mesh.data.subarray(0,required),usage);
    }

    drawObjects(mesh,items) {
      if(!mesh||!items.length)return;
      const gl=this.gl;
      if(!mesh.static)this.uploadObjects(mesh,items,gl.DYNAMIC_DRAW);
      gl.bindVertexArray(mesh.vao);
      gl.drawArraysInstanced(gl.TRIANGLES,0,mesh.vertices,items.length);
    }

    draw(sim, {yaw=.62,pitch=.55,zoom=1,flavor=0,tiltX=0,tiltZ=0}={}) {
      const gl=this.gl;
      this.resize();
      const [w,h]=this.size, aspect=w/h, d=Math.max(9.25,10.2/aspect)/zoom;
      const eye=[Math.sin(yaw)*Math.cos(pitch)*d,TARGET[1]+Math.sin(pitch)*d,Math.cos(yaw)*Math.cos(pitch)*d];
      this.camera=scenePose(eye,aspect,tiltX,tiltZ);
      const time=sim.time??0,water=sim.waterY??BASE_WATER, palette=COLORS[flavor]||COLORS[0];
      this.updateFields(sim);
      gl.bindFramebuffer(gl.FRAMEBUFFER,this.fb);
      gl.viewport(0,0,w,h);
      gl.depthMask(true);
      gl.clearDepth(1);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.DEPTH_TEST);
      const uniforms=this.use(this.backdrop,time,water,palette);
      gl.uniform3fv(uniforms.uRight,this.camera.right);
      gl.uniform3fv(uniforms.uUp,this.camera.up);
      gl.uniform3fv(uniforms.uForward,this.camera.forward);
      gl.uniform1f(uniforms.uLens,Math.tan(FOV*.5));
      gl.bindVertexArray(this.fullscreen);
      gl.drawArrays(gl.TRIANGLES,0,3);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      this.use(this.object,time,water,palette);
      const o=this.objects;
      this.drawObjects(o.terrain,this.identity);
      this.drawObjects(o.static,this.identity);
      const p=sim.plane;
      if(p){
        const plane=transform(p);
        this.drawObjects(o.plane,[{matrix:plane}]);
        const props=this.models.propellerCenters||[[.51,.32,-.28],[.51,.32,.28]];
        this.drawObjects(o.propeller,props.map((center,i)=>({
          matrix:multiply(plane,pose(...center)),phase:(p.propellers||0)*(i?1:-1)
        })));
      }
      const group=(array,mesh)=>this.drawObjects(mesh,(array||[]).map(v=>({matrix:transform(v),phase:v.phase})));
      for(let i=0;i<o.fish.length;i++)group((sim.fish||[]).filter(v=>v.kind===i),o.fish[i]);
      for(let i=0;i<o.rings.length;i++)group((sim.rings||[]).filter(v=>v.kind===i),o.rings[i]);
      group(sim.rays,o.ray);
      group((sim.food||[]).map(p=>({...p,scale:(p.size||.024)/.024})),o.food);
      const drops=(sim.spray||[]).slice(0,180).map(p=>({
        matrix:pose(p.x,p.y,p.z,0,0,0,Math.min(2,(p.size||.05)*16)),
        alpha:1-(p.age||0)/(p.lifetime||1)
      }));
      this.drawObjects(o.bubble,drops);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D,this.snapshot);
      gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,w,h);
      this.use(this.sheet,time,water,palette);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.bindVertexArray(this.surface.vao);
      gl.drawElements(gl.TRIANGLES,this.surface.count,gl.UNSIGNED_SHORT,0);

      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.DEPTH_TEST);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D,this.main);
      this.use(this.finish,time,water,palette);
      gl.bindVertexArray(this.fullscreen);
      gl.drawArrays(gl.TRIANGLES,0,3);
      gl.bindVertexArray(null);
    }

    pick(clientX,clientY,y=BASE_WATER) {
      if(!this.camera)return null;
      const r=this.canvas.getBoundingClientRect();
      if(!r.width||!r.height)return null;
      const x=(clientX-r.left)/r.width*2-1, z=1-(clientY-r.top)/r.height*2;
      if(Math.abs(x)>1 || Math.abs(z)>1)return null;
      const {eye,forward,right,up,root,aspect}=this.camera, lens=Math.tan(FOV*.5);
      const dir=forward.map((f,i)=>f+right[i]*x*lens*aspect+up[i]*z*lens);
      const local=transformTranspose(root,vector(eye,root.subarray(12,15)));
      const ray=transformTranspose(root,dir);
      if(Math.abs(ray[1])<.001)return null;
      const k=(y-local[1])/ray[1];
      if(k<0)return null;
      const tx=local[0]+k*ray[0], tz=local[2]+k*ray[2];
      return Math.abs(tx)<=HALF && Math.abs(tz)<=HALF ? {x:tx,z:tz} : null;
    }

    destroy() {
      const gl=this.gl;
      for(const o of this.buffers) {
        gl.deleteVertexArray(o.vao);
        gl.deleteBuffer(o.geometry);
        gl.deleteBuffer(o.instances);
      }
      const s=this.surface;
      gl.deleteVertexArray(s.vao);
      gl.deleteBuffer(s.vbo);
      gl.deleteBuffer(s.ebo);
      gl.deleteVertexArray(this.fullscreen);
      for(const p of [this.object,this.sheet,this.backdrop,this.finish])gl.deleteProgram(p.program);
      for(const t of [this.fields,this.main,this.snapshot])gl.deleteTexture(t);
      gl.deleteRenderbuffer(this.depth);
      gl.deleteFramebuffer(this.fb);
      this.camera=null;
    }
  }
  window.AtollFallback=AtollFallback;
})();
