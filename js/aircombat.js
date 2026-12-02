'use strict';

(() => {
  const PARTS={
    radar:{name:'雷达',unlock:2,max:5},
    gun:{name:'机枪',unlock:2,max:5},
    missile:{name:'导弹',unlock:3,max:5},
    stealth:{name:'初级隐身材料',unlock:4,max:5},
    generator:{name:'机载太阳能发电机',unlock:2,max:5},
    cooling:{name:'电机散热器',unlock:2,max:5},
  };
  const UPGRADES=[
    {metal:2,circuit:1},{metal:4,circuit:2},{metal:6,circuit:3},{metal:9,circuit:4},{metal:12,circuit:6},
  ];
  const RADAR_RANGE=[95,170,260,360,480,620];
  const GUN=[0,1,2,3,4,5].map(level=>({
    damage:5+level*1.4,rate:5+level*.9,range:360+level*38,spread:.035-level*.004,
  }));
  const MISSILE=[0,1,2,3,4,5].map(level=>({
    damage:32+level*9,cooldown:4.5-level*.48,range:470+level*72,speed:285+level*18,
  }));
  const STEALTH=[.9,.8,.7,.6,.5,.38];
  const GENERATOR=[0,.35,.52,.70,.90,1.12];
  const COOLING=[9,12,15,18,21,24];
  const ROLL_HEAT_BURST=[18,16,14,12,10,8];
  const ROLL_HEAT_RATE=[24,21,18,15,12,9];
  const TYPES={
    f84:{name:'F-84 雷电喷气',asset:'f84',hp:50,speed:108,radius:17,detectRange:330,attackRange:300,preferred:190,damage:4,rate:1.15,height:56},
    f86:{name:'F-86 佩刀',asset:'f86',hp:62,speed:145,radius:16,detectRange:390,attackRange:340,preferred:240,damage:5,rate:1.35,height:54},
    b29:{name:'B-29 超级堡垒',asset:'b29',hp:145,speed:68,radius:28,detectRange:470,attackRange:380,preferred:360,damage:7,rate:.7,height:82,missile:true},
  };
  const AIRFIELD_EXCLUDE=new Set(['plaza','library','canteen2']);
  const safeZones=Array.from(AIRFIELD_EXCLUDE,id=>{
    const island=Sky.byId[id],margin=64;
    return {island,left:island.x-margin,right:island.x+island.width+margin,
      top:island.y-margin,bottom:island.y+island.height+margin};
  });
  const safeZoneAt=(point,r=0)=>safeZones.find(z=>point.x>=z.left-r&&point.x<=z.right+r&&
    point.y>=z.top-r&&point.y<=z.bottom+r);
  const enemyLimit=game=>[0,0,1,2,4,4][game.p.bed]||0;
  const freeSlots=game=>Math.max(0,enemyLimit(game)-game.airEnemies.filter(e=>!e.dead).length);
  const reinforcementDelay=game=>game.p.bed<=2?24:game.p.bed===3?15:9;

  // Clip the complete movement segment, including fast shots that cross a corner in one tick.
  function barrierContact(x,y,dx,dy,r) {
    let first=Infinity;
    for(const z of safeZones) {
      const left=z.left-r,right=z.right+r,top=z.top-r,bottom=z.bottom+r;
      if((!dx&&(x<left||x>right))||(!dy&&(y<top||y>bottom)))continue;
      const ax=dx?(left-x)/dx:-Infinity,bx=dx?(right-x)/dx:Infinity;
      const ay=dy?(top-y)/dy:-Infinity,by=dy?(bottom-y)/dy:Infinity;
      const enter=Math.max(0,Math.min(ax,bx),Math.min(ay,by));
      if(enter<=Math.min(1,Math.max(ax,bx),Math.max(ay,by)))first=Math.min(first,enter);
    }
    return first;
  }
  // Transient presentation state belongs to the firing entity and expires on game time.
  const fireCues=new WeakMap();
  function emitFireCue(game,origin,effect) {
    const cues=fireCues.get(origin)||{};
    if(effect.kind==='muzzle')effect.attackSprite=(origin===game.p?'beijingOne':origin.asset||'beijingFive')+'Attack';
    cues[effect.kind]=effect;
    fireCues.set(origin,cues);
    game.airEffects.push(effect);
  }

  function attackFrame(origin,now) {
    const cues=fireCues.get(origin);
    if(!cues)return -1;
    const gun=now-(cues.muzzle?.start??-Infinity);
    const release=now-(cues['missile-launch']?.start??-Infinity);
    // When both fire together, show the flash before the slower release and recovery.
    if(gun>=0&&gun<.16&&(gun<.08||release<0||release>=.36))
      return Math.min(3,Math.floor(gun/.04));
    if(release>=0&&release<.36)return 4+Math.min(3,Math.floor(release/.09));
    return -1;
  }

  function active(game) {
    return game.state==='play'&&!game.inside&&game.p.bed>=2;
  }
  function baseSystems(){return {radar:0,gun:0,missile:0,stealth:0,generator:0,cooling:0};}
  function owners(game) {
    const list=[{id:'player',name:Sky.vehicleName(game),platform:game.p.bed,systems:game.p.airSystems}];
    const count=game.p.bed>=4?2:game.p.bed>=3?1:0;
    for(let i=0;i<count;i++)list.push({
      id:'wingman-'+i,name:`北京五号 ${i?'B':'A'}`,platform:2,
      systems:game.p.wingmanSystems[i],
    });
    return list;
  }
  function owner(game,id) {
    return owners(game).find(item=>item.id===id)||null;
  }
  function available(game,part) {
    return Boolean(PARTS[part]&&game.p.bed>=PARTS[part].unlock);
  }
  function upgradeCost(part,level) {
    const base=UPGRADES[Math.max(0,Math.min(4,level))]||UPGRADES[4];
    if(part==='generator')return {metal:base.metal,plastic:base.circuit*2,circuit:base.circuit};
    if(part==='cooling')return {metal:base.metal,plastic:base.circuit*2};
    if(part==='gun')return {metal:base.metal+1,plastic:base.circuit+1};
    if(part==='missile')return {metal:base.metal+2,circuit:base.circuit,ticket:base.circuit};
    if(part==='stealth')return {plastic:base.metal,circuit:base.circuit};
    return {...base};
  }
  function upgrade(game,ownerId,part) {
    const target=owner(game,ownerId),definition=PARTS[part];
    if(!target||!definition||((part==='generator'||part==='cooling')&&target.id!=='player')||
      !available(game,part)||game.land?.id!=='plaza')return false;
    const level=target.systems[part]||0;
    if(level>=definition.max)return false;
    const price=upgradeCost(part,level);
    if(!Sky.progress.pay(game.p,price))return false;
    target.systems[part]=level+1;
    game.pulse(`${target.name} · ${definition.name}提升至 Lv${level+1}`);
    game.sound(680,.12,.025);
    game.save();
    return true;
  }
  function radarRange(level){return RADAR_RANGE[Math.max(0,Math.min(5,level||0))];}
  function gunStats(level){return GUN[Math.max(0,Math.min(5,level||0))];}
  function missileStats(level){return MISSILE[Math.max(0,Math.min(5,level||0))];}
  function stealthFactor(level){return STEALTH[Math.max(0,Math.min(5,level||0))];}
  function generatorRate(level){return GENERATOR[Math.max(0,Math.min(5,level||0))];}
  function coolingRate(level){return COOLING[Math.max(0,Math.min(5,level||0))];}
  function rollHeatBurst(level){return ROLL_HEAT_BURST[Math.max(0,Math.min(5,level||0))];}
  function rollHeatRate(level){return ROLL_HEAT_RATE[Math.max(0,Math.min(5,level||0))];}
  function radarSources(game) {
    const sources=[{
      x:game.p.x,y:game.p.y,range:radarRange(game.p.airSystems?.radar||0),
      owner:'main',label:'主机雷达',
    }];
    for(const wm of game.wingmen||[]) {
      if(wm.disabledUntil>game.elapsed||wm.hp<=0)continue;
      const systems=game.p.wingmanSystems?.[wm.index]||baseSystems();
      sources.push({
        x:wm.x,y:wm.y,range:radarRange(systems.radar||0),
        owner:wm.id,label:`僚机 ${wm.id==='wingman-a'?'A':'B'}`,
      });
    }
    return sources;
  }
  function hostiles(game) {
    if(game.isBoss)return Sky.combat.targets(game);
    return [
      ...(game.airEnemies||[]).filter(enemy=>!enemy.dead),
      ...(game.airfields||[]).filter(field=>!field.dead&&!field.destroyed),
    ];
  }

  function spawnPoint(game,index) {
    const p=game.p,dir=Math.hypot(p.vx,p.vy)>8?{x:p.vx,y:p.vy}:{x:p.fx||1,y:p.fy||0};
    const d=Math.hypot(dir.x,dir.y)||1;
    const side=index%2?-1:1;
    const x=Sky.clamp(p.x+dir.x/d*470-dir.y/d*side*140,40,Sky.WORLD.width-40);
    const y=Sky.clamp(p.y+dir.y/d*470+dir.x/d*side*140,40,Sky.WORLD.height-40);
    if(!Sky.map.islandAt(x,y)&&!safeZoneAt({x,y},28))return {x,y};
    let best=null;
    for(const node of game.nodes.air)if(!safeZoneAt(node,28)&&!Sky.map.islandAt(node.x,node.y)&&
      (!best||Sky.distance(node,{x,y})<Sky.distance(best,{x,y})))best=node;
    return best;
  }

  function randomFieldPosition(island,fields=[],ignoreId=null) {
    const margin=36;
    const sides=[
      {x:island.x+island.width+margin,y:island.cy},
      {x:island.x-margin,y:island.cy},
      {x:island.cx,y:island.y-margin},
      {x:island.cx,y:island.y+island.height+margin},
    ];
    const clear=point=>{
      if(safeZoneAt(point,35))return false;
      if(point.x<20||point.y<20||point.x>Sky.WORLD.width-20||point.y>Sky.WORLD.height-20)return false;
      for(const dx of [-26,0,26])for(const dy of [-12,0,12])if(Sky.map.islandAt(point.x+dx,point.y+dy))return false;
      return true;
    };
    for(let index=sides.length-1;index>0;index--) {
      const swap=Math.floor(Math.random()*(index+1));
      [sides[index],sides[swap]]=[sides[swap],sides[index]];
    }
    const candidates=sides.filter(clear);
    if(!candidates.length)return null;
    for(let index=candidates.length-1;index>0;index--) {
      const swap=Math.floor(Math.random()*(index+1));
      [candidates[index],candidates[swap]]=[candidates[swap],candidates[index]];
    }
    const others=fields.filter(field=>field.id!==ignoreId&&!field.destroyed);
    if(!others.length)return candidates[0];
    let best=candidates[0],bestDistance=-1;
    for(const point of candidates) {
      const nearest=Math.min(...others.map(field=>Math.hypot(point.x-field.x,point.y-field.y)));
      if(nearest>74)return point;
      if(nearest>bestDistance){best=point;bestDistance=nearest;}
    }
    return best;
  }

  function createAirfields(game) {
    if(game.airfields?.length)return game.airfields;
    game.airfields=[];
    const islands=Sky.islands.filter(island=>!AIRFIELD_EXCLUDE.has(island.id));
    for(const [index,island] of islands.entries()) {
      const point=randomFieldPosition(island,game.airfields);
      if(!point)continue;
      const level=Math.max(1,Math.min(3,game.p.card||1));
      const maxHp=180+level*70;
      game.airfields.push({
        id:'airfield-'+island.id,island,name:island.name+'外场',x:point.x,y:point.y,
        localX:point.x-island.x,localY:point.y-island.y,discovered:false,detectedUntil:0,
        nextSpawn:game.elapsed+3+Math.random()*7,level,capacity:1+Math.floor(level/2),kind:'airfield',
        radius:35,hp:maxHp,maxHp,dead:false,destroyed:false,hitAt:0,alert:true,
        respawnAt:0,
      });
    }
    return game.airfields;
  }

  function syncAirfields(game) {
    for(const field of game.airfields||[]) {
      if(field.destroyed&&game.elapsed>=field.respawnAt) {
        const point=randomFieldPosition(field.island,game.airfields,field.id);
        if(point) {
          field.localX=point.x-field.island.x;
          field.localY=point.y-field.island.y;
          field.dead=false;
          field.destroyed=false;
          field.discovered=false;
          field.detectedUntil=0;
          field.level=Math.max(1,Math.min(3,game.p.card));
          field.maxHp=180+field.level*70;
          field.hp=field.maxHp;
          field.nextSpawn=game.elapsed+3+Math.random()*6;
        }
      }
      field.x=field.island.x+field.localX;
      field.y=field.island.y+field.localY;
    }
  }

  function createEnemy(game,type,index,at=null,field=null) {
    const definition=TYPES[type];
    at||=spawnPoint(game,index);
    const level=field?Math.max(1,game.p.card):1;
    const scale=1+(level-1)*.16;
    return {
      id:`air-${game.airWave.count}-${index}`,type,name:definition.name,...definition,
      x:at.x,y:at.y,vx:0,vy:0,fx:-1,fy:0,hp:Math.round(definition.hp*scale),maxHp:Math.round(definition.hp*scale),
      damage:definition.damage*(1+(level-1)*.12),level,airfield:field?.id||null,
      alert:false,detectedUntil:0,hitAt:0,nextGun:game.elapsed+1.2+index*.35,
      nextMissile:game.elapsed+3.5,detectAt:0,patrolAngle:Math.random()*Math.PI*2,
      target:null,targetAt:0,lastSeenAt:0,lostAt:0,aiPhase:'approach',phaseUntil:0,
      burstLeft:0,role:'patrol',flankSide:index%2?-1:1,createdAt:game.elapsed,
      anchor:{x:at.x,y:at.y},dead:false,
    };
  }
  function spawnWave(game) {
    const field=game.airfields.find(field=>field.discovered)||game.airfields[0];
    if(!field)return;
    spawnField(game,field);
  }
  function spawnFromField(game,field) {
    const card=Math.max(1,Math.min(3,game.p.card));
    const type=card>=3&&(field.spawnCount||0)%3===2?'b29':card>=2?'f86':'f84';
    const count=(field.spawnCount||0)+1;
    const at={x:field.x,y:field.y+(count%3-1)*28};
    if(safeZoneAt(at,TYPES[type].radius))at.y=field.y;
    if(safeZoneAt(at,TYPES[type].radius))return false;
    game.airWave.count++;
    field.spawnCount=count;
    const enemy=createEnemy(game,type,count,at,field);
    game.airEnemies.push(enemy);
    return true;
  }
  function spawnField(game,field) {
    if(field.dead||field.destroyed||safeZoneAt(game.p)||game.elapsed<game.airWave.next||!freeSlots(game))return false;
    const nextLevel=Math.max(1,Math.min(3,game.p.card));
    if(field.level!==nextLevel) {
      const ratio=field.maxHp>0?Sky.clamp(field.hp/field.maxHp,0,1):1;
      field.level=nextLevel;
      field.maxHp=180+nextLevel*70;
      field.hp=Math.max(1,Math.round(field.maxHp*ratio));
    }
    field.capacity=1+Math.floor(field.level/2);
    const alive=game.airEnemies.filter(enemy=>!enemy.dead&&enemy.airfield===field.id).length;
    if(alive>=field.capacity)return false;
    if(game.elapsed>=field.nextSpawn&&spawnFromField(game,field)) {
      game.airWave.next=game.elapsed+reinforcementDelay(game);
      const interval=Math.max(8,26-field.level*4);
      field.nextSpawn=game.elapsed+interval*(.82+Math.random()*.36);
      return true;
    }
    return false;
  }
  function spawn(game,type,count=1) {
    if(!TYPES[type]||!active(game))return 0;
    const allowed=Math.min(count,freeSlots(game));
    let added=0;
    for(;added<allowed;added++) {
      const at=spawnPoint(game,added);
      if(!at)break;
      game.airWave.count++;
      game.airEnemies.push(createEnemy(game,type,added,at));
    }
    return added;
  }

  function refreshDetection(game) {
    const t=game.elapsed,sources=radarSources(game);
    for(const enemy of game.airEnemies) {
      const detected=sources.some(source=>Sky.distance(source,enemy)<=source.range+enemy.radius);
      if(detected)enemy.detectedUntil=Math.max(enemy.detectedUntil,t+.35);
    }
    for(const field of game.airfields||[]) {
      const detected=sources.some(source=>Sky.distance(source,field)<=source.range+28);
      if(detected) {
        field.discovered=true;
        field.detectedUntil=Math.max(field.detectedUntil,t+.35);
      }
    }
    const visible=hostiles(game).filter(target=>target.detectedUntil>t);
    const stats=missileStats(game.p.airSystems.missile||0);
    if(!game.airLock||game.airLock.dead||game.airLock.detectedUntil<=t)game.airLock=null;
    if(!game.airLock) {
      game.airLock=visible.filter(enemy=>Sky.distance(game.p,enemy)<=stats.range)
        .sort((a,b)=>Sky.distance(game.p,a)-Sky.distance(game.p,b))[0]||null;
    }
  }

  function fireGun(game,source,enemy=false) {
    if(enemy)return;
    const systems=source==='player'?game.p.airSystems:game.p.wingmanSystems[source.index]||baseSystems();
    let stats=gunStats(systems.gun||0),t=game.elapsed;
    if(source!=='player')stats={
      ...stats,damage:stats.damage*.65,rate:stats.rate*.68,
      range:stats.range*.9,spread:Math.max(.045,stats.spread+.018),
    };
    if(source==='player') {
      if(game.p.bed<2||(game.airCooldown?.gun||0)>t)return false;
      game.airCooldown||={};
      game.airCooldown.gun=t+1/stats.rate;
    } else {
      if((source.airGunAt||0)>t)return false;
      source.airGunAt=t+1/(stats.rate*.8);
    }
    const origin=source==='player'?game.p:source;
    const moving=Math.hypot(origin.vx||0,origin.vy||0)>5;
    const dx=moving?origin.vx:origin.fx??1,dy=moving?origin.vy:origin.fy??0;
    const jitter=(Math.random()-.5)*stats.spread;
    const nose=Math.atan2(dy,dx),angle=nose+jitter;
    game.airShots.push({
      kind:'bullet',enemy:false,source,owner:source==='player'?'player':source.id,
      x:origin.x+Math.cos(angle)*18,y:origin.y+Math.sin(angle)*18,
      dx:Math.cos(angle),dy:Math.sin(angle),speed:760,travel:0,range:stats.range,
      damage:stats.damage,radius:3,
    });
    emitFireCue(game,origin,{
      kind:'muzzle',enemy:false,x:origin.x+Math.cos(nose)*18,y:origin.y+Math.sin(nose)*18,
      angle:nose,start:t,until:t+.09,
    });
    if(source==='player')game.combatSound('gun');
    return true;
  }

  function fireMissile(game,source,enemy=false) {
    if(enemy)return false;
    const systems=source==='player'?game.p.airSystems:game.p.wingmanSystems[source.index]||baseSystems();
    if(game.p.bed<3)return false;
    let stats=missileStats(systems.missile||0),t=game.elapsed;
    if(source!=='player')stats={
      ...stats,damage:stats.damage*.72,cooldown:stats.cooldown*1.4,range:stats.range*.9,
    };
    const cooldown=source==='player'?(game.airCooldown?.missile||0):(source.airMissileAt||0);
    if(cooldown>t)return false;
    if(source==='player')game.airCooldown.missile=t+stats.cooldown;
    else source.airMissileAt=t+stats.cooldown*1.25;
    const origin=source==='player'?game.p:source;
    let target=source==='player'?game.airLock:null;
    if(!target) {
      target=hostiles(game).filter(enemy=>(game.isBoss||enemy.detectedUntil>t)&&
        Sky.distance(origin,enemy)<=stats.range).sort((a,b)=>Sky.distance(origin,a)-Sky.distance(origin,b))[0];
    }
    if(!target) {
      if(source==='player'&&t>(game.airCooldown?.notice||0)) {
        game.airCooldown.notice=t+1.2;
        game.pulse('雷达没有可锁定的目标','warn');
      }
      return false;
    }
    const dx=target.x-origin.x,dy=target.y-origin.y,d=Math.hypot(dx,dy)||1;
    game.airShots.push({
      kind:'missile',enemy:false,source,owner:source==='player'?'player':source.id,target,
      x:origin.x+dx/d*20,y:origin.y+dy/d*20,dx:dx/d,dy:dy/d,speed:stats.speed,travel:0,
      range:stats.range*1.8,damage:stats.damage,radius:6,turn:3.25,
    });
    emitFireCue(game,origin,{
      kind:'missile-launch',enemy:false,x:origin.x+dx/d*20,y:origin.y+dy/d*20,
      dx:dx/d,dy:dy/d,angle:Math.atan2(dy,dx),start:t,until:t+.34,
    });
    game.combatSound('missile');
    return true;
  }

  function attack(game,button) {
    if(!active(game)&&!(game.isBoss&&game.p.aboard))return false;
    if(button===0)return fireGun(game,'player');
    if(button===2)return fireMissile(game,'player');
    return false;
  }

  const AI={comms:700,targetLock:5.2,separation:76,gunSpeed:520};
  const angleDelta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
  function enemyTargets(game) {
    return [
      ...(!game.inside&&(game.p.hp===undefined||game.p.hp>0)?[game.p]:[]),
      ...(game.wingmen||[]).filter(wm=>wm.hp>0&&wm.disabledUntil<=game.elapsed),
    ].filter(target=>!safeZoneAt(target));
  }
  function targetHeading(target) {
    const speed=Math.hypot(target.vx||0,target.vy||0);
    return speed>5?Math.atan2(target.vy,target.vx):Math.atan2(target.fy??0,target.fx??1);
  }
  function interceptAngle(origin,target,speed) {
    let time=0,angle=Math.atan2(target.y-origin.y,target.x-origin.x);
    for(let i=0;i<3;i++) {
      const px=target.x+(target.vx||0)*time,py=target.y+(target.vy||0)*time;
      angle=Math.atan2(py-origin.y,px-origin.x);
      time=Math.hypot(px-origin.x,py-origin.y)/speed;
    }
    return angle;
  }
  function targetAvailable(game,target) {
    if(!target||safeZoneAt(target))return false;
    if(target===game.p)return !game.inside&&(target.hp===undefined||target.hp>0);
    return target.hp>0&&target.disabledUntil<=game.elapsed;
  }
  function enemyTarget(game,enemy) {
    if(targetAvailable(game,enemy.target))return enemy.target;
    return enemyTargets(game).sort((a,b)=>Sky.distance(enemy,a)-Sky.distance(enemy,b))[0]||null;
  }

  function coordinateEnemies(game) {
    const targets=enemyTargets(game);
    if(!targets.length) {
      for(const enemy of game.airEnemies) {
        enemy.alert=false;enemy.target=null;enemy.burstLeft=0;enemy.aiPhase='approach';
      }
      return;
    }
    const groups=new Map();
    for(const enemy of game.airEnemies.filter(item=>!item.dead)) {
      const key=enemy.airfield||enemy.squadId||'free';
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(enemy);
    }
    for(const group of groups.values()) {
      group.sort((a,b)=>(a.createdAt||0)-(b.createdAt||0)||String(a.id).localeCompare(String(b.id)));
      const fighters=group.filter(enemy=>enemy.type!=='b29');
      fighters.forEach((enemy,index)=>{
        enemy.role=index===0?'leader':index===1?'wing':index===2||index%2===0?'pincer':'flank';
        enemy.flankSide=index%2?1:-1;
      });
      for(const enemy of group)if(enemy.type==='b29') {
        enemy.role='artillery';
        enemy.flankSide=1;
      }
      for(const enemy of group) {
        const playerStealth=stealthFactor(game.p.airSystems?.stealth||0);
        if(game.elapsed<enemy.detectAt)continue;
        enemy.detectAt=game.elapsed+.72+Math.random()*.45;
        let sighted=null,best=Infinity;
        for(const target of targets) {
          const d=Sky.distance(enemy,target);
          const range=enemy.detectRange*(target===game.p?playerStealth:1);
          if(d<=range&&d<best&&Math.random()<Sky.clamp(.3+(1-d/range)*.68,.3,.98)) {
            sighted=target;
            best=d;
          }
        }
        if(sighted) {
          enemy.alert=true;
          enemy.lastSeenAt=game.elapsed;
          enemy.lostAt=0;
        } else if(enemy.alert) {
          const detected=targets.some(target=>{
            const range=enemy.detectRange*(target===game.p?playerStealth:1);
            return Sky.distance(enemy,target)<=range*1.45;
          });
          if(detected)enemy.lostAt=0;
          else if(!enemy.lostAt)enemy.lostAt=game.elapsed;
          else if(game.elapsed-enemy.lostAt>3.5) {
            enemy.alert=false;
            enemy.target=null;
            enemy.lostAt=0;
          }
        }
      }
      // A flight shares a contact with nearby members even when only one has radar contact.
      const spotters=group.filter(enemy=>enemy.alert&&enemy.lastSeenAt>=game.elapsed-1.1);
      for(const enemy of group) {
        if(enemy.alert||!spotters.length)continue;
        const spotter=spotters.find(item=>Sky.distance(enemy,item)<=AI.comms);
        if(spotter) {
          enemy.alert=true;
          enemy.lastSeenAt=game.elapsed;
          enemy.target=null;
          enemy.targetAt=game.elapsed;
        }
      }
      const assigned=new Map();
      const rank={leader:0,artillery:1,wing:2,flank:3,pincer:4};
      const aware=group.filter(enemy=>enemy.alert).sort((a,b)=>(rank[a.role]??9)-(rank[b.role]??9));
      for(const enemy of aware) {
        const current=enemy.target;
        if(targetAvailable(game,current)&&game.elapsed-enemy.targetAt<AI.targetLock&&
          Sky.distance(enemy,current)<enemy.detectRange*2.2) {
          assigned.set(current,(assigned.get(current)||0)+1);
          continue;
        }
        let best=null,bestScore=Infinity;
        for(const target of targets) {
          const distance=Sky.distance(enemy,target),used=assigned.get(target)||0;
          let score=distance*.5+used*310+Math.random()*36;
          if(enemy.role==='leader'&&target===game.p)score-=170;
          if(enemy.role==='artillery'&&target===game.p)score-=95;
          if(enemy.role==='wing'&&target!==game.p)score-=105;
          if(enemy.role==='pincer')score-=used*70;
          if(score<bestScore){best=target;bestScore=score;}
        }
        if(best&&best!==current) {
          enemy.aiPhase='approach';
          enemy.phaseUntil=0;
          enemy.burstLeft=0;
        }
        enemy.target=best||null;
        enemy.targetAt=game.elapsed;
        if(best)assigned.set(best,(assigned.get(best)||0)+1);
      }
    }
  }

  function enemyGun(game,enemy,target=enemyTarget(game,enemy)) {
    const aim=interceptAngle(enemy,target,AI.gunSpeed);
    const spread=.018+Math.min(.035,Sky.distance(enemy,target)/9000);
    const nose=aim+(Math.random()-.5)*spread;
    const dx=Math.cos(nose),dy=Math.sin(nose);
    const speed=Math.hypot(enemy.vx,enemy.vy)||enemy.speed*.65;
    enemy.vx=dx*speed;
    enemy.vy=dy*speed;
    enemy.fx=dx;
    enemy.fy=dy;
    game.airShots.push({
      kind:'bullet',enemy:true,source:enemy,x:enemy.x,y:enemy.y,dx,dy,
      speed:AI.gunSpeed,travel:0,range:enemy.attackRange+80,damage:enemy.damage,radius:3,
    });
    emitFireCue(game,enemy,{
      kind:'muzzle',enemy:true,x:enemy.x+dx*12,y:enemy.y+dy*12,
      angle:nose,start:game.elapsed,until:game.elapsed+.09,
    });
  }
  function enemyMissile(game,enemy,target=enemyTarget(game,enemy)) {
    const d=Sky.distance(enemy,target)||1;
    game.airShots.push({
      kind:'missile',enemy:true,source:enemy,target,x:enemy.x,y:enemy.y,
      dx:(target.x-enemy.x)/d,dy:(target.y-enemy.y)/d,speed:245,travel:0,range:720,
      damage:12,radius:7,turn:2.15,
    });
    emitFireCue(game,enemy,{
      kind:'missile-launch',enemy:true,x:enemy.x,y:enemy.y,
      dx:(target.x-enemy.x)/d,dy:(target.y-enemy.y)/d,angle:Math.atan2(target.y-enemy.y,target.x-enemy.x),
      start:game.elapsed,until:game.elapsed+.34,
    });
  }

  function steer(game,enemy,target,dt,limit) {
    const dx=target.x-enemy.x,dy=target.y-enemy.y,d=Math.hypot(dx,dy)||1;
    const speed=Math.min(limit,d*1.25),response=1-Math.exp(-dt*3.4);
    enemy.vx+=(dx/d*speed-enemy.vx)*response;
    enemy.vy+=(dy/d*speed-enemy.vy)*response;
  }

  function separateEnemy(game,enemy) {
    let pushX=0,pushY=0;
    for(const other of game.airEnemies||[]) {
      if(other===enemy||other.dead)continue;
      const dx=enemy.x-other.x,dy=enemy.y-other.y,d=Math.hypot(dx,dy);
      if(d>=AI.separation)continue;
      const weight=(AI.separation-d)/AI.separation;
      if(d<.001) {
        const angle=(enemy.flankSide||1)>0?Math.PI*.5:-Math.PI*.5;
        pushX+=Math.cos(angle)*weight*1.6;
        pushY+=Math.sin(angle)*weight*1.6;
      } else {
        pushX+=dx/d*weight;
        pushY+=dy/d*weight;
      }
    }
    enemy.vx+=pushX*enemy.speed*2.1;
    enemy.vy+=pushY*enemy.speed*2.1;
    const speed=Math.hypot(enemy.vx,enemy.vy);
    if(speed>enemy.speed) {
      enemy.vx=enemy.vx/speed*enemy.speed;
      enemy.vy=enemy.vy/speed*enemy.speed;
    }
  }

  function updateEnemy(game,enemy,dt) {
    const t=game.elapsed;
    const combatTarget=enemy.alert?enemyTarget(game,enemy):null;
    const combatDistance=combatTarget?Sky.distance(enemy,combatTarget):Infinity;
    if(combatTarget) {
      const side=enemy.flankSide||1,targetAngle=targetHeading(combatTarget);
      const role=enemy.role||'patrol';
      const standoff=enemy.type==='b29'?enemy.preferred+70:
        enemy.preferred+(role==='wing'?-22:role==='pincer'?-8:0);
      if(enemy.type!=='b29') {
        if(enemy.aiPhase==='approach'&&combatDistance<enemy.attackRange*.94) {
          enemy.aiPhase='attack';
          enemy.phaseUntil=t+1.15+Math.random()*.65;
        } else if(enemy.aiPhase==='attack'&&
          (combatDistance<enemy.preferred*.58||t>=enemy.phaseUntil)) {
          enemy.aiPhase='break';
          enemy.phaseUntil=t+.85+Math.random()*.45;
        } else if(enemy.aiPhase==='break'&&t>=enemy.phaseUntil) {
          enemy.aiPhase='approach';
        }
      }
      let desired;
      if(enemy.aiPhase==='attack'&&enemy.type!=='b29') {
        const aim=interceptAngle(enemy,combatTarget,AI.gunSpeed);
        desired={x:combatTarget.x+Math.cos(aim)*150,y:combatTarget.y+Math.sin(aim)*150};
      } else {
        const bearing=Math.atan2(enemy.y-combatTarget.y,enemy.x-combatTarget.x);
        const flank=role==='wing'?1.08:role==='pincer'?1.36:role==='artillery'?.55:.48;
        const angle=enemy.aiPhase==='break'?
          bearing+side*1.12:
          targetAngle+Math.PI+side*flank;
        desired={
          x:combatTarget.x+(combatTarget.vx||0)*.25+Math.cos(angle)*standoff,
          y:combatTarget.y+(combatTarget.vy||0)*.25+Math.sin(angle)*standoff,
        };
      }
      if(enemy.x<105)desired.x+=105-enemy.x;
      if(enemy.x>Sky.WORLD.width-105)desired.x-=enemy.x-(Sky.WORLD.width-105);
      if(enemy.y<105)desired.y+=105-enemy.y;
      if(enemy.y>Sky.WORLD.height-105)desired.y-=enemy.y-(Sky.WORLD.height-105);
      steer(game,enemy,desired,dt,enemy.speed);
      separateEnemy(game,enemy);
      const aim=interceptAngle(enemy,combatTarget,AI.gunSpeed);
      const speed=Math.hypot(enemy.vx,enemy.vy);
      const heading=speed>2?Math.atan2(enemy.vy,enemy.vx):Math.atan2(enemy.fy??0,enemy.fx??1);
      const aimError=Math.abs(angleDelta(heading,aim));
      const aligned=aimError<.155;
      if(combatDistance<enemy.attackRange&&aligned&&t>=enemy.nextGun) {
        enemyGun(game,enemy,combatTarget);
        if(!enemy.burstLeft)enemy.burstLeft=enemy.type==='f86'?3:2;
        enemy.burstLeft--;
        if(enemy.burstLeft>0)enemy.nextGun=t+.105;
        else {
          enemy.burstLeft=enemy.type==='f86'?3:2;
          enemy.nextGun=t+Math.max(.62,1.1/enemy.rate);
        }
      } else if(!aligned)enemy.burstLeft=0;
      if(enemy.missile&&combatDistance<520&&combatDistance>150&&t>=enemy.nextMissile) {
        enemyMissile(game,enemy,combatTarget);
        enemy.nextMissile=t+6.5+Math.random()*1.2;
      }
    } else {
      enemy.patrolAngle+=dt*.28;
      steer(game,enemy,{
        x:enemy.anchor.x+Math.cos(enemy.patrolAngle)*90,
        y:enemy.anchor.y+Math.sin(enemy.patrolAngle)*65,
      },dt,enemy.speed*.42);
    }
    const dx=enemy.vx*dt,dy=enemy.vy*dt;
    const contact=barrierContact(enemy.x,enemy.y,dx,dy,enemy.radius);
    const travel=Math.min(1,Math.max(0,contact-.0001));
    enemy.x=Sky.clamp(enemy.x+dx*travel,20,Sky.WORLD.width-20);
    enemy.y=Sky.clamp(enemy.y+dy*travel,20,Sky.WORLD.height-20);
    if(travel<1){enemy.vx=0;enemy.vy=0;}
    const speed=Math.hypot(enemy.vx,enemy.vy);
    if(speed>2){enemy.fx=enemy.vx/speed;enemy.fy=enemy.vy/speed;}
  }

  function rewardKill(game,enemy) {
    enemy.dead=true;
    game.airWave.next=Math.max(game.airWave.next,game.elapsed+reinforcementDelay(game));
    game.p.airKills=(game.p.airKills||0)+1;
    const level=Math.max(1,enemy.level||1);
    const rewards=enemy.type==='b29'?
      {metal:2,circuit:1,ticket:1}:
      enemy.type==='f86'?{metal:1+level-1,circuit:1}:
        {plastic:1,metal:1+level-1};
    for(const [type,amount] of Object.entries(rewards))game.p.stock[type]=(game.p.stock[type]||0)+amount;
    if(rewards.plastic)game.p.totalPlastic=(game.p.totalPlastic||0)+rewards.plastic;
    game.salvage=game.salvage||[];
    const salvageReward=enemy.type==='b29'?{type:'circuit',amount:2}:
      enemy.type==='f86'?{type:'circuit',amount:1}:{type:'metal',amount:1};
    const angle=game.salvage.length*1.73;
    game.salvage.push({
      kind:'salvage',x:enemy.x+Math.cos(angle)*18,y:enemy.y+Math.sin(angle)*18,
      ...salvageReward,ready:game.elapsed,expiresAt:game.elapsed+25,source:enemy.name,
    });
    const summary=Object.entries(rewards).map(([type,amount])=>`${Sky.resources[type].name}×${amount}`).join(' · ');
    game.pulse(`击落${enemy.name} · 获得 ${summary} · 残骸可搜刮 25 秒`);
  }
  function hitTarget(game,target,damage,kind) {
    if(target.dead)return;
    target.hp=Math.max(0,target.hp-damage);
    target.alert=true;
    target.hitAt=game.elapsed+.13;
    target.detectedUntil=Math.max(target.detectedUntil,game.elapsed+3);
    game.airEffects=game.airEffects||[];
    game.airEffects.push({kind:'impact',enemy:false,x:target.x,y:target.y,start:game.elapsed,until:game.elapsed+.24});
    game.combatSound(target.hp<=0||kind==='missile'?'explosion':'metalHit');
    if(target.hp>0)return;
    target.dead=true;
    if(target.kind==='airfield') {
      target.destroyed=true;
      target.respawnAt=game.elapsed+45+Math.random()*35;
      game.pulse(`机场已摧毁 · ${Math.ceil(target.respawnAt-game.elapsed)} 秒后随机重建`);
      game.gain(Math.random()<.45?'circuit':'metal',2,'摧毁敌机场');
    } else rewardKill(game,target);
  }
  function hitPlayer(game,damage) {
    game.hitPlayer(damage,damage>8?6:3);
    game.airEffects=game.airEffects||[];
    game.airEffects.push({kind:'impact',enemy:true,x:game.p.x,y:game.p.y,start:game.elapsed,until:game.elapsed+.28});
  }
  function hitWingman(game,wm,damage) {
    if(wm.hp<=0||wm.disabledUntil>game.elapsed)return;
    wm.hp=Math.max(0,wm.hp-damage);
    wm.hitAt=game.elapsed+.2;
    game.airEffects=game.airEffects||[];
    game.airEffects.push({kind:'impact',enemy:true,x:wm.x,y:wm.y,start:game.elapsed,until:game.elapsed+.24});
    if(wm.hp<=0) {
      wm.disabledUntil=game.elapsed+18;
      wm.mode='disabled';
      game.pulse(`僚机 ${wm.id==='wingman-a'?'A':'B'} 受损，18 秒后归队`,'warn');
      game.flash=.2;
    }
  }

  function segmentDistance(x0,y0,x1,y1,target) {
    const dx=x1-x0,dy=y1-y0;
    const at=Sky.clamp(((target.x-x0)*dx+(target.y-y0)*dy)/Math.max(.0001,dx*dx+dy*dy),0,1);
    return Math.hypot(target.x-x0-dx*at,target.y-y0-dy*at);
  }

  function updateShots(game,dt) {
    const t=game.elapsed;
    game.airShots=game.airShots.filter(shot=>{
      if(shot.target) {
        const target=shot.target;
        if(shot.enemy&&safeZoneAt(target))return false;
        if(target.dead||target.hp<=0||target.hp===0)return false;
        const dx=target.x-shot.x,dy=target.y-shot.y,d=Math.hypot(dx,dy)||1;
        const turn=shot.turn*dt;
        const sx=shot.dx+dx/d*turn,sy=shot.dy+dy/d*turn,n=Math.hypot(sx,sy)||1;
        shot.dx=sx/n;shot.dy=sy/n;
      }
      const step=shot.speed*dt;
      const nx=shot.x+shot.dx*step,ny=shot.y+shot.dy*step;
      shot.travel+=step;
      if(shot.enemy) {
        const contact=barrierContact(shot.x,shot.y,nx-shot.x,ny-shot.y,shot.radius||0);
        if(contact===0)return false;
        const extent=Math.min(1,contact);
        const endX=shot.x+(nx-shot.x)*extent,endY=shot.y+(ny-shot.y)*extent;
        const targets=shot.kind==='missile'&&shot.target?[shot.target]:[game.p,...(game.wingmen||[])];
        for(const target of targets) {
          if(safeZoneAt(target))continue;
          if(target===game.p) {
            if(!game.inside&&game.p.invulnerable<=t&&segmentDistance(shot.x,shot.y,endX,endY,target)<=13) {
              hitPlayer(game,shot.damage);
              return false;
            }
          } else if(target.hp>0&&target.disabledUntil<=t&&segmentDistance(shot.x,shot.y,endX,endY,target)<=13) {
            hitWingman(game,target,shot.damage);
            return false;
          }
        }
        if(contact<=1)return false;
      } else {
        for(const enemy of hostiles(game)) {
          if(enemy.dead)continue;
          const d=segmentDistance(shot.x,shot.y,nx,ny,enemy);
          if(d<=enemy.radius+shot.radius) {
            if(game.isBoss) {
              let damage=shot.damage;
              if(enemy.boss&&shot.owner!=='player'&&enemy.hp<=damage)damage=Math.max(0,enemy.hp-1);
              if(damage>0) {
                Sky.combat.strike(game,enemy,damage);
                game.combatSound(shot.kind==='missile'?'explosion':'metalHit');
              }
              if(enemy.boss&&enemy.hp<=1&&!game.finalShotNotice) {
                game.finalShotNotice=true;
                game.music?.play('final');
                game.pulse('探照灯停在你身上 · 最后一步必须自己完成','warn');
              }
            } else hitTarget(game,enemy,shot.damage,shot.kind);
            return false;
          }
        }
      }
      shot.x=nx;shot.y=ny;
      return shot.travel<shot.range;
    });
  }

  function wingmanCombat(game) {
    const t=game.elapsed;
    for(const wm of game.wingmen||[]) {
      if(wm.disabledUntil>t||wm.hp<=0||wm.order!=='attack'||wm.mode==='evade'||!hostiles(game).length)continue;
      const systems=game.p.wingmanSystems[wm.index]||baseSystems();
      const acquisition=game.isBoss?Math.max(radarRange(systems.radar||0),260):radarRange(systems.radar||0);
      const candidates=hostiles(game).filter(enemy=>
        Sky.distance(wm,enemy)<=acquisition+enemy.radius);
      if(!candidates.length)continue;
      const target=candidates.sort((a,b)=>Sky.distance(wm,a)-Sky.distance(wm,b))[0];
      const savedLock=game.airLock;
      game.airLock=target;
      const gun=gunStats(systems.gun||0);
      const dx=target.x-wm.x,dy=target.y-wm.y,d=Math.hypot(dx,dy)||1;
      const aligned=Math.abs((wm.fx||1)*(dx/d)+(wm.fy||0)*(dy/d))>.92;
      if(aligned&&Sky.distance(wm,target)<=gun.range*.9)fireGun(game,wm);
      if(aligned&&game.p.bed>=3&&Sky.distance(wm,target)<=missileStats(systems.missile||0).range*.9)fireMissile(game,wm);
      game.airLock=savedLock;
    }
  }

  function updateProjectiles(game,dt) {
    updateShots(game,dt);
    game.airEffects=game.airEffects.filter(effect=>effect.until>game.elapsed);
  }

  function update(game,dt) {
    game.airShots=game.airShots||[];
    game.airEffects=game.airEffects||[];
    game.airEnemies=game.airEnemies||[];
    game.airCooldown=game.airCooldown||{};
    createAirfields(game);
    syncAirfields(game);
    if(game.state!=='play'||game.p.bed<2) {
      game.airEnemies=[];game.airShots=[];game.airEffects=[];game.airLock=null;
      return;
    }
    if(game.inside)return;
    refreshDetection(game);
    if(!safeZoneAt(game.p)&&game.elapsed>=game.airWave.next) {
      // Retire distant patrols so a quiet airfield across the map cannot occupy all the slots.
      game.airEnemies=game.airEnemies.filter(enemy=>Sky.distance(enemy,game.p)<=1550||
        (game.wingmen||[]).some(wm=>wm.hp>0&&Sky.distance(enemy,wm)<=600));
      if(freeSlots(game)) {
        const nearby=game.airfields.filter(field=>Sky.distance(game.p,field)<=1150);
        nearby.sort((a,b)=>Sky.distance(game.p,a)-Sky.distance(game.p,b));
        for(const field of nearby)if(spawnField(game,field))break;
      }
    }
    coordinateEnemies(game);
    for(const enemy of game.airEnemies)updateEnemy(game,enemy,dt);
    refreshDetection(game);
    wingmanCombat(game);
    updateProjectiles(game,dt);
    game.airEnemies=game.airEnemies.filter(enemy=>!enemy.dead);
    game.salvage=(game.salvage||[]).filter(node=>!node.taken&&node.expiresAt>game.elapsed);
  }

  function status(game) {
    if(game.p.bed<2||game.inside||game.isBoss)return null;
    const systems=game.p.airSystems;
    const contacts=hostiles(game).filter(enemy=>enemy.detectedUntil>game.elapsed);
    return {
      contacts:contacts.length,
      lock:game.airLock,
      airfields:(game.airfields||[]).filter(field=>field.discovered&&!field.destroyed).length,
      radar:systems.radar||0,
      gun:systems.gun||0,
      generator:generatorRate(systems.generator||0),
      cooling:systems.cooling||0,
      missile:game.p.bed>=3?(systems.missile||0):null,
      stealth:game.p.bed>=4?(systems.stealth||0):null,
      gunCooldown:Math.max(0,(game.airCooldown?.gun||0)-game.elapsed),
      missileCooldown:Math.max(0,(game.airCooldown?.missile||0)-game.elapsed),
    };
  }

  Sky.airCombat={PARTS,RADAR_RANGE,PARTS_UPGRADES:UPGRADES,TYPES,safeZones,safeZoneAt,enemyLimit,active,owners,owner,available,upgradeCost,upgrade,hostiles,attackFrame,
    radarRange,radarSources,gunStats,missileStats,stealthFactor,generatorRate,coolingRate,rollHeatBurst,rollHeatRate,attack,fireGun,fireMissile,wingmanCombat,updateProjectiles,createAirfields,syncAirfields,spawnField,spawn,update,status};
})();
