'use strict';

(() => {
  const {random,resources}=Sky;
  function rect(ctx,color,x,y,w,h) {
    ctx.fillStyle=color;
    ctx.fillRect(Math.round(x),Math.round(y),Math.max(0,Math.round(w)),Math.max(0,Math.round(h)));
  }
  function poly(ctx,color,points) {
    ctx.fillStyle=color;
    ctx.beginPath();
    points.forEach(([x,y],index)=>index?ctx.lineTo(Math.round(x),Math.round(y)):ctx.moveTo(Math.round(x),Math.round(y)));
    ctx.closePath();
    ctx.fill();
  }
  function surface(w,h) {
    const canvas=document.createElement('canvas');
    canvas.width=w; canvas.height=h;
    return canvas.getContext('2d');
  }
  // 贴图替换入口：若 assets 里存在对应图片则绘制并返回 true，否则返回 false 走原生像素画。
  function sprite(ctx,key,x,y,overrides) {
    const img=Sky.assets?.get(key);
    if (!img) return false;
    const m=Sky.assets.meta(key)||{};
    const w=(overrides&&overrides.w)||m.w;
    const h=(overrides&&overrides.h)||m.h;
    const ax=overrides&&overrides.ax!==undefined?overrides.ax:m.ax;
    const ay=overrides&&overrides.ay!==undefined?overrides.ay:m.ay;
    if (!Number.isFinite(w)||!Number.isFinite(h)||!Number.isFinite(ax)||!Number.isFinite(ay)) return false;
    ctx.drawImage(img,Math.round(x-ax),Math.round(y-ay),w,h);
    return true;
  }
  // 蓝白学生的贴图：A 版短发、B 版马尾+眼镜；缺图时退回另一版，再缺就走像素画。
  function studentSheet(enemy) {
    const a=Sky.assets?.get('student'),b=Sky.assets?.get('studentB');
    return (enemy&&enemy.variant==='B'?b:a)||b||a||null;
  }
  function flyingBedDirection(vx,vy) {
    const octants=['e','se','s','sw','w','nw','n','ne'];
    return octants[(Math.round(Math.atan2(vy,vx)/(Math.PI/4))+8)%8];
  }
  const poses=new WeakMap(), tau=Math.PI*2, pitch=.64;
  function flightPose(entity,time,fx,fy,animate,response=7) {
    const target=Math.atan2(fy,fx);
    let p=poses.get(entity);
    if(!p||!animate||time<p.time||time-p.time>.5) {
      const offset=entity.patrolAngle??((entity.index||0)*1.73);
      p={heading:target,bank:0,time,cycle:offset,offset};
      poses.set(entity,p);
      return p;
    }
    const dt=time-p.time, ease=1-Math.exp(-dt*response);
    const error=Math.atan2(Math.sin(target-p.heading),Math.cos(target-p.heading));
    p.heading+=error*ease;
    const desiredBank=Math.max(-.40,Math.min(.40,error*.88));
    p.bank+=(desiredBank-p.bank)*(1-Math.exp(-dt*6));
    const speed=Math.hypot(entity.vx||0,entity.vy||0);
    p.cycle+=dt*(entity.phase==='rest'?7:13+Math.min(10,speed*.055));
    p.time=time;
    return p;
  }

  function classicSheet(ctx,key,x,y,phase,air,fx,fy,height) {
    const image=Sky.assets?.get(key+'Classic'),m=Sky.assets?.meta(key+'Classic');
    if (!image||!m) return false;
    const frames=m.frames||8,direction=flyingBedDirection(fx,fy);
    const frame=['e','se','s','sw','w','nw','n','ne'].indexOf(direction);
    const fw=image.naturalWidth/frames,fh=image.naturalHeight;
    const width=height*fw/fh;
    const bob=air?Math.sin(phase*5)*.7:0;
    ctx.save();
    ctx.imageSmoothingEnabled=true;
    ctx.imageSmoothingQuality='high';
    ctx.globalAlpha=air?1:.9;
    ctx.drawImage(image,frame*fw,0,fw,fh,Math.round(x-width/2),Math.round(y+bob-height/2),Math.round(width),Math.round(height));
    ctx.restore();
    return true;
  }

  function sheetSprite(ctx,key,entity,x,y,time,air,fx,fy,height) {
    if (Sky.art.classicAircraft && key!=='p61') return classicSheet(ctx,key,x,y,time,air,fx,fy,height);
    const m=Sky.assets?.meta(key);
    let image=Sky.assets?.get(key);
    if(!image||!m)return false;
    const pose=flightPose(entity,time,fx,fy,air,key==='b29'?3.8:7);
    // Undo foreshortening so the projected nose follows the on-screen velocity.
    const yaw=Math.atan2(Math.sin(pose.heading)/pitch,Math.cos(pose.heading));
    const index=Math.round(yaw*m.frames/tau), dir=(index+m.frames)%m.frames;
    let phase=air?Math.floor(pose.cycle)%m.phases:(m.parked||0);
    let action=air?(Sky.airCombat?.attackFrame(entity,time)??-1):-1;
    if(key==='p61'){
      if(entity.phase==='warn')action=Math.min(3,Math.max(0,Math.floor((.85-entity.timer)/.21)));
      if(entity.phase==='dash')action=4+Math.floor(time*18)%4;
    }
    if(action>=0){
      const attack=Sky.assets.get(key+'Attack');
      if(attack){image=attack;phase=action;}
    }
    const cell=image.naturalWidth/8,row=phase*2+Math.floor(dir/8);
    const sourceYaw=index*tau/m.frames, cs=Math.cos(sourceYaw),ss=Math.sin(sourceYaw);
    const c=Math.cos(yaw),s=Math.sin(yaw),roll=pose.bank,cr=Math.cos(roll);
    // Map the two projected wing-plane axes from the baked heading to the live pose.
    const wingX=-s*cr, wingY=pitch*c*cr+Math.sqrt(1-pitch*pitch)*Math.sin(roll);
    const bob=air?.6*Math.sin(time*3.4+pose.offset):0;
    ctx.save();
    ctx.translate(x,y+bob);
    ctx.transform(c*cs-wingX*ss,pitch*s*cs-wingY*ss,
      (c*ss+wingX*cs)/pitch,s*ss+wingY*cs/pitch,0,0);
    ctx.imageSmoothingEnabled=true;
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(image,(dir%8)*cell,row*cell,cell,cell,-height/2,-height/2,height,height);
    ctx.restore();
    return true;
  }

  // 飞床与步行人物统一用「脚底锚点 + 固定显示高度」绘制：
  // 载人飞床 256×256、停泊贴图 210×126、步行帧 144×256，换帧/换图集都不再改变画面里的大小。
  const FLYING_BED_HEIGHT=42;
  const PARKED_BED_HEIGHT=30;
  const CHARACTER_MAGNIFICATION=1.5;

  function flyingBed(ctx,x,y,phase,air,fx=1,fy=0,rider=air,height=rider?FLYING_BED_HEIGHT:PARKED_BED_HEIGHT,pose=null) {
    const direction=flyingBedDirection(fx,fy);
    const frame=rider?Math.floor(pose?pose.cycle:phase*12)%7:0;
    const image=rider?Sky.assets?.flightFrame(direction,frame):Sky.assets?.get('flightBed');
    if (image) {
      const yOffset=air?-1+Math.sin(phase*5)*.6:0;
      const width=height*image.naturalWidth/image.naturalHeight;
      ctx.save();
      ctx.imageSmoothingEnabled=true;
      ctx.imageSmoothingQuality='high';
      ctx.translate(x,y+yOffset-height/2);
      if(air&&pose)ctx.rotate(pose.bank*.28);
      ctx.drawImage(image,-width/2,-height/2,width,height);
      ctx.restore();
      return;
    }
    // 缺图回退：程序化像素画。机头在局部 −y，旋转要把 −y 对准速度方向。
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(height/70,height/70);
    ctx.fillStyle=air?'#29435240':'#293e4b60';
    ctx.beginPath();ctx.ellipse(3,air?10:4,22,6,0,0,Math.PI*2);ctx.fill();
    ctx.translate(0,air?-6+Math.sin(phase*5)*1.2:-2);
    ctx.rotate(Math.atan2(fy,fx)+Math.PI/2);
    // High wing and tailplane behind the fuselage, in the aircraft's local coordinates.
    poly(ctx,'#627985',[[-5,-34],[4,-35],[12,-7],[12,7],[4,35],[-5,34],[-8,6],[-8,-6]]);
    poly(ctx,'#dedccb',[[-5,-34],[4,-34],[8,-6],[8,6],[4,32],[-5,32],[-8,6],[-8,-6]]);
    poly(ctx,'#bbc5ba',[[-28,-14],[-23,-14],[-18,-4],[-18,4],[-23,14],[-28,14],[-29,3],[-29,-3]]);
    for (const engine of [-13,13]) {
      rect(ctx,'#566d77',0,engine-3,17,7);
      rect(ctx,'#d6d6c5',1,engine-4,15,6);
      rect(ctx,'#9b4c43',14,engine-4,3,6);
      const blade=air?7:5;
      rect(ctx,air&&Math.sin(phase*63)>0?'#dce6d7bb':'#405761',18,engine-blade,1,blade*2);
    }
    poly(ctx,'#516e7a',[[-29,-3],[-12,-6],[14,-6],[25,-4],[29,0],[25,5],[14,7],[-14,6],[-29,3]]);
    poly(ctx,'#e4e0cc',[[-28,-3],[-12,-6],[14,-6],[25,-4],[28,0],[24,3],[14,5],[-14,4],[-28,2]]);
    rect(ctx,'#aa534c',-25,1,33,2);
    for(let n=-10;n<=8;n+=4) rect(ctx,'#526f80',n,-2,2,2);
    poly(ctx,rider?'#436c82':'#638898',[[11,-4],[19,-4],[22,-1],[20,2],[11,2]]);
    rect(ctx,'#b6ccd0',16,-4,1,6);
    ctx.restore();
  }

  function vehicle(ctx,game,x,y,phase,air,fx=1,fy=0) {
    const bed=game?.p?.bed||1;
    const roll=Sky.flight?.rollVisual?.(game);
    if(roll) {
      const vx=x+roll.offsetX,vy=y+roll.offsetY;
      ctx.save();
      ctx.globalAlpha=.2*(1-roll.progress);
      ctx.translate(vx,vy);
      ctx.rotate(roll.heading);
      for(const side of [-1,1]) {
        for(let trail=0;trail<3;trail++) {
          const wing=Math.sin(roll.angle-trail*.34)*16*side;
          ctx.strokeStyle=trail===0?'#a9efff':'#6ac9df';
          ctx.lineWidth=2-trail*.45;
          ctx.beginPath();
          ctx.moveTo(-16,wing*.42);
          ctx.lineTo(-34-trail*8,wing);
          ctx.stroke();
        }
      }
      ctx.restore();
      ctx.save();
      ctx.translate(vx,vy);
      ctx.rotate(roll.heading);
      ctx.rotate(roll.lean);
      ctx.scale(roll.forwardScale,roll.wingScale);
      ctx.rotate(-roll.heading);
      ctx.translate(-vx,-vy);
    }
    const finishRoll=()=>{if(roll)ctx.restore();};
    const heatGlow=()=>{
      const heat=game?.p?.motorHeat||0;
      if(bed<2||heat<55)return;
      const strength=(heat-55)/45;
      ctx.save();
      ctx.globalAlpha=.16+.38*strength;
      ctx.strokeStyle=heat>85?'#f05b45':'#e9a148';
      ctx.lineWidth=1.2+strength*1.6;
      ctx.beginPath();ctx.arc(x,y,21+Math.sin(phase*10)*2-strength*4,0,Math.PI*2);ctx.stroke();
      ctx.globalAlpha=.1+.2*strength;
      ctx.fillStyle='#ffb35e';
      ctx.beginPath();ctx.ellipse(x,y,9+strength*4,4+strength*2,0,0,Math.PI*2);ctx.fill();
      ctx.restore();
    };
    if(bed>=2) {
      const height=air?66:56;
      if(sheetSprite(ctx,'beijingOne',game.p,x,y,phase,air,fx,fy,height)) {
        const inverted=Boolean(roll?.inverted);
        finishRoll();
        if(inverted) {
          ctx.save();
          ctx.globalAlpha=.16;
          ctx.translate(x+roll.offsetX,y+roll.offsetY);
          ctx.rotate(roll.heading);
          ctx.fillStyle='#dff7ff';
          ctx.beginPath();ctx.ellipse(0,0,height*.32,height*.07,0,0,Math.PI*2);ctx.fill();
          ctx.restore();
        }
        heatGlow();
        return;
      }
    }
    const rider=air||Boolean(game?.p?.aboard);
    const taxiing=rider&&game?.p&&Math.hypot(game.p.vx,game.p.vy)>1;
    const pose=game?.p?flightPose(game.p,phase,fx,fy,air||taxiing):null;
    flyingBed(ctx,x,y,phase,air,pose?Math.cos(pose.heading):fx,pose?Math.sin(pose.heading):fy,
      rider,rider?FLYING_BED_HEIGHT:PARKED_BED_HEIGHT,pose);
    finishRoll();
    heatGlow();
  }

  function wingman(ctx,wm,phase,elapsed,x=wm.x,y=wm.y) {
    if(wm.disabledUntil>elapsed||wm.hp<=0)return;
    const height=44;
    if(!sheetSprite(ctx,'beijingFive',wm,x,y,phase,true,wm.fx,wm.fy,height))return;
    if(wm.hp<wm.maxHp) {
      rect(ctx,'#16324f',x-13,y-height*.55,26,2);
      rect(ctx,wm.hp/wm.maxHp<.3?'#ef6a63':'#6fd8ca',x-13,y-height*.55,26*wm.hp/wm.maxHp,2);
    }
    if(wm.mode==='recon') {
      const pulse=(Math.sin(phase*11)+1)*.5;
      ctx.save();
      ctx.globalAlpha=.24+.18*pulse;
      ctx.strokeStyle='#9de7f0';
      ctx.lineWidth=1.2;
      ctx.beginPath();
      ctx.arc(x,y,12+pulse*9,0,Math.PI*2);
      ctx.stroke();
      ctx.restore();
    } else if(wm.mode==='evade') {
      ctx.save();
      ctx.globalAlpha=.24;
      ctx.strokeStyle='#ffcf7c';
      ctx.lineWidth=1.4;
      ctx.beginPath();
      ctx.moveTo(x-wm.vx*.14,y-wm.vy*.14);
      ctx.lineTo(x,y);
      ctx.stroke();
      ctx.restore();
    }
    if(wm.scanUntil>elapsed) {
      ctx.save();
      ctx.globalAlpha=.5;
      ctx.fillStyle='#bdf8ff';
      ctx.fillRect(Math.round(x-1),Math.round(y-height*.72),2,2);
      ctx.restore();
    }
  }

  function airEnemy(ctx,enemy,x,y,phase,now) {
    const height=enemy.height||76;
    ctx.save();
    if(enemy.hitAt>now&&Math.sin(now*55)>0)ctx.globalAlpha=.45;
    sheetSprite(ctx,enemy.asset,enemy,x,y,phase,true,enemy.fx,enemy.fy,height);
    ctx.restore();
    if(enemy.detectedUntil>now||enemy.hitAt>now) {
      const width=height*.72,top=y-height*.61;
      rect(ctx,'#17314e',x-width/2,top,width,2);
      rect(ctx,enemy.hp/enemy.maxHp<.35?'#ef6a63':'#f0a65c',x-width/2,top,width*enemy.hp/enemy.maxHp,2);
      if(enemy.alert) {
        rect(ctx,'#e35f52',x-width/2-5,top-2,4,4);
        rect(ctx,'#fff4e9',x-width/2-4,top-1,2,2);
      }
    }
  }

  function classicAirfield(ctx,field,x,y,phase,now) {
    const w=66,h=30,lift=Math.sin(phase*2.2+field.x*.01)*.7;
    ctx.save();
    ctx.translate(Math.round(x),Math.round(y+lift));
    ctx.fillStyle='#08294064';
    ctx.beginPath();ctx.ellipse(4,11,w*.58,h*.48,0,0,Math.PI*2);ctx.fill();
    // 浮空底座与侧壁
    poly(ctx,'#112b38',[[-w*.5,3],[-w*.38,h*.28],[w*.35,h*.32],[w*.5,1],[w*.31,-h*.3],[-w*.37,-h*.3]]);
    poly(ctx,'#365665',[[-w*.48,1],[-w*.31,h*.2],[w*.29,h*.23],[w*.46,0],[-w*.34,h*.02]]);
    poly(ctx,'#69838b',[[-w*.43,-h*.28],[w*.3,-h*.3],[w*.47,0],[w*.28,h*.21],[-w*.35,h*.17],[-w*.5,0]]);
    // 主跑道
    poly(ctx,'#263d49',[[-w*.38,-h*.16],[w*.32,-h*.16],[w*.4,0],[w*.3,h*.18],[-w*.34,h*.14],[-w*.43,0]]);
    for(let n=-3;n<=3;n++)rect(ctx,'#f1e8c9',-w*.23+n*8,-1,4,2);
    ctx.strokeStyle='#bcd3cf';ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(-w*.31,-h*.13);ctx.lineTo(w*.26,-h*.13);ctx.moveTo(-w*.26,h*.13);ctx.lineTo(w*.25,h*.13);ctx.stroke();
    // 塔台、机库与导航灯
    rect(ctx,'#536e76',w*.22,-h*.42,8,11);
    rect(ctx,'#9fc7c8',w*.23,-h*.4,6,3);
    rect(ctx,'#152f3c',w*.33,-h*.28,3,2);
    poly(ctx,'#405d67',[[-w*.34,-h*.08],[-w*.12,-h*.25],[w*.03,-h*.08],[-w*.14,h*.02]]);
    rect(ctx,'#dfece5',-w*.03,-h*.21,2,2);
    const blink=Math.sin(now*5+field.x*.02)>0;
    for(const [lx,ly] of [[-w*.39,-h*.14],[w*.36,-h*.13],[-w*.36,h*.13],[w*.34,h*.13]])
      rect(ctx,blink?'#ffe28d':'#e68b58',lx,ly,2,2);
    const level=Math.max(1,field.level||1);
    for(let n=0;n<level;n++)rect(ctx,'#ef6a63',w*.27-n*3,-h*.62,2,2);
    if(field.discovered) {
      ctx.strokeStyle='#79dbe6';
      ctx.globalAlpha=.45+.2*Math.sin(now*4);
      ctx.beginPath();ctx.arc(0,0,w*.62,0,Math.PI*2);ctx.stroke();
    }
    if(field.discovered||field.hitAt>now) {
      ctx.globalAlpha=1;
      rect(ctx,'#16324f',-w*.45,-h*.9,w*.9,2);
      rect(ctx,field.hp/field.maxHp<.35?'#ef6a63':'#f0b15d',-w*.45,-h*.9,w*.9*field.hp/field.maxHp,2);
    }
    ctx.restore();
  }

  function airfield(ctx,field,x,y,phase,now) {
    if(field.destroyed||field.dead)return;
    if(Sky.art.classicAircraft)return classicAirfield(ctx,field,x,y,phase,now);
    const image=Sky.assets?.get('floatingAirfield');
    const health=field.hp/Math.max(1,field.maxHp);
    const state=health<=.5?1:0;
    const tick=Math.floor((phase+field.x*.013)*5);
    const frame=((tick%4)+4)%4;
    ctx.save();
    ctx.translate(x,y+Math.sin(phase*2.2+field.x*.01)*.6);
    if(image) {
      const w=image.naturalWidth/4,h=image.naturalHeight/3;
      ctx.imageSmoothingEnabled=true;
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(image,frame*w,state*h,w,h,-48,-31.5,96,57.6);
    } else {
      poly(ctx,'#5e706c',[[-39,3],[28,-13],[40,-3],[-28,13]]);
      poly(ctx,'#34464d',[[-32,4],[27,-10],[31,-5],[-28,9]]);
    }
    const level=Math.max(1,field.level||1);
    for(let n=0;n<level;n++)rect(ctx,'#ed9a6a',19+n*3,-27,2,2);
    if(field.discovered) {
      ctx.save();
      ctx.globalAlpha=.45+.2*Math.sin(now*4);
      ctx.strokeStyle='#79dbe6';
      ctx.beginPath();ctx.arc(0,0,46,0,Math.PI*2);ctx.stroke();
      ctx.restore();
    }
    if(field.discovered||field.hitAt>now) {
      rect(ctx,'#16324f',-30,-30,60,2);
      rect(ctx,health<.35?'#ef6a63':'#f0b15d',-30,-30,60*health,2);
    }
    ctx.restore();
  }

  function timeClue(ctx,x,y,time) {
    ctx.save();
    ctx.translate(x,y-10+Math.sin(time*2.4)*1.5);
    ctx.globalAlpha=.72+.16*Math.sin(time*4.2);
    ctx.strokeStyle='#78e7f0';
    ctx.lineWidth=1.4;
    ctx.beginPath();ctx.arc(0,0,11,0,Math.PI*2);ctx.stroke();
    ctx.globalAlpha=.45;
    ctx.beginPath();ctx.arc(0,0,15+Math.sin(time*3.1)*2,0,Math.PI*2);ctx.stroke();
    ctx.globalAlpha=1;
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      ctx.beginPath();ctx.moveTo(Math.cos(a)*7,Math.sin(a)*7);
      ctx.lineTo(Math.cos(a)*9,Math.sin(a)*9);ctx.stroke();
    }
    ctx.strokeStyle='#fff3bd';ctx.lineWidth=1.7;
    ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(-4,-5);ctx.moveTo(0,0);ctx.lineTo(5,-2);ctx.stroke();
    ctx.rotate(time*.5);
    ctx.strokeStyle='#9de7f0';ctx.globalAlpha=.45;
    ctx.beginPath();ctx.arc(0,0,18,0,Math.PI*1.35);ctx.stroke();
    ctx.restore();
  }

  const facilityColors={
    manual:'#4f83aa',food:'#d47e4f',workshop:'#b79255',
    music:'#9a6782',supply:'#5e9386',archive:'#677db0',
  };

  function facilityIcon(ctx,kind,color) {
    if(kind==='manual') {
      rect(ctx,'#f7edcf',-7,-8,13,14);
      rect(ctx,color,-7,-8,3,14);
      poly(ctx,'#fff9df',[[-2,-4],[6,-2],[0,2]]);
      rect(ctx,color,-2,1,1,5);
    } else if(kind==='food') {
      rect(ctx,'#f4e8c9',-9,1,18,3);
      poly(ctx,color,[[-7,0],[-4,-6],[4,-6],[7,0]]);
      rect(ctx,'#f3cf82',-3,-5,6,2);
      rect(ctx,'#f7f1dd',-10,4,20,1);
    } else if(kind==='workshop') {
      rect(ctx,color,-7,-6,4,12);
      rect(ctx,color,3,-6,4,12);
      rect(ctx,'#f4dfaa',-5,-8,10,3);
      rect(ctx,'#e6c77d',-2,-3,4,8);
      rect(ctx,'#f4dfaa',-1,3,2,5);
    } else if(kind==='music') {
      rect(ctx,color,2,-8,2,11);
      rect(ctx,color,4,-8,6,2);
      ctx.fillStyle=color;
      ctx.beginPath();ctx.arc(-2,4,4,0,Math.PI*2);ctx.fill();
    } else if(kind==='archive') {
      rect(ctx,color,-9,-6,18,12);
      rect(ctx,'#f3dfae',-7,-4,14,8);
      rect(ctx,color,-4,-2,8,1);
      rect(ctx,color,-4,1,6,1);
    } else {
      rect(ctx,color,-8,-2,16,9);
      rect(ctx,'#f4dfae',-8,-7,16,6);
      rect(ctx,'#fff3ce',-1,-7,2,13);
    }
  }

  function facilitySticker(ctx,x,y,kind,time,state='ready',label='') {
    const color=facilityColors[kind]||facilityColors.supply;
    const bob=Math.sin(time*3.3+kind.length*.77)*1.3;
    ctx.save();
    ctx.translate(x,y+bob);
    if(state==='ready') {
      ctx.globalAlpha=.22+.12*Math.sin(time*5.2);
      ctx.strokeStyle='#fff0a8';
      ctx.lineWidth=1.4;
      ctx.beginPath();ctx.arc(0,0,19+Math.sin(time*3)*2,0,Math.PI*2);ctx.stroke();
      ctx.globalAlpha=1;
    }
    ctx.globalAlpha=state==='locked'?.58:1;
    poly(ctx,'rgba(20,42,50,.55)',[[-19,-11],[21,-11],[22,13],[3,13],[0,19],[-3,13],[-22,13]]);
    ctx.fillStyle='#fff0c9';
    ctx.strokeStyle='#294b58';
    ctx.lineWidth=1.2;
    ctx.beginPath();
    ctx.moveTo(-21,-14);ctx.lineTo(21,-14);ctx.lineTo(22,10);ctx.lineTo(4,10);
    ctx.lineTo(0,16);ctx.lineTo(-4,10);ctx.lineTo(-22,10);ctx.closePath();
    ctx.fill();ctx.stroke();
    rect(ctx,color,-18,-11,36,17);
    facilityIcon(ctx,kind,'#fff6da');
    ctx.globalAlpha=1;
    if(state==='done') {
      ctx.strokeStyle='#7ed3a6';
      ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(8,-15);ctx.lineTo(12,-11);ctx.lineTo(18,-18);ctx.stroke();
    } else if(state==='locked') {
      rect(ctx,'#dbe1d2',8,-18,8,6);
      rect(ctx,'#65746e',10,-18,1,3);
      rect(ctx,'#65746e',13,-18,1,3);
    } else {
      rect(ctx,'#fff0a8',13,-20,8,8);
      ctx.fillStyle='#294b58';ctx.font='700 6px ui-monospace,monospace';
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('E',17,-16);
    }
    ctx.fillStyle='#2d4752';ctx.font='700 6px "Microsoft YaHei",sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(label,0,6);
    ctx.restore();
  }

  function facilityBurst(ctx,x,y,kind,now,effect) {
    const age=Sky.clamp((now-effect.start)/Math.max(.01,effect.until-effect.start),0,1);
    const color=facilityColors[kind]||facilityColors.supply;
    ctx.save();
    ctx.translate(x,y);
    ctx.globalAlpha=(1-age)*.78;
    ctx.strokeStyle='#fff0a8';
    ctx.lineWidth=1.5;
    ctx.beginPath();ctx.arc(0,-8,12+age*31,0,Math.PI*2);ctx.stroke();
    for(let i=0;i<9;i++) {
      const angle=i*Math.PI*2/9+age*.6;
      const radius=12+age*(20+(i%3)*5);
      rect(ctx,i%2?'#fff2b5':color,Math.cos(angle)*radius-1,-8+Math.sin(angle)*radius-1,2,2);
    }
    const lift=18+age*27;
    ctx.globalAlpha=Math.sin(Math.min(1,age*1.55)*Math.PI)*.96+Math.max(0,.3-age);
    ctx.translate(0,-lift);
    ctx.rotate(Math.sin(age*Math.PI)*.1);
    const scale=.72+Math.sin(Math.min(1,age*1.9)*Math.PI)*.28;
    ctx.scale(scale,scale);
    ctx.fillStyle='#fff0c9';
    ctx.strokeStyle='#294b58';
    ctx.lineWidth=1.3;
    ctx.beginPath();
    ctx.moveTo(-18,-13);ctx.lineTo(18,-13);ctx.lineTo(19,8);ctx.lineTo(4,8);
    ctx.lineTo(0,13);ctx.lineTo(-4,8);ctx.lineTo(-19,8);ctx.closePath();
    ctx.fill();ctx.stroke();
    rect(ctx,color,-15,-10,30,15);
    facilityIcon(ctx,kind,'#fff6da');
    ctx.fillStyle='#294b58';ctx.font='700 7px "Microsoft YaHei",sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(effect.label||'',0,22);
    ctx.restore();
  }

  function airShot(ctx,shot,x,y) {
    const angle=Math.atan2(shot.dy,shot.dx),tail=shot.kind==='missile'?28:12;
    const tx=x-shot.dx*tail,ty=y-shot.dy*tail;
    ctx.save();
    if(shot.kind==='missile') {
      ctx.globalAlpha=.25;
      ctx.strokeStyle=shot.enemy?'#ff9a72':'#dff8ff';ctx.lineWidth=5;
      ctx.beginPath();ctx.moveTo(tx,ty);ctx.lineTo(x,y);ctx.stroke();
      ctx.globalAlpha=1;
      ctx.translate(x,y);ctx.rotate(angle);
      poly(ctx,shot.enemy?'#e06a55':'#eaf4ef',[[7,0],[1,-3],[-7,-2],[-10,0],[-7,2],[1,3]]);
      poly(ctx,shot.enemy?'#ffb079':'#ffd782',[[-8,-2],[-13-Math.sin(shot.travel*.2)*2,0],[-8,2]]);
      rect(ctx,'#f7a746',-14,0,4,1);
    } else {
      const fade=ctx.createLinearGradient(tx,ty,x,y);
      fade.addColorStop(0,'#ffe18b00');
      fade.addColorStop(.65,shot.enemy?'#ff9a7266':'#ffe18b88');
      fade.addColorStop(1,shot.enemy?'#ffd0b8':'#fff7d4');
      ctx.strokeStyle=fade;ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(tx,ty);ctx.lineTo(x,y);ctx.stroke();
      rect(ctx,shot.enemy?'#ffb08d':'#fff4b8',x-1,y-1,3,2);
    }
    ctx.restore();
  }

  function airEffect(ctx,effect,x,y,now) {
    if(effect.kind==='muzzle'&&effect.attackSprite&&Sky.assets?.get(effect.attackSprite))return;
    const age=1-(effect.until-now)/Math.max(.01,effect.until-effect.start);
    ctx.save();
    ctx.globalAlpha=Math.max(0,1-age);
    if(effect.kind==='muzzle') {
      ctx.translate(x,y);ctx.rotate(effect.angle||0);
      poly(ctx,effect.enemy?'#ff9b72':'#fff0a3',[[0,-2],[11,0],[0,2],[-2,0]]);
    } else if(effect.kind==='missile-launch') {
      const dx=effect.dx??1,dy=effect.dy??0,angle=Math.atan2(dy,dx);
      const smoke=Sky.assets?.get('launchSmoke');
      if(smoke) {
        const tile=smoke.naturalWidth/8,frame=Math.max(0,Math.min(7,Math.floor(age*8)));
        ctx.translate(x,y);ctx.rotate(angle);
        ctx.drawImage(smoke,frame*tile,0,tile,smoke.naturalHeight,-40,-14,56,28);
        ctx.restore();
        return;
      }
      ctx.translate(x-dx*age*18,y-dy*age*18);ctx.rotate(angle);
      for(let n=0;n<3;n++) {
        ctx.globalAlpha=(1-age)*(.3-n*.06);
        ctx.fillStyle=n?'#dce9e3':'#7f9aa1';
        ctx.beginPath();ctx.arc(-n*8,0,4+n*3,0,Math.PI*2);ctx.fill();
      }
    } else {
      ctx.strokeStyle=effect.enemy?'#ff9b72':'#ffe6a8';
      ctx.lineWidth=2*(1-age)+.5;
      ctx.beginPath();ctx.arc(x,y,3+12*age,0,Math.PI*2);ctx.stroke();
      for(let n=0;n<4;n++) {
        const angle=n*Math.PI/2;
        rect(ctx,n%2?'#fff4d2':'#ef8f69',x+Math.cos(angle)*(5+age*9),y+Math.sin(angle)*(5+age*9),2,2);
      }
    }
    ctx.restore();
  }

  function radarRing(ctx,x,y,radius,elapsed) {
    ctx.save();
    ctx.globalAlpha=.18+.04*Math.sin(elapsed*2.4);
    ctx.strokeStyle='#86dce9';
    ctx.lineWidth=1;
    ctx.setLineDash([4,5]);
    ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.stroke();
    ctx.restore();
  }

  function lockBracket(ctx,x,y,radius,elapsed) {
    const s=radius+5,pulse=Math.sin(elapsed*7)*1.5;
    ctx.save();
    ctx.strokeStyle='#ef7f5d';
    ctx.lineWidth=1.5;
    for(const [sx,sy] of [[-1,-1],[1,-1],[-1,1],[1,1]]) {
      const px=x+sx*(s+pulse),py=y+sy*(s+pulse);
      ctx.beginPath();ctx.moveTo(px-sx*7,py);ctx.lineTo(px,py);ctx.lineTo(px,py-sy*7);ctx.stroke();
    }
    ctx.restore();
  }

  // 敌人在画布上实际占的框：换贴图后血条/命中提示要跟着走，不能再用写死的 10×16。
  function citizenSize(enemy,height=27,scale=1) {
    const override=Sky.assets?.get(enemy?'enemy':'citizen');
    const sheet=override?null:sheetFor(enemy);
    return sheet
      ? {w:scale*height*sheet.naturalWidth/3/sheet.naturalHeight,h:scale*height}
      : {w:10*scale,h:16*scale};
  }

  function sheetFor(enemy) {
    return enemy?studentSheet(enemy):Sky.assets?.get('graduate');
  }

  // 兵种辨识：体育生绑红头带、冲锋前脚下亮圈；小学生举着要丢的牌。
  const alphaOf=(now,end)=>Math.max(0,Math.min(1,(end-now)/.32));
  function enemyMarks(ctx,x,y,enemy,height,now) {
    if (!enemy||enemy.boss) return;
    const h=height||27;
    if (enemy.type==='athlete') {
      const band=y-h*.83;
      rect(ctx,'#c2483f',x-4,band,9,2.4);
      rect(ctx,'#f0efe2',x-1.2,band,2,2.4);
      if (enemy.phase==='wind') {
        ctx.save();
        ctx.globalAlpha=.25+.25*(1-alphaOf(now,enemy.phaseEnd));
        ctx.strokeStyle='#d95445';
        ctx.lineWidth=1.6;
        ctx.beginPath();
        ctx.ellipse(x,y+1.5,11,4.2,0,0,Math.PI*2);
        ctx.stroke();
        ctx.restore();
      } else if (enemy.phase==='charge') {
        ctx.save();
        ctx.globalAlpha=.3;
        ctx.fillStyle='#d95445';
        ctx.beginPath();
        ctx.ellipse(x,y+1.5,10,3.8,0,0,Math.PI*2);
        ctx.fill();
        ctx.restore();
      }
    } else if (enemy.type==='card') {
      const raised=enemy.throwAt>now;
      const cx=x+(raised?2:3.5), cy=y-h*(raised?.72:.46);
      rect(ctx,'#f4efe0',cx-2.5,cy-3.5,5,7);
      rect(ctx,'#b04a49',cx-2.5,cy-3.5,5,1.6);
      rect(ctx,'#3f3b47',cx-1,cy-.6,2,2);
    }
  }

  function citizen(ctx,x,y,enemy,phase=0,facing=1,moving=false,height=27,scale=1) {
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(scale,scale);
    drawCitizen(ctx,0,0,enemy,phase,facing,moving,height);
    ctx.restore();
  }

  function drawCitizen(ctx,x,y,enemy,phase,facing,moving,height) {
    const key=enemy?'enemy':'citizen';
    if (sprite(ctx,key,x,y)) { enemyMarks(ctx,x,y,enemy,height,phase); return; }
    // 主角用 graduate、蓝白学生用 student / studentB（同 3 帧版式），
    // 两张都缺时才回退到下面的方块像素画。
    const sheet=sheetFor(enemy);
    if (sheet) {
      const frame=moving?[0,1,0,2][Math.floor(phase*7)%4]:0;
      const fw=sheet.naturalWidth/3,fh=sheet.naturalHeight;
      const width=height*fw/fh;
      ctx.save();
      ctx.translate(x,y);
      ctx.fillStyle='rgba(36,51,64,.32)';
      ctx.beginPath();
      ctx.ellipse(1,1.1,width*.34,1.45,0,0,Math.PI*2);
      ctx.fill();
      if (facing<0) ctx.scale(-1,1);
      ctx.imageSmoothingEnabled=false;
      // 脚底对齐锚点，换 3 帧步行图或飞床图集都不会上下跳。
      ctx.drawImage(sheet,frame*fw,0,fw,fh,-width/2,-height,width,height);
      ctx.restore();
      enemyMarks(ctx,x,y,enemy,height,phase);
      return;
    }
    const walk=Math.round(Math.sin(phase*10));
    const coat=enemy?enemy.color:'#b96b52';
    rect(ctx,'#314653',x-4,y+1,4,4+walk);
    rect(ctx,'#2c3d50',x+1,y+1,3,5-walk);
    rect(ctx,'#334752',x-5,y-5,10,7);
    rect(ctx,coat,x-4,y-5,8,6);
    rect(ctx,'#32495569',x+2,y-4,2,5);
    rect(ctx,enemy?'#e5e7d8':'#dbad67',x-4,y-4,3,4);
    if (enemy?.kind==='athlete') rect(ctx,'#d68776',x+3,y-4,2,3);
    rect(ctx,'#413b41',x-4,y-11,7,6);
    rect(ctx,'#715652',x-4,y-11,5,1);
    rect(ctx,'#e0b48c',x-2,y-8,6,3);
    rect(ctx,'#b38a77',x+3,y-7,1,2);
    rect(ctx,enemy?.kind==='scholar'?'#e0eff0':'#55474a',x+2,y-8,2,1);
    enemyMarks(ctx,x,y,enemy,height,phase);
  }

  // 补给箱：像素精灵（props.js），空中补给箱下面托着一小团云。
  function pickup(ctx,type,x,y,time,air,scouted=false,node=null,hot=false) {
    if(scouted) {
      ctx.save();
      ctx.globalAlpha=.42+.18*Math.sin(time*7);
      ctx.strokeStyle='#9de7f0';
      ctx.lineWidth=1.2;
      ctx.beginPath();
      ctx.arc(x,y-7,11+Math.sin(time*4)*2,0,Math.PI*2);
      ctx.stroke();
      ctx.restore();
    }
    if(hot) {
      ctx.save();
      ctx.globalAlpha=.58+.25*Math.sin(time*5);
      ctx.strokeStyle='#ffd66f';
      ctx.lineWidth=1.5;
      ctx.beginPath();
      ctx.arc(x,y-6,14+Math.sin(time*3.2)*1.8,0,Math.PI*2);
      ctx.stroke();
      ctx.restore();
    }
    if(node?.guarded) {
      const P=Sky.props,T=Sky.terrain.T;
      const bob=Math.round(Math.sin(time*2.6+x*.2)*T)/T;
      const box=P.sprite('crate:'+type,()=>P.crate(type));
      ctx.save();
      ctx.globalAlpha=.24+.1*Math.sin(time*4);
      ctx.strokeStyle=node.guardLocked?'#ef8b68':'#ffd66f';
      ctx.lineWidth=1.5;
      ctx.beginPath();ctx.arc(x,y-7,15+Math.sin(time*3)*1.5,0,Math.PI*2);ctx.stroke();
      ctx.restore();
      ctx.drawImage(box,Math.round(x*T-box.width/2)/T,Math.round(y*T+bob*T-box.height)/T,box.width/T,box.height/T);
      if(node.guardLocked) {
        ctx.save();
        ctx.fillStyle='#ef8b68';
        ctx.fillRect(Math.round(x)-4,Math.round(y)-18,8,6);
        ctx.strokeStyle='#ffe4c4';
        ctx.lineWidth=1.2;
        ctx.beginPath();ctx.arc(x,y-18,3,Math.PI,0);ctx.stroke();
        ctx.restore();
      } else {
        rect(ctx,'#ffe39a',x-1,y-20,2,2);
      }
      return;
    }
    if(node?.kind==='salvage') {
      ctx.save();
      ctx.globalAlpha=.58+.22*Math.sin(time*8);
      ctx.strokeStyle='#ef8b6f';
      ctx.lineWidth=1.2;
      ctx.beginPath();
      ctx.arc(x,y-5,12,0,Math.PI*2);
      ctx.moveTo(x-4,y-9);ctx.lineTo(x+4,y-1);
      ctx.moveTo(x+4,y-9);ctx.lineTo(x-4,y-1);
      ctx.stroke();
      ctx.restore();
    } else if(node?.sealed) {
      ctx.save();
      ctx.strokeStyle='#4b7398';
      ctx.lineWidth=1.2;
      ctx.strokeRect(Math.round(x)-10,Math.round(y)-20,20,17);
      ctx.beginPath();
      ctx.arc(x,y-12,3,0,Math.PI*2);
      ctx.stroke();
      ctx.restore();
    }
    if (sprite(ctx,'pickup',x,y)) return;
    const P=Sky.props,T=Sky.terrain.T;
    const bob=Math.round(Math.sin(time*3+x*.2)*(air?2:1)*T)/T;
    if (air) {
      const puff=P.sprite('puff',()=>P.puff());
      ctx.drawImage(puff,Math.round(x*T-puff.width/2)/T,Math.round(y*T+6*T)/T,puff.width/T,puff.height/T);
    }
    if(drawItem(ctx,type,x,y+bob,17))return;
    const box=P.sprite('crate:'+type,()=>P.crate(type));
    ctx.drawImage(box,Math.round(x*T-box.width/2)/T,Math.round(y*T+bob*T-box.height)/T,box.width/T,box.height/T);
  }

  function drawItem(ctx,id,x,y,size) {
    const img=Sky.assets.get(Sky.assets.itemKey(id));
    if(!img)return false;
    const scale=size/Math.max(img.naturalWidth,img.naturalHeight);
    const w=Math.round(img.naturalWidth*scale),h=Math.round(img.naturalHeight*scale);
    ctx.save();
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(img,Math.round(x-w/2),Math.round(y-h),w,h);
    ctx.restore();
    return true;
  }

  function planeFrame(b) {
    const phase={volley:'warn',swarm:'warn'}[b.phase]||b.phase;
    return b.hit>0?'p61-hit':`p61-${phase}`;
  }

  const rageFrames=new WeakMap();
  function angryPlane(frame) {
    if (rageFrames.has(frame)) return rageFrames.get(frame);
    const painted=surface(frame.naturalWidth,frame.naturalHeight);
    painted.drawImage(frame,0,0);
    painted.globalCompositeOperation='source-atop';
    painted.fillStyle='#ae342d68';
    painted.fillRect(0,0,frame.naturalWidth,frame.naturalHeight);
    for (const wing of [.35,.65]) {
      painted.fillStyle='#ff3c25';
      painted.fillRect(frame.naturalWidth*wing-5,frame.naturalHeight*.43,10,5);
      painted.fillStyle='#ffe5a9';
      painted.fillRect(frame.naturalWidth*wing-2,frame.naturalHeight*.43,4,3);
    }
    rageFrames.set(frame,painted.canvas);
    return painted.canvas;
  }

  function classicPlane(ctx,b,x,y,size=1) {
    ctx.save();
    ctx.translate(Math.round(x),Math.round(y));
    ctx.rotate(Math.atan2(b.dy,b.dx)+Math.PI/2);
    ctx.scale(size,size);
    const frame=Sky.assets?.get(planeFrame(b))||Sky.assets?.get('p61-patrol');
    if (frame) {
      ctx.imageSmoothingEnabled=false;
      ctx.drawImage(b.angry&&b.hit<=0?angryPlane(frame):frame,-36,-27,72,54);
      ctx.restore();
      return;
    }
    if (sprite(ctx,'plane',0,0)) {
      ctx.restore();
      return;
    }
    const body=b.hit>0?'#b9d1c2':b.angry?'#743630':'#354850';
    const light=b.phase==='warn'?'#e5ad88':'#809da2';
    poly(ctx,'#182e3a',[[-34,-7],[-12,-11],[-10,-20],[-7,-24],[5,-23],[7,-12],[32,-7],[32,0],[10,4],[9,21],[3,23],[-2,18],[-9,23],[-15,20],[-15,4],[-34,2]]);
    rect(ctx,body,-33,-7,65,7);
    rect(ctx,light,-32,-8,63,2);
    rect(ctx,body,-11,-19,7,38);
    rect(ctx,body,5,-19,7,38);
    rect(ctx,light,-11,-18,2,34);
    rect(ctx,light,10,-18,2,34);
    rect(ctx,'#415d6a',-5,-23,10,28);
    rect(ctx,'#b7c6ae',-3,-17,6,7);
    rect(ctx,'#809a9b',-13,16,25,3);
    rect(ctx,'#dbb17e',-27,-5,4,3);
    rect(ctx,'#dbb17e',23,-5,4,3);
    ctx.restore();
  }

  function plane(ctx,b,x,y,time=0,size=1) {
    if (Sky.art.classicAircraft) {
      classicPlane(ctx,{...b,hit:Number(b.hit>time)},x,y,size);
      return;
    }
    const asset=Sky.assets?.get('plane');
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(size,size);
    if(!asset) {
      if(b.hit>time)ctx.globalAlpha*=.5;
      if(sheetSprite(ctx,'p61',b,0,0,time,true,b.dx,b.dy,76)){ctx.restore();return;}
    }
    ctx.rotate(Math.atan2(b.dy,b.dx)+Math.PI/2);
    if (asset) {
      const m=Sky.assets.meta('plane')||{};
      ctx.drawImage(asset,-(m.ax||34),-(m.ay||24),m.w||68,m.h||48);
    } else {
      // 没有贴图时用像素轰炸机：机头朝上，绘制时随速度方向旋转。
      const T=Sky.terrain.T,img=Sky.props.sprite(b.hit>time?'bomber-hit':'bomber',()=>Sky.props.bomber(b.hit>time));
      ctx.drawImage(img,-img.width/2/T,-img.height*.5/T,img.width/T,img.height/T);
    }
    ctx.restore();
  }

  Sky.art={classicAircraft:false,rect,poly,flyingBed,vehicle,wingman,airEnemy,airfield,timeClue,facilitySticker,facilityBurst,airShot,airEffect,radarRing,lockBracket,flyingBedDirection,FLYING_BED_HEIGHT,PARKED_BED_HEIGHT,CHARACTER_MAGNIFICATION,citizen,citizenSize,pickup,drawItem,plane,surface};
})();
