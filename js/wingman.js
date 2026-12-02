'use strict';

(() => {
  const SLOTS=[
    {x:-58,y:-52,role:'侦察'},
    {x:-58,y:55,role:'护航'},
  ];
  const count=p=>p.bed>=4?2:p.bed>=3?1:0;
  const active=game=>(game.state==='play'||game.state==='boss')&&count(game.p)>0;

  function heading(game) {
    const p=game.p,speed=Math.hypot(p.vx,p.vy);
    return speed>8?{x:p.vx/speed,y:p.vy/speed}:{x:p.fx||1,y:p.fy||0};
  }

  function slotPoint(game,index) {
    const p=game.p,dir=heading(game),slot=SLOTS[index];
    return {
      x:p.x+dir.x*slot.x-dir.y*slot.y,
      y:p.y+dir.y*slot.x+dir.x*slot.y,
    };
  }

  function create(game,index) {
    const slot=SLOTS[index],point=slotPoint(game,index);
    return {
      id:index?'wingman-b':'wingman-a',index,x:point.x,y:point.y,vx:0,vy:0,
      fx:1,fy:0,mode:'formation',order:'formation',role:slot.role,slot,
      nextScan:game.elapsed+3.5+index*3.8,scanInterval:index?12.5:9.5,
      reconUntil:0,reconTarget:null,evadeUntil:0,threat:null,
      scanUntil:0,dodges:0,lastDodge:-10,hp:75,maxHp:75,disabledUntil:0,
      holdX:point.x,holdY:point.y,attackTarget:null,cargo:null,
    };
  }

  function sync(game) {
    const wanted=active(game)?count(game.p):0;
    game.wingmen=game.wingmen||[];
    while(game.wingmen.length>wanted)game.wingmen.pop();
    while(game.wingmen.length<wanted) {
      const index=game.wingmen.length,wm=create(game,index);
      const saved=(game.savedWingmen||[]).find(item=>(item.index??(item.id==='wingman-b'?1:0))===index);
      if(saved) {
        if(Number.isFinite(saved.x))wm.x=saved.x;
        if(Number.isFinite(saved.y))wm.y=saved.y;
        if(Number.isFinite(saved.maxHp))wm.maxHp=saved.maxHp;
        if(Number.isFinite(saved.hp))wm.hp=Sky.clamp(saved.hp,0,wm.maxHp);
        if(Number.isFinite(saved.disabledUntil))wm.disabledUntil=saved.disabledUntil;
        if(['formation','avoid','recon','attack','standby','evade'].includes(saved.order))wm.order=saved.order;
        if(['formation','avoid','recon','attack','standby','evade','disabled'].includes(saved.mode))wm.mode=saved.mode;
        if(Number.isFinite(saved.holdX))wm.holdX=saved.holdX;
        if(Number.isFinite(saved.holdY))wm.holdY=saved.holdY;
        if(Number.isFinite(saved.reconUntil))wm.reconUntil=saved.reconUntil;
        if(saved.reconTarget&&Number.isFinite(saved.reconTarget.x)&&Number.isFinite(saved.reconTarget.y)) {
          wm.reconTarget={kind:saved.reconTarget.kind||'sector',x:saved.reconTarget.x,y:saved.reconTarget.y};
        }
        if(saved.cargo&&Number.isFinite(saved.cargo.at)&&Number.isFinite(saved.cargo.x)&&Number.isFinite(saved.cargo.y)) {
          wm.cargo={...saved.cargo,node:null};
        }
      }
      game.wingmen.push(wm);
    }
    game.savedWingmen=null;
  }

  function reset(game) {
    game.wingmen=[];
    game.wingmanIntel=null;
    game.scoutedResources={};
  }

  function command(game,order) {
    sync(game);
    const list=game.wingmen||[],radar=Sky.airCombat.radarRange(game.p.airSystems.radar||0);
    if(!list.length) {
      game.pulse('当前载具尚未部署僚机','warn');
      return false;
    }
    if(order==='recall') {
      const outside=list.find(wm=>Sky.distance(game.p,wm)>radar);
      if(outside) {
        game.pulse(`召回失败 · ${outside.id==='wingman-a'?'A':'B'} 超出雷达范围`,'warn');
        return false;
      }
      for(const wm of list) {
        wm.order='formation';wm.mode='formation';
        wm.reconTarget=null;wm.attackTarget=null;wm.threat=null;
      }
      game.pulse('僚机已召回编队');
      return true;
    }
    if(order==='avoid') {
      for(const wm of list){wm.order='avoid';wm.mode='avoid';wm.attackTarget=null;}
      game.pulse('僚机命令 · 避战');
      return true;
    }
    if(order==='attack') {
      for(const wm of list){wm.order='attack';wm.mode='attack';wm.reconTarget=null;}
      game.pulse('僚机命令 · 进攻');
      return true;
    }
    if(order==='standby') {
      for(const wm of list) {
        wm.order='standby';wm.mode='standby';
        wm.holdX=wm.x;wm.holdY=wm.y;wm.attackTarget=null;wm.reconTarget=null;
        wm.vx=0;wm.vy=0;
      }
      game.pulse('僚机命令 · 原地待命');
      return true;
    }
    if(order==='recon') {
      for(const wm of list) {
        wm.order='recon';
        startRecon(game,wm);
      }
      game.pulse(`僚机命令 · 雷达范围内侦察（半径 ${Math.round(radar)}px）`);
      return true;
    }
    return false;
  }

  function steer(game,wm,target,dt,limit=150) {
    const dx=target.x-wm.x,dy=target.y-wm.y,d=Math.hypot(dx,dy);
    if(d<.001){wm.vx*=.8;wm.vy*=.8;return d;}
    const speed=Math.min(limit,Math.max(0,d*1.65));
    const desiredX=dx/d*speed,desiredY=dy/d*speed;
    const response=1-Math.exp(-dt*(wm.mode==='evade'?8.5:4.4));
    wm.vx+=(desiredX-wm.vx)*response;
    wm.vy+=(desiredY-wm.vy)*response;
    return d;
  }

  function addThreat(list,threat,weight) {
    if(threat&&Number.isFinite(threat.x)&&Number.isFinite(threat.y))list.push({...threat,weight});
  }

  function threats(game,wm) {
    const t=game.elapsed,found=[];
    for(const enemy of game.airEnemies||[]) {
      if(enemy.hp!==undefined&&enemy.hp<=0)continue;
      const d=Math.hypot(enemy.x-wm.x,enemy.y-wm.y);
      if(d<225&&(enemy.attackUntil>t||enemy.attacking||d<155))addThreat(found,enemy,1-d/225);
    }
    for(const shot of [...(game.shots||[]),...(game.airShots||[])]) {
      if(!shot.enemy)continue;
      const sx=shot.vx??shot.dx*(shot.speed||0),sy=shot.vy??shot.dy*(shot.speed||0);
      const rx=wm.x-shot.x,ry=wm.y-shot.y,v2=sx*sx+sy*sy;
      if(v2<1)continue;
      const hit=Math.max(0,Math.min(1.35,(rx*sx+ry*sy)/v2));
      if(hit<=0)continue;
      const cx=shot.x+sx*hit,cy=shot.y+sy*hit;
      const d=Math.hypot(wm.x-cx,wm.y-cy);
      if(d<68)addThreat(found,{x:shot.x,y:shot.y,dx:shot.dx,dy:shot.dy},1-d/68);
    }
    if(game.isBoss&&game.boss&&['warn','dash'].includes(game.boss.phase)) {
      const d=Sky.distance(wm,game.boss);
      if(d<220)addThreat(found,game.boss,1-d/220);
    }
    return found.sort((a,b)=>b.weight-a.weight);
  }

  function evadeTarget(game,wm,threat) {
    let dx=wm.x-threat.x,dy=wm.y-threat.y,d=Math.hypot(dx,dy);
    if(d<1){
      dx=-(threat.dy||0);dy=threat.dx||1;d=Math.hypot(dx,dy)||1;
    }
    const side=wm.index?1:-1;
    const px=-dy/d*side,py=dx/d*side;
    const fromPlayer=heading(game);
    return {
      x:wm.x+dx/d*115+px*82+fromPlayer.x*38,
      y:wm.y+dy/d*115+py*82+fromPlayer.y*38,
    };
  }

  function reconTarget(game,wm) {
    const range=Sky.airCombat.radarRange(game.p.airSystems.radar||0);
    const enemies=(game.airEnemies||[]).filter(enemy=>(enemy.hp===undefined||enemy.hp>0)&&
      Sky.distance(game.p,enemy)<=range).sort((a,b)=>Sky.distance(game.p,a)-Sky.distance(game.p,b));
    if(enemies.length)return {kind:'enemy',x:enemies[0].x,y:enemies[0].y,ref:enemies[0]};

    const nodes=game.nodes.air.filter(node=>Sky.map.available(node,game)&&
      !(node.scoutedUntil>game.elapsed)&&Sky.distance(game.p,node)>40&&Sky.distance(game.p,node)<=range);
    if(nodes.length) {
      const dir=heading(game);
      nodes.sort((a,b)=>{
        const da=(a.x-game.p.x)*dir.x+(a.y-game.p.y)*dir.y;
        const db=(b.x-game.p.x)*dir.x+(b.y-game.p.y)*dir.y;
        return (Sky.distance(game.p,a)-da*.35)-(Sky.distance(game.p,b)-db*.35);
      });
      const node=nodes[0];
      return {kind:'supply',x:node.x,y:node.y,ref:node};
    }

    const dir=heading(game),side=wm.index?1:-1,forward=Math.max(36,range*.7);
    return {
      kind:'sector',
      x:Sky.clamp(game.p.x+dir.x*forward-dir.y*side*range*.28,0,Sky.WORLD.width),
      y:Sky.clamp(game.p.y+dir.y*forward+dir.x*side*range*.28,0,Sky.WORLD.height),
    };
  }

  function startRecon(game,wm) {
    const target=reconTarget(game,wm);
    wm.mode='recon';
    wm.reconTarget=target;
    wm.reconUntil=game.elapsed+5.4;
    wm.nextScan=game.elapsed+wm.scanInterval;
  }

  function completeRecon(game,wm) {
    const t=game.elapsed,target=wm.reconTarget;
    if(!target)return;
    const foundNodes=[];
    for(const node of game.nodes.air) {
      if(!Sky.map.available(node,game)||Sky.distance(target,node)>185)continue;
      node.scoutedUntil=t+18;
      game.scoutedResources[node.x+','+node.y]=t+18;
      foundNodes.push(node);
    }
    const foundEnemies=[];
    for(const enemy of game.airEnemies||[]) {
      if((enemy.hp!==undefined&&enemy.hp<=0)||Sky.distance(target,enemy)>245)continue;
      enemy.scoutedUntil=t+18;
      foundEnemies.push(enemy);
    }
    const cargoNode=foundNodes.find(node=>node.type==='circuit')||foundNodes[0];
    if(!foundEnemies.length&&cargoNode&&!wm.cargo) {
      cargoNode.reservedByWingman=t+12;
      cargoNode.ready=Math.max(cargoNode.ready,t+12);
      wm.cargo={
        node:cargoNode,x:cargoNode.x,y:cargoNode.y,type:cargoNode.type,amount:cargoNode.amount,
        at:t+8,
      };
    }
    const wind=Sky.map.windAt(target.x,target.y);
    let short='未发现可用目标',text='前方空域暂时安全';
    if(foundEnemies.length) {
      short=`发现敌机 ${foundEnemies.length}`;
      text=`僚机${wm.index+1}侦察到敌机方位，已标出规避航线`;
    } else if(foundNodes.length) {
      short=`发现补给 ${foundNodes.length}`;
      text=wm.cargo?
        `僚机${wm.index+1}标出了 ${foundNodes.length} 个补给点，正在带回${Sky.resources[wm.cargo.type].name}`:
        `僚机${wm.index+1}在前方标出了 ${foundNodes.length} 个补给点`;
    } else if(wind.gale) {
      short='发现强风区';
      text=`僚机${wm.index+1}侦察到强风区，建议绕行`;
    } else if(wind.turbulence) {
      short='发现乱流区';
      text=`僚机${wm.index+1}侦察到乱流区，建议减速通过`;
    }
    game.wingmanIntel={short,text,x:target.x,y:target.y,until:t+5.5};
    wm.scanUntil=t+1.3;
    wm.mode='formation';
    wm.order='formation';
    wm.reconTarget=null;
    game.sound(720,.1,.022);
  }

  function deliverCargo(game,wm) {
    const cargo=wm.cargo;
    if(!cargo||game.elapsed<cargo.at)return;
    const node=cargo.node||game.nodes.air.find(item=>
      item.x===cargo.x&&item.y===cargo.y&&item.type===cargo.type);
    if(node) {
      node.reservedByWingman=0;
      node.ready=game.elapsed+node.cooldown;
    }
    game.gain(cargo.type,cargo.amount,`僚机 ${wm.id==='wingman-a'?'A':'B'} 带回补给`);
    wm.cargo=null;
  }

  function step(game,wm,dt) {
    const t=game.elapsed;
    if(wm.disabledUntil>t)return;
    if(wm.hp<=0) {
      wm.hp=wm.maxHp;
      wm.mode='formation';
      wm.disabledUntil=0;
      game.pulse(`僚机 ${wm.id==='wingman-a'?'A':'B'} 已修复并返回编队`);
    }
    deliverCargo(game,wm);
    const threat=threats(game,wm)[0];
    if(threat&&t>=wm.lastDodge+.65) {
      wm.mode='evade';
      wm.threat=threat;
      wm.evadeUntil=t+.72;
      wm.lastDodge=t;
      wm.dodges++;
    }
    if(wm.mode==='evade'&&(t>=wm.evadeUntil||!wm.threat)) {
      wm.mode=wm.order||'formation';
      wm.threat=null;
    }
    if(wm.mode==='recon') {
      const target=wm.reconTarget;
      const radar=Sky.airCombat.radarRange(game.p.airSystems.radar||0);
      if(!target||t>=wm.reconUntil||Sky.distance(wm,target)<24||
        Sky.distance(game.p,target)>radar+12)completeRecon(game,wm);
    }
    if(wm.order==='standby'&&wm.mode!=='evade') {
      wm.mode='standby';
      wm.vx*=Math.exp(-dt*9);
      wm.vy*=Math.exp(-dt*9);
      wm.x=Sky.clamp(wm.x+wm.vx*dt,-80,Sky.WORLD.width+80);
      wm.y=Sky.clamp(wm.y+wm.vy*dt,-80,Sky.WORLD.height+80);
      return;
    }

    let target=wm.mode==='evade'&&wm.threat?evadeTarget(game,wm,wm.threat):
      wm.mode==='recon'&&wm.reconTarget?wm.reconTarget:null;
    if(!target&&wm.order==='attack'&&wm.mode!=='evade') {
      const radar=Sky.airCombat.radarRange(game.p.airSystems.radar||0);
      const candidates=Sky.airCombat.hostiles(game).filter(enemy=>(game.isBoss||enemy.detectedUntil>t)&&
        Sky.distance(game.p,enemy)<=radar+180);
      wm.attackTarget=candidates.sort((a,b)=>Sky.distance(wm,a)-Sky.distance(wm,b))[0]||null;
      if(wm.attackTarget) {
        const orbit=t*.45+wm.index*Math.PI;
        target={
          x:wm.attackTarget.x+Math.cos(orbit)*135,
          y:wm.attackTarget.y+Math.sin(orbit)*135,
        };
      }
    }
    if(!target) {
      if(game.inside)target={x:wm.holdX,y:wm.holdY};
      else {
        target=slotPoint(game,wm.index);
        wm.holdX=target.x;wm.holdY=target.y;
      }
    }
    if(wm.mode!=='evade'&&wm.mode!=='recon')wm.mode=wm.order||'formation';
    const distance=steer(game,wm,target,dt,
      wm.mode==='evade'?190:wm.mode==='recon'?145:wm.order==='attack'?160:145);
    if((wm.mode==='formation'||wm.mode==='avoid')&&distance>520) {
      wm.x+= (game.p.x-wm.x)*Math.min(1,dt*.8);
      wm.y+= (game.p.y-wm.y)*Math.min(1,dt*.8);
    }
    const minX=game.isBoss?24:-80,maxX=game.isBoss?Sky.boss.arena.width-24:Sky.WORLD.width+80;
    const minY=game.isBoss?24:-80,maxY=game.isBoss?Sky.boss.arena.height-24:Sky.WORLD.height+80;
    wm.x=Sky.clamp(wm.x+wm.vx*dt,minX,maxX);
    wm.y=Sky.clamp(wm.y+wm.vy*dt,minY,maxY);
    const speed=Math.hypot(wm.vx,wm.vy);
    if(speed>2){wm.fx=wm.vx/speed;wm.fy=wm.vy/speed;}
  }

  function update(game,dt) {
    sync(game);
    for(const wm of game.wingmen)step(game,wm,dt);
  }

  function label(wm,game) {
    if(wm.disabledUntil>game.elapsed||wm.hp<=0)return '失能';
    if(wm.mode==='evade')return '规避';
    if(wm.cargo)return '运货';
    if(wm.mode==='recon')return '侦察';
    if(wm.order==='standby')return '待命';
    if(wm.order==='attack')return '进攻';
    if(wm.order==='avoid')return '避战';
    return '编队';
  }

  function commandLabel(wm) {
    return {formation:'编队',avoid:'避战',recon:'侦察',attack:'进攻',standby:'待命'}[wm.order]||'编队';
  }

  function status(game) {
    const list=game.wingmen||[];
    if(!list.length)return '';
    const ready=list.filter(wm=>wm.disabledUntil<=game.elapsed&&wm.hp>0).length;
    if(ready<list.length)return `${ready}/${list.length} 架僚机可战`;
    if(game.wingmanIntel?.until>game.elapsed)return `${list.length} 架僚机 · ${game.wingmanIntel.short}`;
    if(list.some(wm=>wm.mode==='evade'))return `${list.length} 架僚机 · 自主规避`;
    const states=[...new Set(list.map(wm=>label(wm,game)))];
    return `${list.length} 架僚机 · ${states.join(' / ')}`;
  }

  Sky.wingman={SLOTS,count,active,reset,sync,update,command,label,commandLabel,status,slotPoint,threats};
})();
