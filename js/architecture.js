'use strict';

// 校园建筑的像素画模型（斜二测：屋顶向左上方错开 lean）。
// 画法：三个面各自用扫描线蒙版限定范围，再逐像素上色——
// 墙面有楼层的亮线/暗线、砖面颗粒、带窗框窗台和反光的玻璃；屋顶有女儿墙、瓦片或弧形渐变；
// 最后整体描边，地面投影只落在空白处。
(() => {
  const {Buf,tone,hash,bayer,parse,withAlpha,mix}=Sky.Pixel;
  const T=3,INK=parse('#22395a');
  const styles={
    hall:{wall:'#dfeaf5',trim:'#ffffff',roof:'#3f6f9f',light:'#6f9ed0',height:25,pitched:true},
    class:{wall:'#dbe6f1',trim:'#ffffff',roof:'#4a7fb0',light:'#7aa9d8',height:21,pitched:true},
    dorm:{wall:'#e3edf7',trim:'#ffffff',roof:'#8fb0c9',light:'#b9d2e6',height:20,ledges:true},
    towers:{wall:'#c9dbea',trim:'#f2f8fe',roof:'#2f5f92',light:'#5b8fc9',height:29,glass:true},
    library:{wall:'#d3e1ee',trim:'#ffffff',roof:'#4a7fb0',light:'#7aa9d8',height:22,skylight:true},
    concert:{wall:'#d4d9ee',trim:'#f1f3fd',roof:'#4f5f9f',light:'#8c9ad6',height:24,curved:true},
    gym:{wall:'#cfe1ee',trim:'#ffffff',roof:'#3f6f9f',light:'#6f9ed0',height:19,curved:true},
    museum:{wall:'#c5d8ea',trim:'#f2f8fe',roof:'#2f5f92',light:'#5b8fc9',height:24,curved:true,hangar:true},
    food:{wall:'#ead9c6',trim:'#fff7ea',roof:'#b06a4a',light:'#d0946c',height:17},
  };
  const GLASS_TOP=parse('#8fc4ea'),GLASS_BOTTOM=parse('#4f8fc9'),GLINT=parse('#e6f2fb');

  function dimensions(i,b){
    const st=styles[i.kind],w=b.w/2,d=b.h/2,h=Math.min(st.height,Math.max(9,d*.64)),lean=Math.min(7,h*.24);
    const pad=14,top=h+12,W=Math.ceil(w+pad*2+8),H=Math.ceil(d+top+18);
    const roofPts=[[-lean,-h],[w-lean,-h],[w-lean,d-h],[-lean,d-h]];
    const frontPts=[[-lean,d-h],[w-lean,d-h],[w,d],[0,d]];
    const sidePts=[[w-lean,-h],[w,0],[w,d],[w-lean,d-h]];
    return {st,w,d,h,lean,pad,top,W,H,roofPts,frontPts,sidePts};
  }

  function preview(i,b){
    const {st,pad,top,W,H,roofPts,frontPts,sidePts}=dimensions(i,b);
    const ctx=Sky.art.surface(W,H);
    ctx.translate(pad,top);
    Sky.art.poly(ctx,st.wall,frontPts);
    Sky.art.poly(ctx,st.light,sidePts);
    Sky.art.poly(ctx,st.roof,roofPts);
    return {canvas:ctx.canvas,x:b.x/2-pad,y:b.y/2-top,base:(b.y+b.h)/2,w:W,h:H};
  }

  function bake(i,b,entry){
    const {st,w,d,h,lean,pad,top,W,H,roofPts,frontPts,sidePts}=dimensions(i,b);
    const buf=new Buf(W*T,H*T,-pad*T,-top*T),ox=buf.ox,oy=buf.oy,BW=buf.w;
    const S=v=>Math.round(v*T);
    const wall=parse(st.wall),trim=parse(st.trim),roof=parse(st.roof),light=parse(st.light);
    const mask=pts=>{
      const m=new Buf(BW,buf.h,ox,oy);m.poly(pts.map(p=>p.map(S)),1);return m.d;
    };
    const paint=(md,fn)=>{
      buf.each(ox,oy,ox+BW,oy+buf.h,(x,y)=>{const k=(y-oy)*BW+(x-ox);return md[k]?fn(x,y):0;});
    };
    // 墙面上的“相对坐标”：fx 相对所在行左边缘，y 是绝对行。
    const frontLeft=y=>S(-lean)+Math.round((S(d)-y)*lean*T/(h*T));
    const onWall=(fx,y)=>{const x=frontLeft(y)+fx;return x>=ox&&y>=oy&&x<ox+BW&&y<oy+buf.h&&(y-oy)*BW+(x-ox);};

    // ---------- 屋顶 ----------
    const roofTop=S(-h),roofBottom=S(d-h),roofLeft=S(-lean),roofRight=S(w-lean);
    const roofMask=mask(roofPts);
    const floors=Math.max(1,Math.floor(h/5.6));
    paint(roofMask,(x,y)=>{
      const lx=x-roofLeft,ly=y-roofTop,rw=roofRight-roofLeft,rd=roofBottom-roofTop;
      if(lx<2||ly<2||lx>=rw-2||ly>=rd-2){ // 女儿墙：外圈亮边、内侧暗线
        if(lx===0||ly===0||lx===rw-1||ly===rd-1)return tone(trim,.08);
        if(lx===1||ly===1||lx===rw-2||ly===rd-2)return trim;
        return tone(trim,-.25);
      }
      if(lx===2||ly===2||lx===rw-3||ly===rd-3)return tone(roof,-.28);
      if(st.pitched){
        const ridge=Math.round(rd*.44),tile=Math.round(3.2*T);
        if(ly<ridge){
          if(ly===1)return trim;
          return (lx+Math.floor(ly*.25))%tile===0?tone(light,-.12):light;
        }
        if(ly===ridge)return trim;
        return (lx+Math.floor(ly*.25))%tile===0?tone(roof,-.14):roof;
      }
      if(st.curved){
        const t=(ly-3)/(rd-6),q=Math.floor(t*10+bayer(x,y))/10;
        const c=mix(light,roof,q);
        return (lx%Math.round(7*T)===0)?tone(trim,-.2):c;
      }
      const tile=Math.round(4*T),hv=hash(x,y,i.kind.length);
      if(lx%tile===0||ly%tile===0)return tone(roof,-.12);
      return hv<.05?tone(roof,.08):hv>.96?tone(roof,-.06):roof;
    });
    // 屋顶上的构件
    const box=(x,y,bw,bh,kind)=>{
      // 小盒子：顶面 + 正面 + 右侧面，再由整体描边收口
      const hh=Math.round(2.2*T);
      buf.rect(S(x),S(y)-hh,S(bw),hh,tone(trim,.05));
      buf.rect(S(x),S(y),S(bw),S(bh),tone(wall,-.04));
      buf.rect(S(x)+S(bw)-T,S(y)-hh,T,S(bh)+hh,tone(wall,-.22));
      buf.hline(S(x),S(x)+S(bw)-1,S(y)-hh,trim);
      buf.hline(S(x),S(x)+S(bw)-T-1,S(y)-1,tone(wall,-.18));
    };
    if(st.skylight){
      const a=w*.17,t=d*.25,sw=w*.62,sh=d*.33;
      buf.rect(S(a)-T,S(t)-T,S(sw)+2*T,S(sh)+2*T,tone(roof,-.3));
      buf.rect(S(a),S(t),S(sw),S(sh),GLASS_BOTTOM);
      for(let x=S(a);x<S(a+sw);x+=5*T)buf.vline(x,S(t),S(t+sh)-1,GLASS_TOP);
      for(let y=S(t);y<S(t+sh);y+=4*T)buf.hline(S(a),S(a+sw)-1,y,tone(GLASS_TOP,.1));
    } else if(st.hangar&&w>45){
      const a=w*.23,t=d*.26,sw=w*.49,sh=d*.30,rise=Math.min(5,d*.12);
      buf.rect(S(a),S(t)-S(rise),S(sw)+S(3),S(rise),tone(trim,.05));
      buf.rect(S(a)+S(3),S(t)-S(rise),S(sw),S(sh)+S(rise),tone(light,-.05));
      buf.rect(S(a),S(t),S(sw),S(sh),tone(light,-.25));
      for(let x=S(a)+5;x<S(a+sw);x+=7*T){buf.vline(x,S(t)-S(rise),S(t+sh)-S(rise),tone(roof,-.1));}
      buf.hline(S(a)+S(3),S(a+sw)+S(3)-1,S(t)-S(rise),trim);
    } else if(i.kind==='towers'){
      box(w*.3,d*.3,w*.4,d*.4);
      buf.rect(S(w*.5)-T,S(-h)-S(3),2*T,S(3),tone(trim,-.2));
    } else if(i.kind==='dorm'){
      box(w*.2,d*.25,w*.14,d*.2);box(w*.62,d*.5,w*.14,d*.2);
      box(w*.42,d*.6,w*.16,d*.18);
    } else if(w>22&&d>9&&i.kind!=='hall'&&i.kind!=='class'){
      box(w*.18,d*.3,Math.min(8,w*.16),Math.min(5,d*.2));
    }
    if(st.glass){ // 新主楼：玻璃幕墙的高光竖带
      for(let x=roofLeft+3;x<roofRight-3;x+=Math.round(6*T))buf.vline(x,roofTop+3,roofBottom-4,tone(light,.18));
    }

    // ---------- 侧墙（右）----------
    const sideMask=mask(sidePts);
    paint(sideMask,(x,y)=>{
      const sideLeft=S(w-lean)+Math.round((y+S(h))*lean*T/((d+h)*T)),sx=x-sideLeft;
      const fy=(y+S(h))%Math.round((d+h)*T/floors);
      if(sx===0)return tone(wall,-.3);
      if(fy<1)return tone(wall,-.42);
      if(fy>Math.round((d+h)*T/floors)-2)return tone(wall,-.62);
      // 窄窗：每层一条，竖向暗条纹
      const band=Math.round((d+h)*T/floors),wy=fy-Math.round(band*.25);
      if(wy>=0&&wy<Math.round(band*.5)&&sx>2&&sx<lean*T-2)return wy<1||wy>=Math.round(band*.5)-1?tone(trim,-.3):((sx-3)%4===0?GLASS_BOTTOM:GLASS_TOP);
      return hash(x,y,5)<.06?tone(wall,-.5):tone(wall,-.4);
    });

    // ---------- 正面墙 ----------
    const frontMask=mask(frontPts);
    const cols=Math.max(2,Math.floor((w-4)/(i.kind==='dorm'?6:8))),span=(w-4)/cols,winW=span*T*(st.glass?.89:.66);
    const band=h*T/floors,winY=Math.round(band*.18),winH=Math.round(band*.57);
    paint(frontMask,(x,y)=>{
      const fx=x-frontLeft(y),fy=y-S(d-h),v=fy%band;
      const m=Math.floor(fx-2*T),n=Math.floor(m/(span*T)),within=m<0?-1:m-n*(span*T);
      if(fx===0)return tone(wall,.12);                      // 受光的左缘
      if(fy<2)return tone(wall,-.26);                        // 檐下阴影
      if(fy<3)return bayer(x,y)<.5?tone(wall,-.2):wall;
      if(fy>h*T-2*T)return tone(wall,-.22);                 // 墙脚
      if(v<1)return trim;                                   // 每层楼亮线
      if(v>band-2)return tone(wall,-.1);                    // 楼层暗线
      if(within>=0&&within<winW&&v>=winY&&v<winY+winH){
        const row=v-winY;
        if(within===0||within===winW-1||row===0||row===winH-1)return trim;       // 窗框
        if(within===Math.round(winW*.5)||within===Math.round(winW*.5)+1)return tone(trim,-.08); // 中梃
        if(row<Math.round(winH*.55)){ // 上半块玻璃 + 斜向反光
          if(within-row===2||within-row===3)return GLINT;
          return GLASS_TOP;
        }
        return within-row===winH*.9?mix(GLASS_BOTTOM,GLINT,.5):GLASS_BOTTOM;
      }
      if(within>=0&&within<winW&&v===winY+winH)return trim;                       // 窗台
      if(within>=0&&within<winW&&v===winY+winH+1)return tone(wall,-.24);          // 窗台下阴影
      if(st.ledges&&within>=-1&&within<winW+1&&v===winY+winH+2)return tone(trim,-.08); // 公寓阳台沿
      const hv=hash(x,y,3);
      return hv<.05?tone(wall,-.06):hv>.96?tone(wall,.05):wall;
    });

    // ---------- 入口 ----------
    let sign=null;
    const wallRect=(fx0,y0,fw,fh,fn)=>{
      for(let y=S(y0);y<S(y0+fh);y++)for(let k=0;k<S(fw);k++){
        const idx=onWall(S(fx0)+k,y);if(idx!==undefined&&frontMask[idx])buf.d[idx]=fn(k,y-S(y0));
      }
    };
    if(entry){
      const mid=w/2,ew=Math.min(18,w*.40),eh=Math.min(8,h*.67),fx0=mid-ew/2,y0=d-eh;
      // 台阶
      for(let j=3;j>=1;j--)buf.rect(S(mid-ew*.7),S(d)+j-1,S(ew*1.4),1,j%2?tone(trim,-.08):trim);
      wallRect(fx0,y0,ew,eh,(k,row)=>{
        if(k===0||k===S(ew)-1||row===0||row===S(eh)-1)return parse('#2c5f92');
        const wx=k%Math.round(S(ew)/3);
        if(wx===0)return trim;
        return row<S(eh)*.45?parse('#a9d4f2'):parse('#7fb3dc');
      });
      // 雨棚
      for(let y=S(y0)-S(2.4);y<S(y0);y++){
        const t=(S(y0)-y)/S(2.4),x0=S(mid-ew*.73)+(t>.5?0:0),x1=S(mid+ew*.77);
        for(let x=Math.round(x0+t*S(ew*.05));x<x1;x++){const idx=onWall(x-frontLeft(y),y);if(idx!==undefined)buf.d[idx]=y===S(y0)-1?tone(trim,-.12):trim;}
      }
      if(i.kind==='hall'||i.kind==='library')for(const n of [-.59,.59])wallRect(mid+n*ew,y0,1.3,eh,(k,row)=>row<2?trim:parse('#eaf4fd'));
    }
    if(i.kind==='hall'&&entry&&w>24){
      // 主楼门厅上的三角形山花
      const cx=w*.5,spanW=Math.min(15,w*.34),base=d-h,apex=d-h-6;
      for(let y=S(apex);y<S(base);y++){
        const half=Math.round((y-S(apex))/(S(base)-S(apex))*S(spanW));
        for(let x=S(cx)-half;x<S(cx)+half;x++){const idx=(y-oy)*BW+(x-ox);if(idx>=0&&idx<buf.d.length)buf.d[idx]=y===S(apex)||Math.abs(x-S(cx))>=half-1?trim:parse('#c3d6ea');}
      }
      buf.hline(S(cx-spanW),S(cx+spanW)-1,S(base)-1,tone(trim,-.3));
    }
    const name=b.name&&w>22?b.name:null;
    if(name){
      // 门牌：蓝底圆角 + 顶部亮线；文字由渲染器按设备分辨率叠写（sign.x/y 是相对模型左上角的中心点）。
      const size=Math.min(6,Math.max(4,w/(name.length+2))),mid=w/2-lean;
      const sw=Math.min(w-3,name.length*size*.95+5),sh=size*.9;
      const x0=S(mid-sw/2),y0=S(d-h-sh-1.2);
      buf.round(x0,y0,S(sw),S(sh)+1,2,parse('#1f5fd0'));
      buf.round(x0,y0,S(sw),1,1,parse('#8fc0f2'));
      sign={x:pad+mid,y:top+(d-h-1.2-sh/2),w:sw,h:sh*.9,size};
    }

    // ---------- 描边 ----------
    const solid=new Buf(BW,buf.h,ox,oy);
    for(const pts of [roofPts,frontPts,sidePts])solid.poly(pts.map(p=>p.map(S)),1);
    // 屋顶构件与山花也纳入描边范围：凡不透明像素都算实体
    const sd=solid.d;
    for(let k=0;k<sd.length;k++)if(buf.d[k]&&!sd[k])sd[k]=1;
    for(let y=oy+1;y<oy+buf.h-1;y++)for(let x=ox+1;x<ox+BW-1;x++){
      const k=(y-oy)*BW+(x-ox);
      if(sd[k])continue;
      let near=false;
      for(let dy=-1;dy<=1&&!near;dy++)for(let dx=-1;dx<=1;dx++)if(sd[k+dy*BW+dx]){near=true;break;}
      if(near)buf.d[k]=INK;
    }
    // 地面投影只落在空白处
    const shadowPts=[[0,d],[w,0],[w+9,6],[w+9,d+7],[7,d+7]].map(p=>p.map(S));
    const sh=new Buf(BW,buf.h,ox,oy);sh.poly(shadowPts,1);
    const shade=withAlpha(parse('#17355a'),.2);
    for(let k=0;k<sd.length;k++)if(sh.d[k]&&!buf.d[k])buf.d[k]=shade;
    return {
      buf,sign,name,
      x:b.x/2-pad,y:b.y/2-top,base:(b.y+b.h)/2,w:W,h:H,
      get canvas(){return this._canvas||(this._canvas=this.buf.toCanvas());},
    };
  }
  Sky.architecture={bake,preview};
})();
