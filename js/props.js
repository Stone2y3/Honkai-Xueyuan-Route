'use strict';

// 像素道具库。每个道具都先用色阶 + 抖动画出体积，再整体描边：
// 轮廓清楚、明暗有层次，是地道的像素艺术品画法，而不是几块平涂的矩形。
(() => {
  const {Buf,outline,blob,rampOf,tone,hash,noise2,bayer,withAlpha,parse}=Sky.Pixel;
  const cache=new Map();
  function memo(key,make){let v=cache.get(key);if(!v){v=make();cache.set(key,v);}return v;}
  // 把像素画布转成可 drawImage 的画布（按名字缓存）。
  function sprite(name,make){
    return memo('canvas:'+name,()=>memo(name,make).toCanvas());
  }
  // 岛下投影：两团抖动边的椭圆，绘制时按岛宽拉伸。
  function groundShadow(){
    return memo('groundShadow',()=>{
      const l=new Buf(96,34,0,0);
      shadow(l,46,16,40,11,.32);shadow(l,66,20,26,9,.26);
      return l;
    });
  }
  const INK='#22395a',SKY_INK='#17355a';

  // 地面投影：实心椭圆，外圈用抖动过渡，比硬边柔和又保留像素颗粒。
  function shadow(b,cx,cy,rx,ry,alpha=.3){
    const core=withAlpha(parse(SKY_INK),alpha),rim=withAlpha(parse(SKY_INK),alpha*.45);
    b.each(cx-rx-2,cy-ry-2,cx+rx+2,cy+ry+2,(x,y)=>{
      const nx=(x+.5-cx)/rx,ny=(y+.5-cy)/ry,d=nx*nx+ny*ny;
      if(d>1.2)return 0;
      if(d>1)return bayer(x,y)<(1.2-d)/.2?rim:0;
      return core;
    });
  }

  // 一团云：几个扁球叠在一起，底部用阴影色压出体积，用于云层贴图和空中补给箱下的云托。
  function cloud(L,cx,cy,w,h,colors,seed=0){
    const puffs=[[0,.08,.34],[.3,.22,.24],[-.3,.24,.24],[.16,-.16,.26],[-.17,-.14,.27],[0,-.3,.22],[.42,.05,.17],[-.42,.08,.17]];
    for(const [px,py,pr] of puffs){
      const j=hash(seed,(px*31+py*17)*100|0);
      blob(L,cx+px*w*(.9+j*.2),cy+py*h,pr*w*(.92+hash(seed,px*97|0)*.2),pr*w*.62,colors,{gain:1.05,base:.56});
    }
    return L;
  }
  const CLOUD_FAR=rampOf(['#b4cdeb','#cfe2f7','#eaf4fd','#ffffff']);
  const CLOUD_NEAR=rampOf(['#a9c7e8','#c9def5','#e9f4fd','#ffffff']);

  const TREES=[
    rampOf(['#1f5a45','#2f7d5b','#46996d','#62b583','#86cf9e','#aee6bc']),
    rampOf(['#2a5f3f','#4b8a4f','#6aa95e','#8cc273','#b0d98c','#d6edb0']),
    rampOf(['#1d5550','#2a7570','#3f9187','#5aac9c','#7fc7b3','#aee4d0']),
  ];
  // 树：树干在后，树冠是 7 团受光的小球叠成的簇，最后统一描边并撒上叶片颗粒。
  // 树只按（大小, 6 种形态）缓存成精灵，整片树林只需画几次，之后全是贴图。
  function tree(b,x,y,s,seed){
    s=Math.max(9,Math.round(s));
    const variant=Math.abs(seed|0)%6;
    const L=memo('tree:'+s+':'+variant,()=>treeSprite(s,variant));
    b.stamp(L,x-(L.w>>1),y-(L.h-1));
  }
  function treeSprite(s,variant){
    const seed=variant*17+3;
    const pal=TREES[variant%TREES.length],level=new Map([...pal].map((c,i)=>[c,i]));
    const w=Math.ceil(s*2.9+2),h=Math.ceil(s*2.5+2),cx=Math.floor(w/2),base=h-1;
    const L=new Buf(w,h);
    const tw=Math.max(3,Math.round(s*.26)),tx0=cx-(tw>>1),trunkTop=base-Math.round(s*.95);
    for(let ty=trunkTop;ty<=base;ty++)for(let k=-1;k<=tw;k++){
      if(ty<base-1&&(k<0||k>=tw))continue;               // 根部外扩一格
      const shade=k===0?'#9a7450':k===tw-1?'#4a3222':hash(k,ty,seed)<.3?'#5a3f2b':'#6e4c33';
      L.set(tx0+k,ty,parse(shade));
    }
    const lobes=[[0,-1.95,.4],[-.52,-1.55,.52],[.5,-1.58,.52],[-.7,-1.0,.5],[.7,-1.02,.5],[0,-.6,.56],[0,-1.15,.8]];
    const j1=hash(seed,1)-.5,j2=hash(seed,2)-.5;
    for(const [lx,ly,lr] of lobes){
      const r=lr*s*(.92+hash(seed,(lx*7+ly*3)*100|0)*.16);
      blob(L,cx+(lx+j1*.3)*s,base+(ly+j2*.2)*s,r,r*.88,pal,{gain:1.3,base:.52});
    }
    outline(L,()=>pal[0]);
    // 叶簇：低频噪声分出成团的受光面与背光面，再撒零星的亮叶和暗叶。
    L.each(0,0,w,h,(px,py)=>{
      const c=L.get(px,py),i=level.get(c);
      if(i===undefined||i===0)return 0;
      const n=noise2(px*.2,py*.2,seed)+(bayer(px,py)-.5)*.16,r=hash(px,py,seed+9);
      if(n<.38)return pal[Math.max(1,i-1)];
      if(n>.66)return pal[Math.min(pal.length-1,i+1)];
      return r<.07?pal[Math.min(pal.length-1,i+1)]:r>.93?pal[Math.max(1,i-1)]:0;
    });
    return L;
  }

  // 路灯：灯柱带一侧高光，灯头下方用抖动撒一点暖光。
  function lamp(b,x,y){
    const L=memo('lamp',()=>{
      const l=new Buf(17,30),post=parse('#3b5578'),shine=parse('#ffd88f');
      l.rect(3,27,7,2,'#3b5578');l.rect(4,26,5,1,'#2f4463');
      l.rect(6,7,2,20,'#3b5578');l.vline(6,8,26,'#9db7d1');
      l.rect(7,6,7,2,'#3b5578');l.set(7,7,'#9db7d1');
      l.rect(10,8,7,6,'#2f4a6e');l.rect(11,9,5,4,'#ffd88f');l.hline(11,15,9,'#fff3cf');
      l.dither(10,14,7,2,withAlpha(shine,.42),.5);
      outline(l,()=>parse(INK));
      return l;
    });
    b.stamp(L,x-6,y-28);
  }

  const INK_RGB=parse(INK);
  // 补给箱：顶面亮、正面暗，四角铆钉，中间一块按资源类型上色的标签。
  const CRATE={w:33,h:29};
  const ICON={
    plastic(l){l.rect(15,15,3,1,'#eaf6ff');l.rect(14,16,5,5,'#eaf6ff');l.rect(14,17,1,4,'#9bdbd6');},
    metal(l){l.rect(15,16,5,5,'#dfe8f0');l.rect(14,17,7,3,'#dfe8f0');l.rect(16,18,2,2,'#5b7694');},
    circuit(l){l.rect(14,16,7,5,'#3f8f63');l.rect(16,17,3,3,'#8fd19f');for(const k of [0,2,4,6])l.set(14+k,15,'#ffd88f'),l.set(14+k,21,'#ffd88f');},
    ticket(l){l.rect(14,17,9,3,'#fff6e2');for(let k=15;k<22;k+=2)l.set(k,18,'#c98b3f');},
    food(l){l.rect(15,16,5,5,'#e26a63');l.rect(16,15,3,1,'#e26a63');l.set(18,14,'#5fae7c');l.set(16,17,'#f6b0a8');},
    energy(l){l.rect(17,15,2,2,'#fff6bf');l.rect(16,17,3,2,'#fff6bf');l.rect(15,19,4,2,'#fff6bf');l.rect(17,17,1,4,'#92e6ff');},
    item(l){l.rect(16,15,3,1,'#f6e6ff');l.rect(14,16,7,3,'#d8b6e9');l.rect(16,19,3,2,'#d8b6e9');l.set(17,15,'#ffffff');},
  };
  function crate(type){
    return memo('crate:'+type,()=>{
      const L=new Buf(CRATE.w,CRATE.h);
      L.round(0,3,CRATE.w,CRATE.h-3,3,'#c3d6e8');
      L.rect(1,4,CRATE.w-2,7,'#e6eff8');L.hline(1,CRATE.w-2,11,'#9fb8d0');L.hline(2,CRATE.w-3,4,'#ffffff');
      L.rect(1,24,CRATE.w-2,2,'#a9c0d6');
      for(const rx of [3,CRATE.w-4])for(const ry of [6,23])L.set(rx,ry,'#6f8fae');
      const color=(Sky.resources&&Sky.resources[type]&&Sky.resources[type].color)||'#8fc0f2';
      L.rect(12,13,13,10,'#1f3f66');L.rect(13,14,11,8,color);
      (ICON[type]||ICON.item)(L);
      outline(L,()=>INK_RGB);
      return L;
    });
  }
  function pickup(b,type,x,y,air){
    if(air){const p=puff();b.stamp(p,x-(p.w>>1),y+6);}
    const c=crate(type);b.stamp(c,x-(c.w>>1),y-c.h);
  }
  function puff(){
    return memo('puff',()=>{
      const L=new Buf(27,11);cloud(L,13,6,27,12,CLOUD_NEAR,3);return L;
    });
  }

  // 门：门框、玻璃、门把手，门楣上一块按状态上色的指示牌（缺卡 / 目标 / 普通）。
  function door(color){
    return memo('door:'+color,()=>{
      const L=new Buf(27,31);
      L.rect(8,1,11,6,'#16324f');L.rect(9,2,9,4,color);
      L.round(0,7,27,24,3,'#2f4a6e');L.round(3,10,21,21,2,'#16324f');
      L.rect(6,13,15,7,'#9fd0f5');L.hline(6,20,13,'#d6ecfc');L.set(8,15,'#ffffff');
      L.rect(6,22,15,7,'#2a5f92');L.rect(6,22,15,1,'#4a8fc0');
      L.rect(19,24,2,3,'#ffd88f');L.rect(0,29,27,2,'#6f8fae');
      outline(L,()=>INK_RGB);
      return L;
    });
  }

  function card(){
    return memo('card',()=>{
      const L=new Buf(24,33);
      L.round(0,0,24,33,3,'#f6f1e2');
      L.rect(1,1,22,5,'#e26a63');L.rect(1,27,22,5,'#e26a63');
      L.hline(1,22,1,'#f08c86');L.hline(1,22,2,'#f08c86');
      L.poly([[12,11],[18,17],[12,23],[6,17]],'#3f3b47');L.set(11,15,'#ffffff');
      outline(L,()=>INK_RGB);
      return L;
    });
  }
  function pencil(){
    return memo('pencil',()=>{
      const L=new Buf(49,12);
      L.rect(9,3,26,6,'#e2a93f');L.rect(9,4,26,2,'#f8dd9a');L.rect(9,8,26,1,'#b97d2a');
      L.rect(6,3,3,6,'#9aa39a');L.rect(7,3,1,6,'#dfe5e0');
      L.rect(1,3,5,6,'#df8f8f');L.rect(1,4,5,1,'#f6c0c0');
      L.poly([[35,3],[45,6],[35,9]],'#e8cfa0');L.poly([[43,5],[46,6],[43,7]],'#342f2c');
      outline(L,()=>INK_RGB);
      return L;
    });
  }
  function bag(){
    return memo('bag',()=>{
      const L=new Buf(46,46);
      L.rect(10,7,6,9,'#6f4a33');L.rect(30,7,6,9,'#6f4a33');
      L.round(5,13,36,31,7,'#a9744f');L.rect(5,13,36,10,'#8d5f42');L.hline(7,38,13,'#c89268');
      L.rect(5,13,3,30,'#7a4e35');L.rect(38,13,3,30,'#7a4e35');
      L.round(14,27,18,14,3,'#e0c39c');L.rect(14,27,18,3,'#c89c74');L.rect(21,30,4,3,'#6f4a33');
      outline(L,()=>parse('#3a2518'));
      return L;
    });
  }

  // 门卫室：两根蓝白门柱带灯罩，中间一道红白栏杆，后面一间小值室。
  function gatehouse(b,cx,by,w=110){
    const L=memo('gatehouse:'+w,()=>{
      const h=Math.round(w*.74),l=new Buf(w+2,h+2),x0=1,y0=1,pw=Math.round(w*.2);
      // 值室
      const bw=Math.round(w*.34),bx=x0+Math.round(w*.22),byy=y0+Math.round(h*.44),bh=Math.round(h*.4);
      l.rect(bx,byy,bw,bh,'#c3d6e8');l.rect(bx,byy,bw,Math.max(3,Math.round(h*.06)),'#3f6f9f');l.hline(bx,bx+bw-1,byy,'#8fc0f2');
      l.rect(bx+Math.round(bw*.16),byy+Math.round(h*.14),Math.round(bw*.5),Math.round(h*.2),'#16324f');
      l.rect(bx+Math.round(bw*.16)+1,byy+Math.round(h*.14)+1,Math.round(bw*.5)-2,Math.round(h*.2)-2,'#9fd0f5');
      l.hline(bx+Math.round(bw*.16)+1,bx+Math.round(bw*.66)-1,byy+Math.round(h*.14)+1,'#d6ecfc');
      // 栏杆
      const ay=y0+Math.round(h*.66),ax=x0+pw+2,aw=w-2*pw-4,sh=Math.max(4,Math.round(aw/12));
      for(let k=0;k*sh<aw;k++)l.rect(ax+k*sh,ay,Math.min(sh,aw-k*sh),Math.round(h*.07),k%2?'#e26a63':'#ffffff');
      l.hline(ax,ax+aw-1,ay,'#8c3f3a');
      // 门柱
      for(const px of [x0,x0+w-pw]){
        const py=y0+Math.round(h*.4),ph=h-Math.round(h*.4),sw=Math.max(2,Math.round(pw*.25));
        l.rect(px,py,pw,ph,'#dfeaf5');l.rect(px+pw-sw,py,sw,ph,'#b9cde0');
        for(let r=Math.round(h*.08);r<ph-2;r+=Math.max(3,Math.round(h*.07)))l.hline(px+1,px+pw-sw-1,py+r,'#a9c0d6');
        l.rect(px-2,py-Math.round(h*.08),pw+4,Math.round(h*.08),'#2f5f92');l.hline(px-2,px+pw+1,py-Math.round(h*.08),'#8fc0f2');
        const lw=Math.round(pw*.5);
        l.rect(px+(pw-lw>>1),py-Math.round(h*.2),lw,Math.round(h*.12)+1,'#16324f');
        l.rect(px+(pw-lw>>1)+1,py-Math.round(h*.2)+1,lw-2,Math.round(h*.12)-1,'#ffd88f');
      }
      outline(l,()=>INK_RGB);
      return l;
    });
    b.stamp(L,cx-(w>>1)-1,by-L.h+2);
  }

  // 广场纪念碑：三层石台 + 一座带钟面的塔；另一侧是基座上的后掠翼雕塑。
  function tower(b,cx,by){
    const L=memo('tower',()=>{
      const l=new Buf(46,76),x0=3,y0=2;
      l.rect(x0+14,y0,14,10,'#3f6f9f');l.rect(x0+19,y0-0,4,4,'#8fc0f2');
      l.rect(x0+10,y0+10,22,4,'#1f3f66');
      l.rect(x0+8,y0+14,26,16,'#dfeaf5');l.rect(x0+29,y0+14,5,16,'#b9cde0');
      l.rect(x0+13,y0+18,6,7,'#9fd0f5');l.rect(x0+23,y0+18,6,7,'#9fd0f5');
      l.rect(x0+6,y0+30,30,5,'#2f5f92');l.rect(x0+6,y0+30,30,1,'#8fc0f2');
      l.rect(x0+4,y0+35,34,32,'#eaf2fa');l.rect(x0+32,y0+35,6,32,'#b9cde0');
      // 钟面
      l.ellipse(x0+21,y0+46,7,7,'#1f3f66');l.ellipse(x0+21,y0+46,6,6,'#ffffff');
      l.vline(x0+21,y0+42,y0+46,'#1f3f66');l.hline(x0+21,x0+24,y0+46,'#1f3f66');
      l.rect(x0+9,y0+56,6,9,'#2f5f92');l.rect(x0+27,y0+56,6,9,'#2f5f92');
      l.rect(x0+2,y0+67,38,5,'#2f5f92');l.rect(x0+2,y0+67,38,1,'#8fc0f2');
      outline(l,()=>INK_RGB);
      return l;
    });
    b.stamp(L,cx-26,by-72);
  }
  function monument(b,cx,by){
    const L=memo('monument',()=>{
      const l=new Buf(86,62),x0=4,y0=1;
      // 雕塑：后掠翼的飞机造型
      l.rect(x0+38,y0+30,5,12,'#8fb0c8');l.rect(x0+38,y0+30,1,12,'#d6e6f2');
      l.poly([[x0+6,y0+18],[x0+58,y0+18],[x0+70,y0+22],[x0+58,y0+26],[x0+6,y0+26]],'#1f5fd0');
      l.poly([[x0+22,y0+26],[x0+44,y0+26],[x0+54,y0+42],[x0+40,y0+42]],'#2f7fd6');
      l.poly([[x0+6,y0+18],[x0+30,y0+18],[x0+24,y0+8],[x0+14,y0+10]],'#2f7fd6');
      l.poly([[x0+8,y0+18],[x0+56,y0+18],[x0+66,y0+21],[x0+56,y0+22],[x0+8,y0+22]],'#8fc0f2');
      // 三层石台
      l.rect(x0+2,y0+42,78,8,'#c9dbeb');l.rect(x0+2,y0+42,78,1,'#ffffff');l.rect(x0+70,y0+42,10,8,'#a9c0d6');
      l.rect(x0+11,y0+36,60,7,'#dfeaf5');l.rect(x0+11,y0+36,60,1,'#ffffff');l.rect(x0+64,y0+36,7,7,'#b9cde0');
      outline(l,()=>INK_RGB);
      return l;
    });
    b.stamp(L,cx-46,by-58);
  }

  // 天空：分层色带 + 抖动过渡的渐变，带日轮与光晕（storm 为风暴配色）。
  function sky(storm){
    return memo('sky:'+!!storm,()=>{
      const W=640,H=360,b=new Buf(W,H,0,0);
      const bands=storm?['#4f6a94','#5c779f','#6b86ab','#7c95b6','#8ea4c1','#a2b3ca','#b6c3d4','#c9d3de']
        :['#4a90dc','#5c9fe3','#6fadea','#80bcef','#93c9f4','#a7d6f8','#bde2fb','#d3edfe'];
      const rgb=bands.map(parse);
      for(let y=0;y<H;y++){
        const t=y/(H-1)*(bands.length-1),i=Math.min(bands.length-2,Math.floor(t)),f=t-i;
        for(let x=0;x<W;x++)b.d[y*W+x]=f>(Sky.Pixel.bayerFine(x,y)-.5)*.02+.5?rgb[i+1]:rgb[i];
      }
      if(!storm){
        const cx=112,cy=35;
        b.each(cx-60,cy-60,cx+60,cy+60,(x,y)=>{
          const d=Math.hypot(x-cx,y-cy);
          if(d<9)return parse('#fffbe6');
          if(d<11)return parse('#fff0bd');
          if(d<15)return Sky.Pixel.bayer(x,y)<(15-d)/4?parse('#fff0bd'):0;
          if(d<58)return Sky.Pixel.bayerFine(x,y)<((58-d)/58)**2*.55?parse('#ffffff'):0;
          return 0;
        });
      }
      return b;
    });
  }
  // 云贴图：几团受光的扁球叠成积云，底部压平并带阴影。
  function cloudTexture(seed,far){
    return memo('cloud:'+(far?'f':'n')+seed,()=>{
      const W=far?96:192,H=far?33:66,b=new Buf(W,H,0,0),r=far?CLOUD_FAR:CLOUD_NEAR;
      cloud(b,W/2,H*.56,W*1.0,H*1.1,r,seed);
      // 底部压平 + 底边阴影
      for(let y=Math.round(H*.8);y<H;y++)for(let x=0;x<W;x++)b.d[y*W+x]=0;
      for(let x=0;x<W;x++){
        const y=Math.round(H*.8)-1,k=y*W+x;
        if(b.d[k])b.d[k]=r[1];
      }
      return b;
    });
  }

  // Boss 停机坪：混凝土甲板、黄黑警示边、中央白色圆圈与大号 H、四角标线。
  function helipad(){
    return memo('helipad',()=>{
      const T=3,W=416*T,H=237*T,l=new Buf(W,H,0,0),deck=parse('#b7c7d8'),grout=parse('#a3b5c9'),tile=16*T;
      l.rect(0,0,W,H,INK_RGB);
      l.rect(1,1,W-2,H-2,parse('#8fa8c2'));
      l.rect(2,2,W-4,H-4,deck);
      l.each(2,2,W-2,H-2,(x,y)=>{
        if(x%tile===0||y%tile===0)return grout;
        const hv=hash(x,y,77);
        return hv<.012?tone(deck,-.06):hv>.988?tone(deck,.05):deck;
      });
      // 边线：黄色警示块
      for(let x=8*T;x<W-12*T;x+=19*T){l.rect(x,4*T,9*T,2*T,parse('#ffd88f'));l.rect(x,H-6*T,9*T,2*T,parse('#ffd88f'));}
      for(let y=13*T;y<H-15*T;y+=19*T){l.rect(4*T,y,2*T,9*T,parse('#ffd88f'));l.rect(W-6*T,y,2*T,9*T,parse('#ffd88f'));}
      // 中央圆圈 + H
      const cx=W/2,cy=H/2,r=66*T,white=parse('#eef5fb');
      l.ellipse(cx,cy,r,r,white);l.ellipse(cx,cy,r-3*T,r-3*T,deck);
      l.each(cx-r-2,cy-r-2,cx+r+2,cy+r+2,(x,y)=>{const d=Math.hypot(x-cx,y-cy);return d>r+1.5*T&&d<r+3*T&&hash(x,y,5)<.5?withAlpha(white,.5):0;});
      const bw=8*T,bh=48*T,gap=22*T;
      l.rect(cx-gap-bw,cy-bh/2,bw,bh,white);l.rect(cx+gap,cy-bh/2,bw,bh,white);l.rect(cx-gap,cy-bh*.18,gap*2,bh*.36,white);
      // 四角 L 形标线
      for(const [sx,sy] of [[1,1],[-1,1],[1,-1],[-1,-1]]){
        const x=sx>0?10*T:W-10*T-24*T,y=sy>0?10*T:H-10*T-24*T;
        l.rect(x,sy>0?y:y+22*T,24*T,2*T,white);l.rect(sx>0?x:x+22*T,y,2*T,24*T,white);
      }
      return l;
    });
  }

  // 轰炸机：俯视像素画，机头朝上（−y），绘制时按速度方向旋转。
  function bomber(hit){
    return memo('bomber:'+!!hit,()=>{
      const W=204,H=156,l=new Buf(W,H,0,0),cx=102;
      const body=parse('#6f8fb8'),mid=parse('#4a6a96'),dark=parse('#35507a'),stripe=parse('#e26a63'),white=parse('#eaf2fa');
      const paint=(pts,c)=>l.poly(pts,c);
      // 机翼（后掠）
      for(const q of [-1,1]){
        const X=v=>cx+q*v;
        paint([[X(10),44],[X(96),92],[X(96),106],[X(10),86]],mid);
        paint([[X(10),44],[X(96),92],[X(96),97],[X(10),60]],body);
        paint([[X(62),84],[X(96),100],[X(96),106],[X(62),96]],dark);
        paint([[X(10),128],[X(52),144],[X(52),152],[X(10),148]],mid);
        paint([[X(10),128],[X(52),144],[X(52),147],[X(10),140]],body);
        // 发动机短舱与螺旋桨
        for(const ex of [30,62]){
          const x=X(ex)-5;
          l.rect(x,70,10,26,dark);l.rect(x+1,70,8,24,mid);l.rect(x+2,70,3,24,body);
          l.rect(x-1,68,12,3,stripe);
          l.rect(x+4,64,2,4,white);
          l.hline(x-6,x+16,63,hit?white:parse('#dfe8f0'));
        }
        // 垂尾
        const X2=X(40);
        l.rect(X2-2,120,6,26,dark);l.rect(X2-1,120,3,24,mid);l.hline(X2-1,X2+1,120,body);
      }
      // 机身
      paint([[cx-10,44],[cx-8,12],[cx-4,2],[cx+4,2],[cx+8,12],[cx+10,44],[cx+13,84],[cx+13,150],[cx-13,150],[cx-13,84]],mid);
      paint([[cx-10,44],[cx-8,12],[cx-4,2],[cx-1,2],[cx-4,12],[cx-6,44],[cx-9,84],[cx-9,150],[cx-13,150],[cx-13,84]],body);
      paint([[cx+6,44],[cx+10,44],[cx+13,84],[cx+13,150],[cx+9,150],[cx+9,84]],dark);
      // 座舱玻璃
      l.rect(cx-5,22,10,18,'#16324f');l.rect(cx-4,23,8,16,parse('#7fb3dc'));l.rect(cx-4,23,4,16,parse('#a9d4f2'));
      l.hline(cx-3,cx+2,25,white);
      // 机头与机尾标识
      l.rect(cx-6,6,12,4,stripe);l.rect(cx-4,136,8,4,stripe);
      l.rect(cx-2,100,4,30,white);
      outline(l,()=>INK_RGB);
      return l;
    });
  }

  Sky.props={shadow,cloud,CLOUD_FAR,CLOUD_NEAR,tree,lamp,pickup,crate,puff,CRATE,door,card,pencil,bag,gatehouse,tower,monument,INK,sprite,bomber,helipad,groundShadow,sky,cloudTexture};
})();
