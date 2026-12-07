'use strict';

(() => {
  const {clamp,distance}=Sky;
  const ARENA={x:0,y:0,width:816,height:458};
  const MAX_HP=1000;
  const TRANSFORM_TIME=1.6;
  const MISSILE_INTERVAL=.54;
  const MISSILE_PREVIEW=.26;
  const RAGE_VOLLEYS=4;
  const SWARM_INTERVAL=1;
  const SWARM_WAVES=3;
  const cycles=[['dash','missile'],['dash','missile','dash','missile','swarm']];
  const timing=[
    {dashWarn:.85,dashSpeed:455,missileWarn:.9,missileFlight:.75,missileRadius:116,missileCount:3,rest:2},
    {dashWarn:.53,dashSpeed:550,missileWarn:.58,missileFlight:.66,missileRadius:73.5,missileCount:6,rest:.65},
  ];
  function start(game) {
    if (game.isBoss) return;
    Sky.wingman.sync(game);
    game.beforeBossWingmen=(game.wingmen||[]).map(wm=>({...wm,reconTarget:wm.reconTarget?{...wm.reconTarget}:null}));
    (game.wingmen||[]).forEach((wm,index)=>Object.assign(wm,{
      x:408+(index?100:-100),y:390,vx:0,vy:0,fx:1,fy:0,mode:'formation',order:'attack',threat:null,
    }));
    game.wingmanIntel=null;
    game.isBoss=true;
    const p=game.p;
    game.beforeBoss={x:p.x,y:p.y,fx:p.fx,fy:p.fy,aboard:p.aboard,flying:p.flying,inside:game.inside,
      airShots:game.airShots,airEffects:game.airEffects,airLock:game.airLock};
    game.airShots=[];game.airEffects=[];game.airLock=null;
    game.land=null;
    game.inside=null;
    p.aboard=false;p.flying=false;
    game.p.x=408; game.p.y=350; game.p.vx=0; game.p.vy=0;
    game.shots=[]; game.effects=[]; game.aim=null;
    game.boss={boss:true,x:408,y:120,hp:MAX_HP,maxHp:MAX_HP,radius:34,phase:'patrol',timer:.75,
      angry:false,turn:0,attack:null,hazards:[],soldiers:[],transformTime:TRANSFORM_TIME,
      parked:{x:378,y:350,fx:0,fy:-1},
      dx:0,dy:1,stun:0,hit:0,burn:0};
    game.finalShotNotice=false;
    game.flash=.35;
    game.state='boss';
    game.music?.play('boss');
    game.hint=vehicleAction(game);
    game.pulse('P-61 打开探照灯 · 它一直在找那个想混过去的人','warn');
  }

  function vehicleAction(game) {
    const {p,boss}=game;
    if(p.aboard)return {label:'降落并下机',act:()=>{
      boss.parked={x:p.x,y:p.y,fx:p.fx,fy:p.fy};
      p.x+=p.x<ARENA.width/2?22:-22;
      p.aboard=false;p.flying=false;p.vx=0;p.vy=0;
    }};
    const parked=boss.parked;
    if(!parked||distance(p,parked)>36)return null;
    return {label:'登机驾驶',act:()=>{
      Object.assign(p,parked,{aboard:true,flying:true,vx:0,vy:0});
      boss.parked=null;
    }};
  }

  function leave(game,won,abandon=false) {
    const {p}=game;
    const previous=game.beforeBoss;
    Object.assign(p,{x:previous.x,y:previous.y,fx:previous.fx,fy:previous.fy,
      aboard:previous.aboard,flying:previous.flying});
    Object.assign(game,{airShots:previous.airShots,airEffects:previous.airEffects,airLock:previous.airLock});
    p.vx=0; p.vy=0;
    for(const saved of game.beforeBossWingmen||[]) {
      const wm=(game.wingmen||[]).find(item=>item.id===saved.id);
      if(wm)Object.assign(wm,saved);
    }
    game.beforeBossWingmen=null;
    game.inside=previous.inside;
    game.beforeBoss=null;
    game.hint=null;
    game.land=Sky.map.islandAt(p.x,p.y);
    game.isBoss=false;
    game.boss.hazards=[];
    game.boss.soldiers=[];
    game.shots=[]; game.effects=[]; game.aim=null;
    game.state='play';
    game.music?.play('explore');
    game.setCamera(true);
    game.flash=.44;
    Sky.loot.leaveArena(game,won&&!abandon);
    if (abandon) return;
    if (won) {
      p.bossWon=true;
      p.card=4;
      game.pulse('击退黑寡妇 · 获得离校通行证');
      game.sound(650,.35,.045);
      game.save();
    } else {
      for (let i=0;i<3;i++) {
        const keys=Object.keys(p.stock).filter(key=>p.stock[key]>0);
        if (keys.length) p.stock[Sky.choose(keys)]--;
      }
      p.hp=Math.max(55,p.hp);
      game.pulse('挑战失败 · 损失最多 3 份材料，可原地再战','warn');
    }
  }

  function clampTarget(x,y) {
    return {x:clamp(x,35,ARENA.width-35),y:clamp(y,35,ARENA.height-35)};
  }

  function swarmPaths(wave) {
    const offset=[-24,8,28][wave];
    const {width,height}=ARENA;
    return Array.from({length:3},(_,index)=>{
      const y=height*(index+1)/4+offset;
      const x=width*(index+1)/4-offset;
      return [
        {x:0,y,toX:width,toY:y},{x:width,y:y+20,toX:0,toY:y+20},
        {x,y:0,toX:x,toY:height},{x:x-26,y:height,toX:x-26,toY:0},
      ];
    }).flat();
  }

  function targetDash(b,p,delay) {
    const length=distance(p,b);
    if (length>.01) {
      b.dx=(p.x-b.x)/length;
      b.dy=(p.y-b.y)/length;
    }
    b.phase='warn';
    b.timer=delay;
    b.markers=[];
  }

  function missileTargets(p,config,wave=0) {
    return Array.from({length:config.missileCount},(_,index)=>{
      const angle=index*Math.PI*2/(config.missileCount-1)+wave*Math.PI/5;
      const offset=index?config.missileRadius*.88:0;
      const {x,y}=index?clampTarget(p.x+Math.cos(angle)*offset,p.y+Math.sin(angle)*offset):p;
      return {x,y,radius:config.missileRadius};
    });
  }

  function warn(game,b,p,config) {
    const cycle=cycles[Number(b.angry)];
    b.attack=cycle[b.turn++%cycle.length];
    targetDash(b,p,config.dashWarn);
    b.dashNumber=1;
    if (b.attack==='missile') {
      b.timer=config.missileWarn;
      b.missileTarget={x:p.x,y:p.y};
      b.markers=missileTargets(b.missileTarget,config);
    } else if (b.attack==='swarm') {
      b.timer=.85;
      b.markers=swarmPaths(0);
    }
    game.combatSound({dash:'warnDash',missile:'warnMissile',swarm:'warnSwarm'}[b.attack]);
  }

  function recover(b,duration) {
    b.phase='rest';
    b.timer=b.restDuration=duration;
  }

  function fireMissiles(game,b,config) {
    const wave=b.missileWave++;
    b.hazards.push(...missileTargets(b.missileTarget,config,wave).map(target=>({
      kind:'missile',x:b.x,y:b.y,toX:target.x,toY:target.y,wave,
      radius:target.radius,life:config.missileFlight,age:0,
    })));
    b.nextMissile=game.elapsed+MISSILE_INTERVAL;
    b.missileTarget=null;
    b.markers=[];
    game.combatSound('missile');
  }

  function sendSoldiers(game,b) {
    b.soldiers=[132,684].map((x,index)=>({
      soldier:true,x,y:78,hp:300,maxHp:300,radius:15,stun:0,burn:0,hit:0,
      facing:index?-1:1,next:game.elapsed+1.15+index*1.55,aim:null,firedUntil:0,moving:false,
    }));
    game.pulse('愤怒阶段 · 探照灯锁定停机坪 · 两名步枪兵进入','warn');
  }

  function updateSoldiers(game,b,p,dt) {
    const now=game.elapsed;
    for (const unit of b.soldiers) {
      unit.moving=false;
      if (unit.hp<=0) continue;
      if (unit.stun>now) { unit.aim=null; continue; }
      if (unit.aim) {
        if (now<unit.next) continue;
        const {dx,dy}=unit.aim;
        game.shots.push({x:unit.x+dx*14,y:unit.y+dy*14,dx,dy,speed:355,
          range:680,travel:0,enemy:true,soldier:true,power:7,art:'rifle',color:'#ffe59f'});
        unit.aim=null;
        unit.firedUntil=now+.15;
        unit.next=now+3.8;
        game.combatSound('gun');
        continue;
      }
      const length=Math.max(1,distance(unit,p));
      unit.facing=p.x<unit.x?-1:1;
      if (now>=unit.next-.52) {
        unit.aim={dx:(p.x-unit.x)/length,dy:(p.y-unit.y)/length};
      } else if (length>245) {
        unit.moving=true;
        unit.x=clamp(unit.x+(p.x-unit.x)*dt*52/length,35,ARENA.width-35);
        unit.y=clamp(unit.y+(p.y-unit.y)*dt*52/length,35,ARENA.height-35);
      }
    }
  }

  function launch(game,b,config) {
    if (b.attack==='dash') {
      b.phase='dash';
      b.timer=1.65;
      b.dashHit=false;
      return;
    }
    if (b.attack==='missile') {
      const waves=b.angry?RAGE_VOLLEYS:1;
      b.missileWave=0;
      fireMissiles(game,b,config);
      b.phase='volley';
      b.timer=(waves-1)*MISSILE_INTERVAL+config.missileFlight+.025;
    } else {
      for (let wave=0;wave<SWARM_WAVES;wave++) {
        b.hazards.push(...swarmPaths(wave).map(lane=>({
          ...lane,kind:'scout',wave,radius:29,life:Math.hypot(lane.toX-lane.x,lane.toY-lane.y)/390,
          age:-wave*SWARM_INTERVAL,
        })));
      }
      b.phase='swarm';
      b.timer=(SWARM_WAVES-1)*SWARM_INTERVAL+ARENA.width/390;
      game.sound(130,.25,.035);
    }
    b.markers=[];
  }

  function updateHazards(game,b,p,dt) {
    b.hazards=b.hazards.filter(hazard=>{
      const before=hazard.age;
      hazard.age+=dt;
      if (hazard.age<0) return true;
      const progress=clamp(hazard.age/hazard.life,0,1);
      if (hazard.kind==='missile') {
        if (before<hazard.life&&hazard.age>=hazard.life) {
          if (Math.hypot(p.x-hazard.toX,p.y-hazard.toY)<=hazard.radius) game.hitPlayer(b.angry?16:14,0);
          game.combatSound('explosion');
        }
        return hazard.age<hazard.life+.35;
      }
      const x=hazard.x+(hazard.toX-hazard.x)*progress;
      const y=hazard.y+(hazard.toY-hazard.y)*progress;
      if (!hazard.hit && Math.hypot(p.x-x,p.y-y)<hazard.radius) {
        hazard.hit=true;
        game.hitPlayer(12,0);
      }
      return hazard.age<hazard.life;
    });
  }

  function update(game,input,dt) {
    const {p,boss:b,elapsed:t}=game;
    const cruise=p.aboard?215:172,sprint=p.aboard?290:245;
    const speed=(input.sprint?sprint:cruise)*(p.buffs.slow>t?.65:1);
    const ease=1-Math.exp(-dt*(p.aboard?7:12));
    p.vx+=(input.x*speed-p.vx)*ease;
    p.vy+=(input.y*speed-p.vy)*ease;
    p.x=clamp(p.x+p.vx*dt,26,ARENA.width-26);
    p.y=clamp(p.y+p.vy*dt,27,ARENA.height-27);
    if (p.hp<=0) return leave(game,false);
    if (!b.angry && b.hp<=b.maxHp/2 && b.phase!=='transform') {
      b.phase='transform';
      b.timer=TRANSFORM_TIME;
      b.attack=null;
      b.markers=[];
      b.hazards=[];
      b.stun=b.hit=b.burn=0;
      game.flash=.38;
      game.pulse('黑寡妇进入愤怒阶段','warn');
      game.sound(112,.55,.055);
      return;
    }
    if (b.phase==='transform') {
      b.timer-=dt;
      if (b.timer<=0) {
        b.angry=true;
        b.turn=0;
        b.phase='patrol';
        b.timer=.25;
        game.flash=.32;
        game.sound(265,.28,.055);
        sendSoldiers(game,b);
      }
      return;
    }
    if (b.hp<=0) return leave(game,true);
    updateHazards(game,b,p,dt);
    if (p.hp<=0) return leave(game,false);
    updateSoldiers(game,b,p,dt);
    const config=timing[Number(b.angry)];
    if (b.phase==='volley'&&b.angry&&b.missileWave<RAGE_VOLLEYS) {
      if (!b.missileTarget&&t>=b.nextMissile-MISSILE_PREVIEW) {
        b.missileTarget={x:p.x,y:p.y};
        b.markers=missileTargets(b.missileTarget,config,b.missileWave);
        game.combatSound('warnMissile');
      }
      if (b.nextMissile<=t) {
        fireMissiles(game,b,config);
        b.timer=Math.max(b.timer,config.missileFlight);
      }
    }
    if (b.stun>t) return;
    b.timer-=dt;
    if (b.phase==='dash') {
      b.x+=b.dx*config.dashSpeed*dt;
      b.y+=b.dy*config.dashSpeed*dt;
      if (!b.dashHit&&distance(p,b)<b.radius+13) {
        b.dashHit=true;
        game.hitPlayer(b.angry?18:15,0);
      }
      const wall=(b.dx<0&&b.x<=34)||(b.dx>0&&b.x>=ARENA.width-34)
        ||(b.dy<0&&b.y<=34)||(b.dy>0&&b.y>=ARENA.height-34);
      if (wall||b.timer<=0) {
        b.x=clamp(b.x,34,ARENA.width-34);
        b.y=clamp(b.y,34,ARENA.height-34);
        if (b.angry&&b.dashNumber<3) {
          b.dashNumber++;
          targetDash(b,p,.48);
          game.combatSound('warnDash');
        } else recover(b,config.rest);
        game.flash=.16;
        game.sound(105,.14,.06);
      }
    } else if (b.timer<=0) {
      if (b.phase==='warn') launch(game,b,config);
      else if (b.phase==='volley'||b.phase==='swarm') recover(b,config.rest);
      else warn(game,b,p,config);
    }
  }

  Sky.boss={start,update,leave,vehicleAction,arena:ARENA};
})();
