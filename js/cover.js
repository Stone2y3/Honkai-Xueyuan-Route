'use strict';

// 封面与游戏场景共用同一套像素画工具箱：分层色带加抖动的天空、受光的积云、
// 平行投影的浮空岛（草皮 → 草侧壁 → 泥土层 → 带层理的岩壁）、带窗格与女儿墙的楼、分簇的树冠，
// 整体 1 像素描边后按最近邻放大 2 倍。远景岛先按低分辨率绘制再放大，拉开景深。
(() => {
  const {Buf,outline,ramp,rampOf,mix,tone,hash,noise1,noise2,bayer,bayerFine,parse}=Sky.Pixel;
  const props=Sky.props,W=640,H=360;
  const INK=parse('#22395a');
  const ROCK=rampOf(['#2c4770','#3a5a86','#4b6c99','#5d80ad','#7396c0','#8fb0d4','#b0c9e5']);
  const GRASS=rampOf(['#4f9f72','#62b383','#78c593','#8fd5a4','#a9e3b8']);
  const SIDE=rampOf(['#3f8a62','#4f9c6c','#5eac78']);
  const DIRT=rampOf(['#6f4d31','#8a6440','#a67d52','#c09766','#d8b488']);
  const PATH=parse('#eef4fa'),PATH_SHADE=parse('#cfdfeb'),PATH_EDGE=parse('#9db6cf');
  const RIM=[[-50,-22],[-30,-39],[11,-42],[43,-28],[55,-9],[52,14],[33,34],[-12,41],[-42,31],[-57,9]];
  const DEPTH=[17,24,19,35,16,28,52,41,29,26];

  function sky(){
    const b=new Buf(W,H,0,0),bands=rampOf(['#3f86d8','#4f96e2','#63a6ea','#7ab7f0','#92c8f5','#abd7f9','#c3e4fc','#d9efff']);
    for(let y=0;y<H;y++){
      const t=Math.pow(y/(H-1),.9)*(bands.length-1),i=Math.min(bands.length-2,Math.floor(t)),f=t-i;
      for(let x=0;x<W;x++)b.d[y*W+x]=f>bayer(x,y)?bands[i+1]:bands[i];
    }
    return b;
  }
  // 日轮：暖色晕光按平方衰减混入天空，外圈用细抖动过渡。
  function sun(b,cx,cy){
    const warm=parse('#fff0cc'),edge=parse('#ffe9b0'),core=parse('#fffbe8');
    b.each(cx-110,cy-110,cx+110,cy+110,(x,y)=>{
      const d=Math.hypot(x+.5-cx,y+.5-cy);let c=b.get(x,y);
      if(d<110)c=mix(c,warm,((110-d)/110)**2*.4);
      if(d<82&&bayerFine(x,y)<((82-d)/82)**2*.55)c=parse('#ffffff');
      if(d<27&&bayer(x,y)<(27-d)/3)c=edge;
      if(d<23)c=d>20?edge:core;
      return c;
    });
  }
  // 按透明度“盖”一张图：像素画布不做 alpha 合成，直接与底色混色。
  function blend(dst,src,dx,dy,t){
    dx=Math.round(dx);dy=Math.round(dy);
    for(let y=0;y<src.h;y++)for(let x=0;x<src.w;x++){
      const c=src.d[y*src.w+x];if(!c)continue;
      const X=dx+x,Y=dy+y;if(!dst.has(X,Y))continue;
      dst.set(X,Y,t?mix(c,dst.get(X,Y),t):c);
    }
    return dst;
  }
  function scale(src,k){
    const out=new Buf(src.w*k,src.h*k,0,0);
    for(let y=0;y<out.h;y++)for(let x=0;x<out.w;x++)out.d[y*out.w+x]=src.d[(y/k|0)*src.w+(x/k|0)];
    return out;
  }
  function clouds(b,front){
    const put=(seed,far,x,y,t)=>blend(b,props.cloudTexture(seed,far),x,y,t);
    if(!front){
      // 高空薄云与中景云
      for(const [seed,x,y,t] of [[11,90,38,.62],[12,300,20,.66],[13,520,150,.5],
        [21,60,215,.22],[22,150,178,.2],[23,240,246,.26],[24,330,128,.3],[25,560,168,.16],[26,600,236,.2],[27,410,150,.28]])
        put(seed,true,x,y,t);
      return;
    }
    // 云海：近景大云压在岛底，远景小云填满缝隙。
    for(const [seed,x,y,t] of [[31,-10,296,.34],[32,70,286,.3],[33,150,302,.34],[34,226,292,.3],[35,306,304,.32],
      [36,384,288,.3],[37,462,300,.34],[38,540,290,.3],[39,596,306,.34]])put(seed,true,x,y,t);
    for(const [seed,x,y,t] of [[40,-40,318,.22],[41,150,322,.24],[42,330,316,.22],[43,520,326,.24],[44,640,312,.24]])
      put(seed,false,x,y,t);
    for(const [seed,x,y,t] of [[45,0,344,.16],[46,120,340,.16],[47,250,346,.16],[48,380,340,.16],[49,500,346,.16],[50,580,342,.16]])
      put(seed,false,x,y,t);
  }

  // 平行投影的浮空岛。k 是设计单位到像素的比例；variant 0 是远景楼，1 是主岛。
  function island(k,variant){
    const S=v=>Math.round(v*k),N=360,M=320,cx=180,cy=150;
    const L=new Buf(N,M,0,0),pt=(x,y,z=0)=>[cx+S(x-y),cy+S((x+y)*.43)-S(z)];
    const face=new Buf(N,M,0,0),mask=new Buf(N,M,0,0);
    // 1. 草皮：低频噪声分出深浅草簇，撒草茎与零星小花。
    face.poly(RIM.map(([x,y])=>pt(x,y)),1);
    L.each(0,0,N,M,(x,y)=>{
      if(!face.get(x,y))return 0;
      const n=noise2(x/16,y/16,7)+(bayer(x,y)-.5)*.12,r=hash(x,y,8);
      if(r<.004)return 0xffffffff;
      if(r<.012)return GRASS[0];
      if(r>.992)return GRASS[4];
      return n<.4?GRASS[1]:n>.6?GRASS[3]:GRASS[2];
    });
    // 2. 小径：亮面 + 零星阴斑 + 深色路缘。
    for(const q of [[[-50,1],[48,1],[48,6],[-50,6]],[[-4,-36],[1,-36],[1,37],[-4,37]]]){
      const poly=q.map(([x,y])=>pt(x,y));
      L.poly(poly,PATH);
      L.each(0,0,N,M,(x,y)=>L.get(x,y)===PATH&&hash(x,y,9)<.12?PATH_SHADE:0);
      L.polyline(poly,PATH_EDGE,1,true);
    }
    // 3. 草皮受光边（屏幕上方、左方）与背光边（下方、右方）。
    L.each(0,0,N,M,(x,y)=>{
      if(!face.get(x,y))return 0;
      const c=L.get(x,y);if(c===PATH||c===PATH_SHADE||c===PATH_EDGE)return 0;
      if(!face.get(x,y-1)||!face.get(x-1,y))return GRASS[4];
      if(!face.get(x,y+1)||!face.get(x+1,y))return GRASS[1];
      return 0;
    });
    // 4. 岩壁：逐面计算明暗，顶上压草侧壁与泥土层，下方是带层理与碎砾的岩面。
    const low=(p,i)=>[cx+S((p[0]-p[1])*.78),cy+S((p[0]+p[1])*.78*.43)+S(DEPTH[i])];
    const side=Math.max(2,S(3)),dirt=Math.max(4,S(8));
    // 只画前缘的五片（RIM[4]→RIM[9]）。岩底在最左边的顶点收口：若再沿后左缘画一片，
    // 那一片的三角形会盖住草皮的左上角。
    for(let i=4;i<RIM.length-1;i++){
      const j=i+1,a=RIM[i],c=RIM[j],pa=pt(...a),pc=pt(...c),la=low(a,i),lc=low(c,j);
      pa[1]--;pc[1]--;                     // 与顶面边缘重叠 1 像素，避免接缝
      mask.d.fill(0);mask.poly([pa,pc,lc,la],1);
      const facet=i%2?1.06:.94,span=(pc[0]-pa[0])||1;
      L.each(0,0,N,M,(x,y)=>{
        if(!mask.get(x,y))return 0;
        const u=Math.max(0,Math.min(1,(x+.5-pa[0])/span)),top=pa[1]+(pc[1]-pa[1])*u,bottom=la[1]+(lc[1]-la[1])*u,drop=y+.5-top;
        if(drop<side)return drop<1?SIDE[2]:drop<2?SIDE[1]:hash(x,y,3)<.3?SIDE[0]:SIDE[1];
        if(drop<dirt){const r=hash(x,y>>1,4);return dirt-drop<1?DIRT[0]:r<.08?DIRT[4]:r>.9?DIRT[1]:r>.6?DIRT[3]:DIRT[2];}
        const v=Math.max(0,Math.min(1,(y+.5-top)/(bottom-top||1)));
        let light=(1-.6*Math.pow(v,1.1))*facet+(noise2(x*.07,y*.07,i)-.5)*.34+(hash(x,y,i)-.5)*.1;
        const local=((y+noise1(x*.09,i)*5)%10+10)%10;
        if(local<1)light+=.22;else if(local>8.6)light-=.2;
        if(v>.9)light-=.18;
        return ramp(ROCK,light,x,y);
      });
    }
    // 5. 楼：台基 → 墙体 → 窗格 → 女儿墙 → 屋面板，所有面都是平行四边形。
    const stone=[parse('#f4f9fd'),parse('#b7cfe5'),parse('#84a4c6')],plinth=[parse('#dbe9f5'),parse('#b3c9dc'),parse('#8ba4c0')];
    const roof=[parse('#dcebfa'),parse('#9fbcd8'),parse('#7394b8')],slab=[parse('#eef6fd'),parse('#c9dbeb'),parse('#9db6cf')];
    const glass=[['#d6ecfc','#8cc0ea','#3f6f9f'],['#b4d3ea','#6a9fca','#2f5f92']];
    function block(x,y,z,w,d,h,pal){
      L.poly([pt(x,y+d,z),pt(x+w,y+d,z),pt(x+w,y+d,z+h),pt(x,y+d,z+h)],pal[1]);
      L.poly([pt(x+w,y,z),pt(x+w,y+d,z),pt(x+w,y+d,z+h),pt(x+w,y,z+h)],pal[2]);
      const t=[pt(x,y,z+h),pt(x+w,y,z+h),pt(x+w,y+d,z+h),pt(x,y+d,z+h)];
      L.poly(t,pal[0]);
      if(k<.8)return;
      L.line(t[3][0],t[3][1],t[2][0],t[2][1],mix(pal[0],parse('#ffffff'),.5));
      L.line(t[2][0],t[2][1],t[1][0],t[1][1],tone(pal[2],-.18));
      const e=pt(x+w,y+d,z);
      L.line(t[2][0],t[2][1],e[0],e[1],tone(pal[2],-.24));
    }
    function pane(side,fx,fy,z,ww){
      const g=glass[side],q=side?[pt(fx,fy,z+ww),pt(fx,fy+ww,z+ww),pt(fx,fy+ww,z),pt(fx,fy,z)]
        :[pt(fx,fy,z+ww),pt(fx+ww,fy,z+ww),pt(fx+ww,fy,z),pt(fx,fy,z)];
      L.poly(q,parse(g[1]));
      L.line(q[0][0],q[0][1],q[1][0],q[1][1],parse(g[0]));
      L.line(q[3][0],q[3][1],q[2][0],q[2][1],parse(g[2]));
    }
    function building(x,y,w,d,h){
      // 台基落在草地上的接触阴影：贴墙两排深、外圈浅，都用抖动过渡。
      const down=(p,n)=>[p[0],p[1]+n];
      const shadow=(list,level)=>{
        mask.d.fill(0);mask.poly(list,1);
        L.each(0,0,N,M,(px,py)=>{
          const c=L.get(px,py);
          return mask.get(px,py)&&c&&bayer(px,py)<level?mix(c,INK,.32):0;
        });
      };
      const front=[pt(x-1,y+d+1),pt(x+w+1,y+d+1)],side=[pt(x+w+1,y-1),pt(x+w+1,y+d+1)],drop=Math.max(3,S(5));
      shadow([front[0],front[1],down(front[1],drop),down(front[0],drop)],.4);
      shadow([side[0],side[1],down(side[1],drop),down(side[0],drop)],.4);
      shadow([front[0],front[1],down(front[1],2),down(front[0],2)],.75);
      shadow([side[0],side[1],down(side[1],2),down(side[0],2)],.75);
      block(x-1,y-1,0,w+2,d+2,2,plinth);
      block(x,y,2,w,d,h,stone);
      if(S(3)>=3){
        for(let z=6;z+3<=h+1;z+=5){
          for(let u=2;u+3<=w-1;u+=5)pane(0,x+u,y+d,z,3);
          for(let u=2;u+3<=d-1;u+=5)pane(1,x+w,y+u,z,3);
        }
      }
      // 檐口：女儿墙在墙面上压出的 1 像素阴影；墙脚一道暗线。
      const a=pt(x,y+d,2),c=pt(x+w,y+d,2),e=pt(x+w,y,2),a2=pt(x,y+d,h+2),c2=pt(x+w,y+d,h+2),e2=pt(x+w,y,h+2);
      if(k>=.8){
        L.line(a2[0],a2[1],c2[0],c2[1],tone(stone[1],-.26));L.line(c2[0],c2[1],e2[0],e2[1],tone(stone[2],-.26));
        L.line(a[0],a[1],c[0],c[1],tone(stone[1],-.3));L.line(c[0],c[1],e[0],e[1],tone(stone[2],-.3));
      }
      block(x-1,y-1,h+2,w+2,d+2,2,roof);
      block(x+2,y+2,h+4,w-4,d-4,1,slab);
      if(w>17){
        block(x+w*.31,y+3,h+5,w*.38,4,3,roof);
        const top=pt(x+w*.5,y+5,h+8),len=Math.max(4,S(7));
        L.vline(top[0],top[1]-len,top[1]-1,parse('#3f5f8a'));L.set(top[0],top[1]-len-1,parse('#e26a63'));
      }
    }
    // 6. 按深度（x+y）排序：后面的先画。
    const items=[];
    const tree=(x,y,h)=>items.push({d:x+y,f:()=>{
      const p=pt(x,y),r=Math.max(6,S(h*.42));
      if(k>=.4){props.tree(L,p[0],p[1],r,x*7+y);return;}
      // 远景岛：一棵 5 像素高的小杉树（顶亮、底暗、左亮右暗）。
      const s=Math.max(1,Math.round(k*6)),c=[parse('#aee6bc'),parse('#86cf9e'),parse('#62b583'),parse('#46996d')];
      L.vline(p[0],p[1]-s,p[1],parse('#5a3f2b'));
      for(let i=0;i<4;i++){const wdt=[1,3,5,3][i]*s,x0=p[0]-(wdt>>1),y=p[1]-s-(3-i)*s;
        L.rect(x0,y,wdt,s,c[i]);if(i===1||i===2)L.rect(x0,y,Math.max(1,wdt>>1),s,c[i-1]);}
    }});
    const house=(x,y,w,d,h)=>items.push({d:x+y,f:()=>building(x,y,w,d,h)});
    if(variant===1){
      tree(-37,-12,15);tree(-32,-17,20);house(-22,-25,47,12,19);house(-23,-13,11,13,14);house(-22,13,17,10,8);
      house(14,-13,11,13,14);for(let i=0;i<4;i++)tree(32+i*2,-16+i*9,14+i%2*3);tree(-26,23,16);tree(21,24,12);
    } else {house(-20,-22,32,20,13);tree(19,19,16);}
    items.sort((p,q)=>p.d-q.d).forEach(item=>item.f());
    outline(L,()=>INK);
    return L;
  }

  function paint(){
    const b=sky();
    sun(b,516,84);
    clouds(b,false);
    // 远景岛：先按一半分辨率绘制再放大 2 倍，像素更粗、颜色更接近天空，形成景深。
    blend(b,scale(island(.15,0),2),347-360,114-300,.5);
    blend(b,scale(island(.21,0),2),592-360,133-300,.42);
    blend(b,island(1.6,1),463-180,195-150,0);
    clouds(b,true);
    return b;
  }

  Sky.cover={paint};

  const canvas=document.getElementById('cover-art'),ctx=canvas.getContext('2d');
  ctx.imageSmoothingEnabled=false;
  ctx.scale(canvas.width/W,canvas.height/H);
  ctx.drawImage(paint().toCanvas(),0,0,W,H);
  Sky.assets.preload().then(()=>{
    const hero=Sky.assets.get('airframeDetail');
    if (hero) {
      ctx.imageSmoothingEnabled=true;
      ctx.imageSmoothingQuality='high';
      const width=226,height=width*hero.naturalHeight/hero.naturalWidth;
      ctx.drawImage(hero,503-width/2,112-height/2,width,height);
    }
    else {ctx.save();ctx.translate(505,118);ctx.scale(2.8,2.8);Sky.art.flyingBed(ctx,0,0,0,true,1,.2);ctx.restore();}
    Sky.art.citizen(ctx,540,263,false,0,1,false,43,Sky.art.CHARACTER_MAGNIFICATION);
  });
})();
