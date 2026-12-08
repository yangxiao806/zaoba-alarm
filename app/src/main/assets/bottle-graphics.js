(() => {
  "use strict";
  const profile = [
    [-5.62,1.75],[-5.47,2.29],[-5.20,2.58],[-4.83,2.71],[3.03,2.71],
    [3.52,2.64],[3.94,2.39],[4.34,1.91],[4.76,1.31],[5.08,.85],[5.40,.71],[6.68,.71]
  ];
  const matrixIdentity = new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
  const add = (a,b) => a.map((x,i)=>x+b[i]);
  const sub = (a,b) => a.map((x,i)=>x-b[i]);
  const scale = (a,n) => a.map(x=>x*n);
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const normal = a => scale(a, 1/(Math.hypot(...a)||1));
  const clamp = (v,l,h) => Math.max(l,Math.min(h,v));
  const mix = (a,b,t) => a+(b-a)*t;
  const rgb = value => [((value>>16)&255)/255,((value>>8)&255)/255,(value&255)/255];
  function mul(a,b) {
    const m = new Float32Array(16);
    for (let col=0; col<4; col++) for (let row=0; row<4; row++) {
      m[col*4+row] = a[row]*b[col*4]+a[4+row]*b[col*4+1]+a[8+row]*b[col*4+2]+a[12+row]*b[col*4+3];
    }
    return m;
  }
  function rotation(x,y,z) {
    const cx=Math.cos(x), sx=Math.sin(x), cy=Math.cos(y), sy=Math.sin(y), cz=Math.cos(z), sz=Math.sin(z);
    return new Float32Array([
      cy*cz,cy*sz,-sy,0,
      cz*sy*sx-sz*cx,sz*sy*sx+cz*cx,cy*sx,0,
      cz*sy*cx+sz*sx,sz*sy*cx-cz*sx,cy*cx,0,0,0,0,1
    ]);
  }
  function pose(x,y,z,rx=0,ry=0,rz=0,size=1) {
    const m=rotation(rx,ry,rz);
    for(let i=0;i<12;i++) m[i]*=size;
    m[12]=x;m[13]=y;m[14]=z;
    return m;
  }
  function inverseRotation(m) {
    return new Float32Array([m[0],m[4],m[8],0,m[1],m[5],m[9],0,m[2],m[6],m[10],0,0,0,0,1]);
  }
  function lookAt(eye,aim) {
    const back=normal(sub(eye,aim)), right=normal(cross([0,1,0],back)), up=cross(back,right);
    return new Float32Array([right[0],up[0],back[0],0,right[1],up[1],back[1],0,right[2],up[2],back[2],0,
      -dot(right,eye),-dot(up,eye),-dot(back,eye),1]);
  }
  function perspective(aspect,fov) {
    const f=1/Math.tan(fov*.5), near=.20, far=180;
    return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)/(near-far),-1,0,0,2*far*near/(near-far),0]);
  }

  const tide = (x,z,t,s) => -.43 + (.060+s*.22)*Math.sin(1.82*x+1.39*z-2.10*t)
    + (.052+s*.075)*Math.sin(-.76*x+3.76*z+2.76*t)
    + (.029+s*.05)*Math.sin(4.41*x-1.80*z-3.12*t);
  const waveGL = `
    float wave(vec2 q){
      return -.43 + (.060+uStorm*.22)*sin(1.82*q.x+1.39*q.y-2.10*uTime)
        + (.052+uStorm*.075)*sin(-.76*q.x+3.76*q.y+2.76*uTime)
        + (.029+uStorm*.05)*sin(4.41*q.x-1.80*q.y-3.12*uTime);
    }`;
  const glFloat = n => n.toFixed(4);
  const clipGL = `
    float shellRadius(float x) {
      ${profile.slice(1).map(([x,r],i)=>`if(x < ${glFloat(x)}) return mix(${glFloat(profile[i][1])}, ${glFloat(r)}, clamp((x - (${glFloat(profile[i][0])}))/${glFloat(x-profile[i][0])},0.,1.));`).join("\n")}
      return .71;
    }
    bool outside(vec3 p){
      return p.x < -5.56 || p.x > 6.46 || length(p.yz) > shellRadius(p.x)-.067;
    }`;
  const uniforms = `uniform mat4 uView, uModel, uBottleInv;
    uniform vec3 uEye,uSun,uLightColor;
    uniform float uTime,uStorm,uDay,uFlash,uCycle;`;
  const meshVert = `#version 300 es
    precision highp float;
    layout(location=0) in vec3 aPos;
    layout(location=1) in vec3 aNorm;
    layout(location=2) in vec3 iX;
    layout(location=3) in vec3 iY;
    layout(location=4) in vec3 iZ;
    layout(location=5) in vec3 iPos;
    layout(location=6) in vec4 iColor;
    ${uniforms}
    ${waveGL}
    out vec3 vPos,vNormal,vAbs,vBase,vTerrain;
    out vec4 vColor;
    void main(){
      mat3 basis = mat3(iX,iY,iZ);
      vec3 local = iPos + basis*aPos;
      vec3 n = normalize(normalize(iX)*aNorm.x + normalize(iY)*aNorm.y + normalize(iZ)*aNorm.z);
      vec4 p = uModel * vec4(local,1.);
      vBase = p.xyz;
      vTerrain = local;
      if (iColor.a > 2.5 && iColor.a < 3.5) {
        vec2 q = iPos.xz;
        float h = wave(q);
        p.y += h;
        float dx = (wave(q+vec2(.035,0.))-h)/.035;
        float dz = (wave(q+vec2(0.,.035))-h)/.035;
        if(aNorm.y>.5) n=normalize(vec3(-dx,1.,-dz));
      }
      vAbs=(uBottleInv*p).xyz;
      vPos=p.xyz;
      vNormal=mat3(uModel)*n;
      vColor=iColor;
      gl_Position=uView*p;
    }`;
  const meshFrag = `#version 300 es
    precision highp float;
    ${uniforms}
    uniform bool uClip;
    ${waveGL}
    ${clipGL}
    in vec3 vPos,vNormal,vAbs,vBase,vTerrain;
    in vec4 vColor;
    out vec4 outColor;
    float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    void main() {
      if(uClip && outside(vAbs)) discard;
      vec3 n=normalize(vNormal);
      vec3 V=normalize(uEye-vPos);
      float sky=max(0.,dot(n,uSun));
      float face=.29+.71*max(0.,dot(n,normalize(vec3(-.28,.85,.45))));
      float type=vColor.a;
      vec3 c=vColor.rgb;
      vec3 lit=c*(.37+uDay*.26+sky*(.29+uDay*.52))*face*uLightColor;
      lit+=c*vec3(.035,.15,.18)*(1.-uDay)*clamp(.7+.4*n.y,0.,1.);
      if(type>.5 && type<1.5){
        lit=c*(1.11+.29*(1.-uDay))+vec3(.06,.018,.0);
      }
      if(type>1.5 && type<2.5){
        float raw=sin(vTerrain.z*72.+sin(vTerrain.x*.71)*3.+sin(vTerrain.z*5.+vTerrain.x*.45)*2.);
        float grain=.94+.050*raw+.056*sin(14.*vTerrain.z+.38*vTerrain.x);
        lit*=grain;
        if(vPos.y < -3.45 && n.y > .8){
          float shadow = exp(-pow(vPos.x*.19,4.)-pow((vPos.z-.10)*.58,2.));
          lit*=1.-shadow*.46;
          lit+=vec3(.16,.067,.023)*exp(-pow((vPos.x+4.)*.19,2.)-pow((vPos.z-3.3)*.30,2.))*uDay;
        }
      }
      if(type>3.5 && type<4.5){
        vec3 H=normalize(uSun+V);
        lit+=vec3(1.,.75,.37)*pow(max(0.,dot(n,H)),15.)*(.22+uDay*.56)+c*.15;
      }
      if(type>8.5){
        vec2 q=vPos.xz;
        float distanceToEye=length(vPos-uEye);
        if(smoothstep(77.,111.,distanceToEye)>hash(floor(gl_FragCoord.xy))) discard;
        float a=sin(q.y*3.7+sin(q.x*.31+q.y*.55)*1.16-uTime*1.17);
        float b=sin(q.y*6.1+q.x*1.17+sin(q.x*.78)*.48+uTime*.83);
        float d=sin(q.x*1.35+q.y*1.69-uTime*.58);
        float ridges=pow(max(0.,a*.59+b*.41),5.)*(.5+.50*d);
        float fog=smoothstep(18.,121.,distanceToEye);
        vec3 water=mix(vec3(.030,.112,.164),vec3(.182,.414,.455),uDay);
        water+=ridges*vec3(.16,.22,.22)*(.35+.65*uDay)*(1.-fog);
        vec3 farWater=mix(vec3(.035,.101,.157),vec3(.29,.58,.58),uDay);
        water=mix(water,farWater,fog);
        outColor=vec4(water+vec3(.10,.17,.21)*uFlash,1.);
        return;
      }
      if(type>7.5){
        vec2 q=vPos.xz;
        float mottling=sin(q.x*1.4+sin(q.y*2.6))+sin(q.y*1.7+sin(q.x*3.));
        float grain=hash(floor(q*22.));
        lit=mix(lit*.76,lit*vec3(.98,1.14,1.04)+vec3(.025,.036,.029),smoothstep(-1.1,1.7,mottling));
        lit*=.90+.17*grain;
        vec2 underTable=(q-vec2(.20,-.10))*vec2(.12,.28);
        lit*=.63+.37*smoothstep(.68,1.29,length(underTable));
      }
      if(type>6.5 && type<7.5){
        float strength=1.-clamp((vTerrain.x-.14)/.89,0.,1.);
        float w=.011+vTerrain.x*.161;
        float halo=1.-smoothstep(.31,1.18,length(vTerrain.yz/vec2(w*.68,w)));
        outColor=vec4(1.,.77,.42,(.035+.22*strength)*halo*(1.28-.68*uDay));
        return;
      }
      if(type>5.5 && type<6.5){
        float glow = (1.-abs(dot(n,uSun)))*.15;
        lit=c*(.48+.52*uDay+glow)*(.68+.38*sky)*uLightColor;
      }
      if (uClip && vPos.y < wave(vPos.xz)-.1 && type < 5.5) {
        float caustic = pow(max(0.,sin(vPos.x*9.+vPos.z*7.+sin(vPos.z*11.+uTime)+uTime)),8.);
        float dye=type>.5&&type<1.5?.16:.48;
        lit=mix(lit,lit*vec3(.53,1.08,1.20)+vec3(.015,.072,.091),dye);
        lit+=vec3(.08,.31,.26)*caustic*(.34+.65*uDay);
      }
      if(type>2.5 && type<3.5) {
        float ridge = smoothstep(.040+.095*uStorm,.13+.19*uStorm,vPos.y+.43);
        float t=hash(floor(vBase.xz*5.38));
        float foam=smoothstep(.22,.94,ridge*(.68+.82*t));
        float spec=pow(max(0.,dot(n,normalize(uSun+V))),24.);
        float fr=pow(1.-max(0.,dot(V,n)),2.5);
        lit=mix(c*vec3(.38,.82,.94),vec3(.24,.77,.76),.29+.32*uDay);
        lit*=.50+uDay*.60+uFlash*.34;
        lit+=vec3(.39,.72,.69)*foam*(.56+.34*uDay);
        lit+=vec3(.96,.69,.37)*spec*(.3+uDay*.27);
        lit+=vec3(.43,.60,.57)*fr*.18;
        outColor=vec4(lit,.67+foam*.26);
        return;
      }
      float alpha=1.;
      if(type>4.5 && type<5.5){
        alpha=.53;
        lit+=c*.22;
      }
      lit+=c*uFlash*.50;
      outColor=vec4(lit,alpha);
    }`;
  const glassVert = `#version 300 es
    precision highp float;
    layout(location=0) in vec3 aPos;
    layout(location=1) in vec3 aNorm;
    ${uniforms}
    out vec3 vPos,vNormal,vAbs;
    void main(){
      vec4 p=uModel*vec4(aPos,1.);
      vAbs=aPos;
      vPos=p.xyz;
      vNormal=mat3(uModel)*aNorm;
      gl_Position=uView*p;
    }`;
  const glassFrag = `#version 300 es
    precision highp float;
    ${uniforms}
    uniform int uVolume;
    in vec3 vPos,vNormal,vAbs;
    out vec4 outColor;
    ${waveGL}
    ${clipGL}
    void main(){
      vec3 eye=normalize(uEye-vPos);
      vec3 n=normalize(vNormal);
      float fres=pow(1.-abs(dot(eye,n)),3.65);
      if(uVolume==1){
        float depth=wave(vPos.xz)-vPos.y;
        if(depth<-.020 || outside((uBottleInv*vec4(vPos,1.)).xyz)) discard;
        float band=clamp(depth*.48,0.,1.);
        float shimmer=.5+.5*sin(9.*vPos.x+sin(vPos.z*12.+uTime*1.6)+uTime+vPos.z*9.);
        vec3 deep=mix(vec3(.057,.47,.57),vec3(.019,.18,.32),band);
        deep+=vec3(.015,.16,.18)*pow(shimmer,7.)*(1.-.65*band);
        float surface=1.-smoothstep(0.,.13,depth);
        deep=mix(deep,vec3(.35,.89,.82),surface*.18);
        outColor=vec4(deep*(.56+.44*uDay)+vec3(.08,.14,.15)*uFlash,
          (gl_FrontFacing?.26:.105)+.16*band+.10*surface);
        return;
      }
      vec3 reflection=reflect(-eye,n);
      float strip=pow(max(0.,dot(reflection,normalize(vec3(-.27,.87,.41)))),24.);
      float streak=exp(-pow((reflection.y-.725)*17.,2.))*smoothstep(-.55,.26,reflection.x);
      float longStreak=exp(-pow((vAbs.y-1.94)*7.,2.))*smoothstep(.06,.52,vAbs.z)
          *smoothstep(-5.5,-4.58,vAbs.x)*(1.-smoothstep(2.62,3.8,vAbs.x));
      float line=gl_FrontFacing ? .17*strip+.19*streak+.31*longStreak : .0;
      float tip=pow(max(0.,dot(n,normalize(vec3(-1.,.2,.25)))),2.)*fres;
      vec3 glass=vec3(.28,.73,.69)+fres*vec3(.16,.20,.16)+line*vec3(.83,.39,.11);
      vec3 highlight=mix(vec3(.69,.86,1.),vec3(1.,.91,.72),uDay);
      glass=mix(glass,highlight,min(.65,line+tip*.24));
      glass*=.70+.33*uDay+uFlash*.24;
      float alpha=(gl_FrontFacing?.027:.014)+fres*(gl_FrontFacing?.57:.24)+line;
      outColor=vec4(glass,clamp(alpha,.0,.81));
    }`;
  const skyVert = `#version 300 es
    precision highp float;
    out vec2 uv;
    void main(){
      vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
      uv=p;
      gl_Position=vec4(p*2.-1.,.999,1.);
    }`;
  const skyFrag = `#version 300 es
    precision highp float;
    uniform vec2 uSize;
    uniform vec3 uSkyForward,uSkyRight,uSkyUp;
    ${uniforms}
    in vec2 uv;
    out vec4 outColor;
    const float TAU=6.2831853;
    float randomCell(vec2 p){return fract(sin(dot(p,vec2(125.17,513.01)))*43758.5453);}
    float rolling(float a,float phase) {
      return .56*sin(a*3.+phase)+.27*sin(a*7.-phase*2.)+.12*cos(a*13.+phase*3.)+.055*sin(a*23.+phase);
    }
    void main(){
      vec2 screen=2.*uv-1.;
      screen.x*=uSize.x/uSize.y;
      vec3 ray=normalize(uSkyForward+.326*(screen.x*uSkyRight+screen.y*uSkyUp));
      float elevation=ray.y;
      float azimuth=atan(ray.x,ray.z);
      float angle=(uCycle-.25)*TAU;
      float height=sin(angle);
      float twilight=exp(-pow((height-.01)*4.48,2.));
      float skyHigh=smoothstep(-.07,.58,elevation);
      vec3 daySky=mix(vec3(.67,.84,.84),vec3(.19,.51,.74),skyHigh);
      vec3 nightSky=mix(vec3(.101,.203,.303),vec3(.015,.040,.101),skyHigh);
      vec3 sky=mix(nightSky,daySky,uDay);
      vec3 sun=normalize(vec3(-cos(angle)*.31,height*.40+.025,-1.));
      vec3 moon=normalize(vec3(cos(angle)*.22,-height*.148+.016,-1.));
      float sunNear=clamp(dot(ray,sun),0.,1.), moonNear=clamp(dot(ray,moon),0.,1.);
      float solarDisk=1.-smoothstep(.018,.023,sqrt(max(0.,2.-2.*sunNear)));
      float lunarDisk=1.-smoothstep(.019,.024,sqrt(max(0.,2.-2.*moonNear)));
      float crescentEdge=smoothstep(.020,.024,length(ray-normalize(moon+vec3(.013,.008,.0))));
      float warm=twilight*(.35+.65*pow(sunNear,7.))*exp(-max(elevation+.032,.0)*6.);
      sky=mix(sky,vec3(.92,.46,.28),warm*.87);
      sky+=vec3(.91,.44,.15)*pow(sunNear,35.)*smoothstep(-.17,.13,height)*(.28+.60*twilight);
      sky=mix(sky,vec3(1.,.94,.71),solarDisk*smoothstep(-.13,.14,height)*(1.-uStorm*.92));
      sky+=vec3(.11,.24,.37)*pow(moonNear,72.)*(1.-uDay);
      sky=mix(sky,vec3(.85,.94,.96),lunarDisk*(.25+.75*crescentEdge)*(1.-uDay));
      vec2 grid=vec2(azimuth,elevation)*92.;
      float starSize=mix(.08,.155,randomCell(floor(grid)*1.81));
      float star=(1.-smoothstep(.031,starSize,length(fract(grid)-.50)))*step(.965,randomCell(floor(grid)));
      sky+=vec3(.74,.89,1.)*star*pow(1.-uDay,3.)*(1.-smoothstep(-.16,.04,height))*smoothstep(.007,.06,elevation);
      float cloud=rolling(azimuth+.01*sin(uTime*.021),1.43)+sin(elevation*58.+rolling(azimuth,2.71)*.82)*.52;
      float cirrus=smoothstep(.73,1.30,cloud)*smoothstep(.055,.23,elevation)*(1.-smoothstep(.26,.53,elevation));
      sky=mix(sky,mix(vec3(.20,.29,.39),vec3(.96,.87,.74),uDay),cirrus*.38);
      sky=mix(sky,vec3(.13,.18,.24)+vec3(.05,.06,.075)*skyHigh,uStorm*.63);

      // The horizon and headlands are anchored to world directions so they move with the camera.
      float farCrest=.031+rolling(azimuth,.40)*.039;
      float midCrest=.008+rolling(azimuth,2.92)*.026+pow(.5+.5*cos(azimuth*2.-.84),3.)*.037;
      float shoreCrest=-.063+rolling(azimuth,1.81)*.034+pow(.5+.5*cos(azimuth*3.+1.22),3.)*.079;
      vec3 farColor=mix(vec3(.09,.163,.224),vec3(.46,.65,.68),uDay)+vec3(.14,.035,.012)*twilight;
      vec3 midColor=mix(vec3(.073,.139,.187),vec3(.34,.57,.57),uDay)+vec3(.08,.025,.004)*twilight;
      vec3 shoreColor=mix(vec3(.04,.101,.133),vec3(.20,.42,.41),uDay);
      sky=mix(sky,farColor,1.-smoothstep(farCrest-.0022,farCrest+.0022,elevation));
      sky=mix(sky,midColor,1.-smoothstep(midCrest-.0019,midCrest+.0019,elevation));
      float trees=.0028*step(.21,randomCell(vec2(floor(azimuth*251.),2.)));
      sky=mix(sky,shoreColor,1.-smoothstep(shoreCrest-.0018,shoreCrest+trees,elevation));
      float waterLine=-.056-.011*sin(azimuth*3.3);
      float water=1.-smoothstep(waterLine-.004,waterLine+.003,elevation);
      vec3 bay=mix(vec3(.035,.101,.157),vec3(.29,.58,.58),uDay);
      float wave=sin(elevation*368.+sin(azimuth*24.+elevation*55.)*1.68-uTime*.93);
      float ripples=sin(elevation*511.+azimuth*34.+uTime*1.12);
      float riffle=pow(max(0.,.73*wave+.27*ripples),6.)*(.52+.44*sin(90.*azimuth+197.*elevation));
      float reflection=pow(max(0.,dot(normalize(vec3(ray.x,.0,ray.z)),normalize(vec3(sun.x,.0,sun.z)))),14.);
      bay+=vec3(.25,.28,.24)*riffle*(.31+.55*uDay);
      bay+=vec3(.31,.16,.063)*reflection*twilight*exp((elevation-waterLine)*7.);
      bay+=vec3(.052,.10,.16)*pow(moonNear,17.)*riffle*(1.-uDay);
      sky=mix(sky,bay,water*(.84+.16*(1.-smoothstep(-.20,-.10,elevation))));
      sky+=vec3(.15,.22,.35)*uFlash;
      sky*=clamp(1.04-dot(screen,screen)*.057,.8,1.);
      sky+=(randomCell(gl_FragCoord.xy)-.5)*.012;
      outColor=vec4(sky,1.);
    }`;

  function program(gl,vert,frag) {
    const compile=(type,source)=>{
      const s=gl.createShader(type);
      gl.shaderSource(s,source);
      gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      return s;
    };
    const v=compile(gl.VERTEX_SHADER,vert), f=compile(gl.FRAGMENT_SHADER,frag), p=gl.createProgram();
    gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);
    gl.deleteShader(v);gl.deleteShader(f);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    const locations={};
    for(const name of ["uView","uModel","uBottleInv","uEye","uSun","uLightColor","uTime","uStorm","uDay","uFlash","uCycle","uClip","uSize","uVolume","uSkyForward","uSkyRight","uSkyUp"]) {
      locations[name]=gl.getUniformLocation(p,name);
    }
    return { program:p, u:locations };
  }
  function cubeData() {
    const faces = [
      [[1,0,0],[0,0,-1],[0,1,0]], [[-1,0,0],[0,0,1],[0,1,0]],
      [[0,1,0],[1,0,0],[0,0,-1]], [[0,-1,0],[1,0,0],[0,0,1]],
      [[0,0,1],[1,0,0],[0,1,0]], [[0,0,-1],[-1,0,0],[0,1,0]]
    ];
    const data=[], indices=[];
    faces.forEach(([n,u,v],i)=>{
      for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]) data.push(...scale(add(n,add(scale(u,a),scale(v,b))),.5),...n);
      const start=i*4; indices.push(start,start+1,start+2,start,start+2,start+3);
    });
    return [data,indices];
  }
  function latheData(rows,segments=64) {
    const data=[], indices=[];
    for(let i=0;i<rows.length;i++){
      const [x,r]=rows[i], a=rows[Math.max(0,i-1)], b=rows[Math.min(rows.length-1,i+1)];
      const slope=-(b[1]-a[1])/Math.max(.001,b[0]-a[0]);
      for(let j=0;j<=segments;j++){
        const angle=j/segments*2*Math.PI, c=Math.cos(angle), s=Math.sin(angle);
        const n=normal([slope,c,s]);
        data.push(x,r*c,r*s,...n);
        if(i>0 && j>0){
          const p=i*(segments+1)+j, q=p-segments-1;
          indices.push(q-1,q,p,p,q-1,p-1);
        }
      }
    }
    return [data,indices];
  }
  function upload(gl,target,data,usage){
    const buffer=gl.createBuffer();gl.bindBuffer(target,buffer);gl.bufferData(target,data,usage);
    return buffer;
  }
  class Geometry {
    constructor(gl,[vertices,indices]){
      this.gl=gl; this.count=indices.length;
      this.vertices=upload(gl,gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW);
      this.indices=upload(gl,gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
    }
    bind(){
      const gl=this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER,this.vertices);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,this.indices);
      for(let i=0;i<2;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,24,i*12);}
    }
  }
  class InstancedMesh {
    constructor(gl,cube,data,stream=false){
      this.gl=gl; this.cube=cube; this.vao=gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      cube.bind();
      this.buffer=upload(gl,gl.ARRAY_BUFFER,new Float32Array(data),stream?gl.STREAM_DRAW:gl.STATIC_DRAW);
      this.count=data.length/16;
      for(let i=0;i<5;i++){
        gl.enableVertexAttribArray(i+2);gl.vertexAttribPointer(i+2,i===4?4:3,gl.FLOAT,false,64,i*12);gl.vertexAttribDivisor(i+2,1);
      }
      gl.bindVertexArray(null);
    }
    update(data){
      const gl=this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STREAM_DRAW);
      this.count=data.length/16;
    }
    draw(){
      if(!this.count)return;
      const gl=this.gl;
      gl.bindVertexArray(this.vao);
      gl.drawElementsInstanced(gl.TRIANGLES,this.cube.count,gl.UNSIGNED_SHORT,0,this.count);
    }
  }
  class Blocks {
    constructor(){this.data=[];}
    add(pos,x,y,z,color,type=0){this.data.push(...x,...y,...z,...pos,...rgb(color),type);}
    box(x,y,z,sx,sy,sz,color,type=0,yaw=0) {
      const c=Math.cos(yaw),s=Math.sin(yaw);
      this.add([x,y,z],[sx*c,0,-sx*s],[0,sy,0],[sz*s,0,sz*c],color,type);
    }
    beam(a,b,thickness,color,type=0,width=thickness){
      const axis=sub(b,a), t=normal(axis);
      const x=normal(cross(t,Math.abs(t[2])>.95?[1,0,0]:[0,0,1])), z=cross(x,t);
      this.add(scale(add(a,b),.5),scale(x,thickness),axis,scale(z,width),color,type);
    }
    append(data,m){
      for(let offset=0;offset<data.length;offset+=16){
        for(let i=0;i<4;i++){
          const p=offset+i*3,x=data[p],y=data[p+1],z=data[p+2],w=i===3?1:0;
          this.data.push(m[0]*x+m[4]*y+m[8]*z+m[12]*w,
            m[1]*x+m[5]*y+m[9]*z+m[13]*w,m[2]*x+m[6]*y+m[10]*z+m[14]*w);
        }
        this.data.push(data[offset+12],data[offset+13],data[offset+14],data[offset+15]);
      }
    }
    mesh(renderer,stream=false){return new InstancedMesh(renderer.gl,renderer.cube,this.data,stream);}
  }
  class Renderer {
    constructor(gl){
      this.gl=gl;
      this.sky=program(gl,skyVert,skyFrag);
      this.blocks=program(gl,meshVert,meshFrag);
      this.glass=program(gl,glassVert,glassFrag);
      this.cube=new Geometry(gl,cubeData());
      this.skyVao=gl.createVertexArray();
      this.outer=this.shell([[-5.665,0.0001],...profile,[6.691,.51],[6.692,.0001]]);
      this.inner=this.shell([[-5.557,.0001],...profile.map(([x,r])=>[Math.max(-5.555,Math.min(x,6.445)),r-.094]).slice(0,-1),[6.449,.616],[6.45,.0001]]);
      this.rim=this.shell([[6.18,.70],[6.21,.77],[6.28,.82],[6.52,.82],[6.60,.77],[6.62,.71]]);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    }
    shell(rows){
      const gl=this.gl, geo=new Geometry(gl,latheData(rows)), vao=gl.createVertexArray();
      gl.bindVertexArray(vao); geo.bind();gl.bindVertexArray(null);
      return {vao,count:geo.count};
    }
    use(p){
      const gl=this.gl, {u}=p, s=this.scene;
      gl.useProgram(p.program);
      gl.uniformMatrix4fv(u.uView,false,s.view);
      gl.uniformMatrix4fv(u.uBottleInv,false,s.inverse);
      gl.uniform3fv(u.uEye,s.eye);gl.uniform3fv(u.uSun,s.sun);gl.uniform3fv(u.uLightColor,s.light);
      gl.uniform1f(u.uTime,s.time);gl.uniform1f(u.uStorm,s.storm);gl.uniform1f(u.uDay,s.day);
      gl.uniform1f(u.uFlash,s.flash);gl.uniform1f(u.uCycle,s.cycle);
      return u;
    }
    begin(scene,width,height){
      const gl=this.gl;
      this.scene=scene;gl.viewport(0,0,width,height);
      gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);
      const u=this.use(this.sky);
      gl.uniform2f(u.uSize,width,height);
      gl.uniform3fv(u.uSkyForward,scene.skyForward);
      gl.uniform3fv(u.uSkyRight,scene.skyRight);
      gl.uniform3fv(u.uSkyUp,scene.skyUp);
      gl.bindVertexArray(this.skyVao);gl.drawArrays(gl.TRIANGLES,0,3);
      gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);
      this.requireBlocks();
    }
    requireBlocks(){this.use(this.blocks);}
    blocksDraw(mesh,pose=matrixIdentity,clip=true){
      const gl=this.gl,u=this.blocks.u;
      gl.uniformMatrix4fv(u.uModel,false,pose);gl.uniform1i(u.uClip,clip?1:0);
      mesh.draw();
    }
    shellDraw(shell,volume){
      const gl=this.gl,u=this.glass.u;
      gl.uniform1i(u.uVolume,volume?1:0);
      gl.bindVertexArray(shell.vao);gl.drawElements(gl.TRIANGLES,shell.count,gl.UNSIGNED_SHORT,0);
    }
    shells(back,glass=true,water=true){
      const gl=this.gl,u=this.use(this.glass);
      gl.uniformMatrix4fv(u.uModel,false,this.scene.bottle);
      gl.cullFace(back?gl.FRONT:gl.BACK);
      if(water)this.shellDraw(this.inner,true);
      if(glass){this.shellDraw(this.outer,false);this.shellDraw(this.rim,false);}
      gl.cullFace(gl.BACK);
    }
    transparent(){
      const gl=this.gl;gl.enable(gl.BLEND);gl.depthMask(false);
    }
    end(){
      const gl=this.gl;gl.depthMask(true);gl.disable(gl.BLEND);
    }
  }
  window.BottleGraphics={Renderer,Blocks,InstancedMesh,matrixIdentity,mul,pose,inverseRotation,perspective,lookAt,tide,clamp,mix,normal,sub,scale};
})();
