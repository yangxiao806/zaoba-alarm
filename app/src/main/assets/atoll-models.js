(() => {
  "use strict";

  const TAU = Math.PI * 2;
  const MAT = { matte:0,wood:1,straw:2,glass:3,sand:4,light:5,metal:6,tail:7,wing:8,prop:9,leaf:10 };
  const trim = 0xe1c99b, wood = 0x9d7146, plank = 0xc99b64, reed = 0xb68a52;
  const linear = (a,b,t) => a+(b-a)*t;
  const cap = (v,lo,hi) => Math.max(lo,Math.min(hi,v));
  const sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const norm = (x,y,z) => {
    const n = Math.hypot(x,y,z)||1;
    return [x/n,y/n,z/n];
  };
  const blend = (a,b,w) => {
    w=cap(w,0,1);
    return (Math.round(linear(a>>16&255,b>>16&255,w))<<16) |
      (Math.round(linear(a>>8&255,b>>8&255,w))<<8) | Math.round(linear(a&255,b&255,w));
  };
  const shade = (a,w) => blend(a,w<0?0x211a14:0xfff8db,Math.abs(w));
  function random(seed) {
    let state=seed;
    return () => {state=(Math.imul(1664525,state)+1013904223)|0;return (state>>>0)/4294967296;};
  }
  class Mesh {
    constructor(){this.data=[];}
    vertex(p,n,c,m,w,a){
      this.data.push(p[0],p[1],p[2],n[0],n[1],n[2],(c>>16&255)/255,(c>>8&255)/255,(c&255)/255,a,m,w);
    }
    tri(a,b,c,color,material=0,weight=0,normals,alpha=1){
      let n=normals;
      if(!n){
        const v=cross(sub(b,a),sub(c,a)), length=Math.hypot(...v);
        if(length<1e-9)return;
        n=Array(3).fill(v.map(value=>value/length));
      }
      const w=typeof weight==='number'?[weight,weight,weight]:weight;
      const colors=typeof color==='number'?[color,color,color]:color;
      this.vertex(a,n[0],colors[0],material,w[0],alpha);
      this.vertex(b,n[1],colors[1],material,w[1],alpha);
      this.vertex(c,n[2],colors[2],material,w[2],alpha);
    }
    quad(a,b,c,d,col,mat=0,w=0,alpha=1){
      const s=typeof w==='number'?[w,w,w,w]:w;
      const k=typeof col==='number'?[col,col,col,col]:col;
      this.tri(a,b,c,[k[0],k[1],k[2]],mat,[s[0],s[1],s[2]],undefined,alpha);
      this.tri(a,c,d,[k[0],k[2],k[3]],mat,[s[0],s[2],s[3]],undefined,alpha);
    }
    box(x,y,z,w,h,d,color,mat=0,weight=0){
      const a=x-w/2,b=x+w/2,p=y-h/2,q=y+h/2,k=z-d/2,l=z+d/2;
      this.quad([a,q,k],[a,q,l],[b,q,l],[b,q,k],color,mat,weight);
      this.quad([a,p,l],[a,p,k],[b,p,k],[b,p,l],shade(color,-.17),mat,weight);
      this.quad([a,p,l],[b,p,l],[b,q,l],[a,q,l],color,mat,weight);
      this.quad([b,p,k],[a,p,k],[a,q,k],[b,q,k],color,mat,weight);
      this.quad([a,p,k],[a,p,l],[a,q,l],[a,q,k],color,mat,weight);
      this.quad([b,p,l],[b,p,k],[b,q,k],[b,q,l],color,mat,weight);
    }
    beam(a,b,ra,rb,color,mat=0,segments=6,start=0,end=0,close=true){
      const axis=norm(...sub(b,a));
      const across=norm(...cross(axis,Math.abs(axis[1])>.82?[0,0,1]:[0,1,0]));
      const other=cross(across,axis);
      const side=(p,r,t)=>p.map((value,i)=>value+r*(across[i]*Math.cos(t)+other[i]*Math.sin(t)));
      for(let i=0;i<segments;i++){
        const t0=i*TAU/segments,t1=(i+1)*TAU/segments;
        const a0=side(a,ra,t0),a1=side(a,ra,t1),b0=side(b,rb,t0),b1=side(b,rb,t1);
        this.quad(a1,a0,b0,b1,shade(color,.060*Math.sin(t0)),mat,[start,start,end,end]);
        if(close){
          this.tri(a,a0,a1,color,mat,start);
          this.tri(b,b1,b0,color,mat,end);
        }
      }
    }
    ellipsoid(x,y,z,rx,ry,rz,color,mat=0,lon=9,lat=5,w=0){
      const vertex=(j,i)=>{
        const p=j*Math.PI/lat,t=i*TAU/lon;
        const a=Math.cos(t)*Math.sin(p),b=Math.cos(p),c=Math.sin(t)*Math.sin(p);
        return [[x+rx*a,y+ry*b,z+rz*c], norm(a/rx,b/ry,c/rz)];
      };
      for(let j=0;j<lat;j++){
        for(let i=0;i<lon;i++){
          const [p,np]=vertex(j,i),[q,nq]=vertex(j,i+1),[r,nr]=vertex(j+1,i+1),[s,ns]=vertex(j+1,i);
          const col=shade(color,(i%3-1)*.030);
          if(j>0)this.tri(p,q,r,col,mat,w,[np,nq,nr]);
          if(j<lat-1)this.tri(p,r,s,col,mat,w,[np,nr,ns]);
        }
      }
    }
    mount(source,x,y,z,yaw=0){
      const c=Math.cos(yaw),s=Math.sin(yaw);
      const d=source.data;
      for(let i=0;i<d.length;i+=12){
        this.data.push(x+c*d[i]+s*d[i+2],y+d[i+1],z-s*d[i]+c*d[i+2],
          c*d[i+3]+s*d[i+5],d[i+4],-s*d[i+3]+c*d[i+5],d[i+6],d[i+7],d[i+8],d[i+9],d[i+10],d[i+11]);
      }
    }
    finish(){return new Float32Array(this.data);}
  }

  const span = 5.2, edge=span/2;
  const bridge = {x:-1.02,z:-.98,endX:2.06,endZ:-.67,y:1.495};
  const airport = {x:-1.88,z:-.205,y:1.411,w:1.055,d:.415};
  const pavilion = {x:-1.41,z:-1.53};
  function bridgePoint(t) {
    return [linear(bridge.x,bridge.endX,t),linear(bridge.z,bridge.endZ,t)];
  }
  function villaPoints(){
    return [
      [.126,1],[.306,-1],[.472,1],[.635,-1],[.803,1]
    ].map(([t,side],i)=>{
      const [x,z]=bridgePoint(t);
      return {x:x+.08*side,z:z+(.57+(i%2)*.028)*side,side,y:1.51,w:.63,d:.60,t,large:false};
    }).concat([{x:2.02,z:-.78,side:1,y:1.52,w:.90,d:.80,t:1,large:true}]);
  }
  const villas=villaPoints();
  const solidAt = (x,z,box) => Math.abs(x-box.x)<box.w/2 && Math.abs(z-box.z)<box.d/2;
  function platformHeight(x,z){
    for(const villa of villas)if(solidAt(x,z,villa))return villa.y+.020;
    if(solidAt(x,z,airport))return airport.y+.020;
    const t=(x-bridge.x)/(bridge.endX-bridge.x);
    if(t>=0&&t<=1&&Math.abs(z-bridgePoint(t)[1])<.099)return bridge.y+.016;
    if(Math.abs(x+1.92)<.069&&z>-.92&&z<-.23)return 1.445;
    for(const v of villas){
      const [vx,vz]=bridgePoint(v.t);
      if(Math.abs(x-(vx+v.x)/2)<.068 && z>Math.min(vz,v.z) && z<Math.max(vz,v.z))return 1.504;
    }
    return 0;
  }

  function terrainMesh(terrain){
    const m=new Mesh(), grids=56, step=span/grids;
    const at=(i,j)=>[-edge+i*step,terrain(-edge+i*step,-edge+j*step),-edge+j*step];
    const sand=(p)=>{
      const x=p[0], y=p[1],z=p[2], blueHole=cap((1.01-y)*1.36,0,1), dry=cap((y-1.22)*3.05,0,1);
      const grains=(Math.sin(x*46.17+z*30.82)*Math.cos(z*38.7-x*28.4))*.043;
      const sandBands=Math.sin(x*7.1+z*12.4+Math.sin(x*2.2))*Math.sin(z*9.1)*.062;
      const grass=cap((y-1.44)*3.0+Math.sin(z*8+x*10)*.135,0,1);
      const base=blend(blend(0xdaca9c,0x9ad0c5,blueHole),0xffe5b9,dry);
      return shade(blend(base,0x98a071,grass*.48),grains+sandBands);
    };
    for(let i=0;i<grids;i++)for(let j=0;j<grids;j++){
      const a=at(i,j),b=at(i,j+1),c=at(i+1,j+1),d=at(i+1,j);
      m.quad(a,b,c,d,[sand(a),sand(b),sand(c),sand(d)],MAT.sand);
    }
    const boundary=[
      (s,y)=>[s,y,edge],(s,y)=>[-s,y,-edge],(s,y)=>[edge,y,-s],(s,y)=>[-edge,y,s]
    ];
    const strata=[[0,.244,0x604132],[.244,.522,0xb77a51],[.522,.699,0xe3bc86],[.699,2,0xf5dcad]];
    for(const line of boundary){
      const rand=random(55+boundary.indexOf(line)*237);
      const upper=(s)=>{
        const [x,,z]=line(s,0);
        return terrain(x,z);
      };
      function seam(s,y){
        if(y===0)return 0;
        return y+.031*Math.sin(s*2.1+y*18)+.017*Math.sin(s*5.4+y*11)+.008*Math.sin(s*14+y*23);
      }
      for(let j=0;j<grids;j++){
        const a=-edge+j*step,b=a+step;
        for(const [lo,hi,c] of strata){
          const ua=upper(a),ub=upper(b);
          const a0=Math.min(seam(a,lo),ua),a1=Math.min(seam(a,hi),ua);
          const b0=Math.min(seam(b,lo),ub),b1=Math.min(seam(b,hi),ub);
          if(a1-a0<.001&&b1-b0<.001)continue;
          const shade0=shade(c,.11*Math.sin(a*11.3+hi*22)),shade1=shade(c,.11*Math.sin(b*11.3+hi*22));
          m.quad(line(a,a0),line(b,b0),line(b,b1),line(a,a1),[shade0,shade1,shade1,shade0],MAT.sand);
        }
        const t=a+rand()*step,y=.557+rand()*.128;
        const mid=line(t,y),vx=line(t+.025,y);
        if(y<upper(t)&&rand()>.27){
          const xx=cap(mid[0],-edge+.007,edge-.007),zz=cap(mid[2],-edge+.007,edge-.007);
          m.ellipsoid(xx,mid[1],zz,.009+Math.abs(vx[0]-mid[0]),.011+rand()*.012,
            .009+Math.abs(vx[2]-mid[2]),rand()>.2?0xf9e4c3:0xe7b8a1,MAT.sand,5,3);
        }
      }
    }
    m.quad([-edge,0,edge],[-edge,0,-edge],[edge,0,-edge],[edge,0,edge],0x55382b,MAT.sand);
    return m.finish();
  }

  function footbridge(m,a,b,width,stilt,terrain,y,widthAcross=width){
    const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
    const yaw=-Math.atan2(dz,dx),pieces=Math.ceil(length/.049), local=new Mesh();
    const rand=random(114+Math.ceil(length*1562));
    for(let i=0;i<pieces;i++){
      const s=length/pieces;
      local.box((i+.5)*s,0,0,.923*s,.034,widthAcross,shade(plank,(rand()-.5)*.31),MAT.wood);
      if(i%3===0){
        for(const sign of [-1,1])local.box((i+.5)*s,.018,widthAcross*.415*sign,s*.27,.005,.014,0x78593d,MAT.metal);
      }
    }
    for(const sign of [-1,1])local.box(length/2,-.024,sign*widthAcross*.38,length,.025,.024,wood,MAT.wood);
    m.mount(local,a[0],y,a[1],yaw);
    if(!stilt)return;
    const p=(t,s)=>[a[0]+dx*t-dz*s/length,a[1]+dz*t+dx*s/length];
    const count=Math.ceil(length/.30);
    for(let i=0;i<=count;i++)for(const side of [-1,1]){
      const [x,z]=p(i/count,side*widthAcross*.37),floor=terrain(x,z);
      m.beam([x,Math.min(y-.04,floor-.025),z],[x,y+.016,z],.019,.016,wood,MAT.wood,6,0,0,false);
    }
  }

  function lamp(m,x,y,z,scale=1){
    m.beam([x,y,z],[x,y+.105*scale,z],.012*scale,.011*scale,0x6e6a56,MAT.metal,5);
    m.box(x,y+.107*scale,z,.043*scale,.043*scale,.044*scale,0xffd88f,MAT.light);
    m.box(x,y+.136*scale,z,.050*scale,.017*scale,.048*scale,0x69593f,MAT.metal);
  }

  function roof(m,cx,topY,cz,w,d,h,roofColor=reed){
    const rX=w*.32;
    const a=[cx-w*.5,topY,cz-d*.5],b=[cx+w*.5,topY,cz-d*.5];
    const c=[cx+w*.5,topY,cz+d*.5],d0=[cx-w*.5,topY,cz+d*.5];
    const hL=[cx-rX,topY+h,cz],hR=[cx+rX,topY+h,cz];
    function skin(p,q,s,t,skew){
      const rand=random(811+skew);
      const along=(u,v)=>[linear(linear(p[0],q[0],u),linear(s[0],t[0],u),v),
        topY+h*v+(Math.sin(u*37.1+skew)*.003)*Math.sin(v*Math.PI),
        linear(linear(p[2],q[2],u),linear(s[2],t[2],u),v)];
      const n=Math.max(9,Math.round(Math.hypot(p[0]-q[0],p[2]-q[2])*31));
      const bands=[0,.22,.43,.65,.83,1];
      for(let i=0;i<n;i++){
        const col=shade(roofColor,(rand()-.5)*.35+.065*Math.cos(i*1.96));
        for(let j=0;j<bands.length-1;j++){
          const v0=bands[j],v1=bands[j+1],u0=i/n,u1=(i+1)/n;
          const a=along(u0,v0),b=along(u1,v0),c=along(u1,v1),d=along(u0,v1);
          m.quad(a,b,c,d,shade(col,j%2?.09:-.030),MAT.straw);
        }
      }
      m.beam(p,q,.011,.011,shade(roofColor,-.13),MAT.straw,5);
    }
    skin(b,a,hR,hL,1);
    skin(c,b,hR,hR,2);
    skin(d0,c,hL,hR,3);
    skin(a,d0,hL,hL,4);
    m.beam(hL,hR,.018,.018,shade(roofColor,.31),MAT.straw,6);
    for(const [p,q] of [[a,hL],[b,hR],[c,hR],[d0,hL]])m.beam(p,q,.008,.010,shade(roofColor,.22),MAT.straw,4);
  }

  function lounge(m,x,y,z,s=1,accent=0xcfe1d8){
    m.box(x,y+.020*s,z,.064*s,.016*s,.138*s,wood,MAT.wood);
    m.box(x,y+.034*s,z-.013*s,.058*s,.015*s,.110*s,0xf5e9d1);
    m.box(x,y+.045*s,z+.033*s,.059*s,.038*s,.035*s,accent);
    m.box(x,y+.060*s,z+.035*s,.044*s,.010*s,.029*s,0xfff0d4);
    for(const xx of [-.022,.022])for(const zz of [-.055,.052])m.box(x+xx*s,y+.010*s,z+zz*s,.010*s,.020*s,.011*s,wood,MAT.wood);
  }

  function ladder(m,x,z,y){
    for(const offset of [-.031,.031]){
      const v=x+offset;
      m.beam([v,y-.225,z+.053],[v,y+.057,z+.047],.005,.005,0xc1d1c6,MAT.metal,5);
      m.beam([v,y+.057,z+.047],[v,y+.079,z+.021],.005,.005,0xdbddd0,MAT.metal,5);
      m.beam([v,y+.079,z+.021],[v,y+.044,z-.008],.005,.005,0xdbddd0,MAT.metal,5);
      m.beam([v,y+.044,z-.008],[v,y+.007,z-.008],.005,.005,0xbfcec6,MAT.metal,5);
    }
    for(let i=0;i<6;i++)m.beam([x-.029,y-.205+i*.045,z+.052],[x+.029,y-.205+i*.045,z+.052],.0046,.0046,0xcbd8cc,MAT.metal,5);
  }

  function villa(m,v,terrain){
    const b=new Mesh(), taller=v.large;
    const w=v.w,d=v.d;
    const rand=random(Math.round((v.x+3)*504));
    const n=Math.ceil(d/.041);
    for(let i=0;i<n;i++)b.box(0,0,-d/2+(i+.5)*d/n,w,.035,d/n*.944,shade(plank,(rand()-.45)*.30),MAT.wood);
    for(const x of [-w*.43,w*.43])b.box(x,-.029,0,.045,.043,d*.96,wood,MAT.wood);
    for(const x of [-w*.384,w*.384])for(const z of [-d*.36,d*.34]){
      const tx=v.x+(v.side===1?x:-x),tz=v.z+(v.side===1?z:-z);
      b.beam([x,terrain(tx,tz)-v.y-.04,z],[x,.025,z],.023,.022,0x8c6943,MAT.wood);
    }
    const w0=w*.73,d0=d*.52,z0=-d*.112,bottom=.027,h=taller?.284:.222,wallTop=bottom+h;
    b.box(0,bottom+h/2,z0,w0,h,d0,0xe6cba0,MAT.wood);
    // Boards and framing follow the sea-facing glazing and both side windows.
    const face=z0+d0/2;
    for(const x of [-w0*.477,w0*.477])for(const z of [face+.011,z0-d0*.468])b.box(x,bottom+h/2,z,.029,h+.025,.029,0xc49c68,MAT.wood);
    for(const x of [-w0*.33,-w0*.113,w0*.114,w0*.332]){
      b.box(x,bottom+h*.48,face+.007,w0*.217,h*.78,.018,0xb5986c,MAT.wood);
      b.box(x,bottom+h*.475,face+.019,w0*.184,h*.69,.010,0x72afb0,MAT.glass);
      b.box(x-.014,bottom+h*.454,face+.026,.008,h*.43,.003,0xe5e6cd,MAT.glass);
      b.box(x,bottom+h*.679,face+.026,w0*.184,.007,.003,0xe8d7af,MAT.wood);
    }
    for(const side of [-1,1]){
      b.box(side*(w0*.5+.009),bottom+h*.56,z0,.021,h*.48,d0*.594,0x947755,MAT.wood);
      b.box(side*(w0*.5+.023),bottom+h*.56,z0,.011,h*.37,d0*.538,0x73aba7,MAT.glass);
      for(const z of [-d0*.12,d0*.12])b.box(side*(w0*.5+.031),bottom+h*.56,z0+z,.005,h*.388,.009,0xf3dfaf,MAT.wood);
    }
    for(let i=1;i<=4;i++)b.box(0,bottom+h*i/5,z0-d0*.5-.001,w0+.006,.004,.006,0xc2a377,MAT.wood);
    b.box(0,bottom+.013,face+.016,w0*.95,.022,.040,0xb99061,MAT.wood);
    roof(b,0,wallTop,z0,w0+.128,d0+.105,taller?.199:.156,taller?0xb38449:0xba9257);
    // Low rail posts separate the deck from the boat channel.
    for(const xx of [-w*.46,w*.46]){
      for(const zz of [-.42,-.09,.24,.44])b.box(xx,.056,zz*d,.017,.091,.023,0xe9cf9c,MAT.wood);
      b.box(xx,.108,.013*d,.020,.014,.86*d,0xe9cf9c,MAT.wood);
      b.box(xx,.057,.016*d,.006,.008,.86*d,0x9c7e61,MAT.metal);
    }
    const poolX=w*.161,poolZ=d*.359,poolW=w*.352,poolD=d*.190;
    b.box(poolX,.022,poolZ,poolW+.025,.017,poolD+.026,0xdad6ac,MAT.sand);
    b.box(poolX,.031,poolZ,poolW,.006,poolD,0x50c6c2,MAT.glass);
    b.box(poolX-.036,.035,poolZ+.024,poolW*.51,.004,.009,0x93d9ce,MAT.glass);
    lounge(b,-w*.305,.021,d*.333,taller?1.06:.77,0x89bcbc);
    lounge(b,-w*.190,.021,d*.341,taller?1.03:.73,0xe1c3a4);
    ladder(b,w*.357,d*.496,.02);
    lamp(b,w*.406,.030,d*.338,.59);
    lamp(b,-w*.410,.024,-d*.323,.58);
    m.mount(b,v.x,v.y,v.z,v.side===1?0:Math.PI);
  }

  function umbrella(m,x,y,z){
    const peak=[x,y+.292,z];
    m.beam([x,y,z],peak,.009,.007,0x96724d,MAT.wood,6);
    for(let j=0;j<22;j++){
      const a=j*TAU/22,b=(j+1)*TAU/22;
      const outer=(q)=>[x+Math.cos(q)*.151,y+.204,z+Math.sin(q)*.151];
      const mid=(q)=>[x+Math.cos(q)*.081,y+.269,z+Math.sin(q)*.081];
      const c=j%2?0xcb9e62:0xb98951;
      m.quad(outer(a),mid(a),mid(b),outer(b),c,MAT.straw);
      m.tri(mid(a),peak,mid(b),shade(c,.09),MAT.straw);
      if(j%2===0)m.beam(mid(a),outer(a),.0027,.003,0xe2bc81,MAT.straw,4);
    }
    m.ellipsoid(x,y+.304,z,.020,.013,.020,0xdebb7f,MAT.straw,8,4);
  }

  function palm(m,x,y,z,h,seed){
    const rand=random(seed),bendX=(rand()-.5)*.23,bendZ=(rand()-.5)*.205;
    let prev=[x,y,z],radius=.033+h*.008;
    for(let i=1;i<=12;i++){
      const t=i/12,point=[x+bendX*t*t,y+h*t,z+bendZ*t*t];
      const r=linear(.041,.0215,t)*(h+.47);
      m.beam(prev,point,radius,r,shade(0xa2855f,(i%2?.11:-.065)+rand()*.07),MAT.wood,7);
      if(i%3===0){
        const top=[point[0]+.001,point[1]+.010,point[2]+.001];
        m.beam(point,top,r*1.064,r*.97,0xc8aa78,MAT.wood,7);
      }
      prev=point;radius=r;
    }
    m.ellipsoid(prev[0],prev[1]-.009,prev[2],.044,.039,.045,0x658058,0,8,5);
    const turn=rand()*TAU;
    for(let f=0;f<16;f++){
      const a=turn+f*2.39996,c=Math.cos(a),s=Math.sin(a),canopy=f<5?.83:1;
      const length=(.35+rand()*.18)*(h+.25)*canopy;
      const arch=.136+rand()*.10, droop=(f<5?.09:.22)+rand()*.063;
      const r=(t)=>[prev[0]+c*length*t,prev[1]+Math.sin(t*Math.PI*.94)*arch-droop*t*t,
        prev[2]+s*length*t];
      const color=blend(0x3a7762,0x9ca857,rand()*.78+.09);
      m.beam(r(0),r(.48),.0048,.0035,shade(color,.12),MAT.leaf,4,.13,.35,false);
      m.beam(r(.48),r(1),.0035,.001,shade(color,.19),MAT.leaf,4,.35,.78,false);
      for(let j=1;j<=12;j++){
        const t=j/13,base=r(t),next=r(Math.min(t+.105,1));
        const spread=Math.pow(Math.sin(Math.PI*t),.47)*length*.235;
        for(const side of [-1,1]){
          const p=[base[0]-s*spread*side+c*length*.11,base[1]-.028-.056*t,base[2]+c*spread*side+s*length*.11];
          const q=[base[0]-s*spread*.44*side+c*length*.08,base[1]+.010,base[2]+c*spread*.44*side+s*length*.08];
          const tone=shade(color,(rand()-.5)*.24+(side===1?.11:0));
          if(side>0)m.quad(base,q,p,next,tone,MAT.leaf,[t*.56,.71,.97,t*.58]);
          else m.quad(next,p,q,base,tone,MAT.leaf,[t*.58,.97,.71,t*.56]);
        }
      }
    }
    for(let f=0;f<3;f++){
      const a=turn+f*2.10,c=Math.cos(a),s=Math.sin(a),root=[prev[0],prev[1]-.018,prev[2]];
      for(let j=0;j<6;j++){
        const u=j*.14,v=u+.14;
        function p(t,w){return [root[0]+c*(.05+.22*t)+s*w,root[1]-.31*t*t-.062*t,root[2]+s*(.05+.22*t)-c*w];}
        m.quad(p(u,-.021*(1-u)),p(u,.021*(1-u)),p(v,.018*(1-v)),p(v,-.018*(1-v)),j%2?0xaf8f59:0x9b794a,MAT.leaf,[u,u,v,v]);
      }
    }
  }

  function gummyShrub(m,x,y,z,r,seed){
    const rand=random(seed);
    for(let i=0;i<6;i++){
      const a=i*2.39,r0=r*rand()*.48,c=blend(0x3c8066,0xa7ad60,rand()*.84);
      m.ellipsoid(x+Math.cos(a)*r0,y+r*.33+rand()*r*.27,z+Math.sin(a)*r0,
        r*(.42+rand()*.18),r*(.32+rand()*.25),r*(.43+rand()*.13),c,0,7,4);
      if(i%3===0)m.ellipsoid(x+Math.cos(a)*r0,y+r*.91,z+Math.sin(a)*r0,.022,.014,.023,seed%2===0?0xf3a682:0xf1c353,MAT.matte,6,3);
    }
  }

  function resort(m,terrain){
    footbridge(m,[bridge.x,bridge.z],[bridge.endX,bridge.endZ],.174,true,terrain,bridge.y);
    for(let i=0;i<11;i++){
      const [x,z]=bridgePoint(.04+i*.088);
      lamp(m,x-.022,bridge.y+.021,z+(i%2===0?.072:-.073),.76);
    }
    for(const v of villas){
      const [x,z]=bridgePoint(v.t);
      if(!v.large)footbridge(m,[x,z],[v.x,v.z],.132,true,terrain,1.49);
      villa(m,v,terrain);
    }
    // The low floating berth is clear of the twin floats during the turnaround.
    footbridge(m,[-1.91,-.849],[-1.89,-.304],.143,true,terrain,1.439);
    footbridge(m,[-1.88-airport.w/2,airport.z],[-1.88+airport.w/2,airport.z],airport.d,false,terrain,airport.y,airport.d);
    for(let j=0;j<9;j++){
      const x=airport.x-airport.w*.455+j*airport.w*.112;
      m.beam([x,1.344,airport.z+.200],[x,1.456,airport.z+.200],.013,.013,0xbb9b76,MAT.wood,5);
      m.box(x,1.365,airport.z+.216,.056,.037,.030,0x50a4a3);
    }
    for(const x of [-2.27,-2.00])for(const z of [-.335,-.147]){
      m.beam([x,airport.y,z],[x,1.602,z],.012,.011,wood,MAT.wood,5);
    }
    roof(m,-2.135,1.60,-.241,.325,.259,.104);
    lamp(m,-1.40,airport.y+.020,-.292,.80);
    m.box(-1.47,airport.y+.009,airport.z+.073,.123,.007,.075,0xe8dfc2);
    for(const side of [-1,1]) {
      const x=-1.47+side*.024;
      m.box(x,airport.y+.015,airport.z+.073,.014,.005,.047,0x4f9c96);
    }
    // Path from the dock and bridges to the shaded island pavilion.
    for(let i=0;i<17;i++){
      const t=i/16,x=linear(-1.015,-1.42,t),z=linear(-.988,-1.43,t)+Math.sin(t*Math.PI)*.054;
      m.ellipsoid(x,terrain(x,z)+.004,z,.054,.014,.038,i%2?0xe5cfa8:0xf9e1b5,MAT.sand,8,3);
    }
    const y=terrain(pavilion.x,pavilion.z)+.050;
    m.box(pavilion.x,y-.011,pavilion.z,.628,.040,.482,0xb88955,MAT.wood);
    for(const xx of [-.25,-.082,.082,.25])for(const zz of [-.173,.173]){
      m.beam([pavilion.x+xx,y,pavilion.z+zz],[pavilion.x+xx,y+.279,pavilion.z+zz],.016,.014,0xcfa36d,MAT.wood);
    }
    for(const offset of [-.11,.11]){
      m.box(pavilion.x,y+.042,pavilion.z+offset,.322,.048,.045,0xb78654,MAT.wood);
      m.box(pavilion.x,y+.071,pavilion.z+offset,.296,.013,.041,0xeacb90);
    }
    m.box(pavilion.x,y+.068,pavilion.z,.156,.030,.112,0xb69267,MAT.wood);
    m.box(pavilion.x,y+.087,pavilion.z,.129,.006,.100,0xc1be91,MAT.sand);
    roof(m,pavilion.x,y+.275,pavilion.z,.719,.569,.209,0xbe904f);
    lamp(m,pavilion.x-.252,y+.031,pavilion.z+.2,.69);
    lamp(m,pavilion.x+.251,y+.032,pavilion.z+.2,.69);
    const trees=[
      [-2.04,-1.62,.89],[-1.96,-1.87,.93],[-1.57,-1.89,1.04],[-1.12,-1.85,.83],
      [-.95,-1.56,.72],[-2.035,-1.27,.75],[-1.81,-1.14,.75],[-1.29,-1.107,.70]
    ];
    for(const [x,z,h] of trees)palm(m,x,terrain(x,z)-.016,z,h,Math.floor((x+3)*197+(z+3)*381));
    for(const [x,z,r] of [[-2.014,-1.37,.18],[-1.766,-1.82,.15],[-1.897,-1.57,.19],[-1.43,-1.85,.13],[-1.2,-1.763,.13],[-1.02,-1.46,.11],[-1.18,-1.345,.116],[-1.72,-1.25,.12]]){
      gummyShrub(m,x,terrain(x,z)-.016,z,r,Math.floor(x*z*412));
    }
    for(const [x,z] of [[-1.625,-.92],[-1.377,-.882]]){
      const y=terrain(x,z)+.008;
      umbrella(m,x,y,z);
      lounge(m,x-.057,terrain(x-.057,z+.066)+.008,z+.066,.96,0xb4cdb0);
      lounge(m,x+.057,terrain(x+.057,z+.074)+.008,z+.074,.92,0xdbbc9b);
    }
  }

  function brainCoral(m,x,y,z,r,color,seed){
    m.ellipsoid(x,y+r*.19,z,r*.91,r*.52,r*.82,shade(color,-.08),MAT.matte,10,6);
    const rand=random(seed);
    for(let j=0;j<8;j++){
      const band=(j/7-.5)*r*1.43;
      let last=null;
      for(let i=0;i<12;i++){
        const a=(i/11-.5)*r*1.63;
        const b=a+.008*Math.sin(i*2.01+j*3.4);
        const c=band+.009*Math.sin(i*1.52+j*.88);
        const height=Math.sqrt(Math.max(.016,1-(b/r)**2-(c/(r*.87))**2))*r*.51;
        const point=[x+b,y+height+r*.185,z+c];
        if(last)m.beam(last,point,.0045,.0048,shade(color,.16+rand()*.13),MAT.matte,4,0,0,false);
        last=point;
      }
    }
  }

  function branchCoral(m,x,y,z,r,color,seed){
    const rand=random(seed);
    const root=[x,y,z];
    for(let j=0;j<6;j++){
      const a=j*TAU/6+rand()*.36;
      const reach=r*(.62+rand()*.23);
      const t=[x+Math.cos(a)*reach,y+r*(.68+rand()*.93),z+Math.sin(a)*reach];
      const fork=[linear(x,t[0],.66),linear(y,t[1],.67),linear(z,t[2],.66)];
      m.beam(root,fork,r*.114,r*.095,shade(color,-.09),MAT.leaf,5,0,.44);
      m.beam(fork,t,r*.085,r*.054,color,MAT.leaf,5,.44,.87);
      for(const s of [-1,1]){
        const u=a+s*.93;
        const end=[fork[0]+Math.cos(u)*r*.38,fork[1]+r*(.39+rand()*.30),fork[2]+Math.sin(u)*r*.38];
        m.beam(fork,end,r*.070,r*.039,shade(color,.12),MAT.leaf,5,.44,.90);
        const tip=[end[0]+Math.cos(u)*r*.06,end[1]+r*.069,end[2]+Math.sin(u)*r*.057];
        m.beam(end,tip,r*.044,r*.025,shade(color,.34),MAT.leaf,4,.90,.96);
      }
      m.ellipsoid(...t,r*.061,r*.060,r*.061,shade(color,.27),MAT.leaf,5,3,.89);
    }
  }

  function seaFan(m,x,y,z,r,color,angle){
    const rand=random(Math.floor((x+z+10)*1220)),a0=Math.cos(angle),a1=Math.sin(angle);
    const root=[x,y,z];
    const edges=[];
    const toWorld=(u,v,w)=>[x+a0*u-a1*w,y+v,z+a1*u+a0*w];
    for(let j=0;j<=8;j++){
      const sweep=(j/8-.5)*Math.PI*1.12;
      const u=Math.sin(sweep),v=Math.cos(sweep)*.75+.28,l=r*(.85+rand()*.16);
      const points=[root];
      for(let n=1;n<=5;n++){
        const t=n/5, p=toWorld(u*l*Math.pow(t,1.37),v*l*t,Math.sin(t*4+j*.48)*.017*t);
        m.beam(points[n-1],p,(.0082-.00091*n)*r/.18,(.0082-.001*n)*r/.18,color,MAT.leaf,5,(n-1)/6,n/5,false);
        points.push(p);
      }
      edges.push(points);
    }
    for(let j=1;j<edges.length;j++){
      for(let n=2;n<=5;n++){
        const a=edges[j-1][n],b=edges[j][n-(n%2)],c=[(a[0]+b[0])/2,(a[1]+b[1])/2+.006,(a[2]+b[2])/2];
        m.beam(a,c,.0031,.0028,shade(color,.19),MAT.leaf,4,n/5,n/5,false);
        m.beam(c,b,.0028,.0031,shade(color,.19),MAT.leaf,4,n/5,n/5,false);
      }
    }
  }

  function starfish(m,x,y,z,r,color,angle){
    const center=[x,y+.014,z];
    for(let i=0;i<5;i++){
      const a=angle+i*TAU/5;
      const point=(b,rad,dy)=>[x+Math.cos(b)*rad,y+dy,z+Math.sin(b)*rad];
      const p=point(a-.51,r*.36,.003),q=point(a,r,.002),s=point(a+.51,r*.36,.003);
      m.tri(center,q,p,color);
      m.tri(center,s,q,shade(color,.20));
    }
  }
  function reefs(m,terrain,stations){
    const palette=[0xe69b8e,0xaf82c2,0xe1a86f,0xd9c77b,0x87bca8,0xd48099,0x83babc,0xedb083,0xb28dbb];
    const rand=random(2271);
    for(let i=0;i<stations.length;i++){
      const [x,z,r]=stations[i];
      const y=terrain(x,z);
      m.ellipsoid(x,y-.024,z,r*.652,.073,r*.51,palette[(i+4)%palette.length],MAT.sand,10,4);
      for(let j=0;j<3;j++){
        const a=i*.96+j*TAU/3,rad=r*(.38+rand()*.34);
        const xx=x+Math.cos(a)*rad, zz=z+Math.sin(a)*rad,y0=terrain(xx,zz);
        const c=palette[(i+j*3)%palette.length];
        if(j===0)brainCoral(m,xx,y0,zz,.051+rand()*.035,c,i*13+j);
        if(j===1)branchCoral(m,xx,y0,zz,.049+rand()*.041,c,i*13+j);
        if(j===2)seaFan(m,xx,y0,zz,.123+rand()*.084,c,(rand()-.5)*1.17);
      }
      for(let j=0;j<5;j++){
        const a=j*TAU/5+i*.31,xx=x+Math.cos(a)*r*.90,zz=z+Math.sin(a)*r*.94,y0=terrain(xx,zz);
        m.ellipsoid(xx,y0-.006,zz,.036,.026+rand()*.014,.031,shade(0xd6ceb0,(rand()-.5)*.36),MAT.sand,7,4);
      }
      const x0=x+r*.84,z0=z-r*.75;
      starfish(m,x0,terrain(x0,z0)+.004,z0,.054,palette[(i+1)%4],i*.77);
    }
    for(let i=0;i<38;i++){
      const x=(rand()-.5)*4.87,z=(rand()-.5)*4.87,y=terrain(x,z);
      if(y>1.18)continue;
      const col=palette[i%5];
      if(i%4===0)starfish(m,x,y+.005,z,.035+rand()*.024,col,rand()*TAU);
      else m.ellipsoid(x,y+.003,z,.015+rand()*.028,.010+rand()*.011,.020+rand()*.031,
        blend(0xd8cfae,col,.19),MAT.sand,6,3);
    }
  }

  function hull(m,profiles,color,accent,segments=12){
    const point=(p,theta)=>[p[0],p[1]+Math.cos(theta)*p[2],p[3]+Math.sin(theta)*p[4]];
    for(let i=1;i<profiles.length;i++)for(let j=0;j<segments;j++){
      const a=profiles[i-1],b=profiles[i],p=j*TAU/segments,q=(j+1)*TAU/segments;
      const shade1=shade(Math.cos((p+q)/2)<-.28?accent:color,(j%3-1)*.049);
      m.quad(point(a,p),point(a,q),point(b,q),point(b,p),shade1,0);
    }
  }

  function plane(){
    const m=new Mesh(),cyan=0x299d9f,navy=0x296c76,white=0xf9f2dc;
    hull(m,[
      [-.619,.256,.002,0,.002],[-.51,.252,.041,0,.027],[-.315,.257,.075,0,.051],
      [-.17,.267,.088,0,.058],[.225,.268,.095,0,.071],[.398,.263,.081,0,.057],[.479,.258,.051,0,.034],[.519,.26,.002,0,.002]
    ],white,0xbdc9be,16);
    for(const side of [-1,1]){
      const z=side*.060;
      m.box(.018,.229,z,.580,.016,.021,cyan);
      m.box(.275,.23,side*.054,.110,.016,.024,cyan);
      for(let i=0;i<5;i++){
        const x=-.205+i*.087;
        m.box(x,.278,side*(.053+.012*(i/5)),.042,.035,.014,navy,MAT.glass);
        m.box(x+.008,.286,side*(.062+.012*(i/5)),.010,.009,.003,0x88bfc1,MAT.glass);
      }
      const glass=new Mesh();
      glass.box(0,0,0,.083,.056,.014,0x2b6371,MAT.glass);
      m.mount(glass,.329,.286,side*.060,side*.40);
      // Spanwise wing has a shaped leading edge and colorful end caps.
      const wing=(z0,z1,color)=>{
        const s=side;
        const leading0=.273-.023*Math.abs(z0),leading1=.273-.073*Math.abs(z1);
        const trailing0=.026+.04*Math.abs(z0),trailing1=.059+.048*Math.abs(z1);
        const p=[trailing0,.390,s*z0],q=[leading0,.412,s*z0],r=[leading1,.430,s*z1],t=[trailing1,.410,s*z1];
        const fall=(a)=>[a[0],a[1]-.029,a[2]];
        if(s>0){m.quad(p,t,r,q,color);m.quad(fall(p),fall(q),fall(r),fall(t),shade(color,-.12));}
        else{m.quad(p,q,r,t,color);m.quad(fall(p),fall(t),fall(r),fall(q),shade(color,-.12));}
        m.quad(p,q,fall(q),fall(p),shade(color,-.12));
        m.quad(t,fall(t),fall(r),r,shade(color,-.04));
        m.quad(p,fall(p),fall(t),t,shade(color,-.17));
        m.quad(q,r,fall(r),fall(q),color);
      };
      wing(0,.561,white);wing(.561,.698,cyan);
      m.beam([-.057,.228,side*.047],[.127,.398,side*.409],.009,.008,0xc4caba,MAT.metal,5);
      hull(m,[[-.043,.32,.019,side*.28,.022],[.039,.32,.039,side*.28,.041],[.378,.32,.044,side*.28,.039],
        [.494,.32,.030,side*.28,.033],[.513,.32,.011,side*.28,.012]],0xebecd8,0x9eb0aa,12);
      m.beam([.498,.32,side*.28],[.528,.32,side*.28],.016,.012,0x9fa8a0,MAT.metal,8);
      for(const s of [-.13,.255]){
        m.beam([s,.211,side*.102],[s+.046,-.036,side*.279],.008,.008,0xc6d0bd,MAT.metal,5);
        m.beam([s+.052,.197,side*.064],[s+.061,-.045,side*.278],.008,.009,0x9eb4ab,MAT.metal,5);
      }
      hull(m,[
        [-.411,-.067,.010,side*.28,.013],[-.340,-.061,.034,side*.28,.046],[-.22,-.062,.046,side*.28,.048],
        [.083,-.064,.044,side*.28,.052],[.298,-.054,.036,side*.28,.048],[.434,-.038,.024,side*.28,.028],[.46,-.032,.006,side*.28,.010]
      ],white,0x81aeb0,12);
      m.box(-.02,-.043,side*.28+side*.040,.63,.013,.013,cyan);
      const tail=new Mesh();
      tail.box(0,0,0,.210,.017,.291,white);
      tail.box(-.043,0,side*.126,.128,.023,.042,cyan);
      m.mount(tail,-.471,.315,side*.139,side*.052);
    }
    const finBaseA=[-.602,.277,0],finBaseB=[-.349,.291,0],finTipA=[-.562,.549,0],finTipB=[-.458,.543,0];
    for(const sign of [-1,1]){
      const side=(p)=>[p[0],p[1],sign*.010];
      const a=side(finBaseA),b=side(finBaseB),c=side(finTipB),d=side(finTipA);
      if(sign>0)m.quad(a,b,c,d,white);else m.quad(d,c,b,a,white);
      const strip=[linear(a[0],d[0],.59),linear(a[1],d[1],.59),sign*.012],
        strip2=[linear(b[0],c[0],.59),linear(b[1],c[1],.59),sign*.012];
      if(sign>0)m.quad(strip,strip2,c,d,cyan);else m.quad(d,c,strip2,strip,cyan);
    }
    m.beam([-.56,.54,0],[-.456,.545,0],.012,.012,0x66b4ab,MAT.matte,5);
    return m.finish();
  }

  function propeller(){
    const m=new Mesh();
    m.beam([-.012,0,0],[.036,0,0],.016,.012,0xa9bdb0,MAT.metal,9);
    for(let i=0;i<3;i++){
      const t=i*TAU/3;
      const blade=(r,width)=>[.022+r*.015,Math.cos(t)*r-Math.sin(t)*width,Math.sin(t)*r+Math.cos(t)*width];
      m.quad(blade(.014,-.010),blade(.012,.009),blade(.108,.013),blade(.130,-.008),0x53696a,MAT.prop,1);
      m.quad(blade(.130,-.008),blade(.108,.013),blade(.136,.007),blade(.146,.001),0xf4dd9b,MAT.prop,1);
      const p=blade(.014,-.010),q=blade(.012,.009),r=blade(.108,.013),s=blade(.130,-.008);
      m.quad(s,r,q,p,0x53696a,MAT.prop,1);
      m.quad(blade(.146,.001),blade(.136,.007),blade(.108,.013),blade(.130,-.008),0xf4dd9b,MAT.prop,1);
    }
    return m.finish();
  }

  function fish(kind){
    const m=new Mesh();
    const tone=[0xf1bc58,0x4d8dd1,0xece7d0,0xec9267][kind],dark=[0xf3a452,0x345c8a,0x303d49,0xd76c48][kind];
    const heights=[.048,.044,.050,.039],h=heights[kind];
    const base=[
      [-.075,.002,.007,0,.004],[-.047,.001,h*.74,0,.020],[-.015,.002,h,0,.029],
      [.019,.002,h*.90,0,.029],[.047,.002,h*.67,0,.022],[.062,.001,h*.39,0,.013],[.074,0,.003,0,.003]
    ];
    for(let j=0;j<base.length-1;j++)for(let k=0;k<10;k++){
      const a=base[j],b=base[j+1],angle0=k*TAU/10,angle1=(k+1)*TAU/10;
      const point=(q,p)=>[q[0],q[1]+q[2]*Math.cos(p),q[4]*Math.sin(p)];
      const striped=(kind===2&&(j===1||j===3||j===5))||(kind===3&&(j===2||j===4));
      const baseColor=striped?(kind===2?dark:0xf2e8d2):tone;
      m.quad(point(a,angle0),point(a,angle1),point(b,angle1),point(b,angle0),shade(baseColor,(Math.cos(angle0)+.3)*.096));
    }
    const tailColor=kind===1?0xf2bc54:tone;
    const root=[-.066,0,0],top=[-.132,.033,.004],indent=[-.117,0,.007],bot=[-.134,-.031,.005];
    for(const side of [-1,1]){
      const lift=(p)=>[p[0],p[1],p[2]+.0018*side];
      const a=lift(root),b=lift(top),c=lift(indent),d=lift(bot);
      if(side>0)m.quad(a,b,c,d,tailColor,MAT.tail,[0,1,1,1]);else m.quad(d,c,b,a,tailColor,MAT.tail,[1,1,1,0]);
      m.ellipsoid(.047,.014,side*.0201,.0075,.009,.005,0x292e32,MAT.glass,6,4);
      m.ellipsoid(.049,.017,side*.0239,.0025,.003,.0020,0xfff3d7,MAT.light,5,3);
      const finTop=[-.028,.004,side*.036],finTip=[-.051,-.032,side*.048],finBase=[.018,-.013,side*.025];
      if(side>0)m.tri(finTop,finTip,finBase,shade(tone,-.12),MAT.tail,[.1,.40,.04]);
      else m.tri(finBase,finTip,finTop,shade(tone,-.12),MAT.tail,[.04,.40,.1]);
    }
    const high=kind===0?.086:h*1.41;
    const p0=[-.054,h*.61,.0],p1=[-.036,high,.0],p2=[-.017,high*.83,.0],p3=[.028,h*.66,.0];
    m.quad(p0,p1,p2,p3,shade(tone,.11),MAT.tail,[.06,.17,.13,0]);
    m.quad(p3,p2,p1,p0,shade(tone,.11),MAT.tail,[0,.13,.17,.06]);
    return m.finish();
  }

  function ray(){
    const m=new Mesh(),body=0x57848c;
    m.ellipsoid(.035,0,0,.152,.036,.094,body,0,11,5);
    m.ellipsoid(.081,-.011,0,.132,.021,.064,0xbbbda0,0,9,4);
    for(const side of [-1,1]){
      const points=[
        [[.156,.006,side*.046],[.061,.018,side*.159],[-.060,.009,side*.322]],
        [[.062,.006,side*.080],[-.027,.022,side*.210],[-.104,.005,side*.377]],
        [[-.084,0,side*.078],[-.084,.009,side*.172],[-.119,.001,side*.329]]
      ];
      for(let j=0;j<2;j++)for(let i=0;i<2;i++){
        const a=points[j][i],b=points[j][i+1],c=points[j+1][i+1],d=points[j+1][i];
        const w0=i*.40,w1=(i+1)*.476,c0=shade(body,.08*j-.04*i);
        if(side>0){m.quad(a,d,c,b,c0,MAT.wing,[w0,w0,w1,w1]);m.quad(a,b,c,d,0x9caf9e,MAT.wing,[w0,w1,w1,w0]);}
        else{m.quad(a,b,c,d,c0,MAT.wing,[w0,w1,w1,w0]);m.quad(a,d,c,b,0x9caf9e,MAT.wing,[w0,w0,w1,w1]);}
      }
      const rand=random(823+side);
      for(let j=0;j<21;j++){
        const t=.09+rand()*.85,x=linear(.075,-.092,t)+(rand()-.5)*.096,z=side*linear(.088,.322,t);
        const r=.004+rand()*.004,y=.027-.020*t;
        m.ellipsoid(x,y,z,r,.002,r*.81,rand()>.10?0xd5ccab:0xa9cab8,MAT.wing,6,3,t*.76);
      }
      m.ellipsoid(.151,.024,side*.050,.012,.011,.009,0x283f48,MAT.glass,7,4);
      m.ellipsoid(.154,.032,side*.056,.004,.003,.003,0xece6d1,MAT.light,5,3);
      m.beam([.144,-.001,side*.046],[.207,.004,side*.070],.011,.009,body,MAT.wing,5,0,.09);
    }
    let p=[-.091,-.003,0];
    for(let i=1;i<=8;i++){
      const t=i/8,q=[-.091-t*.326,-.012*Math.sin(t*3),.084*t*t],w=1-t;
      m.beam(p,q,.0082*(w+.12),.0078*(w+.08),shade(body,-.23),MAT.tail,5,t*.66,t*.82);
      p=q;
    }
    return m.finish();
  }
  function ring(color) {
    const m=new Mesh(),major=.143,minor=.041;
    const point=(u,v)=>[(major+minor*Math.cos(v))*Math.cos(u),Math.sin(v)*minor,(major+minor*Math.cos(v))*Math.sin(u)];
    for(let i=0;i<40;i++){
      const a=i*TAU/40,b=(i+1)*TAU/40;
      for(let j=0;j<10;j++){
        const v=j*TAU/10,w=(j+1)*TAU/10;
        const colored=(Math.floor((i+j*.27)/5)%2===0);
        const fill=shade(colored?color:0xf7ead7,.10*Math.cos(v+.49));
        m.quad(point(a,v),point(a,w),point(b,w),point(b,v),fill,MAT.metal);
      }
    }
    m.box(.164,.022,.014,.023,.013,.017,0xfff2d8,MAT.metal);
    return m.finish();
  }

  function dot(size,color,mat,alpha=1){
    const m=new Mesh();
    if(alpha===1){
      m.ellipsoid(0,0,0,size,size,size,color,mat,8,4);
    }else{
      const n=8;
      const point=(i,j)=>[
        Math.sin(j*Math.PI/4)*Math.cos(i*TAU/n)*size,Math.cos(j*Math.PI/4)*size,Math.sin(j*Math.PI/4)*Math.sin(i*TAU/n)*size
      ];
      for(let j=0;j<4;j++)for(let i=0;i<n;i++){
        m.quad(point(i,j),point(i+1,j),point(i+1,j+1),point(i,j+1),color,mat,0,alpha);
      }
    }
    return m.finish();
  }

  function build(terrain=window.AtollSim.terrain){
    const scene=new Mesh();
    resort(scene,terrain);
    reefs(scene,terrain,window.AtollSim.REEFS);
    const staticMesh=scene.finish();
    const food=dot(.024,0xf1a35f,MAT.matte);
    return {
      terrain:terrainMesh(terrain),static:staticMesh,scene:staticMesh,
      plane:plane(),propeller:propeller(),propellerCenters:[[.51,.32,-.28],[.51,.32,.28]],
      fish:[0,1,2,3].map(fish),ray:ray(),rings:[0xe393a8,0xf1b57d,0x88a8da].map(ring),
      food,pellets:food,bubble:dot(.024,0xc9ebe2,MAT.glass,.55)
    };
  }

  window.AtollModels={build,platformHeight};
})();
