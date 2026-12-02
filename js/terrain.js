'use strict';

// 岛屿地形。每座岛按 48×48 格惰性烘焙（每格 144×144 像素，3 像素 / 世界单位）：
// 只有出现在视野附近的格子才会生成，整座岛不再常驻内存，大岛也能用更细的像素网格。
// 画法按像素艺术惯例：斜切角的轮廓 → 1 像素描边 → 草皮高光 / 阴影边 → 草皮侧壁 → 泥土层 →
// 带层理、裂纹和左右受光的岩壁，明暗全部量化到有限色阶并抖动。
(() => {
  const {Buf,ramp,rampOf,hash,noise1,noise2,clamp,bayer,parse,withAlpha}=Sky.Pixel;
  const props=Sky.props;
  const T=3,CHUNK=48,CS=CHUNK*T,PAD={x:8,y:9},DEPTH=48;
  const C={
    outline:'#22395a',outlineGrass:'#1e4d44',
    grass:rampOf(['#5aa878','#72bd8a','#8ad09c','#9fdda9','#b6e8bd']),
    grassSide:rampOf(['#3f8a62','#4f9c6c','#5eac78']),
    flowers:['#ffffff','#ffe08a','#ffb7c9','#c9dcff'].map(parse),
    dirt:rampOf(['#6f4d31','#8a6440','#a67d52','#c09766','#d8b488']),
    rock:rampOf(['#2c4770','#3a5a86','#4b6c99','#5d80ad','#7396c0','#8fb0d4','#b0c9e5']),
    pave:rampOf(['#b3c4d6','#c9d7e6','#cddbea','#d6e1ee']),
    paveGrout:'#bccbdc',paveBig:'#aebfce',paveEdgeLight:'#eef5fb',paveEdgeDark:'#9db1c6',
    path:'#eef4fa',pathShade:'#d7e3ee',pathEdge:'#6fb585',
    court:'#7cc79b',courtBasket:'#a8d8bb',courtLine:'#f4fbff',
    track:'#e3a494',trackLine:'#fff6ea',
    water:rampOf(['#3f8fd0','#5aa8e0','#7fbfea','#a5d6f2']),waterGlint:'#e6f5fd',shore:'#d5ead6',shoreEdge:'#6fa88a',
  };
  const GRASSY={camp:1,park:1,dorm:1};
  const WALL={library:'#8fb2d4',hall:'#7fa8c4',class:'#8caac6',food:'#c6ad91',dorm:'#93b0c9',concert:'#a4a9cc',museum:'#89a8c2',towers:'#7b9dc0',gym:'#7fa8c4'};
  const PATH=parse(C.path),PATH_SHADE=parse(C.pathShade),GROUT=parse(C.paveGrout),PAVE_BIG=parse(C.paveBig);

  const silhouette=(w,h)=>[[1,7],[7,1],[w-15,1],[w,6],[w,h-9],[w-8,h],[11,h],[1,h-7]];
  // 岩壁顶边：顶面轮廓的下边界（含两侧斜角），单位为像素。
  function cliffTop(tx,w,h){
    const l=T,a=11*T,b=(w-8)*T,r=w*T;
    if(tx<l||tx>=r) return NaN;
    if(tx<a) return (h-7)*T+(tx-l)*(7*T)/(a-l);
    if(tx>=b) return (h-9)*T+(r-tx)*(9*T)/(r-b);
    return h*T;
  }
  // 岩壁深度：中间最深、两端收薄，叠三层噪声形成参差的岩齿。
  function cliffDepth(tx,w,seed){
    const u=tx/T,side=clamp(Math.min(u-1,w-u)/22,0,1),f=Math.pow(side,.7);
    const jag=noise1(u*.13,seed)*5+noise1(u*.41,seed+3)*2.6+Math.abs(noise1(u*.07,seed+9)-.5)*6;
    return (5+29*f+jag)*T;
  }
  function grassTex(x,y,seed){
    if(hash(x>>1,y>>1,23)<.0035) return C.flowers[(hash(x,y>>1,24)*C.flowers.length)|0];
    if(hash(x,y>>1,22)<.035) return C.grass[1];
    const hv=hash(x,y,21);
    if(hv<.03) return C.grass[1];
    if(hv>.975) return C.grass[3];
    return noise2(x/12,y/12,seed+4)>.58+(bayer(x,y)-.5)*.2?C.grass[1]:C.grass[2];
  }
  function paveTex(x,y){
    if(x%54===0||y%54===0) return PAVE_BIG;       // 大石板缝
    if(x%18===0||y%18===0) return GROUT;         // 小砖缝
    const hv=hash(x,y,31);
    if(hv<.025) return C.pave[0];
    if(hv>.99) return C.pave[3];
    return ((x/18|0)+(y/18|0))&1?C.pave[1]:C.pave[2];
  }
  const floorTex=(x,y)=>((x/12|0)+(y/12|0))&1?parse('#dfe9f3'):parse('#d3e0ec');

  function bakeBuf(island,inside,i,j){
    const w=island.width/2,h=island.height/2,seed=(Math.round(island.cx)*7+Math.round(island.cy)*13)|0;
    const W=w*T,H=h*T,kind=island.kind,grass=GRASSY[kind]===1;
    const ox=(i*CHUNK-PAD.x)*T-1,oy=(j*CHUNK-PAD.y)*T-1,N=CS+2;
    const b=new Buf(N,N,ox,oy),d=b.d,cliff=new Uint8Array(N*N);
    // 1. 岩壁：逐列从顶面下边界往下画。
    const xEnd=Math.min(ox+N,W);
    for(let x=Math.max(ox,T);x<xEnd;x++){
      const top=cliffTop(x,w,h)-2;
      if(top>=oy+N) continue;
      const depth=cliffDepth(x,w,seed),bottom=top+depth,row0=Math.max(Math.round(oy),Math.round(top)),row1=Math.min(Math.round(oy+N),Math.round(bottom));
      if(row1<=row0) continue;
      const u=x/T,facet=.5+.5*Math.sin(u*.085+noise1(u*.03,seed+5)*4),col=1.14-.26*(u/w);
      const cell=Math.floor(u/6),hasCrack=hash(cell,7,seed)<.6;
      const crackX=Math.round((cell*6+hash(cell,8,seed)*6)*T),crackStart=hash(cell,9,seed)*.45*(depth-8),crackLen=(2+hash(cell,10,seed)*7)*T;
      const wob=noise1(u*.06,seed+11)*1.3*T,deep=depth-8;
      for(let y=row0;y<row1;y++){
        const k=y-top,idx=(y-oy)*N+(x-ox);
        cliff[idx]=1;
        if(k<3){ d[idx]=k===0?C.grassSide[2]:k===1?C.grassSide[1]:hash(x,0,seed+1)<.3?C.grassSide[0]:C.grassSide[1]; continue; }
        if(k<8){
          const hv=hash(x,y>>1,seed+2);
          d[idx]=k===3?C.dirt[0]:hv<.09?C.dirt[4]:hv>.92?C.dirt[1]:hv>.6?C.dirt[3]:C.dirt[2];
          continue;
        }
        const v=(k-8)/deep;
        let light=(1-.6*Math.pow(v,.85))*(.78+.42*facet)*col+(hash(x,y,3)-.5)*.14+(noise2(x*.06,y*.06,seed+15)-.5)*.24;
        // 层理界面带两层抖动，顶面一道亮边、底面一道暗边。
        const local=((y+wob+noise1(u*.5,seed+13)*4)%16+16)%16;
        if(local<1) light+=.26; else if(local>14.5) light-=.22;
        if(hasCrack&&x===crackX&&k-8>crackStart&&k-8<crackStart+crackLen) light-=.32;
        if(v>.93) light=0;
        d[idx]=ramp(C.rock,light,x,y);
      }
    }
    // 2. 顶面：草皮或铺砖。
    const face=new Buf(N,N,ox,oy);
    face.poly(silhouette(w,h).map(([a,c])=>[a*T,c*T]),1);
    const fm=face.d;
    for(let y=oy;y<oy+N;y++)for(let x=ox;x<ox+N;x++){
      const idx=(y-oy)*N+(x-ox);
      if(fm[idx]) d[idx]=grass?grassTex(x,y,seed):paveTex(x,y);
    }
    // 3. 校园地面：小径、池塘、跑道。
    if(!inside) grounds(b,island.id,W,H,seed);
    // 4. 顶面边缘：受光边（上、左）与背光边（下、右）。
    for(let y=oy+1;y<oy+N-1;y++)for(let x=ox+1;x<ox+N-1;x++){
      const idx=(y-oy)*N+(x-ox);
      if(!fm[idx]) continue;
      const up=fm[idx-N]>0,dn=fm[idx+N]>0,lf=fm[idx-1]>0,rt=fm[idx+1]>0;
      if(!up||!lf) d[idx]=grass?C.grass[4]:parse(C.paveEdgeLight);
      else if(!dn||!rt) d[idx]=grass?C.grass[1]:parse(C.paveEdgeDark);
    }
    // 5. 场景道具。
    if(!inside) scenery(b,island,W,H);
    else if(island.building) shell(b,W*.155,H*.15,W*.69,H*.54,kind);
    // 6. 整体描边；底边 randomly 垂下一撮草。
    for(let y=oy+1;y<oy+N-1;y++)for(let x=ox+1;x<ox+N-1;x++){
      const idx=(y-oy)*N+(x-ox);
      if(d[idx]) continue;
      let near=0,grassNear=0;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        if(!dx&&!dy) continue;
        const k=idx+dy*N+dx;
        if(fm[k]) {near=1;grassNear=1;} else if(cliff[k]) near=1;
      }
      if(!near) continue;
      const hang=grassNear&&fm[idx-N]&&!fm[idx+N]&&hash(x,0,seed+6)<.4;
      d[idx]=hang?C.grassSide[0]:parse(grassNear?C.outlineGrass:C.outline);
    }
    const out=new Buf(CS,CS,ox+1,oy+1);
    for(let y=0;y<CS;y++) out.d.set(d.subarray((y+1)*N+1,(y+1)*N+1+CS),y*CS);
    return out;
  }
  const bake=(island,inside,i,j)=>bakeBuf(island,inside,i,j).toCanvas();
  const columns=island=>Math.ceil((island.width/2+PAD.x*2)/CHUNK);
  const rows=island=>Math.ceil((island.height/2+PAD.y+DEPTH)/CHUNK);
  // 整座岛的预览图（供工具与调试使用）。
  function whole(island,inside){
    const w=island.width/2+PAD.x*2,h=island.height/2+PAD.y+DEPTH,b=new Buf(w*T,h*T,-PAD.x*T,-PAD.y*T);
    for(let j=0;j<rows(island);j++)for(let i=0;i<columns(island);i++){
      const chunk=bakeBuf(island,inside,i,j);
      b.stamp(chunk,chunk.ox,chunk.oy);
    }
    return b;
  }
  const bakeBufOriginX=i=>(i*CHUNK-PAD.x)*T,bakeBufOriginY=j=>(j*CHUNK-PAD.y)*T;

  // ---------- 校园地面（百分比坐标，与航图共用同一套布局） ----------
  function grounds(b,id,W,H,seed){
    const X=p=>p/100*W,Y=p=>p/100*H,lw=pct=>Math.max(3,Math.round(pct/100*Math.sqrt(W*H)));
    const pts=list=>list.map(([a,c])=>[X(a),Y(c)]);
    function path(list,width,edge){
      const t=pts(list);
      if(edge) b.polyline(t,edge,width+2);
      b.polyline(t,C.path,width);
      const xs=t.map(p=>p[0]),ys=t.map(p=>p[1]);
      b.each(Math.min(...xs)-width,Math.min(...ys)-width,Math.max(...xs)+width+1,Math.max(...ys)+width+1,
        (x,y)=>b.get(x,y)===PATH&&hash(x,y,41)<.13?PATH_SHADE:0);
    }
    const rect=(x,y,w,h,c)=>b.rect(x,y,w,h,c);
    function grassRect(x,y,w,h){
      b.each(x,y,x+w+1,y+h+1,(px,py)=>grassTex(px,py,seed));
    }
    function paveRect(x,y,w,h){
      b.each(x,y,x+w+1,y+h+1,(px,py)=>paveTex(px,py));
      b.frame(x,y,w,h,C.paveGrout);
    }
    function pitch(a,c,p,q,basket){
      const x=X(a),y=Y(c),w=X(p),h=Y(q);
      rect(x,y,w,h,basket?C.courtBasket:C.court);b.frame(x,y,w,h,C.courtLine);
      b.hline(x,x+w,y+(h>>1),C.courtLine);
      b.ellipse(x+(w>>1),y+(h>>1),Math.max(2,w*.12),Math.max(2,w*.12),C.courtLine);
      b.ellipse(x+(w>>1),y+(h>>1),Math.max(1,w*.12-1),Math.max(1,w*.12-1),basket?C.courtBasket:C.court);
      for(const top of [true,false]) b.frame(x+w*.26,top?y:y+h*(1-.16),w*.48,h*.16,C.courtLine);
    }
    if(id==='green'){
      grassRect(X(4),Y(6),X(92),Y(87));
      const trails=[
        [[5,76],[14,61],[21,32],[36,42],[48,63],[62,69],[72,87],[92,90]],
        [[5,27],[24,25],[40,12],[58,18],[65,30],[68,47],[61,61],[47,81],[34,88],[12,85],[5,76]],
        [[17,86],[30,70],[37,50],[46,42],[51,23],[58,18],[74,13],[84,20],[91,38],[95,67],[92,90]],
        [[30,70],[23,60],[14,61]],[[37,50],[36,42],[40,12]],[[51,23],[62,35],[68,47]],
      ];
      for(const t of trails) path(t,lw(2.6),C.pathEdge);
      const pond=[[71,31],[75,24],[80,23],[85,31],[88,47],[91,67],[88,78],[79,80],[75,74],[74,58],[69,45]];
      const shrink=list=>{const cx=list.reduce((s,p)=>s+p[0],0)/list.length,cy=list.reduce((s,p)=>s+p[1],0)/list.length;
        return list.map(([a,c])=>[cx+(a-cx)*.9,cy+(c-cy)*.94]);};
      const s1=shrink(pond),s2=shrink(s1),s3=shrink(s2);
      b.poly(pts(pond),C.shoreEdge);b.poly(pts(s1),C.shore);
      b.poly(pts(s2),C.water[1]);
      const ix=X(80),iy=Y(52);
      b.poly(pts(s3).map(([a,c])=>[ix+(a-ix)*.78-6,iy+(c-iy)*.78-5]),C.water[0]);
      b.each(X(68),Y(22),X(93),Y(82),(x,y)=>{const c=b.get(x,y);return c===C.water[1]&&hash(x,y>>1,43)<.06?C.water[2]:c===C.water[2]&&hash(x,y>>1,44)<.05?C.waterGlint:0;});
      for(const [a,c] of [[73,36],[77,52],[83,63],[80,73]]) b.ellipse(X(a),Y(c),5,2,'#7cc79b');
    } else if(id==='stadium'){
      paveRect(X(4),Y(6),X(92),Y(88));
      const x=X(8),y=Y(9),w=X(37),h=Y(80),r=Math.min(X(18),Y(18));
      b.round(x,y,w,h,r,C.track);
      for(let n=1;n<=4;n++){const inset=n*Math.round(Y(1.1));b.round(x+inset,y+inset,w-2*inset,h-2*inset,Math.max(2,r-inset),C.trackLine);
        const more=inset+2;b.round(x+more,y+more,w-2*more,h-2*more,Math.max(1,r-more),C.track);}
      pitch(15,24,23,50);pitch(50,12,18,21);pitch(50,37,18,48);
      for(let n=0;n<3;n++)for(let k=0;k<2;k++)pitch(71+k*11,12+n*25,9.5,22,true);
    } else if(id==='new_main'){
      grassRect(X(22),Y(24),X(56),Y(47));
      for(const a of [34,50,65]) path([[a,24],[a,71]],lw(1.5));
      for(const c of [35,57]) path([[22,c],[78,c]],lw(1.4));
      b.frame(X(38),Y(34),X(23),Y(23),C.courtLine);
    } else if(id==='main_hall'){
      grassRect(X(54),Y(10),X(40),Y(76));
      for(const c of [28,65]){path([[54,c-13],[74,c],[94,c-13]],lw(2));path([[54,c+15],[74,c],[94,c+15]],lw(2));}
      path([[52,47],[94,47]],lw(2.1));
    } else if(id==='library'){
      grassRect(X(78),Y(9),X(14),Y(69));path([[84,10],[87,29],[81,43],[85,64],[84,77]],lw(1.8));
      path([[7,80],[90,80],[90,86]],lw(2.3));
    } else if(id==='family'||id==='dorm_south'||id==='dorm_north'||id==='gym'){
      path([[5,50],[93,50]],lw(2.3));path([[48,6],[48,89]],lw(2));
    }
  }

  // ---------- 场景道具 ----------
  function scenery(b,island,W,H){
    const kind=island.kind,w=W/T,h=H/T;
    if(island.building){
      const s=kind.length*11;
      props.shadow(b,10*T+3,H-4*T+1,20,6,.22);props.tree(b,10*T,H-4*T,19,s);
      props.shadow(b,W-9*T+3,11*T+1,20,6,.22);props.tree(b,W-9*T,11*T,19,s+1);
      for(const fx of [.3,.7]) props.lamp(b,W*fx+24,H*.82);
    } else if(kind==='camp'){
      // 求是广场：铺砖场地、纪念碑、雕塑、四棵树、两盏灯。
      b.each(14*T,15*T,W-14*T,H-19*T,(x,y)=>paveTex(x,y));
      b.frame(14*T,15*T,W-28*T,H-34*T,GROUT);
      props.shadow(b,w*.36*T+8,h*.52*T,24,7,.26);props.tower(b,w*.36*T,h*.58*T);
      props.shadow(b,w*.62*T+6,h*.70*T,44,9,.26);props.monument(b,w*.62*T,h*.74*T);
      for(const [tx,ty,s] of [[24,40,20],[44,h-28,15],[w-24,38,20],[w-46,h-26,17]]){
        props.shadow(b,tx*T+6,ty*T+2,s*.9,s*.32,.24);props.tree(b,tx*T,ty*T,s,tx|0);
      }
      props.lamp(b,w*.18*T,h*.80*T);props.lamp(b,w*.82*T,h*.80*T);
    } else if(kind==='park'){
      for(const [u,v,s] of [[.11,.21,7],[.18,.42,8],[.28,.16,8],[.29,.54,7],[.36,.28,6],[.45,.71,6],[.57,.40,7],[.58,.79,8],[.66,.17,6],[.68,.84,7],[.92,.25,5],[.08,.62,6],[.42,.30,5],[.80,.52,6]]){
        const tx=u*W,ty=v*H,r=s*1.6|0;
        props.shadow(b,tx+6,ty+2,r*1.2,r*.45,.22);props.tree(b,tx,ty,r,(u*97+v*31)*100|0);
      }
    } else if(kind==='gate'){
      props.shadow(b,W/2+10,H*.62+4,48,10,.26);
      props.gatehouse(b,W/2,Math.round(H*.64),110);
    }
  }

  // 室内视角下的建筑外壳：墙体一圈、瓷砖地面、北墙一排窗、南墙正中开门。
  function shell(b,x,y,w,h,kind){
    const wall=parse(WALL[kind]||'#8fb2d4');
    b.rect(x+6,y+8,w+3,h+3,withAlpha(parse('#17355a'),.28));
    b.round(x,y,w,h,6,parse(C.outline));
    b.round(x+1,y+1,w-2,h-2,5,wall);
    b.each(x+7,y+7,x+w-7,y+h-7,(px,py)=>floorTex(px,py));
    for(let col=x+21;col<x+w-26;col+=27){
      b.rect(col,y+8,15,12,'#16324f');b.rect(col+1,y+9,13,10,'#9fd0f5');b.hline(col+1,col+13,y+9,'#d6ecfc');b.set(col+2,y+10,'#ffffff');
    }
    const mid=x+w/2;
    b.rect(mid-12,y+h-7,24,7,'#c9dbea');b.hline(mid-12,mid+11,y+h-7,'#6f8fae');
    for(const q of [-1,1]) b.round(mid+q*w*.36-9,y+h-24,18,13,2,'#a9c6de');
  }

  function drawPreview(ctx,island,x,y) {
    const face=silhouette(island.width/2,island.height/2);
    const draw=(color,drop)=>{
      ctx.fillStyle=color;
      ctx.beginPath();
      face.forEach(([u,v],i)=>i?ctx.lineTo(x+u,y+v+drop):ctx.moveTo(x+u,y+v+drop));
      ctx.closePath();
      ctx.fill();
    };
    draw('#56799d',5);
    draw(GRASSY[island.kind]?'#8ad09c':'#c9d7e6',0);
  }

  Sky.terrain={T,CHUNK,PAD,DEPTH,bake,bakeBuf,columns,rows,whole,drawPreview,bakeBufOriginX,bakeBufOriginY};
})();
