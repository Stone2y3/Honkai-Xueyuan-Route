'use strict';

// Dimensions are ground-plane world units, relative to the island origin.
(() => {
  const standard=[15.5,15,69,54];
  const plans=new Map();
  const mainWing={library:2,main_hall:3,teach_4:1,new_main:6,gym:1};
  const radius=6,epsilon=1e-6;
  function plan(island) {
    if (plans.has(island.id)) return plans.get(island.id);
    const parts=Sky.campus.blocks[island.id]||[[...standard,island.name]];
    const boxes=parts.map(([u,v,w,h,name])=>({
      x:u*island.width/100,y:v*island.height/100,w:w*island.width/100,h:h*island.height/100,name
    }));
    plans.set(island.id,boxes);
    return boxes;
  }
  function room(i) {
    return {x:i.width*.155,y:i.height*.15,w:i.width*.69,h:i.height*.54};
  }
  const doors=new Map();
  function entries(i) {
    if(doors.has(i.id))return doors.get(i.id);
    const blocks=plan(i),primary=mainWing[i.id]||0;
    const result=[];
    for(const index of [primary,...blocks.map((_,n)=>n).filter(n=>n!==primary)]){
      const b=blocks[index];
      if(i.id==='new_main'&&!b.name)continue;
      const raw=b.name||(i.id==='family'?'家属区住宅 '+(index+1):i.name);
      const name=i.id==='new_main'?'新主楼 '+raw+' 座':raw;
      const candidates=[[b.x+b.w/2,b.y+b.h+10],[b.x+b.w/2,b.y-10],[b.x-10,b.y+b.h/2],[b.x+b.w+10,b.y+b.h/2]];
      const pt=candidates.find(([x,y])=>x>=1&&x<i.width&&y>=1&&y<i.height&&!occupied(i,i.x+x,i.y+y));
      if(pt)result.push({name,x:pt[0],y:pt[1],box:b});
    }
    doors.set(i.id,result);return result;
  }
  function door(i,inside=false,wing) {
    if (!i.building) return {x:i.cx,y:i.y+i.height*.69};
    if(!inside){const e=entries(i).find(e=>e.name===wing)||entries(i)[0];return {x:i.x+e.x,y:i.y+e.y};}
    const b=room(i);
    return {x:i.x+b.x+b.w/2,y:i.y+b.y+b.h-10};
  }
  function enter(g,wing) {
    g.inside=g.land.id;g.p.wing=wing||entries(g.land)[0].name;g.p.floor=1;
    g.shots=[];g.effects=[];
    Object.assign(g.p,door(g.land,true),{vx:0,vy:0});
  }
  function leave(g) {
    const exit=door(g.land,false,g.p.wing);
    g.inside=null;g.p.floor=1;g.p.wing=null;g.shots=[];g.effects=[];
    Object.assign(g.p,exit,{vx:0,vy:0});
  }
  function roomPoint(i,x,y,r=radius) {
    const b=room(i);
    return {x:Sky.clamp(x,i.x+b.x+r,i.x+b.x+b.w-r),y:Sky.clamp(y,i.y+b.y+r,i.y+b.y+b.h-r)};
  }
  // Sweep the player's foot box along each axis. The tangential component
  // survives contact, including when a single displacement crosses an entire wall.
  function moveStep(i,a,dx,dy,margin=radius) {
    let x=a.x,y=a.y;
    const blocks=plan(i);
    for (const b of blocks) {
      if (y<=b.y-margin+epsilon||y>=b.y+b.h+margin-epsilon) continue;
      if (dx>0&&x<=b.x-margin+epsilon) dx=Math.min(dx,b.x-margin-x);
      if (dx<0&&x>=b.x+b.w+margin-epsilon) dx=Math.max(dx,b.x+b.w+margin-x);
    }
    x+=dx;
    for (const b of blocks) {
      if (x<=b.x-margin+epsilon||x>=b.x+b.w+margin-epsilon) continue;
      if (dy>0&&y<=b.y-margin+epsilon) dy=Math.min(dy,b.y-margin-y);
      if (dy<0&&y>=b.y+b.h+margin-epsilon) dy=Math.max(dy,b.y+b.h+margin-y);
    }
    return {x,y:y+dy};
  }
  function move(i,px,py,dx,dy,margin=radius) {
    let at={x:px-i.x,y:py-i.y};
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/3));
    for(let step=0;step<steps;step++)at=moveStep(i,at,dx/steps,dy/steps,margin);
    return {x:i.x+at.x,y:i.y+at.y};
  }
  function occupied(i,x,y,margin=radius) {
    return plan(i).some(b=>x>i.x+b.x-margin+epsilon&&x<i.x+b.x+b.w+margin-epsilon&&y>i.y+b.y-margin+epsilon&&y<i.y+b.y+b.h+margin-epsilon);
  }
  function clearPoint(i,x,y,margin=radius) {
    if(!occupied(i,x,y,margin))return {x,y};
    for(const radial of [8,14,22,32,44,58,76,96]) {
      for(let index=0;index<16;index++) {
        const angle=index*Math.PI/8;
        const px=Sky.clamp(x+Math.cos(angle)*radial,i.x+margin,i.x+i.width-margin);
        const py=Sky.clamp(y+Math.sin(angle)*radial,i.y+margin,i.y+i.height-margin);
        if(!occupied(i,px,py,margin))return {x:px,y:py};
      }
    }
    return null;
  }
  function recover(g) {
    const i=g.land;
    if (!i?.building) return;
    if (g.inside===i.id) Object.assign(g.p,roomPoint(i,g.p.x,g.p.y));
    else if (occupied(i,g.p.x,g.p.y,g.p.aboard?10:radius)) {
      const clear=clearPoint(i,g.p.x,g.p.y,g.p.aboard?10:radius);
      if(clear) {
        Object.assign(g.p,clear,{vx:0,vy:0});
        g.statusWarning='撞到建筑 · 已沿最近墙面停下';
      } else Object.assign(g.p,door(i),{vx:0,vy:0});
    }
  }
  Sky.buildings={entries,plan,door,room,roomPoint,enter,leave,move,occupied,clearPoint,recover};
  Sky.door=door;
})();
