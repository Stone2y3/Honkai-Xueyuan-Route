'use strict';

// 像素画工具箱。所有由代码绘制的场景都经由 Pixel 光栅化：
// 逐像素写入、不做抗锯齿，并用有序抖动（Bayer）把连续的明暗量化成有限色阶，
// 这样树冠、岩壁、云朵既保留体积感，又有地道的像素艺术颗粒。
(() => {
  const clamp=(v,a,b)=>v<a?a:v>b?b:v;
  const LE=new Uint32Array(new Uint8Array([1,0,0,0]).buffer)[0]===1;
  const pack=(r,g,b,a=255)=>((a&255)<<24|(b&255)<<16|(g&255)<<8|(r&255))>>>0;
  const R=c=>c&255,G=c=>c>>>8&255,B=c=>c>>>16&255,A=c=>c>>>24&255;

  // 颜色：接受 '#rgb' '#rrggbb' '#rrggbbaa' 或已打包的 32 位整数。
  const cache=new Map();
  function parse(c){
    if(typeof c==='number') return c>>>0;
    let v=cache.get(c);
    if(v===undefined){
      let s=c.slice(1);
      if(s.length===3||s.length===4) s=s.split('').map(ch=>ch+ch).join('');
      const n=parseInt(s,16);
      v=pack(n>>>16&255,n>>>8&255,n&255,s.length===8?n>>>24&255:255);
      cache.set(c,v);
    }
    return v;
  }
  const rampOf=list=>Uint32Array.from(list,parse);
  const hex=c=>'#'+[R(c),G(c),B(c)].map(v=>v.toString(16).padStart(2,'0')).join('');
  function mix(a,b,t){t=clamp(t,0,1);return pack(R(a)+(R(b)-R(a))*t|0,G(a)+(G(b)-G(a))*t|0,B(a)+(B(b)-B(a))*t|0,A(a)+(A(b)-A(a))*t|0);}
  // 明暗：压暗时微微偏蓝、提亮时微微偏暖——像素画常用的色相偏移，比纯缩放更有层次。
  function tone(c,t,alpha){
    let r=R(c),g=G(c),b=B(c);
    if(t<0){const f=1+t;r*=f*.8;g*=f*.85;b*=f*.93;}
    else if(t>0){t=Math.min(1,t);r+=(255-r)*t;g+=(250-g)*t;b+=(236-b)*t*.82;}
    return pack(r|0,g|0,b|0,alpha===undefined?A(c):alpha);
  }
  const withAlpha=(c,a)=>pack(R(c),G(c),B(c),A(c)*clamp(a,0,1)|0);

  // 有序抖动阈值，返回 0..1。
  const BAYER4=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
  const BAYER8=(()=>{const m=new Uint8Array(64),r=[0,8,2,10];for(let y=0;y<8;y++)for(let x=0;x<8;x++)m[y*8+x]=BAYER4[(y&3)*4+(x&3)]*4+(y>>2&1)*2+(x>>2&1);return m;})();
  const bayer=(x,y)=>BAYER4[((y&3)<<2)|(x&3)]/16;
  const bayerFine=(x,y)=>(BAYER8[((y&7)<<3)|(x&7)]+.5)/64;

  // 色阶：t∈[0,1] 落在相邻两阶之间时按抖动图案取上阶或下阶。
  function ramp(colors,t,x,y){
    const n=colors.length-1,v=clamp(t,0,1)*n,i=Math.min(n-1,v|0);
    return v-i>bayer(x,y)?colors[i+1]:colors[i];
  }

  // 确定性噪声：同一坐标永远得到同一个值，分块烘焙时相邻格子的纹理才能接上。
  function hash(x,y,s=0){
    let h=Math.imul(x|0,374761393)^Math.imul(y|0,668265263)^Math.imul(s|0,2246822519);
    h=Math.imul(h^(h>>>13),1274126177);
    return ((h^(h>>>16))>>>0)/4294967296;
  }
  const smooth=t=>t*t*(3-2*t);
  function noise1(x,s=0){
    const i=Math.floor(x),f=smooth(x-i);
    return hash(i,0,s)*(1-f)+hash(i+1,0,s)*f;
  }
  function noise2(x,y,s=0){
    const i=Math.floor(x),j=Math.floor(y),fx=smooth(x-i),fy=smooth(y-j);
    const a=hash(i,j,s)*(1-fx)+hash(i+1,j,s)*fx,b=hash(i,j+1,s)*(1-fx)+hash(i+1,j+1,s)*fx;
    return a*(1-fy)+b*fy;
  }

  // 像素画布。坐标一律是绝对像素坐标，(ox,oy) 是左上角的绝对坐标，越界自动裁剪。
  class Buf{
    constructor(w,h,ox=0,oy=0){
      this.w=w;this.h=h;this.ox=ox;this.oy=oy;
      this.d=new Uint32Array(w*h);
    }
    has(x,y){x-=this.ox;y-=this.oy;return x>=0&&y>=0&&x<this.w&&y<this.h;}
    set(x,y,c){x-=this.ox;y-=this.oy;if(x>=0&&y>=0&&x<this.w&&y<this.h)this.d[y*this.w+x]=c;}
    get(x,y){x-=this.ox;y-=this.oy;return x<0||y<0||x>=this.w||y>=this.h?0:this.d[y*this.w+x];}
    rect(x,y,w,h,c){
      c=parse(c);
      const x0=Math.max(Math.round(x),this.ox),y0=Math.max(Math.round(y),this.oy);
      const x1=Math.min(Math.round(x+w),this.ox+this.w),y1=Math.min(Math.round(y+h),this.oy+this.h);
      // 裁剪后必须逐行判断：若 x1<x0，负的结束下标会被 fill() 当成“从末尾倒数”，把整块画布涂满。
      if(x1<=x0||y1<=y0)return this;
      for(let yy=y0;yy<y1;yy++)this.d.fill(c,(yy-this.oy)*this.w+(x0-this.ox),(yy-this.oy)*this.w+(x1-this.ox));
      return this;
    }
    clear(x,y,w,h){return this.rect(x,y,w,h,0);}
    hline(x0,x1,y,c){
      c=parse(c);const yy=y-this.oy;if(yy<0||yy>=this.h)return this;
      const a=Math.max(Math.round(Math.min(x0,x1)),this.ox),b=Math.min(Math.round(Math.max(x0,x1))+1,this.ox+this.w);
      if(b>a)this.d.fill(c,yy*this.w+(a-this.ox),yy*this.w+(b-this.ox));
      return this;
    }
    vline(x,y0,y1,c){
      c=parse(c);const xx=x-this.ox;if(xx<0||xx>=this.w)return this;
      const a=Math.max(Math.round(Math.min(y0,y1)),this.oy),b=Math.min(Math.round(Math.max(y0,y1))+1,this.oy+this.h);
      for(let yy=a;yy<b;yy++)this.d[(yy-this.oy)*this.w+xx]=c;
      return this;
    }
    frame(x,y,w,h,c){x=Math.round(x);y=Math.round(y);w=Math.round(w);h=Math.round(h);
      this.hline(x,x+w-1,y,c);this.hline(x,x+w-1,y+h-1,c);this.vline(x,y,y+h-1,c);this.vline(x+w-1,y,y+h-1,c);return this;}
    // 直角边改成像素画的阶梯圆角。
    round(x,y,w,h,r,c){
      const o=this.ox,t=this.oy,d=this.d;
      for(let yy=Math.max(Math.round(y),t);yy<Math.min(Math.round(y+h),t+this.h);yy++){
        // 按行中心到圆角的距离算内缩：顶行不会整行被削掉，阶梯更接近圆弧。
        const dy=yy<y+r?y+r-yy-.5:yy>y+h-r-1?yy-(y+h-r-1)-.5:0;
        const inset=dy?Math.round(r-Math.sqrt(r*r-dy*dy)):0;
        const a=Math.max(Math.round(x)+inset,o),b=Math.min(Math.round(x+w)-inset,o+this.w);
        if(b>a)d.fill(parse(c),(yy-t)*this.w+(a-o),(yy-t)*this.w+(b-o));
      }
      return this;
    }
    line(x0,y0,x1,y1,c,thick=1){
      c=parse(c);
      x0=Math.round(x0);y0=Math.round(y0);x1=Math.round(x1);y1=Math.round(y1);
      const dx=Math.abs(x1-x0),dy=-Math.abs(y1-y0),sx=x0<x1?1:-1,sy=y0<y1?1:-1;
      let err=dx+dy,off=Math.floor((thick-1)/2);
      for(let n=0;n<20000;n++){
        for(let k=0;k<thick;k++)this.set(x0,y0-off+k,c);
        if(x0===x1&&y0===y1)break;
        const e=err*2;
        if(e>=dy){err+=dy;x0+=sx;}
        if(e<=dx){err+=dx;y0+=sy;}
      }
      return this;
    }
    polyline(points,c,thick=1,closed=false){
      for(let i=1;i<points.length;i++)this.line(points[i-1][0],points[i-1][1],points[i][0],points[i][1],c,thick);
      if(closed&&points.length>2)this.line(points[points.length-1][0],points[points.length-1][1],points[0][0],points[0][1],c,thick);
      return this;
    }
    ellipse(cx,cy,rx,ry,c){
      c=parse(c);
      rx=Math.max(1,Math.round(rx));ry=Math.max(1,Math.round(ry));
      for(let dy=-ry;dy<ry;dy++){
        const u=(dy+.5)/ry,k=Math.floor(rx*Math.sqrt(Math.max(0,1-u*u))+.5);
        this.hline(Math.round(cx)-k,Math.round(cx)+k,Math.round(cy)+dy,c);
      }
      return this;
    }
    // 扫描线多边形填充，像素画的斜边是干净的 1:1 阶梯。
    poly(points,c){
      c=parse(c);
      let y0=Infinity,y1=-Infinity;
      for(const p of points){y0=Math.min(y0,p[1]);y1=Math.max(y1,p[1]);}
      y0=Math.max(Math.round(y0),this.oy);y1=Math.min(Math.round(y1),this.oy+this.h);
      const xs=[];
      for(let y=y0;y<y1;y++){
        const yc=y+.5;xs.length=0;
        for(let i=0,j=points.length-1;i<points.length;j=i++){
          const a=points[j],b=points[i];
          if((a[1]<=yc&&b[1]>yc)||(b[1]<=yc&&a[1]>yc))xs.push(a[0]+(yc-a[1])*(b[0]-a[0])/(b[1]-a[1]));
        }
        xs.sort((p,q)=>p-q);
        for(let i=0;i+1<xs.length;i+=2){
          const a=Math.max(Math.round(xs[i]),this.ox),b=Math.min(Math.round(xs[i+1]),this.ox+this.w);
          if(b>a)this.d.fill(c,(y-this.oy)*this.w+(a-this.ox),(y-this.oy)*this.w+(b-this.ox));
        }
      }
      return this;
    }
    // 逐像素上色：fn(x,y) 返回颜色，返回 0 表示保持透明。
    each(x0,y0,x1,y1,fn){
      const a=Math.max(Math.round(x0),this.ox),b=Math.min(Math.round(x1),this.ox+this.w);
      const t=Math.max(Math.round(y0),this.oy),u=Math.min(Math.round(y1),this.oy+this.h);
      for(let y=t;y<u;y++){
        const row=(y-this.oy)*this.w+(a-this.ox);
        for(let x=a;x<b;x++){const c=fn(x,y);if(c)this.d[row+x-a]=c;}
      }
      return this;
    }
    dither(x,y,w,h,c,level){
      c=parse(c);
      const a=Math.max(Math.round(x),this.ox),b=Math.min(Math.round(x+w),this.ox+this.w);
      const t=Math.max(Math.round(y),this.oy),u=Math.min(Math.round(y+h),this.oy+this.h);
      for(let yy=t;yy<u;yy++)for(let xx=a;xx<b;xx++)if(bayer(xx,yy)<level)this.d[(yy-this.oy)*this.w+(xx-this.ox)]=c;
      return this;
    }
    // 量化渐变：两端颜色之间按抖动过渡，像素画的“平滑”渐变。
    gradient(x,y,w,h,c0,c1,vertical=true){
      c0=parse(c0);c1=parse(c1);
      const a=Math.max(Math.round(x),this.ox),b=Math.min(Math.round(x+w),this.ox+this.w);
      const t=Math.max(Math.round(y),this.oy),u=Math.min(Math.round(y+h),this.oy+this.h);
      for(let yy=t;yy<u;yy++)for(let xx=a;xx<b;xx++){
        let f=vertical?(yy-y)/Math.max(1,h):(xx-x)/Math.max(1,w);
        f=clamp(f,0,1);
        this.d[(yy-this.oy)*this.w+(xx-this.ox)]=f>bayer(xx,yy)?c1:c0;
      }
      return this;
    }
    // 把另一块画布的非透明像素盖到 (dx,dy) 处（src 坐标从 0 开始）。
    stamp(src,dx,dy){
      dx=Math.round(dx);dy=Math.round(dy);            // 小数下标写入类型化数组会被静默忽略
      const o=this.ox,t=this.oy;
      const x0=Math.max(0,o-dx),y0=Math.max(0,t-dy);
      const x1=Math.min(src.w,o+this.w-dx),y1=Math.min(src.h,t+this.h-dy);
      for(let y=y0;y<y1;y++){
        const from=y*src.w+x0,to=(y+dy-t)*this.w+(x0+dx-o);
        for(let x=x0;x<x1;x++){const c=src.d[from+x-x0];if(c)this.d[to+x-x0]=c;}
      }
      return this;
    }
    rgba(){
      const out=new Uint8ClampedArray(this.w*this.h*4),v=new Uint32Array(out.buffer),d=this.d;
      if(LE)v.set(d);
      else for(let i=0;i<d.length;i++)v[i]=(d[i]&255)<<24|(d[i]>>>8&255)<<16|(d[i]>>>16&255)<<8|d[i]>>>24;
      return out;
    }
    toCanvas(){
      const canvas=document.createElement('canvas');
      canvas.width=this.w;canvas.height=this.h;
      const ctx=canvas.getContext('2d');
      const image=ctx.createImageData(this.w,this.h);
      new Uint8ClampedArray(image.data.buffer).set(this.rgba());
      ctx.putImageData(image,0,0);
      return canvas;
    }
  }

  // 给一块已画好的图加 1 像素描边：color(相邻像素颜色) 返回描边色，可做“随填充变深”的选择性描边。
  function outline(layer,color){
    const {w,h,d}=layer,out=new Uint32Array(d);
    const pick=(x,y)=>{
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        if(!dx&&!dy)continue;
        const c=layer.get(x+dx,y+dy);
        if(c)return color(c);
      }
      return 0;
    };
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(!out[y*w+x]){const c=pick(x+layer.ox,y+layer.oy);if(c)out[y*w+x]=c;}
    d.set(out);
    return layer;
  }

  // 带体积感的小球体：按法线计算受光，再量化到色阶并抖动。树冠、云团、石头都靠它。
  function blob(layer,cx,cy,rx,ry,colors,opt={}){
    const lx=opt.light?opt.light[0]:-.55,ly=opt.light?opt.light[1]:-.7,lz=opt.flat?0:.55,gain=opt.gain||1,base=opt.base===undefined?.5:opt.base;
    const rx2=rx*rx,ry2=ry*ry;
    layer.each(cx-rx,cy-ry,cx+rx+1,cy+ry+1,(x,y)=>{
      const nx=(x+.5-cx)/rx,ny=(y+.5-cy)/ry,q=nx*nx+ny*ny;
      if(q>1)return 0;
      const nz=Math.sqrt(1-q);
      const lit=nx*lx+ny*ly+nz*lz;
      return ramp(colors,base+(lit-(lx*.5+ly*.5+lz))*gain*.5,x,y);
    });
    return layer;
  }

  Sky.Pixel={Buf,outline,blob,parse,ramp,rampOf,hex,mix,tone,withAlpha,bayer,bayerFine,hash,noise1,noise2,clamp,R,G,B,A};
})();
