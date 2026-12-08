(() => {
  "use strict";

  const SIZE = 5.2;
  const HALF = SIZE / 2;
  const RES = 168;
  const SURFACE = 1.3;
  const DRAW_GRID = 112;
  const FOV = .76;
  const CAPACITY = 1024;
  const FLAVORS = [[.052,.72,.68], [.11,.47,.89], [.48,.73,.18]];
  const SUN = unit([-.65,.92,.31]);
  const SCALE = Math.tan(FOV * .5);
  const PAPER = [.92549,.91373,.89020];

  const common = `
    struct Globals {
      vp: mat4x4f,
      root: mat4x4f,
      sunVP: mat4x4f,
      eye: vec4f,
      right: vec4f,
      up: vec4f,
      forward: vec4f,
      light: vec4f,
      image: vec4f,
      env: vec4f,
      tint: vec4f,
    }
    @group(0) @binding(0) var<uniform> g: Globals;

    const HALF = 2.6;
    const WORLD_SIZE = 5.2;
    fn sat(a: f32) -> f32 { return clamp(a, 0., 1.); }
    fn rnd(a: vec2f) -> f32 { return fract(sin(dot(a, vec2f(12.9898,78.233)))*43758.5453); }
    fn grain(a: vec2f) -> f32 {
      let near = floor(a);
      let uv = fract(a);
      let k = uv*uv*(3.-2.*uv);
      return mix(mix(rnd(near),rnd(near+vec2f(1.,0.)),k.x),
                 mix(rnd(near+vec2f(0.,1.)),rnd(near+vec2f(1.,1.)),k.x),k.y);
    }
    fn caustic(p: vec2f, t: f32) -> f32 {
      let a = sin(dot(p,vec2f(11.7,8.4))+sin(p.y*5.7+t*.78)+t*.51);
      let b = sin(dot(p,vec2f(7.6,-12.4))+sin(p.x*4.1-t*.65)-t*.72);
      let c = sin(dot(p,vec2f(12.5,4.7))+sin(p.x*5.1+t*.42)-t*.48);
      return pow(sat(.50+.29*a+.23*b),7.) + .43*pow(sat(.49+.26*b+.23*c),8.);
    }`;

  const bodies = `
    struct Body {
      transform: mat4x4f,
      motion: vec4f,
    }
    @group(1) @binding(0) var<storage,read> bodies: array<Body>;
    struct Solid {
      @location(0) position: vec3f,
      @location(1) normal: vec3f,
      @location(2) color: vec4f,
      @location(3) feature: vec2f,
    }
    fn aroundX(p: vec3f, a: f32) -> vec3f {
      let s=sin(a); let c=cos(a);
      return vec3f(p.x,c*p.y-s*p.z,s*p.y+c*p.z);
    }
    fn animate(p: vec3f, material: f32, weight: f32, body: Body) -> vec3f {
      let phase=body.motion.x;
      var q=p;
      if material==7. {
        q.z += sin(g.env.x*8.2+phase+p.x*10.)*.064*weight;
      } else if material==8. {
        let signW=select(-1.,1.,p.z>=0.);
        let width=abs(p.z);
        q.y += sin(g.env.x*3.7-width*6.1+phase)*width*.37*weight;
        q.z = signW*width*(.98+.022*cos(g.env.x*3.7+phase));
      } else if material==9. {
        q=aroundX(q,body.motion.y);
      } else if material==10. {
        let bend=sin(g.env.x*1.45+body.motion.x+p.x*2.7+p.z*3.2)*weight;
        q.x += bend*.037;
        q.z += cos(g.env.x*1.1+p.x*3.9)*weight*.027;
      }
      return q;
    }
    fn bodyPoint(p: vec3f, b: Body) -> vec4f {
      return g.root*b.transform*vec4f(p,1.);
    }`;

  const shadowCode = common + bodies + `
    @vertex fn main(v: Solid, @builtin(instance_index) id: u32) -> @builtin(position) vec4f {
      let b=bodies[id];
      return g.sunVP*bodyPoint(animate(v.position,v.feature.x,v.feature.y,b),b);
    }`;

  const shadowLookup = `
    @group(2) @binding(0) var sunMap: texture_depth_2d;
    @group(2) @binding(1) var sunCompare: sampler_comparison;
    fn shadow(world: vec3f, slope: f32) -> f32 {
      let p=g.sunVP*vec4f(world,1.);
      let uv=vec2f(p.x*.5+.5,.5-p.y*.5);
      let bias=.0013+(1.-slope)*.0021;
      let visible=textureSampleCompare(sunMap,sunCompare,uv,p.z-bias);
      let margin=smoothstep(0.,.045,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));
      return mix(1.,visible,margin);
    }`;

  const solidCode = common + bodies + shadowLookup + `
    struct Surface {
      @builtin(position) clip: vec4f,
      @location(0) world: vec3f,
      @location(1) local: vec3f,
      @location(2) shape: vec3f,
      @location(3) normal: vec3f,
      @location(4) color: vec4f,
      @location(5) @interpolate(flat) material: f32,
    }
    struct SceneOut {
      @location(0) color: vec4f,
      @location(1) distance: f32,
    }
    @vertex fn vs(v: Solid, @builtin(instance_index) id: u32) -> Surface {
      let b=bodies[id];
      let shape=animate(v.position,v.feature.x,v.feature.y,b);
      let local=b.transform*vec4f(shape,1.);
      let world=g.root*local;
      var n=v.normal;
      if v.feature.x==9. { n=aroundX(n,b.motion.y); }
      let direction=(g.root*b.transform*vec4f(n,0.)).xyz;
      return Surface(g.vp*world,world.xyz,local.xyz,shape,normalize(direction),v.color,v.feature.x);
    }
    @fragment fn fs(v: Surface) -> SceneOut {
      let n=normalize(v.normal);
      let d=normalize(g.eye.xyz-v.world);
      let halfV=normalize(g.light.xyz+d);
      let ll=sat(dot(n,g.light.xyz));
      let reflected=shadow(v.world,ll);
      let ambient=.54+.16*max(0.,n.y)+.11*max(0.,n.x*.6-n.z*.4);
      let light=vec3f(.92,.96,1.)*ambient+vec3f(1.,.93,.78)*ll*(.12+.37*reflected);
      var col=v.color.rgb;
      let m=v.material;
      let isWet=sat((g.env.y-v.local.y)*11.);
      if m==1. {
        let oak=grain(vec2f(v.shape.x*7.,v.shape.z*59.+v.shape.y*57.));
        let endgrain=sin(v.shape.z*120.+grain(v.shape.xz*12.)*8.5)*.065;
        col*=.82+oak*.25+endgrain;
      } else if m==2. {
        let roof=grain(vec2f(v.shape.x*84.+v.shape.z*45.,v.shape.y*39.));
        let straw=.91+.072*sin(v.shape.x*144.+v.shape.z*112.+v.shape.y*8.0);
        col*=straw*(.86+roof*.30);
      } else if m==3. {
        let line=pow(1.-sat(dot(d,n)),2.);
        let glassTint=mix(vec3f(.22,.48,.46),vec3f(.86,.95,.90),line*.58+.14*grain(v.local.xz*8.));
        col=mix(col,glassTint,.43);
      } else if m==4. {
        let noise=grain(v.local.xz*61.);
        col*=.86+noise*.25;
      }
      var c=col*light;
      if m==5. { c=mix(c,col,.72)+vec3f(.10,.065,.025); }
      if (m==3.) || (m==6.) {
        let shine=pow(sat(dot(n,halfV)),select(50.,29.,m==6.));
        c+=vec3f(1.,.99,.92)*shine*(.22+.36*reflected);
      }
      if isWet>0. && v.local.y>.11 {
        let cast=caustic(v.local.xz+v.local.y*.41,g.env.x);
        c=mix(c,c*vec3f(.85,1.06,1.01)+g.tint.rgb*.054,isWet);
        c+=cast*vec3f(.27,.45,.39)*isWet*(.32+.68*reflected);
      }
      c+=vec3f(.061,.062,.051)*pow(sat(dot(n,d)),4.);
      return SceneOut(vec4f(c,1.),length(g.eye.xyz-v.world));
    }`;

  const screen = `
    struct Fullscreen {
      @builtin(position) position: vec4f,
      @location(0) uv: vec2f,
    }
    @vertex fn vs(@builtin(vertex_index) i: u32) -> Fullscreen {
      let uv=vec2f(f32((i<<1u)&2u),f32(i&2u));
      return Fullscreen(vec4f(uv*2.-1.,.99999,1.),vec2f(uv.x,1.-uv.y));
    }`;

  const stageCode = common + screen + `
    struct StageOut { @location(0) color: vec4f, @location(1) distance: f32 }
    fn box(p: vec2f, width: vec2f) -> f32 {
      let d=abs(p)-width;
      return length(max(d,vec2f(0.)))+min(max(d.x,d.y),0.);
    }
    @fragment fn fs(v: Fullscreen) -> StageOut {
      let p=(v.uv-.5)*2.;
      let dir=normalize(g.forward.xyz+g.right.xyz*p.x*g.image.z*g.image.w-g.up.xyz*p.y*g.image.w);
      let t=select(100.,(-.22-g.eye.y)/dir.y,dir.y<-.013);
      let q=g.eye.xyz+t*dir;
      let h=max(.0,q.y+.22);
      let contact=exp(-max(0.,box(q.xz-vec2f(.11,-.12),vec2f(2.43)))*7.);
      let allShadow=exp(-max(0.,box(q.xz-vec2f(.68,-.42),vec2f(2.53)))*1.65);
      let fine=(rnd(v.position.xy)-.5)*.008;
      let key=pow(sat(dot(-dir,normalize(vec3f(.27,.34,.89)))),2.0);
      let fade=exp(-h*9.);
      var paper=vec3f(.92549,.91373,.89020)+vec3f(.042,.042,.033)*key;
      paper-=vec3f(.14,.12,.10)*(contact*.45+allShadow*.62)*fade;
      paper+=g.tint.rgb*.035*contact*fade;
      return StageOut(vec4f(paper+fine,1.),100.);
    }`;

  const blitCode = screen + `
    @group(0) @binding(0) var picture: texture_2d<f32>;
    @fragment fn fs(v: Fullscreen) -> @location(0) vec4f {
      return textureLoad(picture,vec2i(v.position.xy),0);
    }`;

  const waterCode = common + `
    @group(1) @binding(0) var<storage,read> water: array<vec4f>;
    @group(2) @binding(0) var underneath: texture_2d<f32>;
    @group(2) @binding(1) var underneathDepth: texture_2d<f32>;
    @group(2) @binding(2) var linearEdge: sampler;

    const RES=168u;
    const GRID=112u;
    const STEP=5.2/168.;
    fn props(xz: vec2f) -> vec3f {
      let x=clamp((xz/WORLD_SIZE+.5)*f32(RES)-.5,vec2f(0.),vec2f(f32(RES-1u)));
      let a=vec2u(x);
      let b=min(a+vec2u(1u),vec2u(RES-1u));
      let f=fract(x);
      let w0=mix(water[a.y*RES+a.x].xyz,water[a.y*RES+b.x].xyz,f.x);
      let w1=mix(water[b.y*RES+a.x].xyz,water[b.y*RES+b.x].xyz,f.x);
      return mix(w0,w1,f.y);
    }
    struct Liquid {
      @builtin(position) position: vec4f,
      @location(0) local: vec3f,
      @location(1) world: vec3f,
      @location(2) normal: vec3f,
      @location(3) area: vec2f,
      @location(4) @interpolate(flat) face: u32,
    }
    @vertex fn top(@builtin(vertex_index) vertex: u32) -> Liquid {
      let ix=vertex%GRID;
      let iz=vertex/GRID;
      let xz=vec2f(f32(ix),f32(iz))*(WORLD_SIZE/f32(GRID-1u))-HALF;
      let field=props(xz);
      let driftX=props(xz+vec2f(STEP,0.)).x-props(xz-vec2f(STEP,0.)).x;
      let driftZ=props(xz+vec2f(0.,STEP)).x-props(xz-vec2f(0.,STEP)).x;
      let local=vec3f(xz.x,g.env.y+field.x,xz.y);
      let world=g.root*vec4f(local,1.);
      let n=normalize(vec3f(-driftX,STEP*2.,-driftZ));
      return Liquid(g.vp*world,local,world.xyz,(g.root*vec4f(n,0.)).xyz,field.yz,0u);
    }
    @vertex fn wall(@builtin(vertex_index) vertex: u32) -> Liquid {
      let side=vertex/(GRID*2u);
      let column=vertex%(GRID*2u);
      let s=f32(column%GRID)*(WORLD_SIZE/f32(GRID-1u))-HALF;
      let row=column/GRID;
      let edge=HALF+.012;
      var xz=vec2f(s,edge);
      var direction=vec3f(0.,0.,1.);
      if side==1u { xz=vec2f(edge,-s); direction=vec3f(1.,0.,0.); }
      if side==2u { xz=vec2f(-s,-edge); direction=vec3f(0.,0.,-1.); }
      if side==3u { xz=vec2f(-edge,s); direction=vec3f(-1.,0.,0.); }
      let field=props(xz);
      let y=select(.025,g.env.y+field.x,row!=0u);
      let local=vec3f(xz.x,y,xz.y);
      let world=g.root*vec4f(local,1.);
      return Liquid(g.vp*world,local,world.xyz,(g.root*vec4f(direction,0.)).xyz,field.yz,side+1u);
    }
    @fragment fn fs(v: Liquid) -> @location(0) vec4f {
      let topFace=v.face==0u;
      let field=props(v.local.xz);
      let h=g.env.y+field.x;
      let aboveBottom=max(0.,h-field.z);
      if topFace && aboveBottom<.001 { discard; }
      let worldDir=normalize(v.world-g.eye.xyz);
      let localDir=(transpose(g.root)*vec4f(worldDir,0.)).xyz;
      let rawNormal=normalize(v.normal);
      let smallWave=sin(dot(v.local.xz,vec2f(12.,9.))+g.env.x*2.3)*.017;
      let micro=sin(dot(v.local.xz,vec2f(-13.3,7.1))-g.env.x*1.95)*.013;
      let perturb=(g.root*vec4f(smallWave,0.,micro,0.)).xyz;
      let n=normalize(rawNormal+perturb);
      let facing=sat(dot(-worldDir,n));
      let fresnel=.028+.83*pow(1.-facing,4.4);
      let img=g.image.xy;
      let pixel=vec2i(v.position.xy);
      let uv=clamp(v.position.xy/img,.5/img,1.-.5/img);
      let distance=length(g.eye.xyz-v.world);
      let knownDepth=max(0.,textureLoad(underneathDepth,pixel,0).r-distance);
      let directions=select(vec3f(-1.),vec3f(1.),localDir>=vec3f(0.));
      let signedEnd=directions*vec3f(HALF+.027,h*.5,HALF+.027)+vec3f(0.,h*.5,0.);
      let dirSafe=directions*max(abs(localDir),vec3f(.000001));
      let next=(signedEnd-v.local)/dirSafe;
      let exit=clamp(min(min(next.x,next.y),next.z),.022,5.2);
      let thickness=min(knownDepth+.018,exit);
      let z=clamp(thickness*.83,.017,2.);
      let scale=clamp(z,.08,1.4);
      let distort=vec2f(dot(n,g.right.xyz),-dot(n,g.up.xyz));
      let shift=distort*scale*select(.006,.015,topFace)*(.58+.42*sin(g.env.x*1.3+v.local.y*4.));
      let moved=clamp(uv+shift,.5/img,1.-.5/img);
      let movedDepth=textureLoad(underneathDepth,vec2i(moved*img),0).r;
      let sampleUV=select(uv,moved,movedDepth>=distance-.025);
      let scene=textureSampleLevel(underneath,linearEdge,sampleUV,0.).rgb;
      let clear=textureSampleLevel(underneath,linearEdge,uv,0.).rgb;
      let jellyTint=g.tint.rgb;
      let absorption=vec3f(.66,.49,.55)+(1.-jellyTint)*vec3f(1.08,.37,.54);
      let transmitted=exp(-absorption*z);
      let scattering=mix(jellyTint*.22,jellyTint*1.04,select(.27,.67,topFace));
      let hLocal=select(max(v.local.y,0.)/max(h,.01),1.,topFace);
      let inscattering=scattering*(.64+.38*sqrt(hLocal));
      var c=mix(inscattering,scene,transmitted);
      let ripples=caustic(v.local.xz*1.6+vec2f(.82,-.42)*v.local.y*2.1,g.env.x);
      let rays=pow(sat(.5+.5*sin(v.local.y*1.7+v.local.x*9.+v.local.z*6.+sin(v.local.y*4.))),5.);
      c+=vec3f(.14,.25,.21)*ripples*(.31+.24*(1.-hLocal))*max(0.,1.-z*.28);
      c+=vec3f(.07,.15,.13)*rays*(1.-hLocal)*min(z,1.);
      let sky=mix(vec3f(.65,.79,.73),vec3f(.95,.99,.94),max(0.,n.y)*.60+.15);
      c=mix(c,sky,fresnel*select(.28,.54,topFace));
      let sunGlint=pow(sat(dot(reflect(worldDir,n),g.light.xyz)),118.);
      c+=vec3f(1.,.97,.82)*sunGlint*.53;
      let seams=vec2f(HALF-abs(v.local.x),HALF-abs(v.local.z));
      let rim=select((1.-smoothstep(.007,.039,h-v.local.y))*.68,
                 (1.-smoothstep(.007,.057,min(seams.x,seams.y)))*.35,topFace);
      let sideEdge=(1.-smoothstep(.01,.066,max(seams.x,seams.y)))*select(.20,.08,topFace);
      c=mix(c,vec3f(.84,1.,.95),rim*.72+sideEdge);
      let foam=pow(sat(field.y*1.0),1.18);
      let cells=grain(v.local.xz*79.+g.env.x*.11);
      let coast=1.-smoothstep(.014,.058,abs(aboveBottom-.019));
      let lace=coast*smoothstep(.25,.74,grain(v.local.xz*42.+vec2f(g.env.x*.20,0.)));
      let white=sat(foam*(.78+.44*cells)+.62*lace);
      c=mix(c,vec3f(.91,1.,.97),white*select(.24,.84,topFace));
      if !topFace {
        let under=(1.-smoothstep(.09,.54,v.local.y));
        c=mix(c,clear,.61*under);
      }
      return vec4f(c,1.);
    }`;

  function dot(a,b) { return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]; }
  function cross(a,b) { return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]; }
  function unit(a) {
    const d=Math.hypot(...a)||1;
    return [a[0]/d,a[1]/d,a[2]/d];
  }
  function minus(a,b) { return [a[0]-b[0],a[1]-b[1],a[2]-b[2]]; }
  function plus(a,b) { return [a[0]+b[0],a[1]+b[1],a[2]+b[2]]; }
  function clamp(x,lo,hi) { return Math.min(hi,Math.max(lo,x)); }
  function mul(a,b) {
    const m=new Float32Array(16);
    for(let col=0;col<4;col++) for(let row=0;row<4;row++) {
      m[col*4+row]=a[row]*b[col*4]+a[4+row]*b[col*4+1]+a[8+row]*b[col*4+2]+a[12+row]*b[col*4+3];
    }
    return m;
  }
  function affine(x=0,y=0,z=0,yaw=0,pitch=0,roll=0,size=1) {
    const c=Math.cos(yaw),s=Math.sin(yaw), cp=Math.cos(pitch),sp=Math.sin(pitch);
    const cr=Math.cos(roll),sr=Math.sin(roll);
    return new Float32Array([
      c*cp*size,sp*size,-s*cp*size,0,
      (-c*sp*cr+s*sr)*size,cp*cr*size,(s*sp*cr+c*sr)*size,0,
      (c*sp*sr+s*cr)*size,-cp*sr*size,(-s*sp*sr+c*cr)*size,0,
      x,y,z,1
    ]);
  }
  function point(m,x,y,z) {
    return [m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]];
  }
  function worldRoot(tiltX,tiltZ) {
    const result=affine(0,0,0,0,tiltZ,tiltX);
    const pivot=.70;
    result[12]=-result[4]*pivot; result[13]=pivot-result[5]*pivot; result[14]=-result[6]*pivot;
    return result;
  }
  function cameraView(eye,aim) {
    const back=unit(minus(eye,aim));
    const right=unit(cross([0,1,0],back));
    const up=cross(back,right);
    const forward=back.map(i=>-i);
    const view=new Float32Array([
      right[0],up[0],back[0],0,right[1],up[1],back[1],0,right[2],up[2],back[2],0,
      -dot(right,eye),-dot(up,eye),-dot(back,eye),1
    ]);
    return {view,right,up,forward};
  }
  function projection(aspect) {
    const f=1/SCALE, near=.15,far=100;
    return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,far/(near-far),-1,0,0,far*near/(near-far),0]);
  }
  function shadowMatrix() {
    const eye=[SUN[0]*11,SUN[1]*11+.63,SUN[2]*11];
    const {view}=cameraView(eye,[0,.63,0]);
    const range=4.5,near=2,far=22;
    return mul(new Float32Array([1/range,0,0,0,0,1/range,0,0,0,0,1/(near-far),0,0,0,near/(near-far),1]),view);
  }
  const SUN_VP=shadowMatrix();

  function buffers(device,data,usage,label) {
    const buffer=device.createBuffer({size:Math.max(4,(data.byteLength+3)&~3),usage:usage|GPUBufferUsage.COPY_DST,label});
    if(data.byteLength) device.queue.writeBuffer(buffer,0,data);
    return buffer;
  }
  function mesh(device,definition,label) {
    if(!definition) return null;
    const {vertices,indices}=definition instanceof Float32Array?{vertices:definition}:definition;
    if(!vertices?.length) return null;
    if(vertices.length%12!==0) throw new Error("模型顶点数量有误");
    return {vertices:buffers(device,vertices,GPUBufferUsage.VERTEX,label),
      indices:indices?buffers(device,indices,GPUBufferUsage.INDEX,label+" index"):null,
      indexType:indices instanceof Uint16Array?"uint16":"uint32",count:indices?.length||vertices.length/12};
  }
  function lagoonIndices() {
    const data=new Uint16Array((DRAW_GRID-1)**2*6);
    let at=0;
    for(let z=0;z<DRAW_GRID-1;z++)for(let x=0;x<DRAW_GRID-1;x++) {
      const a=z*DRAW_GRID+x, b=a+1, c=a+DRAW_GRID, d=c+1;
      data[at++]=a;data[at++]=c;data[at++]=b;data[at++]=b;data[at++]=c;data[at++]=d;
    }
    return data;
  }
  function curtainIndices() {
    const data=new Uint16Array((DRAW_GRID-1)*4*6);
    let at=0;
    for(let side=0;side<4;side++)for(let column=0;column<DRAW_GRID-1;column++) {
      const a=side*DRAW_GRID*2+column,b=a+1,c=a+DRAW_GRID,d=c+1;
      data[at++]=a;data[at++]=b;data[at++]=c;data[at++]=c;data[at++]=b;data[at++]=d;
    }
    return data;
  }
  async function checkModule(device,code,label) {
    const module=device.createShaderModule({code,label});
    if(module.getCompilationInfo) {
      const info=await module.getCompilationInfo();
      const errors=info.messages.filter(message=>message.type==="error");
      if(errors.length) throw new Error(label+"："+errors.map(e=>e.lineNum+" "+e.message).join("\n"));
    }
    return module;
  }

  class AtollRenderer {
    static async create(canvas) {
      if(!navigator.gpu) throw new Error("当前设备未开启 WebGPU");
      const adapter=await navigator.gpu.requestAdapter({powerPreference:"low-power"});
      if(!adapter) throw new Error("暂时无法访问 WebGPU 图形设备");
      const device=await adapter.requestDevice();
      try {
        const context=canvas.getContext("webgpu");
        if(!context) throw new Error("无法创建 WebGPU 画布");
        const renderer=new AtollRenderer(canvas,context,device);
        await renderer.install();
        return renderer;
      } catch(error) {
        device.destroy();
        throw error;
      }
    }

    constructor(canvas,context,device) {
      this.canvas=canvas;this.context=context;this.device=device;this.format=navigator.gpu.getPreferredCanvasFormat();
      this.field=new Float32Array(RES*RES*4);
      this.transforms=new Float32Array(CAPACITY*20);
      this.uniformData=new Float32Array(80);
      this.target=null;
      this.submission=0;
      this.lightDirty=true;
      this.disposed=false;
      device.lost.then(loss=>{if(loss.reason!=="destroyed") this.lost=true;});
    }

    async install() {
      const d=this.device;
      const readBuffer={type:"read-only-storage"};
      const buffer=d.createBindGroupLayout({
        entries:[{binding:0,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,buffer:{type:"uniform"}}]
      });
      const instances=d.createBindGroupLayout({
        entries:[{binding:0,visibility:GPUShaderStage.VERTEX,buffer:readBuffer}]
      });
      const fields=d.createBindGroupLayout({
        entries:[{binding:0,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,buffer:readBuffer}]
      });
      const simpleImage=d.createBindGroupLayout({
        entries:[{binding:0,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:"float"}}]
      });
      const waterImage=d.createBindGroupLayout({
        entries:[
          {binding:0,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:"float"}},
          {binding:1,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:"unfilterable-float"}},
          {binding:2,visibility:GPUShaderStage.FRAGMENT,sampler:{type:"filtering"}}
        ]
      });
      const lightLayout=d.createBindGroupLayout({
        entries:[
          {binding:0,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:"depth"}},
          {binding:1,visibility:GPUShaderStage.FRAGMENT,sampler:{type:"comparison"}}
        ]
      });
      this.depthFormat="depth24plus";
      this.textureLayouts={simpleImage,waterImage};
      this.filter=d.createSampler({magFilter:"linear",minFilter:"linear"});
      this.compare=d.createSampler({compare:"less-equal",magFilter:"linear",minFilter:"linear"});
      this.globalsBuffer=buffers(d,this.uniformData,GPUBufferUsage.UNIFORM,"Scene camera and tide");
      this.instancesBuffer=buffers(d,this.transforms,GPUBufferUsage.STORAGE,"Model transforms");
      this.fieldsBuffer=buffers(d,this.field,GPUBufferUsage.STORAGE,"168×168 height, foam and terrain");
      const bindBuffer=(layout,buf)=>d.createBindGroup({layout,entries:[{binding:0,resource:{buffer:buf}}]});
      this.globals=bindBuffer(buffer,this.globalsBuffer);
      this.bodies=bindBuffer(instances,this.instancesBuffer);
      this.water=bindBuffer(fields,this.fieldsBuffer);
      this.sunMap=d.createTexture({size:[1024,1024],format:"depth24plus",
        usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING,label:"Soft cast shadows"});
      this.sunMapView=this.sunMap.createView();
      this.shadowGroup=d.createBindGroup({layout:lightLayout,entries:[
        {binding:0,resource:this.sunMapView},{binding:1,resource:this.compare}
      ]});

      const [solid,stage,water,blit,shadow]=await Promise.all([
        checkModule(d,solidCode,"模型着色"),checkModule(d,stageCode,"纸面与接触阴影"),
        checkModule(d,waterCode,"果冻液面"),checkModule(d,blitCode,"颜色合成"),checkModule(d,shadowCode,"阴影几何")
      ]);
      const layout=(...groups)=>d.createPipelineLayout({bindGroupLayouts:groups});
      const modelLayout={arrayStride:48,attributes:[
        {shaderLocation:0,offset:0,format:"float32x3"},{shaderLocation:1,offset:12,format:"float32x3"},
        {shaderLocation:2,offset:24,format:"float32x4"},{shaderLocation:3,offset:40,format:"float32x2"}
      ]};
      const primitive={topology:"triangle-list",cullMode:"none"};
      const sceneTargets=[{format:this.format},{format:"r32float"}];
      const screenTargets=[{format:this.format}];
      const depth={format:this.depthFormat,depthWriteEnabled:true,depthCompare:"less"};
      const initialDepth={format:this.depthFormat,depthWriteEnabled:false,depthCompare:"always"};
      const solidVertex={module:solid,entryPoint:"vs",buffers:[modelLayout]};
      const waterLayout=layout(buffer,fields,waterImage);
      const liquid={
        layout:waterLayout,fragment:{module:water,entryPoint:"fs",targets:screenTargets},
        primitive:{...primitive,cullMode:"back",frontFace:"ccw"},depthStencil:depth
      };
      const build=(spec,label)=>d.createRenderPipelineAsync({...spec,label});
      const specs=await Promise.all([
        build({layout:layout(buffer,instances,lightLayout),vertex:solidVertex,
          fragment:{module:solid,entryPoint:"fs",targets:sceneTargets},primitive,depthStencil:depth},"Atoll objects"),
        build({layout:layout(buffer),vertex:{module:stage,entryPoint:"vs"},
          fragment:{module:stage,entryPoint:"fs",targets:sceneTargets},primitive,depthStencil:initialDepth},"Paper stage"),
        build({layout:layout(simpleImage),vertex:{module:blit,entryPoint:"vs"},
          fragment:{module:blit,entryPoint:"fs",targets:screenTargets},primitive,depthStencil:initialDepth},"Copy opaque colors"),
        build({...liquid,vertex:{module:water,entryPoint:"top"}},"Displaced lagoon surface"),
        build({...liquid,vertex:{module:water,entryPoint:"wall"}},"Refracting jelly sides"),
        build({layout:layout(buffer,instances),vertex:{module:shadow,entryPoint:"main",buffers:[modelLayout]},
          primitive,depthStencil:depth},"Directional shadows")
      ]);
      [this.solid,this.stage,this.blit,this.top,this.wall,this.shadow]=specs;
      const terrain=window.AtollSim.terrain;
      const raw=window.AtollModels.build(terrain);
      this.meshes={};
      for(const key of ["terrain","static","plane","propeller","ray","food","bubble"]) {
        this.meshes[key]=mesh(d,key==="static"?(raw.static||raw.scene):raw[key],key);
      }
      for(const key of ["fish","rings"]) this.meshes[key]=(raw[key]||[]).map((m,i)=>mesh(d,m,key+i));
      this.centers=raw.propellerCenters||[[.51,.32,-.28],[.51,.32,.28]];
      const top=lagoonIndices(), wall=curtainIndices();
      this.topIndex=buffers(d,top,GPUBufferUsage.INDEX,"Water tessellation");
      this.wallIndex=buffers(d,wall,GPUBufferUsage.INDEX,"Side tessellation");
      this.topCount=top.length; this.wallCount=wall.length;
      for(let z=0;z<RES;z++) for(let x=0;x<RES;x++) {
        const y=terrain((x+.5)*SIZE/RES-HALF,(z+.5)*SIZE/RES-HALF);
        this.field[(z*RES+x)*4+2]=typeof y==="number"?y:y.ground;
      }
    }

    resize() {
      const box=this.canvas.getBoundingClientRect();
      if(!box.width||!box.height) return false;
      const pixelRatio=Math.min(window.devicePixelRatio||1,1.6);
      const density=Math.min(pixelRatio,1160/Math.max(box.width,box.height));
      const width=Math.max(1,Math.round(box.width*density));
      const height=Math.max(1,Math.round(box.height*density));
      if(this.target?.width===width&&this.target?.height===height) return true;
      this.releaseTarget();
      this.canvas.width=width;this.canvas.height=height;
      this.context.configure({device:this.device,format:this.format,alphaMode:"opaque"});
      const d=this.device, size=[width,height];
      const color=d.createTexture({size,format:this.format,
        usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING,label:"Scene color before refraction"});
      const distances=d.createTexture({size,format:"r32float",
        usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING,label:"Opaque surface distance"});
      const depth=d.createTexture({size,format:this.depthFormat,
        usage:GPUTextureUsage.RENDER_ATTACHMENT,label:"Scene depth"});
      const colorView=color.createView(), distancesView=distances.createView();
      const images=this.textureLayouts;
      this.target={width,height,color,colorView,distances,distancesView,depth,depthView:depth.createView(),
        blit:d.createBindGroup({layout:images.simpleImage,entries:[{binding:0,resource:colorView}]}),
        refract:d.createBindGroup({layout:images.waterImage,entries:[
          {binding:0,resource:colorView},{binding:1,resource:distancesView},{binding:2,resource:this.filter}
        ]})
      };
      return true;
    }

    releaseTarget() {
      if(!this.target) return;
      this.target.color.destroy();this.target.distances.destroy();this.target.depth.destroy();
      this.target=null;
    }

    updateCamera(sim,view) {
      const {width,height}=this.target;
      const aspect=width/height;
      const yaw=view.yaw??.62,pitch=clamp(view.pitch??.55,.12,1.43);
      const distance=Math.max(9.25,10.2/aspect)/(view.zoom??1);
      const aim=[0,.68,0], h=Math.cos(pitch)*distance;
      const eye=[Math.sin(yaw)*h,aim[1]+Math.sin(pitch)*distance,Math.cos(yaw)*h];
      const {view:viewMatrix,right,up,forward}=cameraView(eye,aim);
      const root=worldRoot(view.tiltX??0,view.tiltZ??0);
      this.camera={eye,right,up,forward,root,aspect};
      const u=this.uniformData;
      u.set(mul(projection(aspect),viewMatrix),0); u.set(root,16);u.set(SUN_VP,32);
      u.set(eye,48);u.set(right,52);u.set(up,56);u.set(forward,60);u.set(SUN,64);
      u.set([width,height,aspect,SCALE],68);
      u.set([sim.time??0,sim.waterY??SURFACE,0,0],72);
      const flavor=view.flavor;
      u.set(Array.isArray(flavor)?flavor:(FLAVORS[flavor]||FLAVORS[0]),76);
      this.device.queue.writeBuffer(this.globalsBuffer,0,u);
    }

    pack(sim) {
      const input=this.transforms, meshes=this.meshes;
      const list=[];
      let count=0;
      const push=(matrix,phase=0,spin=0)=>{
        if(count>=CAPACITY)return;
        input.set(matrix,count*20);
        input.set([phase,spin,0,0],count*20+16);
        count++;
      };
      const add=(m,build)=>{
        if(!m) return;
        const first=count;
        build();
        if(count>first)list.push({m,count:count-first,first});
      };
      const model=(o,scale=1)=>affine(o.x,o.y,o.z,o.yaw??0,o.pitch??0,o.roll??0,scale);
      const identity=affine();
      add(meshes.terrain,()=>push(identity));
      add(meshes.static,()=>push(identity));
      if(sim.plane) {
        const air=model(sim.plane);
        add(meshes.plane,()=>push(air));
        add(meshes.propeller,()=>{
          for(const [x,y,z] of this.centers) {
            const p=point(air,x,y,z), offset=Float32Array.from(air);
            offset.set(p,12);
            push(offset,0,sim.plane.propellers??0);
          }
        });
      }
      meshes.fish.forEach((m,i)=>add(m,()=>{
        for(const f of sim.fish||[]) if((f.kind??0)===i) push(model(f,f.scale??1),f.phase??0);
      }));
      add(meshes.ray,()=>{for(const r of sim.rays||[]) push(model(r,r.scale??1),r.phase??0);});
      meshes.rings.forEach((m,i)=>add(m,()=>{
        for(const ring of sim.rings||[]) if((ring.kind??0)===i) push(model(ring,(ring.radius??.184)/.184));
      }));
      add(meshes.food,()=>{for(const o of sim.food||[])push(model(o,(o.size??.024)/.024));});
      add(meshes.bubble,()=>{
        for(const p of sim.spray||[]) {
          const remaining=1-p.age/p.lifetime;
          if(remaining>0)push(model(p,(p.size??.048)*(.45+.55*remaining)/.024));
        }
      });
      this.device.queue.writeBuffer(this.instancesBuffer,0,input,0,count*20);
      return list;
    }

    drawMesh(pass,item) {
      pass.setVertexBuffer(0,item.m.vertices);
      if(item.m.indices) {
        pass.setIndexBuffer(item.m.indices,item.m.indexType);
        pass.drawIndexed(item.m.count,item.count,0,0,item.first);
      } else pass.draw(item.m.count,item.count,0,item.first);
    }

    draw(sim,view={}) {
      if(this.disposed) return;
      if(this.lost) throw new Error("WebGPU 图形设备已断开");
      if(!this.resize()) return;
      this.updateCamera(sim,view);
      const faces=this.pack(sim), field=this.field;
      for(let i=0;i<RES*RES;i++) {
        field[4*i]=sim.height[i];
        field[4*i+1]=sim.foam[i];
      }
      const d=this.device;
      d.queue.writeBuffer(this.fieldsBuffer,0,field);
      const enc=d.createCommandEncoder(), t=this.target;
      if(this.lightDirty||this.submission%2===0) {
        const light=enc.beginRenderPass({colorAttachments:[],depthStencilAttachment:{
          view:this.sunMapView,depthClearValue:1,depthLoadOp:"clear",depthStoreOp:"store"
        }});
        light.setPipeline(this.shadow);
        light.setBindGroup(0,this.globals);light.setBindGroup(1,this.bodies);
        for(const shape of faces) this.drawMesh(light,shape);
        light.end();
        this.lightDirty=false;
      }

      const depth={view:t.depthView,depthClearValue:1,depthLoadOp:"clear",depthStoreOp:"store"};
      const opaque=enc.beginRenderPass({colorAttachments:[
        {view:t.colorView,clearValue:{r:PAPER[0],g:PAPER[1],b:PAPER[2],a:1},loadOp:"clear",storeOp:"store"},
        {view:t.distancesView,clearValue:{r:100,g:0,b:0,a:0},loadOp:"clear",storeOp:"store"}
      ],depthStencilAttachment:depth});
      opaque.setPipeline(this.stage);opaque.setBindGroup(0,this.globals);opaque.draw(3);
      opaque.setPipeline(this.solid);opaque.setBindGroup(0,this.globals);opaque.setBindGroup(1,this.bodies);
      opaque.setBindGroup(2,this.shadowGroup);
      for(const shape of faces) this.drawMesh(opaque,shape);
      opaque.end();

      const final=enc.beginRenderPass({colorAttachments:[
        {view:this.context.getCurrentTexture().createView(),clearValue:{r:PAPER[0],g:PAPER[1],b:PAPER[2],a:1},loadOp:"clear",storeOp:"store"}
      ],depthStencilAttachment:{...depth,depthLoadOp:"load"}});
      final.setPipeline(this.blit);final.setBindGroup(0,t.blit);final.draw(3);
      final.setPipeline(this.top);final.setBindGroup(0,this.globals);final.setBindGroup(1,this.water);final.setBindGroup(2,t.refract);
      final.setIndexBuffer(this.topIndex,"uint16");final.drawIndexed(this.topCount);
      final.setPipeline(this.wall);
      final.setIndexBuffer(this.wallIndex,"uint16");final.drawIndexed(this.wallCount);
      final.end();
      d.queue.submit([enc.finish()]);
      this.submission++;
    }

    pick(clientX,clientY,y=SURFACE) {
      if(!this.camera) return null;
      const box=this.canvas.getBoundingClientRect();
      const x=(clientX-box.left)/box.width*2-1, vertical=1-(clientY-box.top)/box.height*2;
      const c=this.camera,m=c.root;
      if(Math.abs(x)>1.001||Math.abs(vertical)>1.001) return null;
      const worldRay=unit(c.forward.map((e,i)=>e+c.right[i]*x*c.aspect*SCALE+c.up[i]*vertical*SCALE));
      const translated=minus(c.eye,[m[12],m[13],m[14]]);
      const basis=[[m[0],m[1],m[2]],[m[4],m[5],m[6]],[m[8],m[9],m[10]]];
      const localEye=basis.map(v=>dot(v,translated)), localRay=basis.map(v=>dot(v,worldRay));
      if(Math.abs(localRay[1])<.00001) return null;
      const t=(y-localEye[1])/localRay[1];
      if(t<0) return null;
      return {x:localEye[0]+t*localRay[0],z:localEye[2]+t*localRay[2]};
    }

    destroy() {
      if(this.disposed) return;
      this.disposed=true;
      this.releaseTarget();
      this.context.unconfigure();
      this.device.destroy();
    }
  }

  window.AtollRenderer=AtollRenderer;
})();
