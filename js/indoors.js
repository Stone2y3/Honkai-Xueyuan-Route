'use strict';
(() => {
  const F=Sky.floors;
  const colors={library:'#356966',class:'#4a7ba6',hall:'#785344',towers:'#365c70',food:'#a46240',concert:'#753d43',museum:'#36586c',gym:'#3f7d68',dorm:'#67735d'};
  function fixtures(g){
    const k=g.land.kind,f=g.p.floor,w=g.p.wing;
    if(k==='museum')return f===1?[[90,150,150,35,'display'],[346,194,134,27,'display'],[156,224,86,15,'case']]:
      [[65,147,104,32,'satellite'],[248,162,105,32,'capsule'],[396,212,95,23,'satellite'],[107,239,92,15,'case']];
    if(k==='concert'||w==='学术交流厅'){
      const rows=f===1?[181,214]:[176,214,249];
      return [[80,140,376,19,f===1?'stage':'balcony'],...rows.flatMap(y=>[72,165,339,432].map(x=>[x,y,67,13,'seats']))];
    }
    if(w==='游泳馆'){
      if(f===1)return [[55,161,395,83,'pool'],[470,211,64,13,'bench']];
      const unit=f<0?'pump':'fan';
      return [[62,157,108,39,unit],[214,157,108,39,unit],[373,206,94,37,unit],[88,233,88,16,'console']];
    }
    if(w==='第十馆')return [[53,140,118,22,'console'],[238,160,87,22,'lab'],[360,216,99,22,f===1?'display':'console']];
    if(k==='gym'){
      if(f===2)return [[55,149,390,16,'balcony'],...[188,228].flatMap(y=>[65,178,353,464].map(x=>[x,y,70,16,'seats']))];
      if(w==='乒乓球馆')return [145,211].flatMap(y=>[54,209,366].map(x=>[x,y,78,30,'pingpong']));
      return [[72,154,357,90,'court'],[474,218,62,14,'bench']];
    }
    if(k==='food'){
      const tables=f===1?[76,209,380]:f===2?[56,160,347,447]:[71,221,392];
      return [[36,131,327,20,'counter'],[401,146,65,17,'return'],...[183,219].flatMap(y=>tables.map(x=>[x,y,51,13,'dining']))];
    }
    if(k==='library'&&w==='图书馆'){
      const reading=f===1?'press':f===5?'newbooks':'books';
      const stacks=(f%2?[45,170,312]:[60,203,350]).map(x=>[x,143,93,23,reading]);
      return [...stacks,[46,196,76,19,f===1?'press':'books'],[172,209,66,18,'reading'],[355,206,70,17,'reading'],[475,205,58,16,'reading']];
    }
    if(w==='国际学院'||w==='思源楼'||w==='新主楼 H 座')return [[54,140,116,22,f===1?'mail':'books'],[202,174,81,20,'sofa'],[370,214,95,18,f===1?'sofa':'reading']];
    if(k==='dorm'){
      if(f===1)return [[44,142,120,22,'mail'],[234,159,84,20,'sofa'],[59,222,89,21,'sofa'],[387,208,69,19,'reading']];
      return [[59,150,94,30,'bunk'],[225,150,94,30,'bunk'],[372,166,94,30,'bunk'],[74,232,80,18,'reading'],[378,229,79,18,'reading']];
    }
    if(k==='towers'&&f>6)return [[53,143,100,23,'books'],[226,170,83,20,'console'],[370,216,82,21,'console'],[73,228,77,16,'reading']];
    if((k==='class'||k==='towers')&&f%3===0)return [[55,139,119,17,'board'],...[169,223].flatMap(y=>[72,220,385].map(x=>[x,y,72,20,'lab']))];
    return [[53,129,180,16,'board'],...[181,239].flatMap((y,j)=>[66,179,341,460].map(x=>[x+((f+j)%2)*9,y,65,17,'desk']))];
  }
  // Low furniture occupies its footprint. Sports courts, painted markings and the pool deck share the floor plane.
  function move(g,x,y){
    const a=F.project(g.land,g.p.x,g.p.y),b=F.project(g.land,x,y);
    let dx=b.x-a.x,dy=b.y-a.y;
    const objects=fixtures(g);
    const terminal=Sky.trade.marker(g);
    if(terminal) {
      const width=Sky.trade.height*8/9;
      objects.push([terminal.x-width/2,terminal.y-10,width,10,'terminal']);
    }
    for(const [u,v,w,h,type] of objects){
      if(type==='court'||a.y<=v-2||a.y>=v+h+2)continue;
      if(dx>0&&a.x<=u-3+.001)dx=Math.min(dx,u-3-a.x);
      if(dx<0&&a.x>=u+w+3-.001)dx=Math.max(dx,u+w+3-a.x);
    }
    const nx=a.x+dx;
    for(const [u,v,w,h,type] of objects){
      if(type==='court'||nx<=u-3||nx>=u+w+3)continue;
      if(dy>0&&a.y<=v-2+.001)dy=Math.min(dy,v-2-a.y);
      if(dy<0&&a.y>=v+h+2-.001)dy=Math.max(dy,v+h+2-a.y);
    }
    return F.project(g.land,nx,a.y+dy,true);
  }
  const P=Sky.Pixel,{Buf,mix,tone,hash,bayer,parse,A}=P;
  const INK=parse('#26373d');
  // 室内场景在 640×360 的像素画布上逐像素绘制，再按最近邻放大 2 倍。
  // 像素画布没有 alpha 合成：半透明一律用“与底色混色”实现；文字留到最后由画布按设备分辨率绘制。
  function room(g){
    const b=new Buf(640,360,0,0),mask=new Buf(640,360,0,0),text=[];
    const k=g.land.kind,ink=colors[k],f=g.p.floor;
    const txt=(s,x,y,size,color='#f9efdc',align='left')=>text.push([s,x,y,size,color,align]);
    const rect=(color,x,y,w,h)=>{const c=parse(color);A(c)===255?b.rect(x,y,w,h,c):veil(color,x,y,w,h,A(c)/255);};
    const veil=(color,x,y,w,h,t)=>{const c=parse(color);b.each(x,y,x+w,y+h,(px,py)=>mix(b.get(px,py),c,t));};
    const veilPoly=(color,points,t)=>{
      mask.d.fill(0);mask.poly(points,1);const c=parse(color);
      b.each(0,0,640,360,(px,py)=>mask.get(px,py)?mix(b.get(px,py),c,t):0);
    };
    function panel(x,y,w,h,top,front,shadow=true){
      if(shadow)veil('#172c33',x+3,y+3,w,h+3,.25);
      b.frame(x-1,y-1,w+2,h+5,INK);
      b.rect(x,y,w,h+3,parse(front));
      b.rect(x,y,w,h-3,parse(top));
      b.hline(x,x+w-1,y,tone(parse(top),.35));
      b.hline(x,x+w-1,y+h-3,tone(parse(top),-.22));
      b.hline(x,x+w-1,y+h+2,tone(parse(front),-.25));
    }
    function plant(x,y){
      veil('#394c4d',x-6,y-1,18,4,.3);
      b.rect(x-5,y-9,11,9,parse('#a4775e'));b.rect(x-5,y-9,11,2,parse('#c99578'));b.rect(x-5,y-2,11,2,parse('#87624c'));
      b.frame(x-5,y-9,11,9,INK);
      for(let j=0;j<7;j++){
        const lx=x+(j-3)*2,ly=y-13-Math.sin(j)*2,c=j%2?'#5c8871':'#36665b',cc=parse(c);
        b.poly([[lx,ly-7],[lx+3,ly-3],[lx+2,ly+1],[lx,ly+3],[lx-2,ly+1],[lx-3,ly-3]],cc);
        b.vline(lx,Math.round(ly-5),Math.round(ly+1),tone(cc,.3));
        b.set(lx,Math.round(ly-7),tone(cc,.2));b.set(lx+1,Math.round(ly-3),tone(cc,.3));
      }
    }
    const tones=k==='concert'?['#a97c69','#d2ac89']:k==='museum'||g.p.wing==='游泳馆'?['#94afb1','#ccdcda']:
      k==='library'||k==='dorm'?['#b9a184','#e4d2af']:['#b4b3a2','#dad8c5'];
    // 地面：6 阶色阶的渐变（只在色阶交界处抖动）+ 15×33 砖缝 + 零星的磨损斑
    const floorRamp=Uint32Array.from({length:6},(_,i)=>mix(parse(tones[0]),parse(tones[1]),i/5));
    b.rect(0,0,640,360,floorRamp[0]);
    // 过渡只占每阶的 1/4：抖动集中成一道色阶交界，其余部分是平色
    b.each(0,92,640,360,(x,y)=>{
      const v=Math.min(.9999,(y-92)/268*5),i=v|0;
      return (v-i-.5)*4+.5>bayer(x,y)?floorRamp[i+1]:floorRamp[i];
    });
    for(let y=99;y<355;y+=15){veil('#6f6650',0,y,640,1,.17);for(let x=17;x<640;x+=33)veil('#6f6650',x,y,1,15,.15);}
    b.each(0,97,640,360,(x,y)=>{const r=hash(x,y,51);return r<.012?tone(b.get(x,y),-.06):r>.988?tone(b.get(x,y),.06):0;});
    // 北墙
    rect(ink,0,0,640,96);rect('#243d43',0,86,640,11);rect('#d0ac74',0,86,640,2);
    b.hline(0,639,83,tone(parse(ink),-.25));b.hline(0,639,97,tone(parse('#243d43'),.2));
    b.each(0,0,640,83,(x,y)=>hash(x>>1,y>>1,52)<.012?tone(b.get(x,y),-.05):0);
    for(const x of [20,89,452,521]){
      rect('#253f48',x,22,59,51);rect('#cbddda',x+2,24,55,46);
      rect('#98b8be',x+3,25,53,28);rect('#aec4b2',x+3,57,53,12);
      b.hline(x+4,x+54,26,parse('#c9e6ea'));b.set(x+5,27,parse('#ffffff'));
      for(const [cx,cy,cw] of [[x+9,37,10],[x+29,31,13],[x+43,43,9]]){b.rect(cx,cy,cw,3,parse('#e4f1f2'));b.rect(cx+2,cy-1,cw-4,1,parse('#e4f1f2'));b.hline(cx,cx+cw-1,cy+2,parse('#c9dcdd'));}
      rect('#e3d9bf',x+28,24,2,46);rect('#e3d9bf',x+2,46,55,2);
      rect('#c6b28e',x-2,71,63,3);b.hline(x-2,x+60,71,parse('#e6d9b6'));b.hline(x-2,x+60,73,parse('#a8906c'));
      veilPoly('#fff3cc',[[x+3,99],[x+55,99],[x+33,128],[x-19,128]],.14);
    }
    veil('#19343b',177,19,252,54,.48);rect('#c3aa76',180,22,2,47);
    txt(g.p.wing,303,45,15,'#fff1d2','center');txt(F.fmt(f)+'  ·  '+F.label(g),303,62,8,'#d7e6dd','center');
    for(let n=0;n<640;n+=18)veil('#e5d9bb',n,77,1,9,.19);
    rect('#897b63',0,96,640,2);plant(20,110);plant(491,110);
    // 挂钟：外圈深色、表盘米色，刻度与时针分针
    b.ellipse(439,43,10,10,parse('#5c7896'));b.ellipse(439,43,9,9,parse('#ddd6b9'));
    for(const [tx,ty] of [[439,35],[447,43],[439,51],[431,43]])b.set(tx,ty,parse('#5c7896'));
    b.line(439,43,435,40,parse('#5c7896'));b.line(439,43,441,37,parse('#5c7896'));
    panel(586,45,42,32,'#2f484b','#20363b');
    txt('楼层索引',607,55,6,'#e5d8b3','center');
    const limits=F.current(g);
    txt((limits.basement?'B1':'1F')+' – '+F.fmt(limits.max),607,68,6,'#c2d7cb','center');
    veil('#f5ebcb',16,290,607,2,.44);veil('#f5ebcb',607,147,2,145,.44);
    txt('楼梯  ↑',593,283,7,'#5c7896','center');
    if(k==='dorm'&&f>1){
      for(let n=0;n<4;n++){const x=39+n*112;panel(x,89,32,22,'#856e58','#645446',false);rect('#dcc69e',x+23,103,3,2);txt(String(f*100+n+1),x+15,99,5,'#fff1d0','center');}
    }
    for(const [x,y,w,h,type] of fixtures(g)){
      const oak='#c49a6c',wood='#876348',navy='#385762';
      if(type==='press'||type==='newbooks'){
        panel(x,y-6,w,h+6,oak,wood);
        for(let j=0;j<5;j++){
          const xx=Math.round(x+4+j*(w-7)/5),c=type==='press'?'#f0e8cf':['#597c79','#ac6d50','#627691'][j%3];
          rect(c,xx,y-3,12,16);b.hline(xx,xx+11,y-3,tone(parse(c),.28));b.frame(xx,y-3,12,16,tone(parse(c),-.3));
          rect(type==='press'?'#3f6f9f':'#eadcaa',xx+1,y,10,2);
          for(let n=0;n<3;n++)rect('#8f978b',xx+2,y+4+n*2,7,1);
        }
      } else if(type==='books'||type==='mail'){
        panel(x,y-11,w,h+11,wood,'#674e3f');
        const palette=['#688a84','#c39a59','#b56d59','#8795a5','#dac6a3'];
        for(let j=0;j<2;j++){
          rect('#5c5044',x+2,y-7+j*10,w-4,9);
          for(let n=0;n<(w-5)/4-1;n++){const yy=y-6+j*10;rect(type==='books'?palette[(n+j+Math.abs(f))%5]:'#b8ad94',x+4+n*4,yy,3,7);rect('#e1d5af',x+4+n*4,yy+2,2,1);}
        }
      } else if(type==='pump'||type==='fan'){
        panel(x,y-4,w,h+4,'#657c80','#4a7ba6');
        for(let j=0;j<2;j++){
          const xx=Math.round(x+w*(.28+j*.43)),yy=Math.round(y+h*.43),blade=type==='fan'?'#a8bbb4':'#c59873';
          b.ellipse(xx,yy,15,15,INK);b.ellipse(xx,yy,14,14,parse('#314c55'));
          for(const [bx,by,bw,bh] of [[xx+1,yy-3,10,5],[xx-3,yy+1,5,10],[xx-11,yy-3,10,5],[xx-3,yy-11,5,10]])b.rect(bx,by,bw,bh,parse(blade));
          b.rect(xx-2,yy-2,4,4,parse('#d9d3b4'));b.set(xx-1,yy-1,parse('#ffffff'));
          // 外圈受光弧
          for(let n=0;n<5;n++)b.set(xx-9+Math.round(Math.cos(-2.4+n*.25)*13),yy+Math.round(Math.sin(-2.4+n*.25)*13),parse('#9fb6b8'));
        }
        rect('#d6b272',x+4,y+h-4,w-8,2);
      } else if(type==='satellite'||type==='capsule'){
        panel(x,y,w,h,'#a2bab7','#627b81');
        const xx=Math.round(x+w/2),yy=Math.round(y+h/2);
        if(type==='satellite'){
          b.rect(xx-7,yy-6,14,12,parse('#b88e52'));b.rect(xx-7,yy-6,14,2,parse('#d9b078'));b.frame(xx-7,yy-6,14,12,INK);
          for(const off of [-27,8]){b.rect(xx+off,yy-5,19,10,parse('#4a7ba6'));b.frame(xx+off,yy-5,19,10,INK);
            for(let j=1;j<4;j++)b.vline(xx+off+j*4,yy-4,yy+4,parse('#93b9c2'));b.hline(xx+off+1,xx+off+17,yy-4,parse('#7fb0c8'));}
        } else {
          b.poly([[xx-14,yy+6],[xx-8,yy-9],[xx+6,yy-9],[xx+14,yy+6]],parse('#e8dfc6'));
          b.poly([[xx-14,yy+6],[xx-8,yy-9],[xx-6,yy-9],[xx-11,yy+6]],parse('#c9c0a6'));
          b.rect(xx-14,yy+6,28,3,parse('#687d86'));b.rect(xx-2,yy-6,6,5,parse('#5c86ab'));b.frame(xx-14,yy-10,28,19,INK);
        }
      } else if(type==='pingpong'){
        panel(x,y,w,h,'#5f9ec4','#4a7ba6');b.frame(x+2,y+1,w-4,h-5,parse('#dce4ce'));
        b.hline(x+3,x+w-4,y+2,parse('#8cc3e6'));
        rect('#e2e7d4',x+w/2,y-4,2,h+3);rect('#d0a06d',x+9,y+8,5,3);rect('#f4f3d8',x+w-15,y+6,2,2);
      } else if(type==='console'||type==='lab'||type==='return'){
        panel(x,y,w,h,type==='return'?'#bdc6b6':oak,wood);
        for(let xx=x+6;xx<x+w-18;xx+=25){
          if(type==='return'){for(let j=0;j<4;j++)rect(j%2?'#778881':'#e6e1c9',xx,y+8-j*1.4,15,2);}
          else if(type==='console'){panel(xx,y-8,17,12,'#283f4b','#5c86ab');rect('#78aba9',xx+2,y-6,13,6);rect('#a9d8d6',xx+3,y-5,5,1);rect('#e0d7b7',xx,y+9,17,3);}
          else {rect('#67777c',xx,y+8,18,4);rect('#4a7ba6',xx+12,y-5,3,13);rect('#97b8bb',xx+4,y+3,5,4);rect('#dcc38d',xx+6,y-2,2,6);}
        }
      } else if(type==='bunk'){
        panel(x,y,w,h,'#bcb7a4','#6d7771');rect('#738c88',x+3,y+2,w-6,h-7);
        rect('#e5ddbe',x+5,y+4,15,h-12);rect('#f4eed6',x+5,y+4,15,2);rect('#9eb8ac',x+w*.56,y+2,w*.38,h-7);b.hline(Math.round(x+w*.56),Math.round(x+w*.94)-2,y+2,parse('#bcd4c8'));
        for(let j=0;j<3;j++)rect('#6b8aa8',x+w-18,y+h-6+j*2,10,1);
      } else if(type==='balcony'){
        panel(x,y,w,h,'#796153','#6b5f52');for(let j=4;j<w;j+=13)rect('#b99771',x+j,y-7,2,h);rect('#d4ba90',x,y-8,w,3);b.hline(x,x+w-1,y-8,parse('#ead2aa'));
      } else if(type==='counter'){
        panel(x,y-4,w,h+4,'#e8d5b3','#a17c58');
        for(let n=0;n<5;n++){const xx=x+9+n*66;rect('#71817b',xx,y,49,11);
          for(let j=0;j<3;j++){rect(['#bc7e4c','#67926d','#deba77'][j],xx+2+j*15,y+2,12,7);b.hline(xx+2+j*15,xx+13+j*15,y+2,parse('#f4f0dc'));}
          b.frame(xx,y,49,11,INK);txt(String(n+1).padStart(2,'0'),xx+23,y+21,5,'#614a3c');}
      } else if(type==='board'||type==='stage'){
        panel(x,y-11,w,h+11,type==='board'?'#385d54':'#a47b58',wood);
        if(type==='board'){for(let j=0;j<3;j++)rect('#d9ddbf',x+8,y-6+j*4,33+j*9,1);rect('#e8b86a',x+w-14,y+3,10,2);}
        else {rect('#342e35',x+30,y-3,37,10);rect('#efe8d9',x+32,y+5,33,2);for(let j=0;j<4;j++)rect('#805257',x+125+j*23,y+3,13,10);rect('#e9c27a',x+34,y-1,6,3);}
      } else if(type==='display'||type==='case'){
        panel(x,y,w,h,'#9aafa8','#5c86ab');veil('#cedad1',x+3,y+2,w-6,h-5,.23);
        const ox=x+w*.5,oy=y+h*.43,sx=w/90;
        b.poly([[-31,1],[-2,-2],[8,-13],[12,-13],[8,-2],[31,1],[30,3],[5,3],[-5,11],[-9,11],[-6,3],[-30,3]].map(([a,c])=>[ox+a*sx,oy+c*.72]),parse(f===1?'#e5e5ce':'#efe0b8'));
        b.poly([[-31,1],[-2,-2],[8,-13],[12,-13],[8,-2],[31,1],[30,3],[-6,3]].map(([a,c])=>[ox+a*sx,oy+(c+.8)*.72]),parse('#b9b9a2'));
      } else if(type==='court'||type==='pool'){
        rect('#e7dfc1',x-2,y-2,w+4,h+4);b.frame(x-2,y-2,w+4,h+4,parse('#c9bf9c'));
        if(type==='pool'){
          // 池水：沿对角线由浅绿过渡到深蓝，逐像素按色阶取色
          const water=P.rampOf(['#86c9c7','#7fc0cd','#79b0d8','#5fa0cc','#4a8fc0']);
          b.each(x,y,x+w,y+h,(px,py)=>P.ramp(water,((px-x)/w+(py-y)/h)/2,px,py));
        } else rect('#799b81',x,y,w,h);
        b.frame(x+5,y+5,w-10,h-10,parse('#e7e4c6'));
        if(type==='pool'){
          for(let lane=0;lane<10;lane++){
            const cy=Math.round(y+(lane+.5)*h/10);
            veil('#396f8b',x+9,cy,w-18,1,.4);
            for(const end of [x+12,x+w-12])veil('#386f89',end,cy-2,1,4,.37);
            panel(x-9,cy-3,7,5,'#e5dbbc','#728a87',false);
            txt(String(lane+1),x-5.6,cy+1.1,3.8,'#335865','center');
            for(let n=0;n<7;n++){
              const xx=Math.round(x+17+(n*51+lane*19)%(w-34));
              veil('#d7f5dc',xx,cy-2,5+(lane+n)%6,1,.39);veil('#d7f5dc',xx+3,cy-3,4,1,.26);
            }
            if(lane===0)continue;
            const lineY=Math.round(y+lane*h/10);
            rect('#eee4c4',x+3,lineY,w-6,1);
            for(let xx=x+4;xx<x+w-5;xx+=7)rect(xx<x+40||xx>x+w-40?'#c47862':'#cbad72',xx,lineY,4,1);
          }
          for(const xx of [x+40,x+w-57]){
            rect('#7a9ab8',xx,y+h-5,2,11);rect('#7a9ab8',xx+6,y+h-5,2,11);
            for(let j=0;j<3;j++)rect('#e9e3cc',xx+1,y+h-4+j*3,6,1);
          }
        } else {
          // 中线与中圈：环 = 大圆减去小圆
          rect('#e7e4c6',x+w/2,y,1,h);
          const cx=Math.round(x+w/2),cy=Math.round(y+h/2),ring=new Buf(31,31,cx-15,cy-15);
          ring.ellipse(cx,cy,15,15,1);ring.ellipse(cx,cy,14,14,0);
          b.each(x,y,x+w,y+h,(px,py)=>ring.get(px,py)?parse('#e7e4c6'):0);
        }
      } else if(type==='seats'||type==='sofa'||type==='bench'){
        for(let xx=x;xx<x+w-8;xx+=type==='seats'?13:26){
          panel(xx,y,Math.min(22,w-(xx-x)),h,type==='seats'?'#ac6261':'#78968b','#665451');
          rect('#ded1ad',xx+1,y+2,2,h-3);
        }
      } else {
        for(let xx=x+9;xx<x+w-5;xx+=22){rect(navy,xx,y-4,10,5);rect(navy,xx,y+h-1,10,7);}
        panel(x,y,w,h,oak,wood);
        for(let xx=x+6;xx<x+w-8;xx+=23){
          if(type==='dining'){b.ellipse(xx+6,y+5,5,3,parse('#e3dfc6'));b.ellipse(xx+6,y+5,3,2,parse('#cfcaa9'));b.hline(xx+4,xx+8,y+4,parse('#ffffff'));}
          else {rect('#ece3c6',xx,y+2,9,6);rect('#a69d88',xx+4,y+2,1,6);b.hline(xx,xx+8,y+2,parse('#f8f4e0'));}
        }
      }
    }
    for(const s of F.stairs){
      const x=s.x-21,y=s.y-18,on=F.enabled(g,s.dir);
      panel(x,y,42,36,on?'#b4b0a1':'#bbb3a0','#858779');
      for(let j=1;j<8;j++){rect('#788482',x+3,y+j*3.4,36,1);rect('#ded9c5',x+3,y+j*3.4+1,36,1);}
      rect(on?ink:'#777970',x-1,y-10,44,10);b.frame(x-1,y-10,44,10,INK);
      txt(on?(s.dir>0?'↑ ':'↓ ')+F.fmt(F.destination(g,s.dir)):(s.dir>0?'顶层':'底层'),s.x,y-2,8,'#fff4d7','center');
    }
    rect('#ac997b',0,330,640,30);rect('#5c86ab',0,330,640,4);b.hline(0,639,330,parse('#8fc0f2'));
    if(f===1){rect('#4a7ba6',290,322,60,12);b.frame(290,322,60,12,INK);txt('出  口   ↓',320,331,7,'#fff4d7','center');}
    else {rect('#647676',283,322,74,12);b.frame(283,322,74,12,INK);txt('出口在 1F',320,331,7,'#f3eacb','center');}
    return {buf:b,text};
  }
  function background(g){
    const {buf,text}=room(g);
    const c=Sky.art.surface(1280,720);
    c.imageSmoothingEnabled=false;
    c.drawImage(buf.toCanvas(),0,0,1280,720);
    c.scale(2,2);
    for(const [s,x,y,size,color,align] of text){
      c.fillStyle=color;c.font='600 '+size+'px "Microsoft YaHei",sans-serif';c.textAlign=align;c.fillText(s,x,y);
    }
    return c.canvas;
  }
  // Fill the window without stretching the room. A narrow screen follows the player.
  function view(g){
    const canvas=g.canvas,aspect=canvas?.clientHeight?canvas.clientWidth/canvas.clientHeight:16/9;
    const w=Math.min(640,360*aspect),h=Math.min(360,640/aspect);
    const at=F.project(g.land,g.p.x,g.p.y);
    return {x:Sky.clamp(at.x-w/2,0,640-w),y:Sky.clamp(at.y-h/2,0,360-h),w,h};
  }
  function facilityMarker(g){
    const p=g.p;
    if(p.wing==='图书馆'&&p.floor===1)
      return {kind:'manual',x:83,y:136,label:'航模手册',state:p.manual?'done':'ready'};
    if(g.land.id==='main_hall'&&p.wing==='主楼'&&p.floor===1&&p.manual&&p.bench===1)
      return {kind:'workshop',x:320,y:315,label:'航模社',state:'ready'};
    return null;
  }
  function drawTerminal(c,terminal,t) {
    const img=Sky.assets.get('tradeTerminal');
    if(!img) {
      Sky.art.facilitySticker(c,terminal.x,terminal.y-12,'supply',t,'ready','交易终端');
      return;
    }
    const h=Sky.trade.height,w=h*img.naturalWidth/img.naturalHeight;
    c.save();
    c.imageSmoothingEnabled=false;
    c.drawImage(img,Math.round(terminal.x-w/2),terminal.y-h,w,h);
    c.restore();
  }

  function draw(renderer,g,t){
    const c=renderer.ctx,key=[g.land.id,g.p.wing,g.p.floor].join('/');
    if(renderer.interiorKey!==key){renderer.interiorImage=background(g);renderer.interiorKey=key;}
    c.drawImage(renderer.interiorImage,0,0,640,360);
    const facility=facilityMarker(g);
    if(facility)Sky.art.facilitySticker(c,facility.x,facility.y, facility.kind,t,facility.state,facility.label);
    const terminal=Sky.trade.marker(g);
    const terminalInFront=terminal&&F.project(g.land,g.p.x,g.p.y).y<terminal.y;
    if(terminal&&!terminalInFront)drawTerminal(c,terminal,t);
    const archive=Sky.progress.mainHallStation(g);
    if(archive) Sky.art.timeClue(c,archive.screen[0],archive.screen[1],t);
    const xy=(x,y)=>{const a=F.project(g.land,x,y);return [a.x,a.y]};
    const room=Sky.buildings.room(g.land);
    const [left,top]=xy(g.land.x+room.x,g.land.y+room.y);
    const [right,bottom]=xy(g.land.x+room.x+room.w,g.land.y+room.y+room.h);
    renderer.meleeHint(g,xy,[left,top,right-left,bottom-top]);
    const floorKey=Sky.npc.key(g);
    if(F.main(g)){
      const hotspot=Sky.map.hotspot(g)?.node||null;
      for(const n of g.nodes.ground)if(n.island===g.land&&Sky.map.available(n,g)){
        if(n.guarded)n.guardLocked=Sky.creatures.treasureGuardAlive(g,n,Sky.creatures.scope(g));
        const pos=Sky.map.location(n);Sky.art.pickup(c,n.type,...xy(pos.x,pos.y),t,false,false,n,hotspot===n);}
    }
    for(const e of g.enemies){
      if(e.key!==floorKey) continue;
      const [x,y]=xy(e.x,e.y);
      Sky.art.citizen(c,x,y,e,t,e.facing||1,e.moving,e.height||27,Sky.art.CHARACTER_MAGNIFICATION);
      if(e.hp>0){
        // 血条跟着贴图尺寸走：贴图头顶在 y - h*0.97，条子压在上面 2px。
        const s=Sky.art.citizenSize(e,e.height||27,Sky.art.CHARACTER_MAGNIFICATION),w=Math.max(10,s.w),top=y-s.h-2;
        c.fillStyle='#3b4c51';c.fillRect(x-w/2,top,w,2);
        c.fillStyle=e.stun>g.elapsed?'#d9d18e':'#e6af8c';c.fillRect(x-w/2,top,w*e.hp/e.maxHp,2);
      }
    }
    for(const card of g.cards||[]){
      if(card.key!==floorKey) continue;
      const [x,y]=xy(card.x,card.y);
      const sprite=Sky.props.sprite('card',()=>Sky.props.card());
      c.save();c.translate(x,y);c.rotate(card.spin||0);
      c.drawImage(sprite,-4,-5.5,8,11);
      c.restore();
    }
    Sky.loot.draw(c,g,xy,t);
    Sky.creatures.draw(c,g,xy,t,true);
    const scale=Sky.art.CHARACTER_MAGNIFICATION;
    renderer.effects(g,xy,33*scale,scale);
    renderer.player(g,t,xy,33,scale);
    if(terminalInFront)drawTerminal(c,terminal,t);
    const scene=`${g.land.id}:${g.p.wing}:${g.p.floor}`,fxNow=performance.now()/1000;
    for(const effect of g.facilityFx||[]) {
      if(effect.scene!==scene)continue;
      const [fx,fy]=xy(effect.x,effect.y);
      Sky.art.facilityBurst(c,fx,fy,effect.kind,fxNow,effect);
    }
    if(g.aim)renderer.crosshair(...xy(g.aim.x,g.aim.y));
  }
  Sky.indoors={draw,move,view,room,facilityMarker};
})();
