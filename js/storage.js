'use strict';

(() => {
  const saveKey='buaa_sky_xueyuanlu_v1';
  const leaderboardKey='buaa_sky_leaderboard_v1';
  const settingsKey='buaa_sky_settings_v1';
  const layoutVersion=4;
  // Before the campus-reference redesign, layout 3 padded these layout-2 bounds by one tile.
  const formerTiles={"plaza":[90,53,102,59],"library":[91,41,101,47],"green":[60,34,74,44],"dorm_south":[59,53,77,58],"dorm_north":[57,22,73,30],"family":[21,45,33,73],"stadium":[56,93,72,102],"heyi":[48,63,58,69],"gym":[97,91,107,98],"north_canteen":[46,10,58,17],"main_hall":[112,32,128,45],"teach_1":[126,53,132,58],"teach_2":[109,53,115,58],"teach_3":[126,21,132,25],"teach_4":[109,21,115,25],"canteen2":[77,67,87,74],"museum":[112,65,120,71],"concert":[124,73,131,79],"new_main":[117,91,139,106],"gate_e":[143,36,148,41],"gate_e3":[144,101,149,106],"gate_ne":[144,79,149,84]};
  const originalTiles={
    plaza:[46,31,58,37], library:[42,22,52,28], green:[26,23,40,33],
    dorm_south:[19,35,31,41], dorm_north:[10,12,26,20], family:[4,22,16,50],
    stadium:[22,45,38,54], heyi:[22,56,32,62], gym:[40,56,50,63],
    north_canteen:[40,2,52,9], main_hall:[62,18,76,31],
    teach_1:[78,25,84,30], teach_2:[54,25,59,29], teach_3:[54,12,59,16], teach_4:[78,11,84,15],
    canteen2:[60,33,70,40], museum:[72,33,79,39], concert:[83,33,89,39],
    new_main:[62,43,84,58], gate_e:[91,14,96,19], gate_e3:[91,28,96,33], gate_ne:[91,42,96,47],
  };

  function migrateLayout(record) {
    const player={...record.p};
    if ((record.layout||1)<3 && Number.isFinite(player.energy)) player.energy/=2;
    const groundNodes=Sky.islands.reduce((count,land)=>count+land.loot.length,0);
    const next={...record,layout:layoutVersion,p:player,nodes:record.nodes?.slice(0,groundNodes)};
    const x=player.x/32, y=player.y/32;
    const source=(record.layout||1)>=2?formerTiles:originalTiles;
    const pad=record.layout===3?1:0;
    let nearest;
    for (const [id,bounds] of Object.entries(source)) {
      const [left,top,right,bottom]=[bounds[0]-pad,bounds[1]-pad,bounds[2]+pad,bounds[3]+pad];
      const on=x>=left&&x<right&&y>=top&&y<bottom;
      const distance=Math.hypot(x-Sky.clamp(x,left,right),y-Sky.clamp(y,top,bottom));
      if (!nearest||distance<nearest.distance||on) nearest={id,left,top,right,bottom,distance,on};
      if (on) break;
    }
    const island=Sky.byId[nearest.id];
    // Landed saves retain their room position. An old airborne position has no matching air lane.
    const u=nearest.on?(x-nearest.left)/(nearest.right-nearest.left):.5;
    const v=nearest.on?(y-nearest.top)/(nearest.bottom-nearest.top):.5;
    const offsetX=island.dx||0, offsetY=island.dy||0;
    const inside=nearest.on&&record.inside===island.id?island.id:null;
    Object.assign(player,{x:island.x-offsetX+island.width*u,y:island.y-offsetY+island.height*v,wall:false});
    return {...next,inside};
  }

  function load(key,fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  }
  function write(key,value) {
    try { localStorage.setItem(key,JSON.stringify(value)); return true; }
    catch { return false; }
  }
  function saved() {
    const record=load(saveKey,null);
    if (record?.version!==1||!Number.isFinite(record.elapsed)||!record.p?.stock||
        !Number.isFinite(record.p.x)||!Number.isFinite(record.p.y)) return null;
    return record.layout===layoutVersion ? record : migrateLayout(record);
  }
  function save(game) {
    if (game.sandbox || game.isBoss || game.state==='menu' || game.state==='result') return false;
    return write(saveKey,{
      version:1,layout:layoutVersion,
      p:{...game.p,x:game.p.x-(game.land?.dx||0),y:game.p.y-(game.land?.dy||0)},
      elapsed:game.elapsed,lastQuit:Date.now(),demoSupply:game.demoSupply,nextAirSpawn:game.airWave.next,
      nodes:game.nodes.all.map(n=>n.ready),
      loot:game.loot,
      salvage:(game.salvage||[]).map(node=>({
        kind:'salvage',x:node.x,y:node.y,type:node.type,amount:node.amount,
        ready:node.ready,expiresAt:node.expiresAt,source:node.source,
      })),
      airfields:(game.airfields||[]).map(field=>({
        id:field.id,discovered:field.discovered,destroyed:field.destroyed,
        respawnAt:field.respawnAt,localX:field.localX,localY:field.localY,
        hp:field.hp,maxHp:field.maxHp,level:field.level,capacity:field.capacity,
        nextSpawn:field.nextSpawn,spawnCount:field.spawnCount||0,
      })),
      wingmen:(game.wingmen||[]).map(wm=>({
        id:wm.id,index:wm.index,x:wm.x,y:wm.y,hp:wm.hp,maxHp:wm.maxHp,
        disabledUntil:wm.disabledUntil,order:wm.order,mode:wm.mode,
        holdX:wm.holdX,holdY:wm.holdY,reconUntil:wm.reconUntil,
        cargo:wm.cargo?{x:wm.cargo.x,y:wm.cargo.y,type:wm.cargo.type,amount:wm.cargo.amount,at:wm.cargo.at}:null,
        reconTarget:wm.reconTarget?{
          kind:wm.reconTarget.kind,x:wm.reconTarget.x,y:wm.reconTarget.y,
        }:null,
      })),
      events:{...game.events,shifted:[]}, inside:game.inside,
    });
  }
  function scores() {
    const list=load(leaderboardKey,[]);
    return Array.isArray(list)?list.filter(entry=>Number.isFinite(entry?.score)).slice(0,10):[];
  }
  function record(result) {
    const list=scores();
    list.push(result);
    list.sort((a,b)=>b.score-a.score||a.seconds-b.seconds);
    write(leaderboardKey,list.slice(0,10));
    return list.slice(0,10);
  }
  Sky.storage={saved,save,scores,record,settings:()=>load(settingsKey,{}),preferences:value=>write(settingsKey,value)};
})();
