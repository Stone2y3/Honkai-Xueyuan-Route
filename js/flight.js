'use strict';

(() => {
  const {clamp,map,levels,spawn,WORLD}=Sky;
  const CRUISE_SPEED=110;
  const DRAIN={cruise:1.25,sprint:2.25,hover:.75};
  const WALL_COST=3;
  const ROLL_TIME=.52;
  const ROLL_INVULNERABLE=.55;
  const ROLL_SPEED=320;
  const ROLL_ENERGY_BURST=1.6;
  const ROLL_ENERGY_RATE=4;
  const MAX_MOTOR_HEAT=100;
  const stats=p=>levels[p.bed-1];
  const maxEnergy=p=>stats(p).energy*(p.dur/stats(p).dur<.3?.75:1);
  const capacity=p=>stats(p).capacity;
  const weight=p=>Object.values(p.stock).reduce((a,b)=>a+b,0)+Object.values(p.items).reduce((a,b)=>a+2*b,0);
  const generatorOutput=p=>Sky.airCombat?.generatorRate?.(p.airSystems?.generator||0)||0;
  const isAirborne=game=>Boolean(game?.p?.flying)||Boolean(game?.p?.aboard&&!game?.land);
  function loadFactor(mass,limit) {
    if(mass<=limit||limit<=0)return 1;
    return clamp(1-(mass-limit)/limit*1.3,.32,.78);
  }
  function speedFactor(condition,mass,limit,auto,slowed) {
    return (condition<.3?.8:condition<.6?.9:1)*loadFactor(mass,limit)*(auto?.7:1)*(slowed?.62:1);
  }

  function drainFor(mode,condition,mass,limit,wind) {
    const load=1+Math.min(.4,Math.floor(mass/10)*.05);
    return DRAIN[mode]*load*(mass>limit?1.15:1)*(condition<.3?1.25:1)
      *(wind.gale?1.3:1)*(wind.turbulence?1.2:1)*(wind.wall&&mode==='sprint'?1.5:1);
  }

  function estimateRoute(game,target) {
    const p=game.p;
    const distance=Sky.distance(p,target);
    const samples=Math.max(1,Math.ceil(distance/24));
    const step=distance/samples;
    const mass=game.demoSupply?0:weight(p);
    const condition=p.dur/stats(p).dur;
    const factor=speedFactor(condition,mass,capacity(p),p.auto,p.buffs.slow>game.elapsed);
    let seconds=0, energy=0, wasInWall=p.wall;
    for (let i=0;i<samples;i++) {
      const part=(i+.5)/samples;
      const x=p.x+(target.x-p.x)*part, y=p.y+(target.y-p.y)*part;
      if (map.islandAt(x,y)) {
        seconds+=step/(180*factor);
        wasInWall=false;
        continue;
      }
      const wind=map.windAt(x,y);
      const time=step/(CRUISE_SPEED*factor);
      seconds+=time;
      energy+=time*drainFor('cruise',condition,mass,capacity(p),wind);
      energy-=time*generatorOutput(p);
      if (wind.wall&&!wasInWall) energy+=WALL_COST;
      wasInWall=wind.wall;
    }
    return {distance,seconds,energy:Math.max(0,energy)};
  }

  function damage(game, hp, wear) {
    const p=game.p;
    if (p.buffs.tape<=game.elapsed) p.dur=Math.max(0,p.dur-wear);
    p.hp=Math.max(0,p.hp-hp);
  }

  function spendEnergy(game,amount) {
    const p=game.p;
    if (p.energy<=0) return;
    p.energy=clamp(p.energy-amount,0,maxEnergy(p));
    if (p.energy===0) {
      p.dur*=.5;
      p.durRecovery=0;
      game.pulse('能量耗尽 · 飞床剩余耐久减半','warn');
    }
  }

  function chargeRate(game,island) {
    const p=game.p;
    if(!island)return 0;
    const condition=p.dur/stats(p).dur,t=game.elapsed;
    return island.charge*(p.bed>=3?1.2:1)*(condition<.6?.8:1)
      *(p.buffs.solar>t?2:1)*(game.events.eclipse>t?.5:1)*(game.events.foldEnd>t?.7:1)
      *(island.id==='concert'&&game.events.show>t?2:1);
  }

  function touchDownCharge(game,island,seconds=.12) {
    const rate=chargeRate(game,island);
    game.chargeRate=rate;
    if(rate>0)game.p.energy=clamp(game.p.energy+rate*seconds,0,maxEnergy(game.p));
    return rate;
  }

  function land(game,site,hard) {
    const p=game.p;
    p.flying=false;
    p.forcedLanding=true;
    damage(game,hard?10:0,hard&&!p.glide?20:0);
    p.x=site.x; p.y=site.y; p.vx=0; p.vy=0; p.glide=0;
    p.rollUntil=0;p.rollVX=0;p.rollVY=0;
    game.inside=null;
    touchDownCharge(game,site.island);
    game.pulse(hard?'跌入云层 · 已回到最近空岛':'滑翔迫降 · 已返回空岛',hard?'warn':'');
    game.flash=hard?.66:.28;
  }

  // Parked coordinates travel with the island, including during a spatial fold.
  function parkedAt(p) {
    const berth=p.parked,i=berth&&Sky.byId[berth.island];
    if (!i||!Number.isFinite(berth.x)||!Number.isFinite(berth.y)) return null;
    return {island:i,x:i.x+berth.x,y:i.y+berth.y,fx:berth.fx,fy:berth.fy};
  }
  function park(p,i,x,y,fx=1,fy=.35) {
    p.aboard=false;
    p.flying=false;
    p.parked={island:i.id,x:x-i.x,y:y-i.y,fx,fy};
  }
  function placeAircraft(g) {
    const i=g.land,p=g.p;
    let x=clamp(p.x-28,i.x+9,i.x+i.width-9),y=clamp(p.y-8,i.y+9,i.y+i.height-9);
    if (i.building&&(g.inside||Sky.buildings.occupied(i,x,y))) {
      const door=Sky.door(i);
      x=door.x;y=Math.min(i.y+i.height-9,door.y+24);
    }
    park(p,i,x,y);
  }
  function boardingDistance(g) {
    const p=g.p,plane=parkedAt(p);
    if (p.aboard||g.inside||!plane||plane.island!==g.land) return Infinity;
    const d=Sky.distance(p,plane);
    if (d>36) return Infinity;
    if (g.land.building) {
      const end=Sky.buildings.move(g.land,p.x,p.y,plane.x-p.x,plane.y-p.y);
      if (Sky.distance(end,plane)>.01) return Infinity;
    }
    return d;
  }
  function board(g) {
    const p=g.p,plane=parkedAt(p);
    if (!Number.isFinite(boardingDistance(g))) return;
    Object.assign(p,{x:plane.x,y:plane.y,fx:plane.fx,fy:plane.fy,vx:0,vy:0,aboard:true,flying:false,parked:null});
    g.save();
  }
  function disembark(g,landing=false) {
    const p=g.p,i=g.land;
    if (!p.aboard||!i||g.isBoss) return;
    p.flying=false;
    p.rollUntil=0;p.rollVX=0;p.rollVY=0;
    p.forcedLanding=false;
    const x0=p.x,y0=p.y;
    park(p,i,x0,y0,p.fx,p.fy);
    // Choose a walkable point beside the aircraft without stepping off the island.
    for (const [dx,dy] of [[18,0],[-18,0],[0,18],[0,-18]]) {
      const x=p.x+dx,y=p.y+dy;
      if (map.islandAt(x,y)!==i) continue;
      if (i.building) {
        const end=Sky.buildings.move(i,p.x,p.y,dx,dy);
        if (Math.hypot(x-end.x,y-end.y)>.001) continue;
      }
      p.x=x;p.y=y;break;
    }
    if (landing) g.landingStep={dx:x0-p.x,dy:y0-p.y,until:g.elapsed+.14};
    else { p.vx=0;p.vy=0; }
    g.save();
  }

  function landAircraft(game) {
    const p=game.p,island=game.land;
    if(!p.aboard||!p.flying||!island||game.isBoss)return false;
    if(island.building) {
      const door=Sky.door(island);
      p.x=door.x;
      p.y=Math.min(island.y+island.height-12,door.y+24);
    } else {
      p.x=clamp(p.x,island.x+18,island.x+island.width-18);
      p.y=clamp(p.y,island.y+18,island.y+island.height-18);
    }
    p.vx=0;p.vy=0;p.glide=0;p.flying=false;
    disembark(game,true);
    game.arrived(island,null);
    const charge=touchDownCharge(game,island);
    game.pulse(`已降落${island.name} · 立即充电 +${charge.toFixed(1)}/s · 继续飞行请重新登机`);
    return true;
  }

  function returnCamp(game) {
    Object.assign(game.p,spawn,{vx:0,vy:0,glide:0});
    game.inside=null;
    game.land=Sky.byId.plaza;
    placeAircraft(game);
  }

  function roll(game) {
    const p=game.p,t=game.elapsed;
    if(!isAirborne(game)||t<p.rollUntil)return false;
    if(p.motorHeat>=MAX_MOTOR_HEAT-.1) {
      game.pulse('电机过热 · 无法加速翻滚，等待散热','warn');
      return false;
    }
    if(p.energy<=ROLL_ENERGY_BURST+.2) {
      game.pulse('电量不足 · 无法加速翻滚','warn');
      return false;
    }
    const input=game.input?.()||{x:0,y:0};
    let dx=input.x,dy=input.y;
    if(Math.hypot(dx,dy)<.1){dx=p.fx;dy=p.fy;}
    const length=Math.hypot(dx,dy)||1;
    dx/=length;dy/=length;
    p.fx=dx;p.fy=dy;
    p.rollVX=dx*ROLL_SPEED;
    p.rollVY=dy*ROLL_SPEED;
    p.vx=p.rollVX;p.vy=p.rollVY;
    const cooling=p.airSystems?.cooling||0;
    p.motorHeat=clamp(p.motorHeat+Sky.airCombat.rollHeatBurst(cooling),0,MAX_MOTOR_HEAT);
    p.energy=clamp(p.energy-ROLL_ENERGY_BURST,0,maxEnergy(p));
    p.rollUntil=t+ROLL_TIME;
    p.rollInvulnUntil=t+ROLL_INVULNERABLE;
    p.invulnerable=Math.max(p.invulnerable,p.rollInvulnUntil);
    p.rollDir=dx<-.1?-1:1;
    game.pulse(`翻滚加速 · 电机热 ${Math.round(p.motorHeat)}% · 短暂无敌`);
    if(p.motorHeat>=MAX_MOTOR_HEAT-.1)p.motorHeatWarned=true;
    game.sound(520,.12,.026);
    return true;
  }

  function rollStatus(game) {
    const p=game.p,t=game.elapsed,heat=clamp(p.motorHeat||0,0,MAX_MOTOR_HEAT);
    const energyReady=p.energy>ROLL_ENERGY_BURST+.2;
    return {
      active:t<p.rollUntil,
      invulnerable:t<p.rollInvulnUntil,
      ready:heat<MAX_MOTOR_HEAT-.1&&t>=p.rollUntil&&energyReady,
      overheated:heat>=MAX_MOTOR_HEAT-.1,
      energyReady,
      heat,
      cooling:Sky.airCombat.coolingRate(p.airSystems?.cooling||0),
    };
  }

  function rollVisual(game) {
    const p=game.p,t=game.elapsed;
    if(t>=p.rollUntil)return null;
    const progress=clamp((t-(p.rollUntil-ROLL_TIME))/ROLL_TIME,0,1);
    const rollProgress=clamp((progress-.08)/.84,0,1);
    const eased=rollProgress*rollProgress*(3-2*rollProgress);
    const angle=eased*Math.PI*2;
    const cosine=Math.cos(angle);
    const wingMagnitude=.16+.84*Math.abs(cosine);
    const side=Math.sin(angle)*5.5*p.rollDir;
    const heading=Math.atan2(p.fy,p.fx);
    return {
      progress,angle,
      heading,
      wingScale:cosine<0?-wingMagnitude:wingMagnitude,
      forwardScale:1+.12*Math.abs(Math.sin(angle)),
      lean:Math.sin(angle)*.025*p.rollDir,
      inverted:cosine<0,
      offsetX:-Math.sin(heading)*side,
      offsetY:Math.cos(heading)*side,
    };
  }

  function updateMotorHeat(game,dt) {
    const p=game.p,t=game.elapsed,cooling=p.airSystems?.cooling||0;
    const rolling=Boolean(p.flying&&t<p.rollUntil);
    if(rolling) {
      p.motorHeat=clamp(p.motorHeat+Sky.airCombat.rollHeatRate(cooling)*dt,0,MAX_MOTOR_HEAT);
      p.energy=clamp(p.energy-ROLL_ENERGY_RATE*dt,0,maxEnergy(p));
    } else {
      p.motorHeat=clamp(p.motorHeat-Sky.airCombat.coolingRate(cooling)*dt,0,MAX_MOTOR_HEAT);
    }
    if(p.motorHeat>=MAX_MOTOR_HEAT-.1&&!p.motorHeatWarned) {
      p.motorHeatWarned=true;
      game.pulse('电机过热 · 翻滚加速已锁定','warn');
    } else if(p.motorHeat<85)p.motorHeatWarned=false;
  }

  function update(game,input,dt) {
    const p=game.p;
    const previousLand=game.land;
    const initial=map.islandAt(p.x,p.y);
    if(p.aboard&&!initial)p.flying=true;
    if(!p.aboard||game.inside)p.flying=false;
    if (!initial&&!p.aboard) {
      const plane=parkedAt(p);
      if (!plane) returnCamp(game);
      else {
        Object.assign(p,{x:plane.x,y:plane.y,vx:0,vy:0});
        game.land=plane.island;game.inside=null;
      }
      return;
    }
    const inAir=Boolean(p.flying);
    const t=game.elapsed;
    const rolling=p.flying&&t<p.rollUntil;
    updateMotorHeat(game,dt);
    const condition=p.dur/stats(p).dur;
    const mass=game.demoSupply?0:weight(p);
    const sprint=input.sprint && p.glide<=0;
    const wind=inAir?map.windAt(p.x,p.y):{wall:false,gale:false,turbulence:false};
    const moving=Math.hypot(input.x,input.y)>0;
    if(!moving&&p.wasMoving) {
      const speed=Math.hypot(p.vx,p.vy);
      if(speed>2) {
        p.fx=p.vx/speed;
        p.fy=p.vy/speed;
      }
    }
    p.wasMoving=moving;
    let speed=p.flying?(sprint?180:CRUISE_SPEED):180;
    if (p.glide>0) speed=59;
    if (!p.flying && sprint) speed*=1.32;
    speed*=speedFactor(condition,mass,capacity(p),p.auto,p.buffs.slow>t);
    // 步行要跟脚（起步约 0.06 s、松键约 0.05 s 停住）；岛上驾驶稍沉；空中保留惯性。
    const response=p.flying?(p.glide>0?2.8:9.7):(p.aboard?18:moving?50:60);
    const change=1-Math.exp(-dt*response);
    p.vx+=(input.x*speed-p.vx)*change;
    p.vy+=(input.y*speed-p.vy)*change;
    if (wind.turbulence) {
      p.vx+=Math.sin(t*3)*dt*46;
      p.vy+=Math.cos(t*2.1)*dt*29;
    }
    if (wind.gale) p.vx-=dt*42;
    if(p.flying&&t<p.rollUntil) {
      p.vx=p.rollVX;
      p.vy=p.rollVY;
    }

    let x=p.x+p.vx*dt, y=p.y+p.vy*dt;
    let next=map.islandAt(x,y);
    if (initial&&!p.aboard&&!game.inside) {
      const edgeX=clamp(x,initial.x+1,initial.x+initial.width-1);
      const edgeY=clamp(y,initial.y+1,initial.y+initial.height-1);
      if (edgeX!==x||edgeY!==y) {
        if (edgeX!==x) p.vx=0;
        if (edgeY!==y) p.vy=0;
        x=edgeX;y=edgeY;next=initial;
        game.statusWarning='步行无法离岛 · 到飞床旁按 E 登床';
      }
    }
    if (!p.flying && initial && !next && (p.energy<.06 || p.repair>0)) {
      x=clamp(x,initial.x+1,initial.x+initial.width-1);
      y=clamp(y,initial.y+1,initial.y+initial.height-1);
      next=initial;
      if (moving) game.statusWarning=p.repair>0?'飞床正在检修':'续航不足 · 请留岛充电';
    } else if(initial&&moving&&mass>capacity(p)) {
      game.statusWarning=`超载 · 移速 ×${loadFactor(mass,capacity(p)).toFixed(2)}`;
    }
    if (!p.flying && !initial && next && sprint && !p.glide && p.bounce<=t) {
      x=p.x; y=p.y;
      p.vx*=-.36; p.vy*=-.36;
      damage(game,0,3);
      p.bounce=t+1;
      next=null;
      game.pulse('冲刺撞上岛沿 · 耐久 −3','warn');
    }
    if (!p.flying&&initial?.building&&game.inside===initial.id) {
      const door=Sky.door(initial,true), crossingSouth=p.vy>0&&y>door.y+3.5&&Math.abs(x-door.x)<=10;
      if (crossingSouth&&p.floor===1) {
        Sky.buildings.leave(game);
        x=p.x;y=p.y;
      } else {
        const moved=Sky.indoors.move(game,x,y);
        const stop=Sky.buildings.roomPoint(initial,moved.x,moved.y);
        if (Math.abs(stop.x-x)>.0001) p.vx=0;
        if (Math.abs(stop.y-y)>.0001) p.vy=0;
        x=stop.x;y=stop.y;
      }
      next=initial;
    } else if (!p.flying&&(initial?.building||next?.building)) {
      const stop=Sky.buildings.move(initial?.building?initial:next,p.x,p.y,x-p.x,y-p.y,p.aboard?10:6);
      if (Math.abs(stop.x-x)>.0001) p.vx=0;
      if (Math.abs(stop.y-y)>.0001) p.vy=0;
      x=stop.x;y=stop.y;next=map.islandAt(x,y);
    }
    p.x=x; p.y=y;
    if(!p.flying&&p.aboard&&!next)p.flying=true;
    game.chargeRate=0;
    if (!p.flying&&next) {
      if (p.glide>0) land(game,map.nearLand(p.x,p.y),false);
      const charge=chargeRate(game,next);
      game.chargeRate=charge;
      p.energy=clamp(p.energy+charge*dt,0,maxEnergy(p));
      if (p.repair>0) {
        p.repair=Math.max(0,p.repair-dt);
        if (!p.repair) p.dur=Math.max(p.dur,stats(p).dur*.3);
      }
      p.hover=0;
    } else {
      p.hover=Math.hypot(p.vx,p.vy)<16?p.hover+dt:0;
      const mode=rolling?'sprint':sprint?'sprint':moving?'cruise':'hover';
      const drain=drainFor(mode,condition,mass,capacity(p),wind);
      const firing=Boolean(game.mouse?.left||game.mouse?.right);
      const regen=generatorOutput(p)*(mode==='hover'?1.25:mode==='sprint'?.5:1)*(firing?.75:1);
      if (wind.wall && !p.wall && p.buffs.encore<=t && !p.glide) {
        game.pulse(`穿过东侧风墙 · 电量 −${WALL_COST}`,'warn');
        spendEnergy(game,WALL_COST);
      }
      if (p.buffs.encore<=t) {
        const net=drain-regen;
        if(net>0)spendEnergy(game,net*dt);
        else p.energy=clamp(p.energy-net*dt,0,maxEnergy(p));
      }
      if (p.energy>0 && p.glide>0) p.glide=0;
      if (p.energy<=0 && !p.glide) {
        p.glide=p.bed>=4?4:1.5;
        game.statusWarning='能量耗尽 · 无动力滑翔';
      } else if (p.glide>0) {
        p.glide-=dt;
        if (p.glide<=0) {
          const site=map.nearLand(p.x,p.y);
          land(game,site,site.distance>(p.bed>=4?16:8)*32);
        }
      }
      if (p.x< -140 || p.y< -140 || p.x>WORLD.width+140 || p.y>WORLD.height+140) land(game,map.nearLand(p.x,p.y),true);
    }
    p.wall=wind.wall;
    if (p.dur<=0 && !p.repair) {
      returnCamp(game);
      p.repair=8;
      p.stock.metal=Math.max(0,p.stock.metal-4);
      game.pulse('电机烧了 · 返回营地检修 8 秒','warn');
    }
    if (p.hp<=0) {
      returnCamp(game);
      p.hp=65;
      p.dur=Math.max(1,p.dur*.5);
      game.pulse('已在求是广场醒来 · 材料仍在','warn');
    }
    game.land=map.islandAt(p.x,p.y);
    if (game.land!==initial) game.arrived(game.land,initial);
    Sky.buildings.recover(game);
    if (!p.flying&&game.land&&p.aboard&&
      (p.forcedLanding||!initial||previousLand!==game.land)) {
      disembark(game,true);
      p.forcedLanding=false;
      game.statusWarning='已落岛下机 · 飞机停在落点';
    }
  }

  Sky.flight={boardingDistance,parkedAt,placeAircraft,board,disembark,landAircraft,isAirborne,stats,maxEnergy,capacity,weight,loadFactor,chargeRate,damage,spendEnergy,roll,rollStatus,rollVisual,updateMotorHeat,update,returnCamp,estimateRoute,drain:DRAIN};
})();
