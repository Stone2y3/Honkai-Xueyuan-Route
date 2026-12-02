'use strict';

(() => {
  const {islands,WORLD,resources,distance,clamp,random} = Sky;
  const SAFE_CHEST_ISLANDS=new Set(['plaza','library','canteen2']);
  const width = WORLD.width / 32;
  let grid = new Uint8Array(width * (WORLD.height / 32));

  function rebuild() {
    grid.fill(0);
    for (const [index,land] of islands.entries()) {
      const [x1,y1,x2,y2] = land.tiles;
      const dx = (land.dx||0)/32, dy = (land.dy||0)/32;
      for (let y=y1+dy;y<y2+dy;y++) for (let x=x1+dx;x<x2+dx;x++) {
        if (x>=0 && x<width && y>=0 && y<WORLD.height/32) grid[y*width+x]=index+1;
      }
    }
  }
  rebuild();

  function islandAt(x,y) {
    if (x<0 || y<0 || x>=WORLD.width || y>=WORLD.height) return null;
    return islands[grid[Math.floor(y/32)*width+Math.floor(x/32)]-1] || null;
  }

  function shiftIsland(island, dx=0, dy=0) {
    island.x += dx-(island.dx||0);
    island.y += dy-(island.dy||0);
    island.cx += dx-(island.dx||0);
    island.cy += dy-(island.dy||0);
    island.dx=dx;
    island.dy=dy;
    rebuild();
  }

  function nearLand(x,y) {
    let best;
    for (const island of islands) {
      const point = {x:clamp(x,island.x+22,island.x+island.width-22),y:clamp(y,island.y+22,island.y+island.height-22)};
      const d = Math.hypot(x-point.x,y-point.y);
      if (!best || d<best.distance) best={island,...point,distance:d};
    }
    return best;
  }

  function windAt(x,y) {
    function near(id, margin) {
      const i=Sky.byId[id];
      return x>i.x-margin && y>i.y-margin && x<i.x+i.width+margin && y<i.y+i.height+margin;
    }
    const wall=Sky.eastWall;
    return {
      wall:x>=wall.x && x<wall.x+wall.width && y>=wall.y && y<wall.y+wall.height,
      gale:near('new_main',96)||near('north_canteen',100)||near('heyi',64),
      turbulence:near('stadium',96)||near('gym',120)||near('north_canteen',70),
    };
  }

  function createNodes() {
    const ground = islands.flatMap(island=>island.loot.map((type,index)=>{
      const points = island.building
        ? [[-.23,.54],[.23,.54],[-.25,.32],[.24,.34]]
        : [[-.24,.56],[.24,.54],[.1,.27]];
      const [x,y] = points[index];
      const guarded=!SAFE_CHEST_ISLANDS.has(island.id);
      return {
        island,type,localX:island.width*(.5+x),localY:island.height*y,
        amount:type==='plastic'?2:1,ready:0,cooldown:resources[type].cooldown,
        sealed:type==='circuit'&&island.id!=='library',
        hold:type==='circuit'?1.45:0,bonus:type==='circuit'?1:0,
        guarded,guardType:guarded?'rifle':null,guardReadyAt:0,
      };
    }));
    const rng=random(73258);
    const air=[];
    for (const [x1,y1,x2,y2,count] of Sky.lanes) {
      for (let index=0;index<count;index++) {
        for (let attempt=0;attempt<100;attempt++) {
          const x=Math.round((x1+(x2-x1)*rng())*32);
          const y=Math.round((y1+(y2-y1)*rng())*32);
          if (islandAt(x,y)||air.some(p=>distance(p,{x,y})<30)) continue;
          const roll=rng();
          const type=roll<.55?'plastic':roll<.77?'metal':roll<.85?'circuit':roll<.97?'energy':'item';
          air.push({
            x,y,type,amount:1,ready:0,cooldown:45,
            sealed:type==='circuit',hold:type==='circuit'?1.3:0,bonus:type==='circuit'?1:0,
          });
          break;
        }
      }
    }
    return {...{ground,air},all:ground.concat(air)};
  }

  function location(node) {
    return node.island ? {x:node.island.x+node.localX,y:node.island.y+node.localY} : node;
  }

  function available(node,game) {
    return node.ready<=game.elapsed&&!(node.reservedByWingman>game.elapsed)&&
      (node.island || !islandAt(node.x,node.y));
  }

  function hotspot(game) {
    const pool=(game?.nodes?.all||[]).filter(node=>node.type==='circuit');
    if(!pool.length)return null;
    const cycle=240,epoch=Math.floor((game.elapsed||0)/cycle);
    return {node:pool[(epoch*7+3)%pool.length],until:(epoch+1)*cycle};
  }

  Sky.map={islandAt,nearLand,windAt,createNodes,location,available,hotspot,shiftIsland};
})();
