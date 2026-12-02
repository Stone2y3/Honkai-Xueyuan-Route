'use strict';

(() => {
  const {distance,map,SMALL_ENEMY_SCALE}=Sky;
  const MONSTER_SCALE=2/3;
  const BITE_RANGE=56;
  const MAIN_RESPAWN=16;
  const MAIN_FLOORS={
    '主楼:2':'code',
    '主北楼:3':'algebra',
    '主南楼:4':'analysis',
  };
  const types={
    student:{name:'蓝白学生',hp:40,speed:100,reach:38,damage:8,wind:.32,cooldown:1.25,radius:13,color:'#5a88b3'},
    code:{name:'程序设计书怪',hp:90,speed:114,reach:165,damage:13,shotDamage:7,wind:.47,cooldown:1.15,radius:21*MONSTER_SCALE,color:'#b3e572',symbols:'01010',ink:'#a6e763'},
    algebra:{name:'高等代数书怪',hp:125,speed:74,reach:185,damage:14,shotDamage:9,wind:.62,cooldown:1.7,radius:22*MONSTER_SCALE,color:'#a8a0ff',symbols:'αβγδθλμπσφω',ink:'#6379ed'},
    analysis:{name:'数学分析书怪',hp:105,speed:88,reach:164,damage:16,shotDamage:10,wind:.78,cooldown:1.35,radius:20*MONSTER_SCALE,color:'#82d9ff',symbols:'∫∫∫∫∫',ink:'#91d9ff'},
    rifle:{name:'步枪守卫',hp:80,speed:82,reach:245,damage:9,shotDamage:9,wind:.58,cooldown:1.55,radius:13,color:'#c7b173'},
    sock:{name:'袜子怪物',hp:100,speed:106,reach:BITE_RANGE,damage:15,wind:.52,cooldown:1.25,radius:15,color:'#da777b'},
  };

  function scope(game) {
    if (!game.land||game.isBoss||Sky.flight.isAirborne(game)) return null;
    return game.inside?`${game.land.id}:${game.p.wing}:${game.p.floor}`:game.land.id;
  }

  function visible(game) {
    const here=scope(game);
    return here?game.creatures.filter(unit=>unit.scope===here):[];
  }

  function place(game,id,options={}) {
    const type=types[id], here=scope(game), island=game.land;
    if (!type||!here||island.id==='concert'||game.creatures.length>=24) return null;
    const {p}=game;
    const radius=type.radius*SMALL_ENEMY_SCALE;
    const occupied=point=>visible(game).some(unit=>unit.hp>0&&distance(unit,point)<Math.max(48,unit.radius+radius));
    for (const gap of [85,110,65]) {
      for (const offset of [0,1,2,3,4,5,6,7]) {
        const angle=offset*Math.PI/4;
        const point={x:p.x+Math.cos(angle)*gap,y:p.y+Math.sin(angle)*gap};
        if (game.inside) Object.assign(point,Sky.buildings.roomPoint(island,point.x,point.y,12));
        if (distance(p,point)<42||map.islandAt(point.x,point.y)!==island||occupied(point)
          ||!game.inside&&island.building&&Sky.buildings.occupied(island,point.x,point.y)) continue;
        const unit={...type,...point,id,radius,site:island,scope:here,maxHp:type.hp,stun:0,burn:0,hit:0,
          phase:'idle',symbolIndex:0,until:game.elapsed+.25,facing:point.x>p.x?-1:1};
        if (options.mainEncounter) unit.mainEncounter=true;
        game.creatures.push(unit);
        return unit;
      }
    }
    return null;
  }

  function spawn(game,id) {
    if (!game.sandbox) return false;
    return Boolean(place(game,id));
  }

  function mainEncounterActive(game) {
    if(game.land?.id!=='main_hall'||game.inside!=='main_hall')return false;
    const puzzle=Sky.progress.mainPuzzleState(game.p);
    return !puzzle.solved&&Sky.progress.currentTimeClue(game)?.id==='flight-log';
  }

  function mainEncounterType(game) {
    if(!mainEncounterActive(game))return null;
    const floor=`${game.p.wing}:${game.p.floor}`;
    if(floor==='主楼:1') {
      const count=Sky.progress.mainPuzzleState(game.p).fragments.length;
      return ['code','algebra','analysis'][Math.min(count,2)];
    }
    return MAIN_FLOORS[floor]||null;
  }

  function updateMainEncounter(game,t) {
    if(!mainEncounterActive(game)) {
      if(game.land?.id==='main_hall'&&game.inside==='main_hall') {
        game.creatures=game.creatures.filter(unit=>!unit.mainEncounter);
      }
      return;
    }
    const here=scope(game),type=mainEncounterType(game);
    if(!here||!type)return;
    game.mainEncounter ||= {};
    const units=visible(game).filter(unit=>unit.mainEncounter);
    const alive=units.filter(unit=>unit.hp>0);
    if(units.length&&!alive.length&&!(game.mainEncounter[here]>t)) {
      game.mainEncounter[here]=t+MAIN_RESPAWN;
    }
    if(alive.length||units.length||t<(game.mainEncounter[here]||0))return;
    const unit=place(game,type,{mainEncounter:true});
    if(unit)game.pulse(`主楼档案受到干扰 · ${unit.name}`,'warn');
  }

  function mainGuard(game) {
    return visible(game).find(unit=>unit.mainEncounter&&unit.hp>0)||null;
  }

  function treasureNodeScene(game,node) {
    if(!node?.guarded||!node.island||node.island!==game.land)return null;
    if(node.island.building&&game.inside!==node.island.id)return null;
    if(!node.island.building&&game.inside)return null;
    return scope(game);
  }

  function treasureGuardAlive(game,node,here=scope(game)) {
    return game.creatures.some(unit=>unit.treasureNode===node&&unit.scope===here&&unit.hp>0);
  }

  function updateTreasureGuards(game,t) {
    for(const node of game.nodes.ground) {
      const here=treasureNodeScene(game,node);
      if(!here||!Sky.map.available(node,game))continue;
      const units=game.creatures.filter(unit=>unit.treasureNode===node&&unit.scope===here);
      const alive=units.filter(unit=>unit.hp>0);
      for(const unit of units) {
        if(unit.hp>0||unit.treasureCooldown)continue;
        unit.treasureCooldown=true;
        node.guardReadyAt=node.guardReadyAt||{};
        node.guardReadyAt[here]=t+10;
      }
      if(alive.length||t<((node.guardReadyAt||{})[here]||0))continue;
      const type=types[node.guardType||'rifle'],at=Sky.map.location(node);
      let point={x:at.x+34,y:at.y+8};
      if(game.inside)point=Sky.buildings.roomPoint(game.land,point.x,point.y,12);
      game.creatures.push({
        ...type,id:node.guardType||'rifle',...point,site:game.land,scope:here,
        maxHp:type.hp,stun:0,burn:0,hit:0,phase:'idle',symbolIndex:0,
        until:t+.25,facing:game.p.x<point.x?-1:1,treasureNode:node,
      });
      game.pulse(`守卫宝箱 · ${type.name}出现`,'warn');
    }
  }

  function move(game,unit,dx,dy) {
    const island=game.land;
    let next={x:unit.x+dx,y:unit.y+dy};
    if (game.inside) next=Sky.buildings.roomPoint(island,next.x,next.y,10);
    else if(island.building) next=Sky.buildings.move(island,unit.x,unit.y,dx,dy);
    if (map.islandAt(next.x,next.y)!==island) return;
    unit.moving=distance(unit,next)>.1;
    Object.assign(unit,next);
  }

  function attack(game,unit) {
    const {p}=game;
    if (unit.attackKind==='barrage') {
      const angle=Math.atan2(unit.target.y-unit.y,unit.target.x-unit.x);
      if(unit.id==='rifle') {
        const dx=Math.cos(angle),dy=Math.sin(angle);
        game.shots.push({x:unit.x+dx*15,y:unit.y+dy*15,dx,dy,enemy:true,creatureScope:unit.scope,
          speed:390,range:285,travel:0,power:unit.shotDamage,color:'#ffe59f',art:'rifle',radius:3});
      } else {
        for (const spread of [-.46,-.23,0,.23,.46]) {
          const dx=Math.cos(angle+spread),dy=Math.sin(angle+spread);
          const glyph=unit.symbols[unit.symbolIndex++%unit.symbols.length];
          const offset=16*SMALL_ENEMY_SCALE;
          game.shots.push({x:unit.x+dx*offset,y:unit.y+dy*offset,dx,dy,enemy:true,creatureScope:unit.scope,
            speed:235,range:240,travel:0,power:unit.shotDamage,color:unit.ink,art:'book',glyph,radius:3*SMALL_ENEMY_SCALE});
        }
      }
    } else {
      const lunges=unit.shotDamage||unit.id==='sock';
      if (lunges) {
        const d=Math.max(1,distance(unit,unit.target));
        const lunge=Math.min(15,d);
        move(game,unit,(unit.target.x-unit.x)*lunge/d,(unit.target.y-unit.y)*lunge/d);
      }
      const d=distance(p,unit);
      if (lunges?d<=BITE_RANGE:d<unit.reach) game.hitPlayer(unit.damage,0);
    }
    game.sound(160,.11,.039);
    unit.phase='attack';
    unit.until=game.elapsed+.22;
  }

  function update(game,dt) {
    const {elapsed:t,p}=game;
    game.creatures=game.creatures.filter(unit=>{
      if (unit.hp>0) return true;
      unit.downAt??=t;
      return t-unit.downAt<.8;
    });
    updateMainEncounter(game,t);
    updateTreasureGuards(game,t);
    for (const unit of visible(game)) {
      unit.moving=false;
      if (unit.hp<=0) continue;
      if (unit.stun>t) {
        unit.phase='idle';
        unit.until=t+.2;
        continue;
      }
      if (unit.phase==='warn') {
        if (unit.until<=t) attack(game,unit);
        continue;
      }
      if (unit.phase==='attack') {
        if (unit.until<=t) {unit.phase='idle';unit.until=t+unit.cooldown;}
        continue;
      }
      const d=Math.max(1,distance(p,unit));
      unit.facing=p.x<unit.x?-1:1;
      if (d<=unit.reach&&unit.until<=t) {
        unit.phase='warn';
        unit.attackKind=unit.shotDamage&&d>BITE_RANGE?'barrage':'bite';
        unit.target={x:p.x,y:p.y};
        unit.until=t+unit.wind;
      } else if (d>unit.reach*.85) {
        move(game,unit,(p.x-unit.x)*dt*unit.speed/d,(p.y-unit.y)*dt*unit.speed/d);
      }
    }
  }

  function draw(ctx,game,xy,t,indoors=false) {
    const art=Sky.art;
    for (const unit of visible(game)) {
      const [x,y]=xy(unit.x,unit.y);
      const scale=(unit.id==='student'?1:MONSTER_SCALE)*SMALL_ENEMY_SCALE;
      const baseHeight=indoors?38:31;
      const height=baseHeight*scale;
      const sock=unit.id==='sock';
      const rifle=unit.id==='rifle';
      const sheet=Sky.assets.get(rifle?'p61-soldier':sock?'sock-monster':`book-${unit.id}`);
      if (sheet) {
        const index=rifle?
          (unit.phase==='attack'?8:unit.phase==='warn'?7:unit.moving?1+Math.floor(t*10)%6:0):
          sock?sockFrame(unit,t):
            unit.hp<=0?11:unit.hit>t?10:unit.phase==='warn'?8:unit.phase==='attack'?(unit.attackKind==='bite'?9:8):unit.moving?2+Math.floor(t*10)%5:1;
        const frames=rifle?9:12;
        const w=sheet.naturalWidth/frames,h=sheet.naturalHeight;
        const width=height*w/h;
        ctx.save();
        ctx.translate(x,y);
        ctx.scale(unit.facing,1);
        ctx.imageSmoothingEnabled=false;
        ctx.drawImage(sheet,index*w,0,w,h,rifle?-width*.62:-width*.5,-height*.94,width,height);
        ctx.restore();
      } else {
        art.citizen(ctx,x,y,unit,t,unit.facing,unit.moving,baseHeight,scale);
      }
      if (unit.hp<=0) continue;
      const bar=24*scale;
      art.rect(ctx,'#2e3940',x-bar/2,y-height-2,bar,2);
      art.rect(ctx,unit.phase==='warn'?'#ffcf83':unit.color,x-bar/2,y-height-2,bar*unit.hp/unit.maxHp,2);
    }
  }

  function sockFrame(unit,t) {
    if (unit.hp<=0) return t-(unit.downAt??t)<.24?10:11;
    if (unit.hit>t) return unit.hit-t>.065?8:9;
    if (unit.phase==='warn') return 6;
    if (unit.phase==='attack') return 7;
    if (unit.moving) return 2+Math.floor(t*12)%4;
    return t%3.2<.13?1:0;
  }

  Sky.creatures={types,scope,visible,spawn,update,draw,mainGuard,treasureGuardAlive};
})();
