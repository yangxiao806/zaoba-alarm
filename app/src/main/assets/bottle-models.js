(() => {
  "use strict";
  const {Blocks,pose,tide,mix}=window.BottleGraphics;
  const P = {
    white:0xf4e5bd, bone:0xeed3a5, sail:0xffefc7, ruddy:0xd95143, wine:0x9a3430,
    brass:0xd7a24f, gold:0xffcc55, ink:0x292b2e, hull:0x6e3624, stripe:0xc07d46,
    wood:0x85492a, darkWood:0x44251e, midWood:0xaa6538, teal:0x4cd1c2, window:0xffbc58
  };
  function stable(seed) {
    let s=seed>>>0;
    return () => ((s=(1664525*s+1013904223)>>>0)/4294967296);
  }
  function barrel(b,x,y,z,rad,len,color,type=0) {
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      const p=[x,y+Math.cos(a)*rad*.76,z+Math.sin(a)*rad*.76];
      b.beam([p[0]-len/2,p[1],p[2]],[p[0]+len/2,p[1],p[2]],rad*.52,color,type,rad*.52);
    }
    b.box(x,y,z,len,rad*1.43,rad*1.43,color,type);
  }
  function ring(b,x,y,z,rad,color,thickness=.075,type=0) {
    for(let i=0;i<24;i++){
      const a=i*Math.PI/12,d=(i+1)*Math.PI/12;
      b.beam([x,y+rad*Math.cos(a),z+rad*Math.sin(a)],[x,y+rad*Math.cos(d),z+rad*Math.sin(d)],thickness,color,type);
    }
  }
  function coastalGround(r) {
    const b=new Blocks(), rand=stable(404);
    const stone=[0x767970,0x68746d,0x8a8875,0x8a937b,0x5e736c,0x757e73];
    const terrain=[0x668071,0x727d69,0x7c826e,0x54695d];
    // Low, rocky headland under the outdoor table.
    for(let i=-13;i<=13;i++) {
      for(let j=-8;j<=7;j++){
        const x=i*1.15,z=j*1.15;
        const dist=(x/15.3)**2+((z+.5)/10.1)**2;
        if(dist>1+rand()*.12) continue;
        const top=-6.43-.27*Math.max(0,dist-.39)+rand()*.061;
        b.box(x,top-.49,z,1.16,.98,1.16,terrain[Math.floor(rand()*terrain.length)],8);
        if(dist>.55) b.box(x,top-.27,z,1.18,.16+rand()*.19,1.18,stone[Math.floor(rand()*stone.length)],8);
      }
    }
    for(let i=0;i<55;i++){
      const x=(rand()-.5)*25,z=(rand()-.5)*15;
      if((x/13)**2+(z/8.5)**2>1 || (Math.abs(x)<7.4 && Math.abs(z)<3.9)) continue;
      const w=.23+rand()*1.06,h=.15+rand()*.33, c=stone[i%stone.length];
      b.box(x,-6.44+h*.34,z,w,h,w*(.63+rand()*.21),c,8,rand()*2);
      b.box(x-.03,-6.43+h*.73,z+.06,w*.72,h*.33,w*.56,c,8,rand()*2);
    }
    const grasses=[0x809566,0x4d7860,0x91a26e,0xa9ad7c,0x648562];
    for(let i=0;i<103;i++){
      const x=(rand()-.5)*27,z=(rand()-.5)*18;
      if((x/14.3)**2+(z/9)**2>1 || (Math.abs(x)<7.1 && Math.abs(z)<3.6)) continue;
      const scale=.56+rand()*1.03;
      for(let j=0;j<5;j++){
        const a=j*1.256+i*.8,dx=Math.cos(a)*scale,dz=Math.sin(a)*scale;
        const h=(.25+rand()*.64)*scale;
        b.beam([x+dx*.045,-6.42,z+dz*.045],[x+dx*.22,-6.44+h,z+dz*.23],.035*scale,grasses[(i+j)%5]);
      }
    }
    for(const [x,z,scale] of [[-11.5,-3.8,1.30],[-8.8,-6.3,.72],[9.0,-5.7,1.07],[11.2,3.5,.88],[-9.2,5.1,.67]]){
      b.beam([x,-6.43,z],[x-.16*scale,-6.43+2.85*scale,z],.14*scale,0x6a6650,2);
      for(let k=0;k<7;k++){
        const p=k/7,w=(1.47-1.15*p)*scale;
        b.box(x-.16*p*scale,-6.44+(1.28+1.73*p)*scale,z,w,.30*scale,w*.84,
          k%2?0x3b6d59:0x4a7861,0,k*.46);
      }
    }
    return b.mesh(r);
  }
  function patio(r) {
    const b=new Blocks(), rand=stable(41);
    const woods=[0x847359,0x85705a,0x8e765a,0x765e47,0x997d5e,0x866a4e,0x8f765e];
    for(let i=-6;i<=6;i++){
      const z=i*.62;
      b.box(.06,-3.66,z,15.7,.36,.614,woods[(i+6)%woods.length],2);
      for(let j=0;j<4;j++){
        const x=(rand()-.5)*14.9;
        b.box(x,-3.475,z+(rand()-.5)*.56,.24+rand()*.7,.006,.014,0xb59b72,2);
      }
      for(const bolt of [-7.2,7.2]) b.box(bolt,-3.477,z,.045,.008,.045,0x695d4d,4);
    }
    for(const z of [-3.82,3.82]) b.box(.06,-3.94,z,15.4,.29,.12,0x6d513e,2);
    for(const x of [-6.40,6.51]) for(const z of [-3.14,3.14]){
      b.box(x,-5.04,z,.45,2.80,.48,0x75563d,2);
      b.box(x,-6.37,z,.55,.18,.57,0x554d42,2);
      b.beam([x,-5.18,z],[x+(x<0?.93:-.93),-3.88,z],.19,0x75553e,2);
      b.beam([x,-5.01,z],[x,-3.87,z+(z<0?.88:-.88)],.18,0x84664b,2);
    }
    for(const z of [-3.14,3.14]) b.box(.05,-5.70,z,13.02,.20,.23,0x745940,2);
    b.box(.03,-3.39,-.11,9.36,.18,3.18,0x412723,2);
    b.box(.03,-3.28,-.11,8.91,.13,2.98,0x995a34,2);
    b.box(.03,-3.18,-.11,8.51,.08,2.77,0xab7247,2);
    b.box(.03,-3.13,1.32,8.50,.042,.044,0xd19764,2);
    for(const x of [-3.64,2.98]){
      b.box(x,-2.88,0,.70,.49,2.51,0x744127,2);
      for(let j=0;j<6;j++){
        const z=.77+j*.185;
        const top=-Math.sqrt(2.77*2.77-z*z)+.058;
        for(const sign of [-1,1]){
          b.box(x,(top-3.07)/2,z*sign,.72,top+3.07,.228,j%2?0x875030:0xb17344,2);
          b.box(x,top+.012,z*sign,.77,.040,.212,0xc88f5a,2);
        }
      }
      b.box(x,-3.47,1.02,.81,.11,.53,0x302420);
      b.box(x,-3.47,-1.02,.81,.11,.53,0x302420);
    }
    for(const [dx,dy,z,w,d,c] of [
      [-5.21,-3.30,2.68,2.34,1.52,0x304446],[-5.34,-2.99,2.71,2.01,1.26,0x714437],[-5.50,-2.755,2.68,1.70,1.14,0x354e43]
    ]){
      const h=dy<-3.1?.30:.223;
      b.box(dx,dy,z,w-.08,h-.064,d-.065,0xb5a17c);
      for(const side of [-1,1]) b.box(dx,dy+side*h*.47,z,w,.042,d,c);
      b.box(dx,dy,z-d*.465,w,.98*h,.10,c);
      for(let i=0;i<4;i++){
        b.box(dx,dy+(i-1.5)*.037,z+d*.47,.88*w,.006,.012,0x8d795c);
        b.box(dx+(i-1.5)*w*.25,dy,z-d*.52,.043,h*.78,.012,0xc49a5c,4);
      }
      b.box(dx,dy+h*.5,z,w*.79,.012,d*.75,0x8a794c,4);
      b.box(dx,dy+h*.51,z,w*.75,.012,d*.70,c);
    }
    const telescope = new Blocks();
    barrel(telescope,0,0,0,.20,2.27,0x92623a,4);
    barrel(telescope,-.47,0,0,.17,1.32,0xc6a06a,4);
    barrel(telescope,.74,0,0,.22,1.05,0x76503b,2);
    for(const [x,rad] of [[-1.14,.235],[-.99,.217],[-.20,.225],[.53,.256],[1.16,.255],[1.29,.250]]){
      ring(telescope,x,0,0,rad,P.brass,.076,4);
    }
    telescope.box(-1.191,0,0,.048,.29,.29,0x142e35,4);
    telescope.box(1.338,0,0,.034,.35,.35,0x203b45,4);
    return {bench:b.mesh(r),telescope:telescope.mesh(r)};
  }
  function seal(r) {
    const b=new Blocks(), rand=stable(6);
    barrel(b,6.72,0,0,.69,.69,0x9c673e,2);
    barrel(b,6.88,0,0,.70,.24,0xb18252,2);
    ring(b,6.94,0,0,.628,0x8b5633,.095);
    b.box(7.076,0,0,.022,.86,.86,0xae7749,2);
    for(let j=0;j<44;j++){
      const y=(rand()-.5)*1.20,z=(rand()-.5)*1.20;
      if(Math.hypot(y,z)<.58) b.box(7.094,y,z,.015,.024+rand()*.072,.03+rand()*.065,rand()<.48?0x794d35:0xc7965d);
    }
    for(const x of [5.94,6.015,6.09,6.16]) ring(b,x,0,0,.724,0xc6a36d,.053);
    b.beam([6.02,-.39,.61],[5.87,-.82,.85],.037,0xd2b481);
    b.beam([5.87,-.82,.85],[5.62,-1.10,1.02],.039,0xd2b481);
    b.beam([5.62,-1.10,1.02],[5.74,-1.28,1.15],.039,0xb39463);
    b.box(5.49,-1.53,1.11,.70,.59,.06,0xcba36b,0,-.23);
    b.box(5.49,-1.52,1.152,.62,.51,.025,0xecd3a1,0,-.23);
    b.beam([5.31,-1.44,1.20],[5.66,-1.44,1.13],.020,0x8c623e);
    b.beam([5.32,-1.52,1.20],[5.64,-1.52,1.13],.017,0x8c623e);
    b.beam([5.37,-1.63,1.18],[5.58,-1.63,1.14],.020,0x9d6541);
    for(let i=0;i<4;i++){
      const z=.633+i*.019;
      b.box(6.67,-.12,z,.49-i*.068,.46-i*.065,.060,0x9c332a+i*0x080501);
    }
    b.box(6.72,-.12,.732,.15,.178,.032,0xc65537,4);
    b.box(6.61,-.12,.675,.13,.60,.082,0xa3372d);
    b.box(6.61,-.43,.51,.095,.17,.11,0x963326);
    b.box(6.82,-.32,.63,.092,.26,.074,0xa6392d);
    return b.mesh(r);
  }
  function sea(r) {
    const b=new Blocks(), rand=stable(27), colors=[0x4aacad,0x45a2a6,0x53b9b5,0x61bcbb,0x3599a4,0x58aaa7];
    const step=.197;
    for(let i=-30;i<=33;i++){
      for(let j=-14;j<=14;j++){
        const x=i*step,z=j*step;
        if(Math.abs(x)>5.35 && Math.abs(z)>1.1) continue;
        b.box(x,-.036,z,step+.011,.079,step+.011,colors[Math.floor(rand()*colors.length)],3);
      }
    }
    return b.mesh(r);
  }
  function coral(b,x,y,z,color,sz,seed) {
    const rand=stable(seed);
    b.box(x,y-.03*sz,z,.32*sz,.24*sz,.31*sz,color);
    for(let i=0;i<6;i++){
      const angle=i*1.05+rand()*.35,r=(.10+rand()*.16)*sz;
      const d=[Math.cos(angle),Math.sin(angle)],height=(.2+rand()*.38)*sz;
      const fork=[x+d[0]*r,y+height*.57,z+d[1]*r];
      b.beam([x,y,z],fork,.12*sz,color);
      b.beam(fork,[fork[0]+d[0]*.065*sz,y+height,fork[2]+d[1]*.065*sz],.105*sz,color);
      b.box(fork[0]+d[0]*.065*sz,y+height,fork[2]+d[1]*.065*sz,.124*sz,.086*sz,.124*sz,0xeba184);
      if(i%2===0) b.beam(fork,[fork[0]-d[1]*.13*sz,y+height*.84,fork[2]+d[0]*.13*sz],.08*sz,color);
    }
  }
  function chest(b,x,y,z,sz=1){
    b.box(x,y,z,.70*sz,.35*sz,.44*sz,0x7f432b,2);
    b.box(x,y+.16*sz,z,.70*sz,.06*sz,.44*sz,0xe6ab4c,4);
    b.box(x,y+.22*sz,z-.098*sz,.71*sz,.088*sz,.296*sz,0x98502c,2);
    b.box(x,y+.255*sz,z-.145*sz,.65*sz,.055*sz,.185*sz,0xb57540,2);
    b.box(x,y+.153*sz,z+.125*sz,.53*sz,.032*sz,.17*sz,0xffc440,1);
    for(const dx of [-.25,.25]){
      b.box(x+dx*sz,y,z+.227*sz,.066*sz,.39*sz,.035*sz,0xd49d46,4);
      b.box(x+dx*sz,y+.225*sz,z-.04*sz,.064*sz,.029*sz,.43*sz,0xe4b660,4);
    }
    b.box(x,y+.002*sz,z+.256*sz,.107*sz,.099*sz,.020*sz,0xffc866,4);
    for(let i=0;i<7;i++){
      b.box(x+((i*13)%17-8)*.032*sz,y+(.182+(i%3)*.025)*sz,z+(.084+(i%2)*.047)*sz,.061*sz,.046*sz,.051*sz,P.gold,1,i);
    }
  }
  function lighthouse(b,x,y,z) {
    b.box(x,y+.04,z,.54,.18,.49,0xb3a77f);
    for(let layer=0;layer<5;layer++){
      const d=.40-layer*.020,h=.20,c=layer%2?0xbb3f31:0xf4e6bd;
      b.box(x,y+.227+layer*h,z,d,h+.008,d,c);
      b.box(x,y+.204+layer*h,z+d*.5,.074,.088,.029,layer===0?0x5a3a36:0x754325);
      if(layer%2) b.box(x,y+.251+layer*h,z+d*.5+.019,.051,.071,.022,P.window,1);
    }
    b.box(x,y+1.168,z,.50,.07,.50,0x815645);
    b.box(x,y+1.22,z,.42,.06,.42,0xe1d4a5);
    for(const dx of [-.17,.17]) for(const dz of [-.17,.17]){
      b.box(x+dx,y+1.35,z+dz,.043,.230,.043,0x4d4a39);
    }
    b.box(x,y+1.34,z,.254,.195,.254,0xffd56d,1);
    b.box(x,y+1.485,z,.46,.089,.46,0xa63c35);
    b.box(x,y+1.548,z,.31,.060,.31,0xcc5141);
    b.box(x,y+1.60,z,.156,.055,.156,0xea775b);
    b.box(x,y+1.662,z,.040,.091,.040,0xe5b06a,4);
    for(const dz of [-.24,.24]) b.box(x,y+1.255,z+dz,.51,.019,.019,0x513b33);
    for(const dx of [-.24,.24]) b.box(x+dx,y+1.25,z,.021,.019,.51,0x513b33);
  }
  function palm(b,x,y,z,sz,phase){
    const brown=0x855635,leaves=[0x395c42,0x4e8b52,0x559f5f,0x89a851,0x6f9a53,0x5c9052];
    let stem=[x,y,z];
    for(let i=0;i<6;i++){
      const next=[x+sz*.031*i,y+.114*(i+1)*sz,z+.026*sz*i];
      b.beam(stem,next,.118*sz,i%2?0x9f7041:brown,2);stem=next;
    }
    for(let i=0;i<6;i++){
      const angle=phase+i*Math.PI/3,dx=Math.cos(angle),dz=Math.sin(angle);
      for(let j=1;j<=4;j++){
        const length=j*.097*sz,dy=(.19*Math.sin(j/5*Math.PI)-j*.025)*sz;
        b.box(stem[0]+dx*length,stem[1]+dy,stem[2]+dz*length,.14*sz,.084*sz,(.195-j*.021)*sz,leaves[i],0,-angle);
      }
    }
    b.box(stem[0],stem[1]-.041,stem[2],.13*sz,.133*sz,.16*sz,0x67412c);
  }
  function islands(r){
    const b=new Blocks(), rand=stable(71);
    const sand=[0xd3a46c,0xdec084,0xedce94,0xc9a477],reef=[0x6f8f84,0x5b9b90,0x938e76,0x729e87];
    for(let i=-7;i<=7;i++){
      for(let j=-5;j<=5;j++){
        const x=1.32+i*.156,z=-.23+j*.155;
        const d=(i/7.2)**2+(j/5.35)**2;
        if(d>1+(rand()-.5)*.28) continue;
        const top=-.33+(1-d)*.38+rand()*.07;
        const base=-.83-rand()*.10;
        b.box(x,(top+base)*.5,z,.165,top-base,.164,reef[Math.floor(rand()*4)]);
        b.box(x,top-.031,z,.16,.13,.16,sand[Math.floor(rand()*4)]);
        if(d<.81 && rand()<.20) b.box(x,top+.051,z,.093,.025,.094,0x768e53);
      }
    }
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6+.031, x=1.28+Math.cos(a)*1.0,z=-.22+Math.sin(a)*.65;
      coral(b,x,-.47+(i%3)*.04,z,[0xd7785e,0xa44e5a,0xefad76,0x9f71a0][i%4],.31,i*84+2);
    }
    lighthouse(b,1.91,.045,-.58);
    palm(b,.60,-.016,-.34,.92,.60);palm(b,1.26,.037,-.74,.94,-.65);
    palm(b,2.12,-.085,-.14,.63,.90);
    const x=1.06,z=.045,y=.26;
    b.box(x,y,z,.53,.42,.44,0xb98750,2);
    b.box(x,y-.190,z,.57,.074,.49,0x8f7353);
    for (let j=0;j<5;j++){
      b.box(x,y+.225+j*.044,z,.66,.055,.59-j*.103,j%2?0x8c4d35:0xb05d3a);
    }
    b.box(x-.163,y+.471,z-.058,.095,.181,.109,0x71604c);
    b.box(x-.120,y+.020,z+.227,.112,.115,.026,P.window,1);
    b.box(x-.120,y+.020,z+.248,.020,.11,.012,0x654b3b);
    b.box(x-.120,y+.020,z+.249,.112,.019,.011,0x654b3b);
    b.box(x+.121,y-.054,z+.226,.113,.278,.027,0x654436);
    b.box(x+.121,y+.025,z+.246,.066,.078,.017,0xffcb69,1);
    b.box(x+.290,y+.03,z+.02,.026,.11,.114,P.window,1);
    for(let j=0;j<8;j++){
      b.box(1.61,-.190,.225+j*.126,.38,.054,.109,[0x976039,0xb27e46,0xc28a52][j%3],2);
      if(j%2===0) for(const side of [-1,1]) {
        b.box(1.61+side*.18,-.302,.223+j*.126,.078,.34,.075,0x875537,2);
        b.box(1.61+side*.18,-.122,.223+j*.126,.109,.037,.10,0xb78b63);
      }
    }
    for(let j=0;j<4;j++){
      b.box(1.61+j*.125,-.174,1.088,.111,.054,.235,0x975c34,2);
    }
    for(let i=0;i<18;i++){
      const x=.56+rand()*.75,z=.20+rand()*.23;
      b.box(x,-.03,z,.09,.070,.07,i%3===0?0x9cb256:0x68844d);
    }
    chest(b,1.56,.045,.30,.29);
    b.box(1.97,-.095,.58,.066,.133,.073,P.window,1);
    return b.mesh(r);
  }
  function smallBoat(r) {
    const b=new Blocks();
    for(let i=-4;i<=4;i++){
      const width=(.27-.047*Math.abs(i));
      b.box(i*.073,-.05,0,.078,.095,width,0x8e4b36);
      b.box(i*.073,-.007,0,.078,.027,width-.028,0xc68e5b,2);
      for(const j of [-1,1]) b.box(i*.073,.031,j*width*.45,.078,.068,.038,0xe4ad79,2);
    }
    b.box(.08,.056,0,.051,.028,.22,0x785036,2);
    b.beam([-.105,.056,-.18],[.125,.041,.17],.024,0x9d643b,2);
    return b.mesh(r);
  }
  function underwater(r){
    const b=new Blocks();
    chest(b,-2.52,-1.74,1.04,.94);
    coral(b,-3.87,-1.87,.96,0xd47763,.88,73);
    coral(b,-3.32,-1.96,-.69,0x996a96,.68,14);
    coral(b,-.49,-2.08,.75,0xc36259,1.11,61);
    coral(b,.76,-1.79,1.03,0xce8d59,.70,18);
    coral(b,2.41,-1.77,.62,0xa3759e,.88,52);
    coral(b,3.39,-1.45,-.29,0xe49c75,.73,20);
    coral(b,-4.81,-1.62,-.26,0x8b5579,.62,32);
    // Iron anchor and draped chain.
    const a=[.15,-1.24,.73],foot=[-.28,-1.91,.94];
    b.beam(a,foot,.12,0x344b4c,4);
    b.beam([-.11,-1.46,.73],[.43,-1.60,.72],.10,0x53665e,4);
    for(const side of [-1,1]){
      const k=[foot[0]+.36*side,foot[1]+.10,foot[2]];
      b.beam(foot,k,.118,0x3e5351,4);
      b.beam(k,[k[0]+side*.10,k[1]+.22,k[2]-.06],.105,0x424d47,4);
      b.box(k[0]+side*.094,k[1]+.26,k[2]-.04,.176,.107,.133,0x6a7864,4,side*.2);
    }
    for(let i=0;i<15;i++){
      const t=i*.08;
      const x=.21+t,y=-1.22-.285*Math.sin(t*2.3);
      b.box(x,y,.74+.22*t,.083,.060,.084,i%2?0x536f66:0x647369,4,i);
    }
    // Terracotta amphora with two angular loop handles.
    const x=1.61,y=-1.68,z=1.02;
    for(const [dy,rad,c] of [[-.242,.112,0xab6948],[-.149,.166,0xbf8058],[-.050,.218,0xe4a16c],[.046,.208,0xbf7b50],[.137,.136,0xbd7b55],[.202,.11,0xd3915a],[.265,.134,0xe5aa77]]){
      b.box(x,y+dy,z,rad*1.49,.102,rad*1.53,c,0,.17);
    }
    for(const side of [-1,1]){
      b.beam([x+side*.100,y+.188,z],[x+side*.241,y+.174,z],.048,0xcb8356);
      b.beam([x+side*.241,y+.174,z],[x+side*.26,y-.002,z],.047,0xbd7d54);
      b.beam([x+side*.26,y-.002,z],[x+side*.146,y-.11,z],.046,0xab6947);
    }
    // A little detached reef for the artifacts, with open deep water underneath.
    for(let i=0;i<8;i++){
      b.box(-2.23+(i%4)*.20,-1.97+Math.sin(i)*.09,1.13-(i>3?.24:0),.21,.16,.26,0x496e6d);
    }
    return b.mesh(r);
  }
  function ship(r) {
    const b=new Blocks(),rand=stable(23);
    for(let i=-13;i<=13;i++){
      const x=i*.102;
      const t=Math.abs(x)/1.46;
      const width=(.77-.42*t*t-.235*t*t*t)*(x>0?1:1.02);
      const end=.031*t*t;
      b.box(x,-.111+end,0,.107,.157,width*.70,0x603220,2);
      b.box(x,-.009+end,0,.107,.130,width*.91,i%3?P.hull:0x7f4430,2);
      b.box(x,.087+end,0,.108,.095,width,0x944f32,2);
      b.box(x,.151+end,0,.107,.051,width*.96,0xd59a5d,2);
      b.box(x,.177+end,0,.106,.019,width*.84,0xb47745,2);
      for(const side of [-1,1]){
        b.box(x,.053+end,side*width*.50,.10,.032,.023,0xedba72);
        b.box(x,.212+end,side*width*.481,.107,.026,.031,0x70402d,2);
        if(i%2===0) b.box(x,.194+end,side*width*.462,.020,.073,.025,0xc1895b,2);
        if(i%3===0 && Math.abs(i)<12){
          b.box(x,.094+end,side*width*.516,.077,.047,.034,0xd2a465,4);
          b.box(x,.092+end,side*width*.542,.043,.028,.020,0x271f23);
        }
      }
    }
    b.box(-.987,.233,0,.388,.143,.493,0x8e5635,2);
    b.box(-1.022,.333,0,.346,.066,.445,0xc78f56,2);
    for(const z of [-.246,.246]) b.box(-.993,.253,z,.214,.064,.021,0xffbf68,1);
    b.box(-.40,.224,.076,.233,.092,.183,0x895431,2);
    b.box(-.40,.274,.076,.242,.026,.195,0xc6935a,2);
    b.beam([1.04,.197,0],[1.77,.51,0],.063,0x986437,2);
    b.beam([1.065,.097,0],[1.70,.45,0],.042,0xd08d40,4);
    for(const sign of [-1,1]) b.beam([1.03,.098,sign*.15],[1.72,.473,0],.017,0x795a40);
    const masts=[[-.80,1.60,.78],[.001,2.075,.99],[.79,1.72,.87]];
    masts.forEach(([x,h,width],idx)=>{
      b.beam([x,.12,0],[x,h,0],.058,0x85502e,2);
      b.box(x,h-.38,0,.164,.044,.166,0xab8050,2);
      b.box(x,h-.26,0,.052,.025,.056,P.brass,4);
      for(const [low,high,w] of [[.44,h*.66,width],[h*.69,h*.87,width*.73]]){
        const rows=7, cols=9;
        for(let iy=0;iy<rows;iy++) for(let iz=0;iz<cols;iz++){
          const u=(iz+.5)/cols-.5,v=(iy+.5)/rows;
          const narrow= .81+(.19*(1-v));
          const q=u*w*narrow;
          const sag=(1-u*u*3.7)*Math.sin(v*Math.PI)*.166;
          const sx=x+.75*q+sag, sy=mix(low,high,v)+Math.pow(Math.abs(u),2)*.105;
          const red=idx===1 && ((iy>=2 && iy<=4 && Math.abs(iz-4)<=1) || (iy===3 && Math.abs(iz-4)<=3) || (iy===1&&Math.abs(iz-4)===4));
          const edging=iy===0 || iy===rows-1;
          const cloth=red?(iz%2?0xce4d36:0xb44435):edging?0xebc89c:rand()<.25?0xf3deaa:0xffedc3;
          b.box(sx,sy,.66*q,w/cols*1.26,(high-low)/rows*1.16,.054,cloth,6,-.72);
        }
        const y=high+.026,z=.66*w*.48;
        b.beam([x-w*.37,y,-z],[x+w*.37,y,z],.046,0x97592d,2);
        for(const sign of [-1,1]){
          b.beam([x+(w*.36)*sign,y,z*sign],[x+.02,y+.13,0],.014,0x9e7d50);
          b.beam([x+sign*w*.37,y,z*sign],[x-.24,.204,.35*sign],.013,0x9d7349);
        }
      }
      for(const side of [-1,1]){
        b.beam([x-.23,.183,side*.36],[x,h-.27,0],.014,0x7f664b);
        b.beam([x+.30,.187,side*.36],[x,h-.24,0],.014,0x806f50);
        for(let i=1;i<=5;i++){
          const f=i/8,dy=mix(.20,h-.31,f),dz=mix(side*.36,0,f);
          b.beam([mix(x-.23,x,f),dy,dz],[mix(x+.30,x,f),dy,dz],.010,0xa38559);
        }
      }
      for(let j=0;j<5;j++) b.box(x-.036*(j+1),h-.036-.011*j,.016*Math.sin(j*.7),.048,.080-.008*j,.026,idx===1?P.ruddy:0xc79556);
    });
    b.beam([-1.27,.28,0],[-.8,1.59,0],.016,0xa58b61);
    b.beam([-.8,1.60,0],[0,2.066,0],.017,0x8f7552);
    b.beam([0,2.063,0],[.79,1.72,0],.017,0x8f7552);
    b.beam([.79,1.72,0],[1.76,.505,0],.016,0x806543);
    // Foresail between the foremast and bowsprit.
    for(let i=0;i<8;i++){
      const t=i/8, y=.6+t*.61;
      b.box(1.31-.31*t,y,.081-.062*t,.46*(1-t)+.061,.082,.033,i%2?0xeacfa4:0xf7e1af,6,-.30);
    }
    return b.mesh(r);
  }
  function fish(){
    const b=new Blocks();
    b.box(0,0,0,.203,.093,.064,0xdf9062);
    b.box(.080,.008,0,.143,.102,.076,0xffa878);
    b.box(.133,.024,.038,.026,.024,.015,0x263544);
    b.box(.133,.024,-.038,.026,.024,.015,0x263544);
    b.box(-.141,0,0,.09,.032,.049,0xea8a58);
    b.box(-.186,.048,0,.061,.050,.053,0xe3a869);
    b.box(-.186,-.042,0,.061,.049,.053,0xd17e55);
    return b.data;
  }
  function crab(r) {
    const b=new Blocks();
    b.box(0,0,0,.18,.085,.13,0xc55942);
    b.box(0,.052,.064,.07,.047,.042,0xe08762);
    for(const side of [-1,1]){
      for(let i=0;i<3;i++) b.box(.10*side,-.018,i*.047-.047,.089,.027,.031,0xdb764f,0,side*.25);
      b.box(.12*side,.034,.087,.081,.053,.041,0xe28058);
      b.box(.161*side,.066,.118,.091,.068,.064,0xe68361);
      b.box(.03*side,.071,.068,.020,.022,.014,0x242930);
    }
    return b.mesh(r);
  }
  function buoy(r){
    const b=new Blocks();
    b.box(0,.023,0,.234,.086,.21,0xab432c);
    b.box(0,.079,0,.179,.065,.176,0xe88554);
    b.box(0,.154,0,.059,.12,.059,0xf1dbb4);
    b.box(0,.238,0,.103,.056,.101,0xc64939);
    b.box(0,.261,0,.045,.041,.048,0xffbe60,1);
    return b.mesh(r);
  }
  function gull() {
    const b=new Blocks(),w=new Blocks();
    b.box(.022,0,0,.104,.055,.064,0xfff0d7);
    b.box(.079,.021,0,.060,.043,.053,0xffffec);
    b.box(.12,.012,0,.031,.020,.026,0xf7b565);
    b.box(-.05,-.003,0,.064,.021,.058,0xb4bfc0);
    w.beam([0,0,0],[-.024,.022,.109],.038,0xfff1d6,0,.056);
    w.beam([-.024,.022,.109],[-.073,.012,.213],.032,0xe4e6d5,0,.047);
    w.box(-.090,.007,.229,.055,.024,.046,0x4e6067);
    return {body:b.data,wing:w.data};
  }
  function clouds(r,color=0xf4dbbe) {
    const b=new Blocks(),rand=stable(76);
    for(let i=0;i<27;i++){
      const x=(rand()-.5)*.89,z=(rand()-.5)*.42;
      const y=.14*Math.max(0,1-x*x*4.5)+rand()*.11;
      b.box(x,y,z,.23+rand()*.12,.14+rand()*.14,.18+rand()*.09,color);
    }
    return b.mesh(r);
  }
  function lightning(r){
    const b=new Blocks();
    const route=[[0,.22,0],[-.11,-.08,0],[.043,-.081,0],[-.10,-.36,.014],[.061,-.34,.017],[-.02,-.81,.015]];
    for(let j=1;j<route.length;j++) b.beam(route[j-1],route[j],.044,0xc8e8ff,1);
    b.beam(route[3],[.119,-.49,-.048],.024,0xe6f1ff,1);
    return b.mesh(r);
  }
  function whale(r) {
    const b=new Blocks(),rand=stable(81);
    for(let i=-9;i<=9;i++){
      const x=i*.091,rad=Math.sqrt(Math.max(.027,1-(x/.88)**2));
      const y=.025*x+.10*x*x;
      b.box(x,y,0,.10,rad*.37,rad*.45,i%2?0x3b7793:0x4d9ca9);
      b.box(x,y-rad*.12,0,.10,rad*.128,rad*.395,0x9bced0);
      if(i>2&&i<8)for(const side of [-1,1]) b.box(x,y+.006,rad*.218*side,.083,.046,.027,0x578b9b);
    }
    for(const side of [-1,1]){
      b.box(.575,.063,.185*side,.052,.042,.042,0x18353f);
      b.box(.59,.076,.207*side,.019,.018,.009,0xe8e3d4);
      b.beam([.212,-.033,side*.166],[.056,-.15,side*.38],.077,0x315a74,0,.112);
      b.beam([-.773,.06,.016*side],[-.966,.172,side*.22],.107,0x366d87,0,.133);
      b.box(-1.02,.173,side*.252,.122,.072,.173,0x4d8a9b,0,-side*.34);
    }
    for(let i=0;i<7;i++){
      b.box(.52+(rand()-.5)*.26,.141+(rand()-.5)*.058,(rand()-.5)*.27,.034,.032,.045,0x6ca6b5);
    }
    return b.mesh(r);
  }
  function beacon(r){
    const b=new Blocks();
    for(let i=0;i<7;i++){
      b.box(.15+i*.125,0,0,.132,.046+i*.025,.067+i*.045,0xffce81,7);
    }
    return b.mesh(r);
  }
  function atollOnPatio(r) {
    const wood=new Blocks(), jelly=new Blocks(), rand=stable(90);
    const scale=.60, originX=10.05, originY=-3.47, originZ=.35;
    const place=(batch,x,y,z,w,h,d,color,type=0,yaw=0)=>{
      batch.box(originX+x*scale,originY+y*scale,originZ+z*scale,w*scale,h*scale,d*scale,color,type,yaw);
    };
    for(let j=-5;j<=5;j++){
      wood.box(10.05,-3.66,j*.62,4.45,.36,.614,j%2===0?0x8e765a:0x85705a,2);
    }
    for(const z of [-2.95,2.95]){
      wood.box(11.68,-5.03,z,.39,2.81,.42,0x775b42,2);
      wood.box(11.68,-6.34,z,.46,.20,.48,0x514b43,2);
      wood.beam([11.68,-5.02,z],[11.68,-3.85,z-(z/Math.abs(z))*.95],.18,0x84664b,2);
    }
    for(const [y,h,c] of [[.11,.21,0x654237],[.28,.17,0xa97552],[.43,.14,0xcfa77d],[.60,.20,0xd9b987],[.78,.18,0xf0d49e]]){
      place(wood,0,y,0,5.18,h,5.18,c);
    }
    for(let i=0;i<34;i++){
      const x=(rand()-.5)*5.12,z=(rand()-.5)*5.10;
      place(wood,x,.87,z,.055+rand()*.09,.027,.056,[0xa77456,0xffe8b5,0xcb9362][i%3]);
    }
    for(let i=-6;i<=6;i++)for(let j=-6;j<=5;j++){
      const x=-1.52+i*.14,z=-1.39+j*.14;
      const level=1.0-(i*i+j*j)/(.92*49);
      if(level<0)continue;
      const top=1.35+.34*level;
      place(wood,x,top-.20,z,.146,.42,.146,level>.48?0x98ab71:0xf0d3a1);
    }
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4+.17,x=-1.52+Math.cos(a)*.49,z=-1.41+Math.sin(a)*.38;
      const trunk=1.72+(i%3)*.086;
      place(wood,x,1.75+(trunk-1.20)*.46,z,.092,.63,.09,0x997044);
      for(let j=0;j<5;j++){
        const yaw=j*1.257+i*.2;
        place(wood,x+Math.cos(yaw)*.16,trunk+.40,z+Math.sin(yaw)*.16,.39,.072,.18,j%2?0x729c67:0x4a875e,0,-yaw);
      }
    }
    for(let i=0;i<25;i++){
      const x=-1.03+i*.133,z=-.98+i*.014;
      place(wood,x,1.43,z,.121,.073,.22,0xc29a6e,2);
      if(i%3===0)place(wood,x,1.18,z,.053,.47,.06,0x9c7954,2);
    }
    for(let i=0;i<6;i++){
      const x=-.72+i*.55,z=-.95+i*.057+(i===5?0:i%2===0?.53:-.53);
      const w=i===5?.73:.48;
      place(wood,x,1.38,z,w+.16,.070,.62,0xc79260,2);
      place(wood,x,1.57,z,w,.28,.38,0xe2c597);
      for(let k=0;k<4;k++)place(wood,x,1.735+k*.048,z,w+.12-k*.11,.056,.53-k*.103,0xa77648);
      place(wood,x,1.55,z+.196,w*.69,.16,.02,0x5a9089);
      place(wood,x+.11,1.43,z+.261,w*.37,.017,.105,0x22a6a7);
    }
    const teal=[0x67d8bd,0x6fdfcb,0x49b9ac,0x42b9bd,0x52b9bc];
    for(let i=-12;i<=12;i++)for(let j=-12;j<=12;j++){
      const x=i*.204,z=j*.204;
      const land=((x+1.52)/.99)**2+((z+1.39)/.80)**2;
      if(land<1)continue;
      const hole=(x-1.17)**2+(z-1.1)**2<1.17;
      place(jelly,x,1.27+(rand()-.5)*.032,z,.212,.045,.212,hole?0x269aab:teal[(i+j+24)%5],5);
    }
    for(const side of [-1,1]){
      place(jelly,0,1.08,side*2.60,5.18,.42,.028,0x56c9c1,5);
      place(jelly,side*2.60,1.08,0,.028,.42,5.18,0x5ecfbd,5);
    }
    place(wood,-1.64,1.40,.29,.56,.045,.19,0x6e958d);
    place(wood,-1.75,1.53,.43,.72,.092,.087,0xe5f2d5);
    place(wood,-1.68,1.61,.43,.26,.04,.70,0xcce9d7);
    for(const side of [-1,1]){
      place(wood,-1.73,1.44,.43+side*.15,.50,.044,.055,0x9ec7bf);
      place(wood,-1.68,1.61,.43+side*.34,.26,.044,.084,0x23b2ad);
    }
    return {atollStand:wood.mesh(r),atollWater:jelly.mesh(r)};
  }
  function build(r) {
    const seaAround=new Blocks();
    seaAround.box(0,-7.12,0,240,.075,240,0x428d97,9);
    const table=patio(r);
    const adjacent=atollOnPatio(r);
    return {
      ...table,...adjacent,seaAround:seaAround.mesh(r),coast:coastalGround(r),seal:seal(r),sea:sea(r),island:islands(r),underwater:underwater(r),ship:ship(r),
      dinghy:smallBoat(r),fish:fish(),gull:gull(),cloud:clouds(r),stormCloud:clouds(r,0x424959),
      lightning:lightning(r),whale:whale(r),buoy:buoy(r),crab:crab(r),beacon:beacon(r),
      particles:new Blocks().mesh(r,true), wildlife:new Blocks().mesh(r,true)
    };
  }
  window.BottleModels={build,stable};
})();
