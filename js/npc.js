'use strict';

(() => {
  const {distance,map,canteenStudents}=Sky;
  const student={name:'蓝白学生',hp:40,maxHp:40,speed:100,color:'#5a88b3',radius:13};
  const respawnDelay=12;

  function key(game) {
    const island=game.land;
    return island && game.inside===island.id && canteenStudents[island.id] &&
      game.p.card>=island.card && Sky.floors.main(game) ? island.id : null;
  }

  function status(game) {
    const id=key(game);
    if (!id) return null;
    const alive=game.enemies.filter(enemy=>enemy.key===id&&enemy.hp>0).length;
    return {size:canteenStudents[id],alive,due:game.p.canteenRespawn[id]||0};
  }

  function start(game,island) {
    const count=canteenStudents[island.id];
    const room=Sky.buildings.room(island);
    for (let index=0;index<count;index++) {
      const x=index%2===0?island.x+room.x+18:island.x+room.x+room.w-18;
      const y=island.y+room.y+room.h*(index+1)/(count+1);
      game.enemies.push({...student,x,y,island,key:island.id,variant:index%2?'B':'A',stun:0,hit:0,next:game.elapsed+1,flee:0});
    }
  }

  function defeated(game,enemy) {
    const {island}=enemy;
    if (!game.enemies.some(enemy=>enemy.island===island&&enemy.hp>0)) {
      game.p.canteenRespawn[island.id]=game.elapsed+respawnDelay;
    }
  }

  function move(enemy,x,y,speed,dt) {
    const dx=x-enemy.x,dy=y-enemy.y;
    const d=Math.hypot(dx,dy);
    if (d<1) { enemy.moving=false; return; }
    const step=Math.min(d,speed*dt);
    const point=Sky.buildings.roomPoint(enemy.island,enemy.x+dx/d*step,enemy.y+dy/d*step,10);
    enemy.moving=distance(enemy,point)>.01;
    if (enemy.moving) enemy.facing=dx<0?-1:1;
    Object.assign(enemy,point);
  }

  function sharedDocumentRead(game) {
    return (game.p.timeClues||[]).includes('shared-document')&&game.elapsed<(game.p.canteenPauseUntil||0);
  }

  function pursues(game,enemy) {
    return !sharedDocumentRead(game)&&game.p.buffs.uniform<=game.elapsed&&distance(game.p,enemy)<165;
  }

  function inCombat(game) {
    if(sharedDocumentRead(game))return false;
    const floor=key(game);
    return !!floor && game.enemies.some(enemy=>enemy.key===floor && enemy.hp>0 && !enemy.flee &&
      (pursues(game,enemy) || enemy.hit>game.elapsed || enemy.stun>game.elapsed || enemy.burn>game.elapsed));
  }

  function update(game,dt) {
    const {p,land,elapsed:t}=game;
    game.enemies=game.enemies.filter(enemy=>!enemy.flee||enemy.flee>t);
    if (!key(game)) return;
    if (!game.enemies.some(enemy=>enemy.island===land) && (p.canteenRespawn[land.id]||0)<=t) start(game,land);
    const food=game.nodes.ground.find(node=>node.island===land&&node.type==='food'&&map.available(node,game));
    const quiet=sharedDocumentRead(game);
    let quietIndex=0;
    for (const enemy of game.enemies) {
      if (enemy.island!==land) continue;
      enemy.moving=false;
      if (enemy.flee) {
        move(enemy,enemy.x>land.cx?land.x+land.width:land.x,land.y+16,175,dt);
      } else if (quiet) {
        const room=Sky.buildings.room(land);
        const slot=quietIndex++;
        const x=land.x+room.x+room.w*(.14+(slot%4)*.17);
        const y=land.y+room.y+room.h*(.34+(Math.floor(slot/4)%2)*.12);
        move(enemy,x,y,enemy.speed,dt);
        enemy.facing=p.x<enemy.x?-1:1;
        enemy.eating=0;
      } else if (enemy.stun<=t) {
        if (pursues(game,enemy)) {
          const d=distance(p,enemy);
          move(enemy,p.x,p.y,enemy.speed,dt);
          if (d<25 && enemy.next<=t) {
            game.hitPlayer(8,4);
            enemy.next=t+1.3;
          }
        } else if (food) {
          const point=map.location(food);
          move(enemy,point.x,point.y,enemy.speed,dt);
          if (distance(enemy,point)<19) {
            enemy.eating=(enemy.eating||0)+dt;
            if (enemy.eating>=1.5) {
              food.ready=t+20;
              enemy.eating=0;
            }
          } else enemy.eating=0;
        } else {
          move(enemy,land.cx+Math.cos(t*.8+enemy.x*.01)*46,land.cy+Math.sin(t*.6+enemy.y*.01)*38,enemy.speed*.35,dt);
        }
      }
    }
  }

  Sky.npc={update,defeated,key,status,inCombat};
})();
