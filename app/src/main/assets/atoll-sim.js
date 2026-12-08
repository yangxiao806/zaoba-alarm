(() => {
  "use strict";
  const N=168, SIZE=5.2, HALF=SIZE/2, SEA=1.30, DX=SIZE/N, FIXED=1/120;
  const TAU=Math.PI*2;
  const ISLAND={x:-1.52,z:-1.42,rx:1,rz:.82};
  const REEFS=[
    [-1.88,.94,.23,.090],[-1.17,1.86,.26,.095],[-.40,1.29,.23,.078],
    [.36,.91,.24,.089],[1.89,1.86,.27,.116],[1.73,.73,.29,.108],
    [1.17,-.21,.24,.096],[.02,-1.67,.22,.102]
  ];
  const moor=[-1.90,.38];
  const runway=1.55;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const lerp=(a,b,t)=>a+(b-a)*t;
  function smooth(a,b,v) {
    const t=clamp((v-a)/(b-a),0,1);
    return t*t*(3-2*t);
  }
  function terrain(x,z) {
    const islandR=Math.hypot((x-ISLAND.x)/ISLAND.rx,(z-ISLAND.z)/ISLAND.rz);
    const island=.62*(1-smooth(.12,1.32,islandR))+.073*(1-smooth(.0,.54,islandR));
    const hx=x-1.13,hz=z-1.01;
    const holeR=Math.hypot((hx+.23*hz)/1.26,(hz-.17*hx)/1.17);
    const depression=.49*(1-smooth(.09,1.10,holeR));
    let reefs=0;
    for(const [cx,cz,r,h] of REEFS) {
      const d=Math.hypot(x-cx,z-cz)/r;
      if(d<1.64) reefs+=h*(1-smooth(0,1.64,d));
    }
    return 1.0+island-depression+reefs+.012*Math.sin(2.65*x+.54)*Math.sin(2.1*z-.64);
  }
  const segments=[
    ["waiting",11.5],["turn",1.55],["taxiOut",3.7],["takeoff",2.55],["climb",2.55],
    ["circuit",11.8],["approach",3.15],["splashdown",.46],["rollout",2.0],
    ["turnBack",1.60],["taxiBack",3.90]
  ];
  const orbit=[
    [[3.08,runway],[5.32,runway],[5.32,-2.10],[3.08,-2.10]],
    [[3.08,-2.10],[1.16,-2.10],[-.78,-2.10],[-2.69,-2.10]],
    [[-2.69,-2.10],[-5.04,-2.10],[-5.04,runway],[-2.69,runway]]
  ];
  const taxiOut=[moor,[-1.83,.73],[-2.58,1.55],[-1.94,runway]];
  const taxiBack=[[1.95,runway],[.54,1.56],taxiOut[1],moor];
  const departHeading=Math.atan2(moor[1]-taxiOut[1][1],taxiOut[1][0]-moor[0]);
  const dockHeading=departHeading+Math.PI;
  function bezier(points,t) {
    const [a,b,c,d]=points, r=1-t;
    const p0=r*r*r,p1=3*r*r*t,p2=3*r*t*t,p3=t*t*t;
    const x=p0*a[0]+p1*b[0]+p2*c[0]+p3*d[0];
    const z=p0*a[1]+p1*b[1]+p2*c[1]+p3*d[1];
    const d0=3*r*r,d1=6*r*t,d2=3*t*t;
    return {
      x,z,dx:d0*(b[0]-a[0])+d1*(c[0]-b[0])+d2*(d[0]-c[0]),
      dz:d0*(b[1]-a[1])+d1*(c[1]-b[1])+d2*(d[1]-c[1])
    };
  }
  function deltaAngle(to,from) { return Math.atan2(Math.sin(to-from),Math.cos(to-from)); }
  function setHeading(p,yaw) { p.yaw += deltaAngle(yaw,p.yaw)*.58; }

  class AtollSim {
    constructor() {
      this.height=new Float32Array(N*N);
      this.foam=new Float32Array(N*N);
      this.pressure=new Float32Array(N*N);
      this.bottom=new Float32Array(N*N);
      this.waterDepth=new Float32Array(N*N);
      this.u=new Float32Array((N+1)*N);
      this.v=new Float32Array(N*(N+1));
      this.edgeX=new Float32Array((N+1)*N);
      this.edgeZ=new Float32Array(N*(N+1));
      for(let iz=0;iz<N;iz++) for(let ix=0;ix<N;ix++){
        this.bottom[iz*N+ix]=terrain((ix+.5)*DX-HALF,(iz+.5)*DX-HALF);
      }
      this.reset();
    }
    get waterY(){return SEA+this.tide;}
    get grabbed(){return this.held;}
    random() {
      this._seed=(Math.imul(1664525,this._seed)+1013904223)>>>0;
      return this._seed/4294967296;
    }
    reset(){
      this.hardness=.52; this.damping=.46; this.tide=0;
      this.height.fill(0); this.foam.fill(0); this.u.fill(0); this.v.fill(0); this.pressure.fill(0);
      this.time=0; this._acc=0; this._tideAt=Infinity; this._seed=453001;
      this.paused=false; this.tiltX=0; this.tiltZ=0; this.targetTiltX=0; this.targetTiltZ=0;
      this.lastStepMs=0; this.lastFluidMs=0; this.wakeClock=0; this.nextId=1;
      this.stats={landings:0,fed:0,floating:0};
      this.plane={
        x:moor[0], y:this.waterY+.108, z:moor[1], yaw:dockHeading,
        pitch:0,roll:0, phase:"waiting",phaseIndex:0,phaseTime:0,progress:0,
        wet:true, propellers:0, early:false, speed:0, verticalSpeed:0
      };
      this.fish=[];this.rays=[];this.food=[];this.rings=[];this.spray=[];this.fears=[];
      this.held=null;this.fps120=0;this.updateDepth();
      for(let i=0;i<42;i++){
        const kind=i%4, schoolX=[-.91,.27,1.35,.85][kind],schoolZ=[1.33,.49,1.46,-.85][kind];
        let x=schoolX,z=schoolZ;
        for(let tries=0;tries<10;tries++) {
          x=schoolX+(this.random()-.5)*1.0; z=schoolZ+(this.random()-.5)*.9;
          if(this.depth(x,z)>.185)break;
        }
        if(this.depth(x,z)<.16){x=1.1;z=1.1;}
        const floor=this.ground(x,z)+.075, ceiling=this.waterY-.068;
        const a=this.random()*TAU;
        this.fish.push({x,y:lerp(floor,ceiling,.28+.54*this.random()),z,
          vx:.23*Math.cos(a), vy:0, vz:.23*Math.sin(a), yaw:-a, kind,
          phase:this.random()*TAU, scare:0, index:i});
      }
      for(let i=0;i<3;i++) {
        const x=.42+i*.51,z=1.17+.18*Math.sin(i*2);
        this.rays.push({x,y:this.ground(x,z)+.12,z,vx:.22,vy:0,vz:.05,yaw:0,kind:i,
          phase:this.random()*TAU,scare:0,index:i});
      }
    }
    grid(array,x,z) {
      const u=clamp((x+HALF)/DX-.5,0,N-1),v=clamp((z+HALF)/DX-.5,0,N-1);
      const ix=Math.min(N-2,Math.floor(u)),iz=Math.min(N-2,Math.floor(v));
      const i=iz*N+ix,a=u-ix,b=v-iz;
      return lerp(lerp(array[i],array[i+1],a),lerp(array[i+N],array[i+N+1],a),b);
    }
    sample(x,z){return this.waterY+this.grid(this.height,x,z);}
    ground(x,z){return this.grid(this.bottom,x,z);}
    depth(x,z){return Math.max(0,this.sample(x,z)-this.ground(x,z));}
    setTilt(x,z) {
      this.targetTiltX=clamp(Number.isFinite(x)?x:0,-.20,.20);
      this.targetTiltZ=clamp(Number.isFinite(z)?z:0,-.20,.20);
    }
    updateDepth(){
      this._tideAt=this.tide;
      const d=this.waterDepth;
      for(let i=0;i<d.length;i++) d[i]=Math.max(0,this.waterY-this.bottom[i]);
      for(let row=0;row<N;row++){
        const i=row*N, e=row*(N+1);
        for(let x=1;x<N;x++){
          const a=d[i+x-1],b=d[i+x];
          this.edgeX[e+x]=Math.min(a,b)>.018?(a+b)*.5:0;
        }
      }
      for(let z=1;z<N;z++){
        const i=z*N;
        for(let x=0;x<N;x++){
          const a=d[i+x-N],b=d[i+x];
          this.edgeZ[i+x]=Math.min(a,b)>.018?(a+b)*.5:0;
        }
      }
    }
    pulse(x,z,r,amplitude,bubbles=0,dx=0,dz=0) {
      const gx=(x+HALF)/DX-.5,gz=(z+HALF)/DX-.5,range=r*2.2/DX;
      const l=Math.max(1,Math.floor(gx-range)),rgt=Math.min(N-2,Math.ceil(gx+range));
      const top=Math.max(1,Math.floor(gz-range)),end=Math.min(N-2,Math.ceil(gz+range));
      const size=(DX/r)**2;
      let core=0, rim=0;
      for(let iz=top;iz<=end;iz++) {
        const rz=(iz-gz)**2;
        for(let ix=l;ix<=rgt;ix++) {
          if(this.waterDepth[iz*N+ix]<.025)continue;
          const d=((ix-gx)**2+rz)*size;
          if(d>4.84)continue;
          const weight=Math.exp(-d);
          core+=Math.max(0,1-d)*weight;
          rim+=Math.max(0,d-1)*weight;
        }
      }
      if(core<.001 || rim<.001)return;
      const normal=core/rim;
      for(let iz=top;iz<=end;iz++){
        const rz=(iz-gz)**2;
        for(let ix=l;ix<=rgt;ix++){
          const i=iz*N+ix;
          if(this.waterDepth[i]<.025)continue;
          const d=((ix-gx)**2+rz)*size;
          if(d>4.84)continue;
          const w=Math.exp(-d),shape=d<1?(d-1)*w:(d-1)*w*normal;
          this.height[i]+=amplitude*shape;
          this.foam[i]=Math.min(1,this.foam[i]+bubbles*w);
          const fx=iz*(N+1)+ix;
          this.u[fx]+=dx*w*this.edgeX[fx];
          this.v[i]+=dz*w*this.edgeZ[i];
        }
      }
    }
    scare(x,z,amount=1,radius=.85) {
      if(this.fears.length>=12)this.fears.shift();
      this.fears.push({x,z,amount,radius,end:this.time+.84});
      for(const school of [this.fish,this.rays]) for(const f of school){
        const xx=f.x-x,zz=f.z-z,dd=xx*xx+zz*zz;
        if(dd>radius*radius||dd<.00001)continue;
        const d=Math.sqrt(dd),n=amount*(1-d/radius);
        f.vx+=xx/d*n*.67;f.vz+=zz/d*n*.67;
        f.scare=Math.max(f.scare,n);
      }
    }
    stir(x,z,dx=0,dz=0,strength=1) {
      if(this.paused||Math.abs(x)>HALF||Math.abs(z)>HALF||this.depth(x,z)<.03)return false;
      const push=clamp(strength,0,2);
      this.pulse(x,z,.147,.101*push,.57*push,clamp(dx,-1,1)*.23,clamp(dz,-1,1)*.23);
      this.scare(x,z,push,.83);
      if(push>.7&&this.random()>.45)this.splash(x,z,3,push*.57);
      return true;
    }
    splash(x,z,count,power=1) {
      this.scare(x,z,.42+power*.43,.56+power*.33);
      const y=this.sample(x,z);
      const max=Math.min(count,146-this.spray.length);
      for(let i=0;i<max;i++) {
        const theta=this.random()*TAU,kind=i%4===0?1:0;
        const v=(.13+this.random()*.90)*power, r=this.random()*.10;
        this.spray.push({x:x+r*Math.cos(theta),y:y+(kind?-.09:.028),z:z+r*Math.sin(theta),
          vx:Math.cos(theta)*v,vy:kind?.16+this.random()*.16:(.45+this.random()*1.15)*power,
          vz:Math.sin(theta)*v,age:0,lifetime:kind?.45+this.random()*.57:.30+this.random()*.48,
          kind,size:(.019+this.random()*.030)*(.70+power*.33)});
      }
    }
    feed(x=.78,z=1.18) {
      if(!Number.isFinite(x)||!Number.isFinite(z))return;
      x=clamp(x,-2.16,2.16);z=clamp(z,-2.16,2.16);
      if(this.depth(x,z)<.20){x=.87;z=1.10;}
      for(let i=0;i<16;i++){
        if(this.food.length>=112)this.food.shift();
        const a=(TAU*i/16)+.35*this.random(),r=.055+this.random()*.36;
        const cx=clamp(x+Math.cos(a)*r,-2.4,2.4),cz=clamp(z+Math.sin(a)*r,-2.4,2.4);
        this.food.push({x:cx,y:this.sample(cx,cz)+.020,z:cz,age:0,
          floatFor:.88+.64*this.random(),sink:.063+this.random()*.061,
          vx:.05*Math.cos(a),vz:.05*Math.sin(a),size:.023+this.random()*.022});
      }
    }
    addRing(x,z) {
      if(this.rings.length>=18){
        const i=this.rings.findIndex(r=>r!==this.held);
        if(i>=0)this.rings.splice(i,1);
      }
      const kind=(this.nextId-1)%3;
      const coords=[[-.97,1.47],[-.55,.88],[.23,1.91]];
      const rand=this.random()-.5;
      x=Number.isFinite(x)?x:coords[kind][0]+rand*.29;
      z=Number.isFinite(z)?z:coords[kind][1]+rand*.26;
      x=clamp(x,-2.30,2.30);z=clamp(z,-2.30,2.30);
      const radius=.188+.017*this.random();
      const ring={x,y:this.sample(x,z)+.12,z,yaw:this.random()*TAU,vx:0,vy:0,vz:0,
        pitch:0,roll:0,kind,radius,id:this.nextId++,mode:"float"};
      this.rings.push(ring);this.updateFloatingCount();
      if(!this.paused) this.pulse(x,z,.098,.022,.19);
      return ring;
    }
    pickRing(x,z,reach=.41) {
      let nearest=null,best=reach*reach;
      for(const r of this.rings){
        const d=(r.x-x)**2+(r.z-z)**2;
        if(d<best){nearest=r;best=d;}
      }
      return nearest;
    }
    beginGrab(x,z,y) {
      const r=this.pickRing(x,z);
      if(!r)return false;
      this.held=r;r.mode="held";r.vx=0;r.vy=0;r.vz=0;
      this.dragGrab(x,z,y);
      this.updateFloatingCount();
      return true;
    }
    dragGrab(x,z,y) {
      const r=this.held;
      if(!r)return;
      r.x=clamp(x,-2.4,2.4);r.z=clamp(z,-2.4,2.4);
      const floor=this.surfaceForRing(r.x,r.z);
      r.y=clamp(Number.isFinite(y)?y:floor+.25,floor+.13,3.48);
      r.pitch=0;r.roll=0;
    }
    releaseGrab(vx=0,vz=0,vy=.24) {
      if(!this.held)return false;
      const r=this.held;
      r.vx=clamp(vx,-2.40,2.40);r.vz=clamp(vz,-2.40,2.40);r.vy=clamp(vy,-1,2.2);
      r.mode="air";this.held=null;this.updateFloatingCount();
      return true;
    }
    surfaceForRing(x,z){
      const platform=window.AtollModels?.platformHeight?.(x,z);
      return Math.max(this.sample(x,z),this.ground(x,z),Number.isFinite(platform)?platform:0);
    }
    updateFloatingCount(){
      this.stats.floating=this.rings.reduce((total,r)=>total+(r.mode==="float"?1:0),0);
    }
    commandPlane(){
      const p=this.plane;
      if(p.phase==="waiting")p.phaseTime=segments[0][1];
      else p.early=true;
    }
    enterPlanePhase(i) {
      const p=this.plane;
      p.phaseIndex=i; p.phase=segments[i][0];p.phaseTime=0;
      if(i===0)p.early=false;
      if(p.phase==="splashdown"){
        this.stats.landings++;
        this.pulse(-.43,runway,.218,.19,1.32,.12,0);
        this.splash(-.43,runway,28,1.22);
      }
    }
    advancePlane(dt) {
      const p=this.plane,i=p.phaseIndex,t0=segments[i][1];
      const faster=p.early?(p.wet?1.65:2.55):1;
      p.phaseTime+=dt*faster;
      if(p.phaseTime>=t0)this.enterPlanePhase((i+1)%segments.length);
      const t=p.phaseTime/segments[p.phaseIndex][1],s=smooth(0,1,t);
      const oldX=p.x, oldY=p.y, oldZ=p.z;
      let pose, yaw, airY, airPitch=0, roll=0;
      p.wet=false;
      switch(p.phase) {
        case "waiting":
          pose={x:moor[0],z:moor[1]};
          yaw=dockHeading;
          p.wet=true;
          break;
        case "turn":
          pose={x:moor[0],z:moor[1]};
          yaw=dockHeading+s*Math.PI;
          p.wet=true;
          break;
        case "taxiOut":
          pose=bezier(taxiOut,s);
          p.wet=true;
          break;
        case "takeoff":
          pose={x:lerp(-1.94,.66,t**1.36),z:runway,dx:1,dz:0};
          airPitch=smooth(.62,1,t)*.15;
          p.wet=true;
          break;
        case "climb":
          pose={x:lerp(.66,3.08,t),z:runway,dx:1,dz:0};
          airY=lerp(this.waterY+.108,3.12,s);
          airPitch=.16*Math.sin(.11+Math.PI*t)*(.95-.22*t);
          break;
        case "circuit": {
          const n=t*3, k=Math.min(2,Math.floor(n)), u=n-k;
          pose=bezier(orbit[k],u);
          airY=3.12+.085*Math.sin(t*TAU);
          roll=k===1?0:-.42*Math.sin(u*Math.PI);
          break;
        }
        case "approach":
          pose={x:lerp(-2.69,-.43,t),z:runway,dx:1,dz:0};
          airY=lerp(3.12,this.sample(pose.x,pose.z)+.113,s);
          airPitch=-.17*Math.sin(t*Math.PI)+.06*smooth(.76,1,t);
          break;
        case "splashdown":
          pose={x:lerp(-.43,.19,t),z:runway,dx:1,dz:0};
          airPitch=.115*Math.sin(t*TAU)*Math.exp(-t);
          p.wet=true;
          break;
        case "rollout":
          pose={x:lerp(.19,1.95,1-(1-t)**1.54),z:runway,dx:1,dz:0};
          p.wet=true;
          break;
        case "turnBack":
          pose={x:1.95,z:runway};
          yaw=Math.atan2(-.01,-1.41)*s;
          p.wet=true;
          break;
        default:
          pose=bezier(taxiBack,s);
          p.wet=true;
      }
      p.x=pose.x;p.z=pose.z;
      if(!Number.isFinite(yaw))yaw=Math.atan2(-pose.dz,pose.dx);
      setHeading(p,yaw);
      p.speed=Math.hypot(p.x-oldX,p.z-oldZ)/dt;
      if(p.wet){
        const fx=Math.cos(p.yaw),fz=-Math.sin(p.yaw),sx=-fz,sz=fx;
        const sample=(a,b)=>this.sample(p.x+fx*a+sx*b,p.z+fz*a+sz*b);
        const a=sample(.229,.18),b=sample(.229,-.18),c=sample(-.229,.18),d=sample(-.229,-.18);
        const target=(a+b+c+d)*.25+.108;
        p.y=lerp(p.y,target,.61);
        p.pitch=lerp(p.pitch,clamp(Math.atan2((a+b-c-d)*.50,.458)+airPitch,-.22,.24),.44);
        p.roll=lerp(p.roll,clamp(-Math.atan2((a+c-b-d)*.50,.36),-.25,.25),.46);
        p.floats=[
          {x:p.x+sx*.18+fx*.21,y:a,z:p.z+sz*.18+fz*.21},
          {x:p.x-sx*.18+fx*.21,y:b,z:p.z-sz*.18+fz*.21},
          {x:p.x+sx*.18-fx*.21,y:c,z:p.z+sz*.18-fz*.21},
          {x:p.x-sx*.18-fx*.21,y:d,z:p.z-sz*.18-fz*.21}
        ];
        this.wakeClock+=dt;
        if(p.phase!=="waiting"&&p.speed>.085&&this.wakeClock>=.048){
          this.wakeClock=0;
          const wake=clamp(p.speed*.26,.11,1);
          for(const sign of [-1,1]){
            const x=p.x+sx*.180*sign-fx*.195,z=p.z+sz*.180*sign-fz*.195;
            this.pulse(x,z,.085,.031*wake,.43*wake,fx*.11*wake,fz*.11*wake);
            if(wake>.32&&this.random()>.29)this.splash(x,z,2,wake*.65);
          }
          this.scare(p.x,p.z,.32+.40*wake,.63);
        }
      }else{
        p.y=airY;
        p.pitch=lerp(p.pitch,airPitch,.18);
        p.roll=lerp(p.roll,roll,.20);
        p.floats=[];
      }
      p.verticalSpeed=(p.y-oldY)/dt;
      p.propellers=(p.propellers+dt*(p.phase==="waiting"?11:p.wet?49:87))%TAU;
      if(p.phaseIndex===0)p.progress=0;
      else{
        let elapsed=p.phaseTime,total=0;
        for(let j=1;j<segments.length;j++){
          total+=segments[j][1];
          if(j<p.phaseIndex)elapsed+=segments[j][1];
        }
        p.progress=elapsed/total;
      }
    }
    fluid(dt) {
      if(this._tideAt!==this.tide)this.updateDepth();
      const h=this.height,u=this.u,v=this.v,p=this.pressure,dx=this.edgeX,dz=this.edgeZ,dep=this.waterDepth;
      const damp=clamp(this.damping,0,1), hard=clamp(this.hardness,0,1);
      const grav=5.40+1.38*hard, factor=dt/DX, coeff=grav*factor;
      const loss=Math.exp(-dt*(1.10+3.3*damp));
      const tension=.006+.012*hard;
      this.tiltX+=(this.targetTiltX-this.tiltX)*Math.min(1,dt*8);
      this.tiltZ+=(this.targetTiltZ-this.tiltZ)*Math.min(1,dt*8);
      const tx=this.tiltX*DX*.115,tz=this.tiltZ*DX*.115;
      for(let z=0;z<N;z++){
        const base=z*N;
        for(let x=0;x<N;x++){
          const i=base+x, center=h[i];
          const a=x>0&&dep[i-1]>.018?h[i-1]:center;
          const b=x<N-1&&dep[i+1]>.018?h[i+1]:center;
          const c=z>0&&dep[i-N]>.018?h[i-N]:center;
          const d=z<N-1&&dep[i+N]>.018?h[i+N]:center;
          p[i]=center+tension*(4*center-a-b-c-d);
        }
      }
      for(let row=0;row<N;row++){
        const base=row*N,e=row*(N+1);
        for(let x=1;x<N;x++){
          const i=base+x,f=e+x;
          u[f]=dx[f]>0?(u[f]+coeff*dx[f]*(p[i-1]-p[i]+tx))*loss:0;
        }
      }
      for(let row=1;row<N;row++){
        const base=row*N;
        for(let x=0;x<N;x++){
          const i=base+x;
          v[i]=dz[i]>0?(v[i]+coeff*dz[i]*(p[i-N]-p[i]+tz))*loss:0;
        }
      }
      const foam=this.foam,fade=Math.exp(-dt*(1.62+damp*1.74));
      for(let z=0;z<N;z++){
        const base=z*N,e=z*(N+1);
        for(let x=0;x<N;x++){
          const i=base+x,k=e+x;
          if(dep[i]<.018){h[i]=0;foam[i]=0;continue;}
          const delta=factor*(u[k]-u[k+1]+v[i]-v[i+N]);
          const nh=h[i]+delta;
          h[i]=clamp(nh,-Math.min(.29,dep[i]*.81),.29);
          const shore=dep[i]<.098&&Math.abs(delta)>.0015 ? Math.min(.48,Math.abs(delta)*22):0;
          const crest=nh>.045?Math.max(0,delta-.0019)*4:0;
          foam[i]=Math.min(1,Math.max(foam[i]*fade+crest,shore));
        }
      }
    }
    updateFood(dt){
      for(let i=this.food.length-1;i>=0;i--){
        const f=this.food[i];f.age+=dt;
        if(f.age>25){this.food.splice(i,1);continue;}
        f.x=clamp(f.x+f.vx*dt,-2.47,2.47);
        f.z=clamp(f.z+f.vz*dt,-2.47,2.47);
        if(f.age<f.floatFor) f.y=this.sample(f.x,f.z)+.016;
        else f.y=Math.max(this.ground(f.x,f.z)+.043,f.y-dt*f.sink);
      }
    }
    updateRings(dt){
      for(const r of this.rings){
        if(r===this.held)continue;
        const floor=this.surfaceForRing(r.x,r.z), water=this.sample(r.x,r.z);
        const previous=r.mode;
        if(r.mode==="air"){
          r.vy-=dt*5.9;
          r.x+=r.vx*dt;r.z+=r.vz*dt;r.y+=r.vy*dt;
          if(r.y<=floor+.094){
            r.y=floor+.094;
            r.mode=floor>water+.019?"rest":"float";
            if(r.mode==="float"){
              this.pulse(r.x,r.z,.134,.036,.43);
              this.splash(r.x,r.z,7,.38);
            }
            r.vy=0;r.vx*=.32;r.vz*=.32;
          }
        } else {
          r.mode=floor>water+.018?"rest":"float";
          if(r.mode==="float"){
            const p=this.plane,d=(r.x-p.x)**2+(r.z-p.z)**2;
            if(p.wet&&p.speed>.19&&d<.46**2&&d>.0001){
              const mag=(.46-Math.sqrt(d))*dt*6.0;
              r.vx+=(r.x-p.x)*mag/Math.sqrt(d);r.vz+=(r.z-p.z)*mag/Math.sqrt(d);
            }
            const a=this.sample(r.x-.15,r.z),b=this.sample(r.x+.15,r.z);
            const c=this.sample(r.x,r.z-.15),d2=this.sample(r.x,r.z+.15);
            r.pitch=lerp(r.pitch,clamp((b-a)*2.1,-.17,.17),.18);
            r.roll=lerp(r.roll,clamp((c-d2)*2.1,-.17,.17),.18);
            r.vx+=(a-b)*dt*.26;r.vz+=(c-d2)*dt*.26;
            if(this.fps120%12===0 && (Math.abs(r.vx)+Math.abs(r.vz))>.035){
              this.pulse(r.x,r.z,.086,.010,.075);
            }
          }else {
            r.pitch*=.8;r.roll*=.8;
          }
          r.y=lerp(r.y,floor+.095,clamp(dt*15,0,1));
          const decay=r.mode==="float"?.989:.92;
          r.vx*=decay;r.vz*=decay;
          r.x+=r.vx*dt;r.z+=r.vz*dt;
          r.yaw+=(r.vx-r.vz)*dt*.52;
        }
        const boundary=HALF-r.radius-.014;
        if(r.x>boundary||r.x< -boundary)r.vx*=-.21;
        if(r.z>boundary||r.z< -boundary)r.vz*=-.21;
        r.x=clamp(r.x,-boundary,boundary);r.z=clamp(r.z,-boundary,boundary);
        if(previous!==r.mode)this.updateFloatingCount();
      }
    }
    updateSpray(dt){
      for(let i=this.spray.length-1;i>=0;i--){
        const p=this.spray[i];
        p.age+=dt;
        p.x+=p.vx*dt;p.z+=p.vz*dt;p.y+=p.vy*dt;
        if(!p.kind)p.vy-=dt*4.85;
        if(p.age>=p.lifetime||Math.abs(p.x)>2.53||Math.abs(p.z)>2.53){
          this.spray.splice(i,1);
          continue;
        }
        const h=this.sample(p.x,p.z);
        if((p.kind&&p.y>h+.016)||(!p.kind&&p.y<h&&p.age>.13)){
          this.spray.splice(i,1);
          if(!p.kind&&Math.abs(p.vy)>.46)this.pulse(p.x,p.z,.056,.005,.11);
        }
      }
    }
    swims(list,dt,rays) {
      for(const f of list){
        let steerX=.042*Math.cos(this.time*.67+f.phase),steerZ=.042*Math.sin(this.time*.51+f.phase);
        let steerY=.021*Math.sin(this.time*.98+f.phase);
        if(!rays){
          let neighbors=0,ax=0,az=0,cx=0,cz=0;
          for(const g of list){
            if(g===f||g.kind!==f.kind)continue;
            const x=g.x-f.x,z=g.z-f.z,d=x*x+z*z;
            if(d>.83**2||d<.00001)continue;
            neighbors++;ax+=g.vx;az+=g.vz;cx+=x;cz+=z;
            if(d<.23**2){
              steerX-=x*(.10/d);steerZ-=z*(.10/d);
            }
          }
          if(neighbors){
            steerX+=(.54*cx+.44*ax)/neighbors-.44*f.vx;
            steerZ+=(.54*cz+.44*az)/neighbors-.44*f.vz;
          }
        }else{
          const angle=this.time*.24+f.index*2.18;
          const tx=.74+Math.cos(angle)*.76,tz=1.02+Math.sin(angle)*.79;
          steerX+=(tx-f.x)*.38;steerZ+=(tz-f.z)*.38;
        }
        let meal=-1,closest=rays?1.32**2:2.80**2;
        if(f.scare<.30){
          for(let i=0;i<this.food.length;i++){
            const q=this.food[i],x=q.x-f.x,y=q.y-f.y,z=q.z-f.z,d=x*x+z*z+y*y*.73;
            if(d<closest&&this.depth(q.x,q.z)>.15){meal=i;closest=d;}
          }
        }
        if(meal>=0){
          const q=this.food[meal],dx=q.x-f.x,dz=q.z-f.z;
          const r=Math.sqrt(closest)||.02;
          steerX+=dx/r*(rays?1.50:2.05);
          steerZ+=dz/r*(rays?1.50:2.05);
          steerY+=clamp((q.y-f.y)*3.5,-1.5,1.5);
          if(r<(rays?.19:.109)||((dx*dx+dz*dz)<.011&&q.age<q.floatFor&&q.y-f.y<.13)){
            this.food.splice(meal,1);this.stats.fed++;
          }
        }
        f.scare*=Math.exp(-dt*2.83);
        for(const panic of this.fears){
          if(panic.end<=this.time)continue;
          const xx=f.x-panic.x, zz=f.z-panic.z,dd=xx*xx+zz*zz;
          if(dd<.0001||dd>panic.radius**2)continue;
          const mod=panic.amount*(1-Math.sqrt(dd)/panic.radius)*(panic.end-this.time)*2.3;
          steerX+=xx*mod;steerZ+=zz*mod;
        }
        const margin=rays?2.13:2.28;
        if(Math.abs(f.x)>margin-.29)steerX-=Math.sign(f.x)*2.4;
        if(Math.abs(f.z)>margin-.29)steerZ-=Math.sign(f.z)*2.4;
        const anticipateX=f.x+f.vx*.33,anticipateZ=f.z+f.vz*.33;
        if(this.depth(anticipateX,anticipateZ)<(rays?.255:.158)){
          steerX+=(1.09-f.x)*2.85;
          steerZ+=(1.04-f.z)*2.85;
        }
        const slip=rays?.983:.988;
        f.vx=(f.vx+steerX*dt)*slip;f.vz=(f.vz+steerZ*dt)*slip;
        const speed=Math.hypot(f.vx,f.vz);
        const max=(rays?.36:.52)+f.scare*.61+(meal>=0?.25:0);
        if(speed>max){f.vx*=max/speed;f.vz*=max/speed;}
        if(speed<.09&&meal<0){
          const a=f.phase+this.time*.34;
          f.vx+=Math.cos(a)*dt*.26;f.vz+=Math.sin(a)*dt*.26;
        }
        const x=clamp(f.x+f.vx*dt,-margin,margin),z=clamp(f.z+f.vz*dt,-margin,margin);
        const enough=this.depth(x,z)>=(rays?.198:.150);
        if(enough){f.x=x;f.z=z;}
        else{
          f.vx+=(1.02-f.x)*dt*2.0;
          f.vz+=(1.10-f.z)*dt*2.0;
        }
        const low=this.ground(f.x,f.z)+(rays?.115:.071), high=this.sample(f.x,f.z)-(rays?.100:.065);
        if(high<low+.004){
          f.x=lerp(f.x,1.1,.044);f.z=lerp(f.z,1.1,.044);
          f.y=(this.ground(f.x,f.z)+this.sample(f.x,f.z))*.5;
        }else{
          if(rays&&meal<0)steerY+=(low+.026-f.y)*4.7;
          f.vy=(f.vy+dt*steerY)*.93;
          f.y=clamp(f.y+f.vy*dt,low,high);
        }
        if(speed>.038)f.yaw+=deltaAngle(Math.atan2(-f.vz,f.vx),f.yaw)*.115;
        f.phase+=(rays?3.4:8.1)*dt*(.87+speed*.58);
      }
    }
    step(dt) {
      if(this.paused)return 0;
      const start=performance.now();
      this._acc+=clamp(dt,0,.085);
      let steps=0,totalFluid=0;
      while(this._acc>=FIXED-1e-8 && steps<11){
        this._acc=Math.max(0,this._acc-FIXED);
        this.time+=FIXED;this.fps120++;
        this.advancePlane(FIXED);
        const t=performance.now();
        this.fluid(FIXED);
        totalFluid+=performance.now()-t;
        this.updateFood(FIXED);
        this.swims(this.fish,FIXED,false);this.swims(this.rays,FIXED,true);
        this.updateRings(FIXED);this.updateSpray(FIXED);
        for(let i=this.fears.length-1;i>=0;i--)if(this.fears[i].end<=this.time)this.fears.splice(i,1);
        steps++;
      }
      this.lastFluidMs=totalFluid;
      this.lastStepMs=performance.now()-start;
      return steps;
    }
    rms() {
      let sum=0;
      for(const h of this.height)sum+=h*h;
      return Math.sqrt(sum/this.height.length);
    }
    maxFoam() {
      let max=0;for(const f of this.foam)if(f>max)max=f;
      return max;
    }
  }
  Object.assign(AtollSim,{N,SIZE,HALF,SEA,DX,FIXED,ISLAND,REEFS,terrain});
  window.AtollSim=AtollSim;
})();
