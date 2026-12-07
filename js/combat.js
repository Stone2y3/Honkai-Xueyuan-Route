'use strict';

(() => {
  const {distance,clamp,weapons,flight}=Sky;

  function targets(game) {
    if (game.isBoss) {
      const boss=game.boss;
      return boss.hp>0&&boss.phase!=='transform'?[boss,...boss.soldiers.filter(unit=>unit.hp>0)]:[];
    }
    const key=Sky.npc.key(game);
    const creatures=Sky.creatures.visible(game).filter(unit=>unit.hp>0);
    return key?creatures.concat(game.enemies.filter(enemy=>enemy.hp>0&&enemy.key===key)):creatures;
  }

  function direction(game) {
    const p=game.p;
    const aim=game.aim || targets(game).sort((a,b)=>distance(a,p)-distance(b,p))[0] || p;
    const dx=aim.x-p.x,dy=aim.y-p.y;
    const length=Math.hypot(dx,dy);
    if (length>0.001) return {x:dx/length,y:dy/length};
    const facing=Math.hypot(p.fx,p.fy);
    return facing?{x:p.fx/facing,y:p.fy/facing}:{x:1,y:0};
  }

  function swingTouches(weapon,dir,dx,dy,radius) {
    const distance=Math.hypot(dx,dy);
    if (distance>weapon.range+radius) return false;
    const forward=dx*dir.x+dy*dir.y;
    const side=Math.abs(dx*dir.y-dy*dir.x);
    if (Math.atan2(side,forward)<=weapon.halfAngle) return true;
    // Outside the sector, only the nearest radial edge (including its endpoints) can touch.
    const c=Math.cos(weapon.halfAngle),s=Math.sin(weapon.halfAngle);
    const along=clamp(forward*c+side*s,0,weapon.range);
    return Math.hypot(forward-along*c,side-along*s)<=radius;
  }

  function strike(game,enemy,power,stun=0,knock=0,burn=0,attackDirection=null) {
    enemy.stun=Math.max(enemy.stun,game.elapsed+stun);
    enemy.burn=Math.max(enemy.burn||0,game.elapsed+burn);
    if (enemy.boss && enemy.phase!=='rest' && !stun) power*=.56;
    const wasAlive=enemy.hp>0;
    const minHp=enemy.boss&&!enemy.angry?enemy.maxHp/2:0;
    enemy.hp=Math.max(minHp,enemy.hp-power);
    enemy.hit=game.elapsed+.13;
    if (knock && enemy.island) {
      const d=attackDirection||direction(game);
      Object.assign(enemy,Sky.buildings.roomPoint(enemy.island,enemy.x+d.x*knock,enemy.y+d.y*knock,10));
    }
    if(wasAlive&&!enemy.hp&&!enemy.boss) Sky.loot.spawn(game,enemy.soldier?'soldier':enemy.island?'student':enemy.id,enemy);
    if (!enemy.hp && enemy.island && !enemy.flee) {
      enemy.flee=game.elapsed+2;
      game.scare(enemy);
    }
  }

  function impact(game,enemy,dir,art) {
    const start=game.elapsed;
    game.effects.push({
      form:'impact',x:enemy.x,y:enemy.y,dx:dir.x,dy:dir.y,
      lift:enemy.boss?10:(enemy.height||27)*.48,boss:enemy.boss,
      color:art==='bag'?'#f29b50':'#ffd66e',start,until:start+.19,
    });
  }

  function areaHit(game,weapon,dir,power) {
    const p=game.p,form=weapon.form;
    let hits=0;
    for (const enemy of targets(game)) {
      const dx=enemy.x-p.x,dy=enemy.y-p.y, radius=enemy.radius||14;
      const d=Math.hypot(dx,dy);
      const dot=(dx*dir.x+dy*dir.y)/Math.max(1,d);
      if (form==='swing') {
        if (!swingTouches(weapon,dir,dx,dy,radius)) continue;
      } else {
        const inArc=form==='stun' || (form==='beam'
          ? dot>.2 && Math.abs(dx*dir.y-dy*dir.x)<radius+17 : dot>.47);
        if (d>weapon.range+radius || !inArc) continue;
      }
      if (weapon.art==='bag') impact(game,enemy,dir,weapon.art);
      strike(game,enemy,power,form==='stun'?enemy.boss?2:3:0,
        weapon.knock!==undefined?weapon.knock:(form==='swing'?62:form==='cone'?88:0),form==='beam'?2:0,dir);
      hits++;
    }
    if(hits&&form==='swing') {
      game.meleeHit={count:hits,at:game.elapsed,until:game.elapsed+.28};
      game.combatSound('bagHit');
    }
    return hits;
  }

  function fire(game,id) {
    if (!game.isBoss && (!game.land || game.land.id==='concert')) return;
    const p=game.p, weapon=weapons[id], t=game.elapsed;
    if (!weapon || (game.cooldowns[id]||0)>t) return;
    if (weapon.ammo && p.ammo[id]<=0) {
      game.cooldowns[id]=t+.5;
      game.pulse('弹药用完 · 停泊时自动补充','warn');
      return;
    }
    if (id==='solar_beam' && !game.isBoss && p.energy<3) {
      game.cooldowns[id]=t+.5;
      game.pulse('聚光束需要 3 格电量','warn');
      return;
    }
    const upgrade=p.weapons[id]||0;
    game.cooldowns[id]=t+1/(weapon.rate*(upgrade>=2?1.08:1));
    if (weapon.ammo) p.ammo[id]--;
    if (id==='solar_beam' && !game.isBoss) flight.spendEnergy(game,3);
    const dir=direction(game);
    const power=weapon.damage*(upgrade===3?1.44:upgrade>=1?1.2:1);
    const form=weapon.form;
    if (form==='shot' || form==='boomerang') {
      const speed=weapon.speed||(form==='shot'?630:480);
      game.shots.push({x:p.x+dir.x*13,y:p.y+dir.y*13,dx:dir.x,dy:dir.y,speed,power,
        range:weapon.range,travel:0,hit:new Set(),form,returning:false,enemy:false,
        art:weapon.art||null,spin:0,color:id==='screwgun'?'#d3e1b4':'#ffe098'});
      if (weapon.art==='pencil') {
        game.shots[game.shots.length-1].releaseAt=t+Sky.attackFrames.throw.contact;
        game.effects.push({form:'throw',dx:dir.x,dy:dir.y,start:t,until:t+Sky.attackFrames.throw.end});
      }
    } else {
      const effect={x:p.x,y:p.y,dx:dir.x,dy:dir.y,form,art:weapon.art||null,
        range:weapon.range,start:t,until:t+(weapon.art==='bag'?Sky.attackFrames.swing.end:.2)};
      if (weapon.art==='bag') effect.pending={weapon,dir,power};
      else areaHit(game,weapon,dir,power);
      game.effects.push(effect);

    }
    if (weapon.art!=='pencil') game.combatSound(id);
  }

  function pointOnSegment(x,y,toX,toY,target) {
    const dx=toX-x,dy=toY-y;
    const at=clamp(((target.x-x)*dx+(target.y-y)*dy)/Math.max(.0001,dx*dx+dy*dy),0,1);
    return Math.hypot(target.x-x-dx*at,target.y-y-dy*at);
  }

  function update(game,dt) {
    const {p,elapsed:t}=game;
    for (const enemy of targets(game)) {
      if (enemy.burn>t) strike(game,enemy,6*dt);
    }
    for (const effect of game.effects) {
      if (effect.pending && t>=effect.start+Sky.attackFrames.swing.contact) {
        const {weapon,dir,power}=effect.pending;
        effect.pending=null;
        effect.x=p.x;
        effect.y=p.y;
        areaHit(game,weapon,dir,power);
      }
    }
    game.shots=game.shots.filter(shot=>{
      if (shot.creatureScope&&shot.creatureScope!==Sky.creatures.scope(game)) return false;
      let flightTime=dt;
      if (shot.releaseAt!==undefined) {
        if (t<shot.releaseAt) return true;
        flightTime=Math.min(dt,t-shot.releaseAt);
        shot.x=p.x+shot.dx*13;
        shot.y=p.y+shot.dy*13;
        delete shot.releaseAt;
        if (shot.art==='pencil') game.combatSound('slingshot');
      }
      if (shot.returning) {
        const d=distance(shot,p);
        if (d<23) return false;
        shot.dx=(p.x-shot.x)/d;
        shot.dy=(p.y-shot.y)/d;
      }
      const step=shot.speed*flightTime;
      const x=shot.x+shot.dx*step,y=shot.y+shot.dy*step;
      for (const target of shot.enemy?[p]:targets(game)) {
        if (shot.hit?.has(target)) continue;
        if (pointOnSegment(shot.x,shot.y,x,y,target)>(target.radius||14)+(shot.radius??5)) continue;
        if (shot.enemy) {
          if (shot.soldier&&game.isBoss || shot.creatureScope) game.hitPlayer(shot.power,0);
          else if (!shot.soldier&&game.land===shot.island) game.hitPlayer(6,4);
          return false;
        }
        impact(game,target,shot,shot.art);
        game.combatSound('tap');
        strike(game,target,shot.power);
        shot.hit.add(target);
        if (shot.form==='shot') return false;
      }
      shot.x=x; shot.y=y; shot.travel+=step;
      if (shot.travel>=shot.range && shot.form==='boomerang' && !shot.returning) {
        shot.returning=true;
        shot.hit.clear();
      }
      return shot.travel<(shot.returning?shot.range*3:shot.range+step*.5);
    });
    game.effects=game.effects.filter(e=>e.until>t);
    if (!game.sandbox && game.land && t>=game.nextReload) {
      game.nextReload=t+2;
      for (const id of Object.keys(p.ammo)) {
        if (p.weapons[id]!==undefined) p.ammo[id]=Math.min(weapons[id].ammo,p.ammo[id]+1);
      }
    }
  }

  function attack(game,slot) { fire(game,game.p.slots[slot]); }

  Sky.combat={targets,direction,attack,fire,update,strike,swingTouches};
})();
