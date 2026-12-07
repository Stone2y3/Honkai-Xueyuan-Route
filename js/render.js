'use strict';

(() => {
  const {art,map,islands,WORLD,clamp,random,SMALL_ENEMY_SCALE}=Sky;
  const {rect,poly}=art;
  const props=Sky.props,terrain=Sky.terrain;
  const FRAME={width:640,height:360};
  const CAMPUS_MAGNIFICATION=1.5;
  const BASE_ZOOM=2*CAMPUS_MAGNIFICATION;
  const DEFAULT_USER_ZOOM=1.08;
  let userZoom=DEFAULT_USER_ZOOM;
  const viewForZoom=zoom=>({width:FRAME.width*2/zoom,height:FRAME.height*2/zoom});
  const VIEW=viewForZoom(BASE_ZOOM);
  // Keep zoom continuous and align camera translation to device pixels.
  function pixelSnap(zoom,cameraX,cameraY,canvasWidth) {
    const unit=canvasWidth/FRAME.width*zoom;
    return {unit,zoom,
      cameraX:Math.round(cameraX/2*unit)*2/unit,cameraY:Math.round(cameraY/2*unit)*2/unit};
  }
  function worldZoom(game) {
    const zoom=BASE_ZOOM*userZoom;
    if (!game||game.isBoss) return zoom;
    if (Sky.flight.isAirborne(game)) return zoom*.62;
    if (!game.land) return game.p?.aboard?zoom*.62:zoom;
    const view=viewForZoom(zoom);
    const fit=Math.min(1,(view.width-20)/game.land.width,(view.height-20)/game.land.height);
    return zoom*Math.max(.5,fit);
  }
  function indoorScene(game) {
    return Boolean(game?.inside&&game?.land&&!game?.isBoss&&
      (game.state==='play'||game.state==='story'));
  }
  function setZoom(value) {
    userZoom=clamp(value,.72,1.6);
    const view=viewForZoom(BASE_ZOOM*userZoom);
    VIEW.width=view.width; VIEW.height=view.height;
    return userZoom;
  }
  // 1.5：1280 宽的画布上，停机坪贴图的每个纹理像素正好是 1 个设备像素。
  const ARENA_ZOOM=1.5;
  const ARENA_MARGIN={x:(FRAME.width-408*ARENA_ZOOM)/2,y:(FRAME.height-229*ARENA_ZOOM)/2};
  const toPixel=value=>value/2;
  // 地形格子边长（世界像素）：terrain 以 48 个世界单位为格，1 单位 = 2 世界像素。
  const CHUNK_WORLD=terrain.CHUNK*2,CHUNK_PAD_X=terrain.PAD.x*2,CHUNK_PAD_Y=terrain.PAD.y*2;

  class Renderer {
    constructor(canvas) {
      this.canvas=canvas;
      this.ctx=canvas.getContext('2d',{alpha:false});
      this.ctx.imageSmoothingEnabled=false;
      this.indoorMode=false;
      this.resize=()=>{
        const dpr=window.devicePixelRatio||1;
        const density=Math.min(dpr,2,2048/Math.max(1,canvas.clientWidth,canvas.clientHeight));
        const width=this.indoorMode?Math.max(1,Math.round(canvas.clientWidth*density)):
          Math.round(clamp(canvas.clientWidth*dpr,1280,2560)/16)*16;
        const height=this.indoorMode?Math.max(1,Math.round(canvas.clientHeight*density)):width*9/16;
        if(width!==canvas.width||height!==canvas.height){
          canvas.width=width;canvas.height=height;this.ctx.imageSmoothingEnabled=false;
        }
      };
      if (typeof ResizeObserver!=='undefined') {
        this.resizeObserver=new ResizeObserver(this.resize);
        this.resizeObserver.observe(canvas);
      }
      // 地形格子与建筑模型都按需烘焙；格子有上限，久未使用的先淘汰。
      this.chunks=new Map();
      this.models=new Map();
      this.modelPreviews=new Map();
      this.baking=new Map();
      this.baker=this.startBaker();
      this.labels=[];
      const rng=random(8002);
      this.clouds=Array.from({length:22},(_,i)=>({
        x:rng()*2650-260,y:rng()*1900-200,scale:.45+rng()*1.1,
        speed:1.2+rng()*3,opacity:.14+rng()*.2,texture:i%6,
      }));
      this.clouds.push({x:710,y:456,scale:1.65,speed:1.6,opacity:.57,texture:0});
      this.clouds.push({x:885,y:481,scale:1.25,speed:2.3,opacity:.61,texture:3});
      this.cloudNear=[4,92,38,654,172,814].map(seed=>props.sprite('cloud:'+seed,()=>props.cloudTexture(seed,false)));
      this.cloudFar=[4,92,38,654,172,814].map(seed=>props.sprite('cloudf:'+seed,()=>props.cloudTexture(seed,true)));
      this.skyClear=props.sprite('sky',()=>props.sky(false));
      this.skyStorm=props.sprite('skystorm',()=>props.sky(true));
      this.airMarks=Array.from({length:48},()=>({x:rng()*WORLD.width,y:rng()*WORLD.height,w:3+rng()*22,a:rng()*.22}));
    }

    startBaker() {
      const source=document.getElementById('world-bake-source');
      if (!source || typeof Worker==='undefined' || typeof OffscreenCanvas==='undefined') return null;
      const url=URL.createObjectURL(new Blob([source.textContent],{type:'text/javascript'}));
      try {
        const worker=new Worker(url);
        worker.onmessage=({data:{key,kind,canvas,models}})=>{
          this.baking.delete(key);
          if (kind==='model') {
            this.models.set(key,models);
            this.modelPreviews.delete(key);
          } else this.cacheChunk(key,canvas);
        };
        worker.onerror=()=>{
          worker.terminate();
          this.baker=null;
          this.baking.clear();
        };
        return worker;
      } catch {
        return null;
      } finally {
        URL.revokeObjectURL(url);
      }
    }

    queueBake(key,kind,island,args) {
      if (this.baking.has(key)) return;
      const count=Array.from(this.baking.values()).filter(value=>value===kind).length;
      if (count>=(kind==='chunk'?6:1)) return;
      this.baking.set(key,kind);
      this.baker.postMessage({key,kind,island,args});
    }

    modelsFor(island) {
      if (!island.building) return [];
      const cached=this.models.get(island.id);
      if (cached) return cached;
      const preview=this.modelPreviews.get(island.id);
      if (this.baker && this.baking.has(island.id)) return preview;
      const entries=Sky.buildings.entries(island);
      const args=Sky.buildings.plan(island).map(b=>[b,entries.some(e=>e.box===b &&
        Math.abs(e.x-b.x-b.w/2)<.01 && Math.abs(e.y-b.y-b.h-10)<.01)]);
      if (this.baker) {
        this.queueBake(island.id,'model',island,args);
        if (preview) return preview;
        const models=args.map(([box])=>Sky.architecture.preview(island,box)).sort((a,b)=>a.base-b.base);
        this.modelPreviews.set(island.id,models);
        return models;
      }
      const models=args.map(([box,entry])=>Sky.architecture.bake(island,box,entry)).sort((a,b)=>a.base-b.base);
      this.models.set(island.id,models);
      return models;
    }

    cacheChunk(key,canvas) {
      this.chunks.set(key,canvas);
      if (this.chunks.size<=240) return;
      const oldest=this.chunks.keys().next().value;
      this.chunks.get(oldest).close?.();
      this.chunks.delete(oldest);
    }

    chunk(island,inside,i,j,deadline) {
      const key=(inside?'i:':'o:')+island.id+':'+i+','+j;
      const cached=this.chunks.get(key);
      if (cached) {
        this.chunks.delete(key);
        this.chunks.set(key,cached);
        return cached;
      }
      if (this.baker) {
        this.queueBake(key,'chunk',island,[inside,i,j]);
        return null;
      }
      if (performance.now()>deadline) return null;
      const canvas=terrain.bake(island,inside,i,j);
      this.cacheChunk(key,canvas);
      return canvas;
    }

    sky(camera,t,storm) {
      const ctx=this.ctx;
      ctx.drawImage(storm?this.skyStorm:this.skyClear,0,0,640,360);
      for (const cloud of this.clouds) {
        const x=(cloud.x+t*cloud.speed*(storm?2.8:1)+500)%2650-500-camera.x*.34;
        const y=cloud.y-camera.y*.31;
        const w=192*cloud.scale,h=66*cloud.scale;
        if (x+w<0||x>640||y+h<0||y>360) continue;
        ctx.globalAlpha=cloud.opacity;
        const set=cloud.scale<.9?this.cloudFar:this.cloudNear;
        ctx.drawImage(set[cloud.texture],Math.round(x),Math.round(y),Math.round(w),Math.round(h));
      }
      ctx.globalAlpha=1;
      for (const mark of this.airMarks) {
        const x=(mark.x+t*11+300)%WORLD.width-100-camera.x*.82;
        const y=mark.y-camera.y*.72;
        if (x<0||x>FRAME.width*2||y<0||y>FRAME.height*2) continue;
        ctx.globalAlpha=mark.a;
        rect(ctx,'#ffffff',toPixel(x),toPixel(y),mark.w,1);
      }
      ctx.globalAlpha=1;
    }

    world(game,t) {
      const ctx=this.ctx,{camera,p}=game;
      const zoom=game.zoom||worldZoom(game),view=viewForZoom(zoom);
      const snap=game.pixel||{unit:zoom*this.canvas.width/FRAME.width,cameraX:camera.x,cameraY:camera.y};
      const xy=(x,y)=>[(x-snap.cameraX)/2,(y-snap.cameraY)/2];
      const sees=(x,y,w=0,h=0)=>x+w>camera.x-70&&x<camera.x+view.width+70&&y+h>camera.y-80&&y<camera.y+view.height+80;
      const deadline=performance.now()+8;
      ctx.save();
      ctx.scale(snap.unit*FRAME.width/this.canvas.width,snap.unit*FRAME.height/this.canvas.height);
      const occluding=[];
      const labels=this.labels=[];
      const signs=[];
      const near=islands.filter(i=>sees(i.x,i.y,i.width,i.height)).sort((a,b)=>a.y+a.height-b.y-b.height);
      const shadow=props.sprite('groundShadow',()=>props.groundShadow());
      for (const island of near) {
        const [x,y]=xy(island.x,island.y);
        const w=island.width/2,h=island.height/2;
        ctx.drawImage(shadow,x+10,y+h+12,w*.95+10,28);
        const inside=game.inside===island.id;
        // 可见范围内的地形格子（外扩一格），按距视野中心由近到远烘焙。
        const cols=terrain.columns(island),rows=terrain.rows(island);
        const i0=clamp(Math.floor((camera.x-CHUNK_WORLD-island.x+CHUNK_PAD_X)/CHUNK_WORLD),0,cols-1);
        const i1=clamp(Math.ceil((camera.x+view.width+CHUNK_WORLD-island.x+CHUNK_PAD_X)/CHUNK_WORLD)-1,0,cols-1);
        const j0=clamp(Math.floor((camera.y-CHUNK_WORLD-island.y+CHUNK_PAD_Y)/CHUNK_WORLD),0,rows-1);
        const j1=clamp(Math.ceil((camera.y+view.height+CHUNK_WORLD-island.y+CHUNK_PAD_Y)/CHUNK_WORLD)-1,0,rows-1);
        const cx=camera.x+view.width/2,cy=camera.y+view.height/2,wanted=[];
        for (let j=j0;j<=j1;j++) for (let i=i0;i<=i1;i++) {
          const mx=island.x-CHUNK_PAD_X+CHUNK_WORLD*(i+.5),my=island.y-CHUNK_PAD_Y+CHUNK_WORLD*(j+.5);
          wanted.push([Math.hypot(mx-cx,my-cy),i,j]);
        }
        wanted.sort((a,b)=>a[0]-b[0]);
        for (const [,i,j] of wanted) {
          const c=this.chunk(island,inside,i,j,deadline);
          const left=x-terrain.PAD.x+terrain.CHUNK*i, top=y-terrain.PAD.y+terrain.CHUNK*j;
          if (c) ctx.drawImage(c,left,top,terrain.CHUNK,terrain.CHUNK);
          else {
            ctx.save();
            ctx.beginPath();
            ctx.rect(left,top,terrain.CHUNK,terrain.CHUNK);
            ctx.clip();
            terrain.drawPreview(ctx,island,x,y);
            ctx.restore();
          }
        }
        if (game.inside!==island.id) {
          const px=(p.x-island.x)/2,py=(p.y-island.y)/2;
          for (const m of this.modelsFor(island)) {
            if (game.land===island&&px>m.x&&px<m.x+m.w&&py>m.y&&py<m.base) {
              occluding.push([m,x+m.x,y+m.y]);
            } else {
              ctx.drawImage(m.canvas,x+m.x,y+m.y,m.w,m.h);
              if (m.sign) signs.push([m,x+m.x,y+m.y,m.buf]);
            }
          }
        }
        if (game.debug) {
          ctx.strokeStyle='#ffd88f';
          ctx.strokeRect(x+.5,y+.5,w,h);
          if (island.building) {
            ctx.strokeStyle='#ffb27a';ctx.lineWidth=.8;
            const boxes=game.inside===island.id?[Sky.buildings.room(island)]:Sky.buildings.plan(island);
            for (const b of boxes) ctx.strokeRect(x+b.x/2,y+b.y/2,b.w/2,b.h/2);
            ctx.lineWidth=1;
          }
        }
      }
      if (game.debug) {
        ctx.strokeStyle='#9fd0f5';
        for (const [x1,y1,x2,y2] of Sky.lanes) {
          const [x,y]=xy(x1*32,y1*32);
          ctx.strokeRect(x+.5,y+.5,(x2-x1)*16,(y2-y1)*16);
        }
      }
      if(game.state==='play') {
        ctx.save();
        ctx.strokeStyle='#68cfae';ctx.lineWidth=1.5;ctx.setLineDash([7,5]);
        for(const zone of Sky.airCombat.safeZones){
          const [left,top]=xy(zone.left,zone.top);
          ctx.strokeRect(left,top,(zone.right-zone.left)/2,(zone.bottom-zone.top)/2);
        }
        ctx.restore();
      }
      this.meleeHint(game,xy);
      const hotspot=map.hotspot(game)?.node||null;
      for (const node of game.nodes.all) {
        const point=map.location(node);
        if (!sees(point.x,point.y,4,4)||!map.available(node,game)) continue;
        if (node.island?.building && game.inside!==node.island.id) continue;
        if(node.guarded)node.guardLocked=Sky.creatures.treasureGuardAlive(game,node,Sky.creatures.scope(game));
        const [x,y]=xy(point.x,point.y);
        art.pickup(ctx,node.type,x,y,t,!node.island,node.scoutedUntil>game.elapsed,node,hotspot===node);
      }
      for (const node of game.salvage||[]) {
        if(!sees(node.x,node.y,4,4))continue;
        const [x,y]=xy(node.x,node.y);
        art.pickup(ctx,node.type,x,y,t,true,false,node,false);
      }
      const timeClue=Sky.progress.currentTimeClue(game);
      if(timeClue&&sees(timeClue.x,timeClue.y,18,18)) {
        const [cx,cy]=xy(timeClue.x,timeClue.y);
        art.timeClue(ctx,cx,cy,t);
      }
      if(game.p.bed>=2&&!game.inside&&game.state!=='menu') {
        const radar=game.p.airSystems?.radar||0;
        const [px,py]=xy(p.x,p.y);
        if(game.p.bed>=2&&radar>0)art.radarRing(ctx,px,py,Sky.airCombat.radarRange(radar)/2,t);
        for(const field of game.airfields||[]) {
          if(field.destroyed||field.dead)continue;
          if(!sees(field.x,field.y,60,30))continue;
          const [fx,fy]=xy(field.x,field.y);
          art.airfield(ctx,field,fx,fy,t,game.elapsed);
        }
        if(game.p.bed>=2) {
          for(const enemy of game.airEnemies||[]) {
            const [ex,ey]=xy(enemy.x,enemy.y);
            art.airEnemy(ctx,enemy,ex,ey,t,game.elapsed);
            if(game.airLock===enemy)art.lockBracket(ctx,ex,ey,Math.max(14,enemy.height*.42),t);
          }
          this.airProjectiles(game,xy);
        }
      }
      for (const island of near) {
        const active=Sky.objective(game).island===island.id;
        const [x,y]=xy(island.cx,island.y+17);
        if (game.inside!==island.id) labels.push({text:island.name,x,y,active:active&&game.state!=='menu'});
        if (island.building || island.id==='plaza') {
          const door=Sky.door(island,game.inside===island.id);
          const [dx,dy]=xy(door.x,door.y);
          const color=p.card<island.card?'#e8912d':active?'#ffd88f':'#9cc9ec';
          const img=props.sprite('door:'+color,()=>props.door(color));
          ctx.drawImage(img,Math.round((dx-4.5)*3)/3,Math.round((dy+5)*3)/3-img.height/3,9,img.height/3);
          if (active&&game.state!=='menu') rect(ctx,'#ffd88f',dx,dy-8-Math.sin(t*4)*2,2,3);
          let sticker=null;
          if(island.id==='library')sticker={kind:'manual',label:'航模手册',state:p.manual?'done':'ready'};
          else if(island.kind==='food')sticker={kind:'food',label:'食堂兑换',state:p.card<island.card?'locked':'ready'};
          else if(island.id==='plaza')sticker={kind:'workshop',label:'工作台',state:'ready'};
          else if(island.id==='concert')sticker={kind:'music',label:'音乐厅入口',state:p.card<island.card?'locked':'ready'};
          else if(island.id==='main_hall'&&p.manual&&p.bench===1)sticker={kind:'workshop',label:'航模社',state:'ready'};
          if(sticker&&game.state!=='menu')art.facilitySticker(ctx,dx,dy-24,t,sticker.state,sticker.label);
        }
      }

      const [x,y]=xy(p.x,p.y);
      const airborne=Sky.flight.isAirborne(game)||game.state==='menu';
      const parked=Sky.flight.parkedAt(p);
      const drawParked=()=>{
        if (!parked||game.inside||airborne) return;
        const [bx,by]=xy(parked.x,parked.y);
        art.vehicle(ctx,game,bx,by,t,false,parked.fx,parked.fy);
      };
      const planeBehind=parked&&parked.y<=p.y;
      if (planeBehind) drawParked();
      const floorKey=Sky.npc.key(game);
      for (const enemy of game.enemies) {
        if (enemy.key!==floorKey) continue;
        const [ex,ey]=xy(enemy.x,enemy.y);
        art.citizen(ctx,ex,ey,enemy,t,enemy.facing||1,enemy.moving,enemy.height||27);
        if (enemy.hp>0) {
          const size=art.citizenSize(enemy,enemy.height||27),w=Math.max(10,size.w),top=ey-size.h-2;
          rect(ctx,'#16324f',ex-w/2,top,w,2);
          rect(ctx,enemy.stun>game.elapsed?'#ffd88f':'#ef8f7e',ex-w/2,top,w*enemy.hp/enemy.maxHp,2);
        }
      }
      Sky.loot.draw(ctx,game,xy,t);
      Sky.creatures.draw(ctx,game,xy,t);
      const card=props.sprite('card',()=>props.card()),T=terrain.T;
      for (const c of game.cards||[]) {
        if (c.key!==floorKey) continue;
        const [cx,cy]=xy(c.x,c.y);
        ctx.save();ctx.translate(cx,cy);ctx.rotate(c.spin||0);
        ctx.drawImage(card,-card.width/2/T,-card.height/2/T,card.width/T,card.height/T);
        ctx.restore();
      }
      this.effects(game,xy);
      if (Sky.flight.isAirborne(game) && game.state!=='menu') {
        const d=Math.hypot(p.vx,p.vy);
        if (d>20) for (let line=0;line<2;line++) {
          const scale=.17+line*.064;
          rect(ctx,'#ffffff',x-p.vx*scale+(line%2)*8,y-p.vy*scale+4+line*2,7-line,1);
        }
      }
      for(const wm of game.wingmen||[]) {
        const [wx,wy]=xy(wm.x,wm.y);
        art.wingman(ctx,wm,t,game.elapsed,wx,wy);
      }
      if (p.aboard||game.state==='menu') {
        const drifting=Math.hypot(p.vx,p.vy)>1;
        art.vehicle(ctx,game,x,y,t,airborne,drifting?p.vx:p.fx,drifting?p.vy:p.fy);
      } else {
        const step=game.landingStep;
        if (step?.until>game.elapsed) {
          const remaining=((step.until-game.elapsed)/.14)**2;
          this.player(game,t,xy,27,1,step.dx*remaining,step.dy*remaining);
        } else this.player(game,t,xy);
      }
      if (!planeBehind) drawParked();
      const scene=game.inside?`${game.land.id}:${p.wing}:${p.floor}`:game.land?`${game.land.id}:outside`:'air';
      const fxNow=performance.now()/1000;
      for(const effect of game.facilityFx||[]) {
        if(effect.scene!==scene)continue;
        const [fx,fy]=xy(effect.x,effect.y);
        art.facilityBurst(ctx,fx,fy,effect.kind,fxNow,effect);
      }
      ctx.globalAlpha=.58;
      for (const [m,mx,my] of occluding) {
        ctx.drawImage(m.canvas,mx,my,m.w,m.h);
        if (m.sign) signs.push([m,mx,my]);
      }
      ctx.globalAlpha=1;
      if (game.state==='play' && game.aim && game.land) {
        const [cx,cy]=xy(game.aim.x,game.aim.y);
        this.crosshair(cx,cy);
      }
      ctx.restore();
      // 文字按设备分辨率绘制：在缩放后的低分辨率画布上写字会发糊。
      this.drawText(zoom,signs);
    }

    // 岛名标签与建筑门牌：像素风边框 + 设备分辨率文字。
    drawText(zoom,signs) {
      const ctx=this.ctx,unit=this.canvas.width/FRAME.width*zoom,px=Math.max(1,Math.round(unit/terrain.T));
      ctx.save();
      ctx.setTransform(1,0,0,1,0,0);
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillStyle='#ffffff';
      for (const label of this.labels) {
        const font=Math.max(9,Math.round(8*unit));
        ctx.font='700 '+font+'px "Microsoft YaHei",system-ui,sans-serif';
        const tw=Math.ceil(ctx.measureText(label.text).width),padX=Math.round(font*.7),h=Math.round(font*1.55),w=tw+padX*2;
        const cx=label.x*unit,cy=label.y*unit;
        this.plaque(Math.round(cx-w/2),Math.round(cy-h/2),w,h,px,label.active?'#e8912d':'#1f5fd0',label.active?'#ffd88f':'#8fc0f2');
        ctx.fillStyle='#ffffff';
        ctx.fillText(label.text,cx,cy+font*.04);
      }
      // 建筑门牌的文字：牌面在模型里，文字按设备分辨率叠在上面。
      for (const [m,mx,my] of signs) {
        const s=m.sign,font=Math.max(8,Math.round(s.size*unit*.92));
        ctx.font='700 '+font+'px "Microsoft YaHei",system-ui,sans-serif';
        ctx.fillStyle='#ffffff';
        ctx.fillText(m.name,(mx+s.x)*unit,(my+s.y)*unit,s.w*unit*.9);
      }
      ctx.restore();
    }
    plaque(x,y,w,h,px,fill,shine) {
      const ctx=this.ctx;
      ctx.fillStyle='#16324f';
      ctx.fillRect(x,y+px,w,h-px*2);ctx.fillRect(x+px,y,w-px*2,h);
      ctx.fillStyle=fill;
      ctx.fillRect(x+px,y+px*2,w-px*2,h-px*4);ctx.fillRect(x+px*2,y+px,w-px*4,h-px*2);
      ctx.fillStyle=shine;
      ctx.fillRect(x+px*2,y+px*2,w-px*4,px);
    }

    meleeHint(game,xy,clip) {
      if (game.openPanel || (game.state!=='play' && game.state!=='boss')) return;
      if (game.isBoss&&game.p.aboard&&game.p.bed>=2) return;
      const swing=game.effects.findLast(e=>e.form==='swing' && e.until>game.elapsed);
      if (!swing && !game.p.slots.includes('tray')) return;

      const weapon=Sky.weapons.tray;
      const origin=swing && !swing.pending?swing:game.p;
      const dir=swing?{x:swing.dx,y:swing.dy}:Sky.combat.direction(game);
      const angle=Math.atan2(dir.y,dir.x);
      const [x,y]=xy(origin.x,origin.y);
      const [rx,ry]=xy(origin.x+weapon.range,origin.y);
      const [sx,sy]=xy(origin.x,origin.y+weapon.range);
      const targets=Sky.combat.targets(game).filter(target=>target.hp>0);
      const targetsInRange=targets.filter(target=>Sky.combat.swingTouches(
        weapon,dir,target.x-origin.x,target.y-origin.y,target.radius||14));
      const inCombat=game.isBoss||Sky.npc.inCombat(game)||targetsInRange.length>0;
      const cooldown=Math.max(0,(game.cooldowns.tray||0)-game.elapsed);
      const contact=Boolean(swing&&!swing.pending);
      const ctx=this.ctx;
      ctx.save();
      if (clip) {
        ctx.beginPath();
        ctx.rect(...clip);
        ctx.clip();
      }
      ctx.globalAlpha=inCombat?1:.48;
      ctx.beginPath();
      ctx.save();
      ctx.transform(rx-x,ry-y,sx-x,sy-y,x,y);
      ctx.moveTo(0,0);
      ctx.arc(0,0,1,angle-weapon.halfAngle,angle+weapon.halfAngle);
      ctx.closePath();
      ctx.restore();
      if(contact)ctx.globalAlpha*=clamp((swing.until-game.elapsed)/.14,0,1);
      ctx.fillStyle=contact?'rgba(145,235,255,.32)':
        cooldown>0?'rgba(100,120,128,.08)':inCombat?'rgba(91,198,244,.17)':'rgba(94,165,206,.075)';
      ctx.strokeStyle=contact?'#f3ffff':cooldown>0?'rgba(120,145,150,.62)':'#8bdaf0';
      ctx.lineWidth=contact?2.2:inCombat?1.5:1;
      ctx.fill();
      ctx.stroke();
      const edge=weapon.range*.92;
      const [ex,ey]=xy(origin.x+dir.x*edge,origin.y+dir.y*edge);
      ctx.setLineDash(inCombat?[]:[5,4]);
      ctx.lineWidth=1;
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.lineTo(ex,ey);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle=cooldown>0?'rgba(223,232,225,.7)':'#e5fbff';
      ctx.font='700 8px ui-monospace,monospace';
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(cooldown>0?`冷却 ${cooldown.toFixed(1)}s`:`近战 ${Math.round(weapon.range)}px`,ex,ey);

      for(const target of targetsInRange) {
        const [tx,ty]=xy(target.x,target.y);
        const radius=Math.max(8,(target.radius||14)*.58);
        ctx.strokeStyle=target.hit>game.elapsed?'#fff2bd':'#7ee7ff';
        ctx.lineWidth=1.5;
        ctx.beginPath();
        ctx.arc(tx,ty,radius,0,Math.PI*2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(tx-radius-4,ty);ctx.lineTo(tx-radius+1,ty);
        ctx.moveTo(tx+radius-1,ty);ctx.lineTo(tx+radius+4,ty);
        ctx.stroke();
      }
      if(game.meleeHit?.until>game.elapsed) {
        ctx.globalAlpha=clamp((game.meleeHit.until-game.elapsed)/.28,0,1);
        ctx.fillStyle='#fff2bd';
        ctx.font='800 10px "Microsoft YaHei",sans-serif';
        ctx.textAlign='center';
        ctx.fillText(`命中 ×${game.meleeHit.count}`,x,y-36);
      }
      ctx.restore();
    }

    player(game,t,xy,height=27,scale=1,offsetX=0,offsetY=0) {
      const ctx=this.ctx,p=game.p;
      const [x,y]=xy(p.x+offsetX,p.y+offsetY);
      const moving=Math.hypot(p.vx,p.vy)>10;
      const attack=game.effects.findLast(e=>e.until>game.elapsed&&(e.art==='bag'||e.form==='throw'));
      const sheet=Sky.assets.get('graduateAttacks');
      if (!attack || !sheet) return art.citizen(ctx,x,y,false,t,p.fx,moving,height,scale);

      const timing=Sky.attackFrames[attack.form];
      const age=game.elapsed-attack.start;
      const frame=age<timing.windup?0:age<timing.contact?1:age<timing.recover?2:3;
      const facing=Math.sign(attack.dx)||Math.sign(p.fx)||1;
      const h=height*scale;
      ctx.save();
      ctx.translate(x,y);
      ctx.fillStyle='#24334050';
      ctx.beginPath();
      ctx.ellipse(h*.03,h*.018,h*.19,h*.044,0,0,Math.PI*2);
      ctx.fill();
      ctx.scale(facing,1);
      ctx.imageSmoothingEnabled=false;
      const cell=sheet.naturalWidth/4;
      ctx.drawImage(sheet,frame*cell,timing.row*cell,cell,cell,-h/2,-h,h,h);
      ctx.restore();
    }

    projectile(ctx,shot,xy,playerHeight) {
      const pencil=props.sprite('pencil',()=>props.pencil());
      const px=shot.x,py=shot.y;
      const [x,y]=xy(px,py);
      const tail=Math.min(46,Math.max(.1,shot.travel+1));
      const [backX,backY]=xy(px-shot.dx*tail,py-shot.dy*tail);
      const angle=Math.atan2(y-backY,x-backX);
      const trail=Math.min(playerHeight*.60,Math.hypot(x-backX,y-backY));
      const width=playerHeight*.17,height=width*pencil.height/pencil.width;
      ctx.save();
      const lift=.52+.25*Math.max(0,1-shot.travel/65);
      ctx.translate(x,y-playerHeight*lift);
      ctx.rotate(angle);
      const fade=ctx.createLinearGradient(-Math.max(1,trail),0,0,0);
      fade.addColorStop(0,'#fff1bd00');
      fade.addColorStop(1,'#ffe097');
      ctx.strokeStyle=fade;
      ctx.lineWidth=playerHeight*.025;
      ctx.beginPath();
      ctx.moveTo(-trail,0);
      ctx.lineTo(0,0);
      ctx.stroke();
      ctx.rotate(Math.sin(shot.travel*.09)*.17);
      ctx.drawImage(pencil,-width/2,-height/2,width,height);
      ctx.restore();
    }

    effects(game,xy,playerHeight=27,enemyScale=1) {
      const ctx=this.ctx;
      for (const shot of game.shots) {
        if (shot.art==='pencil') {
          if (shot.releaseAt===undefined) this.projectile(ctx,shot,xy,playerHeight);
          continue;
        }
        const [x,y]=xy(shot.x,shot.y);
        if (shot.art==='book') {
          ctx.save();
          ctx.font=`bold ${8*SMALL_ENEMY_SCALE}px ui-monospace, monospace`;
          ctx.textAlign='center';
          ctx.textBaseline='middle';
          ctx.strokeStyle='#192a40';
          ctx.lineWidth=1.5*SMALL_ENEMY_SCALE;
          ctx.strokeText(shot.glyph,Math.round(x),Math.round(y));
          ctx.fillStyle=shot.color;
          ctx.fillText(shot.glyph,Math.round(x),Math.round(y));
          ctx.restore();
          continue;
        }
        if (shot.art==='rifle') {
          ctx.strokeStyle='#ffd36f';
          ctx.lineWidth=1.7;
          ctx.beginPath();
          ctx.moveTo(x-shot.dx*9,y-shot.dy*9);
          ctx.lineTo(x,y);
          ctx.stroke();
          rect(ctx,'#fff1b1',x-1,y-1,2,2);
          continue;
        }
        rect(ctx,'#6f9dc4',x-2,y-2,6,5);
        rect(ctx,shot.color,x-1,y-1,4,3);
        rect(ctx,'#eaf4ff',x-shot.dx*6,y-shot.dy*6,2,1);
      }
      for (const effect of game.effects) {
        if (effect.form==='throw'||effect.art==='bag'||effect.start>game.elapsed) continue;
        const [x,y]=xy(effect.x,effect.y);
        if (effect.form==='impact') {
          const [ax,ay]=xy(effect.x+effect.dx,effect.y+effect.dy);
          const age=clamp((game.elapsed-effect.start)/(effect.until-effect.start),0,1);
          this.impact(x,y-effect.lift*(effect.boss?1:enemyScale),Math.atan2(ay-y,ax-x),age,effect.color);
          continue;
        }
        const alpha=clamp((effect.until-game.elapsed)*5,0,1);
        ctx.globalAlpha=alpha;
        const direction=Math.atan2(effect.dy,effect.dx);
        ctx.strokeStyle=effect.form==='beam'?'#ffe6a8':'#dff0ff';
        ctx.lineWidth=effect.form==='beam'?7:2;
        ctx.beginPath();
        if (effect.form==='beam') {
          ctx.moveTo(x,y);
          ctx.lineTo(x+effect.dx*effect.range/2,y+effect.dy*effect.range/2);
        } else {
          const span=effect.form==='stun'?Math.PI:effect.form==='cone'?1.05:1.14;
          const size=effect.form==='stun'?22+28*(1-alpha):effect.range*.45;
          ctx.arc(x,y,size,direction-span,direction+span);
        }
        ctx.stroke();
        ctx.globalAlpha=1;
      }
    }

    impact(x,y,angle,age,color) {
      const ctx=this.ctx;
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(angle);
      ctx.globalAlpha=1-age;
      ctx.strokeStyle=color;
      ctx.lineWidth=1.8*(1-age)+.5;
      ctx.beginPath();
      ctx.arc(0,0,3+9*age,0,Math.PI*2);
      ctx.stroke();
      for (let i=-2;i<=2;i++) {
        const a=i*.53,d=4+age*(14-Math.abs(i)*2);
        rect(ctx,i%2?'#fff8dc':color,Math.cos(a)*d,Math.sin(a)*d,3-age*2,2-age);
      }
      ctx.restore();
    }

    crosshair(x,y) {
      const ctx=this.ctx;
      ctx.globalAlpha=.85;
      rect(ctx,'#16324f',x-6,y-1,12,3);
      rect(ctx,'#16324f',x-1,y-6,3,12);
      rect(ctx,'#ffffff',x-5,y,3,1);
      rect(ctx,'#ffffff',x+3,y,3,1);
      rect(ctx,'#ffffff',x,y-5,1,3);
      rect(ctx,'#ffffff',x,y+3,1,3);
      ctx.globalAlpha=1;
    }

    bossAttacks(b,xy,t,bx,by) {
      const ctx=this.ctx;
      const pulse=.47+Math.sin(t*24)*.2;
      const lane=(x,y,toX,toY,color,width,alpha)=>{
        ctx.globalAlpha=alpha;
        ctx.strokeStyle=color;
        ctx.lineWidth=width;
        ctx.beginPath();
        ctx.moveTo(x,y);
        ctx.lineTo(toX,toY);
        ctx.stroke();
        ctx.globalAlpha=1;
      };
      const circle=(x,y,radius,alpha)=>{
        ctx.globalAlpha=alpha;
        ctx.fillStyle='#ed7654';
        ctx.strokeStyle='#ffd696';
        ctx.lineWidth=1.5;
        ctx.beginPath();
        ctx.arc(x,y,radius,0,Math.PI*2);
        ctx.fill();
        ctx.stroke();
        ctx.globalAlpha=1;
      };
      if (b.phase==='warn'||b.phase==='volley') {
        if (b.attack==='dash') lane(bx,by,bx+b.dx*480,by+b.dy*480,'#ffc39f',17,pulse);
        for (const mark of b.markers) {
          const [x,y]=xy(mark.x,mark.y);
          if (b.attack==='missile') circle(x,y,mark.radius*.5,pulse*.72);
          else lane(x,y,...xy(mark.toX,mark.toY),'#ecc29b',16,pulse);
        }
      }
      for (const hazard of b.hazards) {
        const [x,y]=xy(hazard.x,hazard.y),[toX,toY]=xy(hazard.toX,hazard.toY);
        const progress=clamp(hazard.age/hazard.life,0,1);
        if (hazard.kind==='missile') {
          if (hazard.age<-.35) continue;
          circle(toX,toY,hazard.radius*.5,progress===1?.7*(1-(hazard.age-hazard.life)/.35):.28);
          if (hazard.age<0||progress===1) continue;
          const px=x+(toX-x)*progress,py=y+(toY-y)*progress;
          const back=Math.hypot(toX-x,toY-y)||1;
          lane(px,py,px-(toX-x)*11/back,py-(toY-y)*11/back,'#ffa35b',4,.93);
          rect(ctx,'#fff3c2',px-2,py-2,4,4);
        } else {
          if (hazard.age<-.25) continue;
          lane(x,y,toX,toY,'#ffc8a4',4,hazard.age<0?.47:.16);
          if (hazard.age<0) continue;
          const scout={phase:'dash',dx:toX-x,dy:toY-y,angry:true,hit:0};
          art.plane(ctx,scout,x+(toX-x)*progress,y+(toY-y)*progress,t,.42);
        }
      }
    }

    bossSoldiers(game,xy,t) {
      const ctx=this.ctx;
      for (const unit of game.boss.soldiers) {
        if (unit.hp<=0) continue;
        const [x,y]=xy(unit.x,unit.y);
        if (unit.aim) {
          ctx.globalAlpha=.24+Math.sin(t*26)*.11;
          ctx.strokeStyle='#ffdf90';
          ctx.lineWidth=1;
          ctx.beginPath();
          ctx.moveTo(x,y);
          ctx.lineTo(x+unit.aim.dx*340,y+unit.aim.dy*340);
          ctx.stroke();
          ctx.globalAlpha=1;
        }
        const flash=unit.hit>game.elapsed;
        ctx.save();
        ctx.translate(x,y);
        ctx.scale(unit.facing,1);
        const sheet=Sky.assets.get('p61-soldier');
        if (sheet) {
          const frame=t<unit.firedUntil?8:unit.aim?7:unit.moving?1+Math.floor(t*10)%6:0;
          const width=sheet.naturalWidth/9,height=sheet.naturalHeight;
          ctx.imageSmoothingEnabled=false;
          ctx.globalAlpha=flash?.58:1;
          ctx.drawImage(sheet,frame*width,0,width,height,-12,-29,32,32);
        } else {
          rect(ctx,'#24313c66',-7,2,15,3);
          rect(ctx,'#30352a',-5,-3,4,7);
          rect(ctx,'#30352a',1,-3,4,7);
          rect(ctx,flash?'#ede4cc':'#6d7850',-6,-13,12,11);
          rect(ctx,'#444a33',-3,-11,7,8);
          rect(ctx,'#829060',-6,-22,10,6);
          rect(ctx,'#505a3d',-7,-17,12,2);
          rect(ctx,'#c8956c',-3,-15,7,3);
          rect(ctx,'#ebe3d3',-5,-11,4,3);
          rect(ctx,'#a84f4b',-5,-10,4,1);
          rect(ctx,'#536586',-5,-11,2,1);
          rect(ctx,'#9b774f',0,-9,6,3);
          rect(ctx,'#33363a',5,-9,8,2);
        }
        ctx.restore();
        rect(ctx,'#303936',x-9,y-26,18,2);
        rect(ctx,'#e2ad7e',x-9,y-26,18*unit.hp/unit.maxHp,2);
      }
    }

    airProjectiles(game,xy) {
      for(const shot of game.airShots)art.airShot(this.ctx,shot,...xy(shot.x,shot.y));
      for(const effect of game.airEffects)art.airEffect(this.ctx,effect,...xy(effect.x,effect.y),game.elapsed);
    }

    arena(game,t) {
      const ctx=this.ctx;
      ctx.save();
      ctx.translate(ARENA_MARGIN.x,ARENA_MARGIN.y);
      ctx.scale(ARENA_ZOOM,ARENA_ZOOM);
      const xy=(x,y)=>[toPixel(x),y/2];
      const [left,top]=xy(0,0);
      const w=408,h=229;
      poly(ctx,'#4a7fb0',[[-8,-1],[w+9,-2],[w-5,h+22],[w*.53,h+44],[w*.2,h+34],[-12,h+16]]);
      const pad=props.sprite('helipad',()=>props.helipad());
      ctx.drawImage(pad,left-4,top-4,pad.width/terrain.T,pad.height/terrain.T);
      this.meleeHint(game,xy,[left,top,w,h]);
      const b=game.boss,[bx,by]=xy(b.x,b.y);
      if(b.parked)art.vehicle(ctx,game,...xy(b.parked.x,b.parked.y),t,false,b.parked.fx,b.parked.fy);
      ctx.save();
      ctx.beginPath();
      ctx.rect(left,top,w,h);
      ctx.clip();
      this.bossAttacks(b,xy,t,bx,by);
      this.bossSoldiers(game,xy,t);
      ctx.restore();
      if (b.phase==='rest') {
        rect(ctx,'#ece09a',bx-12,by-29,24,2);
        rect(ctx,'#a1ad8e',bx-12,by-29,24*clamp(b.timer/b.restDuration,0,1),2);
      }
      if (b.phase==='transform') {
        const part=clamp(1-b.timer/b.transformTime,0,1);
        for (let index=0;index<3;index++) {
          const wave=(part+index/3)%1;
          ctx.globalAlpha=(1-wave)*.85;
          ctx.strokeStyle=index%2?'#fbd5ac':'#ff614a';
          ctx.lineWidth=2;
          ctx.beginPath();
          ctx.arc(bx,by,12+wave*60,0,Math.PI*2);
          ctx.stroke();
        }
        ctx.globalAlpha=1;
        const shake=Math.sin(t*94)*part*2.5;
        art.plane(ctx,{...b,phase:'patrol',angry:part>.55,hit:Math.sin(t*42)>.67?t+.1:0},
          bx+shake,by,t,1+Math.sin(part*Math.PI)*.12);
      } else art.plane(ctx,b,bx,by,t);
      for(const wm of game.wingmen||[]) {
        const [wx,wy]=xy(wm.x,wm.y);
        art.wingman(ctx,wm,t,game.elapsed,wx,wy);
      }
      Sky.loot.draw(ctx,game,xy,t);
      this.effects(game,xy,24*art.CHARACTER_MAGNIFICATION);
      ctx.globalAlpha=game.p.invulnerable>game.elapsed&&Math.sin(t*30)>0?.37:1;
      if(game.p.aboard){
        const p=game.p,moving=Math.hypot(p.vx,p.vy)>5;
        art.vehicle(ctx,game,...xy(p.x,p.y),t,true,moving?p.vx:p.fx,moving?p.vy:p.fy);
      } else this.player(game,t,xy,24,art.CHARACTER_MAGNIFICATION);
      ctx.globalAlpha=1;
      this.airProjectiles(game,xy);
      if (game.aim) this.crosshair(...xy(game.aim.x,game.aim.y));
      ctx.restore();
    }

    render(game,t) {
      const ctx=this.ctx;
      const inside=indoorScene(game);
      if(this.indoorMode!==inside){
        this.indoorMode=inside;
        document.body.classList.toggle('exploring-indoors',inside);
        this.resize();
      }
      ctx.setTransform(this.canvas.width/FRAME.width,0,0,this.canvas.height/FRAME.height,0,0);
      game.pixel=inside||game.isBoss?null:pixelSnap(game.zoom||worldZoom(game),game.camera.x,game.camera.y,this.canvas.width);
      this.canvas.classList.toggle('hungry',game.state!=='menu'&&game.p.hunger<20);
      if (inside) {
        const v=Sky.indoors.view(game),sx=this.canvas.width/v.w,sy=this.canvas.height/v.h;
        ctx.setTransform(sx,0,0,sy,-v.x*sx,-v.y*sy);
        Sky.indoors.draw(this,game,t);
      }
      else {
        this.sky(game.camera,t,!game.isBoss&&(game.events.foldEnd>game.elapsed||game.events.eclipse>game.elapsed));
        if(game.isBoss)this.arena(game,t);else this.world(game,t);
      }
      if (game.flash>0) {
        this.ctx.globalAlpha=Math.min(.46,game.flash);
        rect(this.ctx,'#eaf4ff',0,0,640,360);
        this.ctx.globalAlpha=1;
      }
    }
  }

  Sky.Renderer=Renderer;
  Sky.VIEW=VIEW;
  Sky.zoom=()=>userZoom;
  Sky.setZoom=setZoom;
  Sky.worldZoom=worldZoom;
  Sky.indoorScene=indoorScene;
  Sky.pixelSnap=pixelSnap;
  Sky.viewForZoom=viewForZoom;
  Sky.pointerToWorld=(game,pointer)=>{
    const x=pointer.x*FRAME.width,y=pointer.y*FRAME.height;
    if (game.isBoss) {
      return {x:(x-ARENA_MARGIN.x)*2/ARENA_ZOOM,y:(y-ARENA_MARGIN.y)*2/ARENA_ZOOM};
    }
    if(game.inside&&game.land){
      const v=Sky.indoors.view(game);
      return Sky.floors.project(game.land,v.x+pointer.x*v.w,v.y+pointer.y*v.h,true);
    }
    const snap=game.pixel;
    if (snap) return {x:snap.cameraX+x*2/snap.zoom,y:snap.cameraY+y*2/snap.zoom};
    const zoom=game.zoom||worldZoom(game);
    return {x:game.camera.x+x*2/zoom,y:game.camera.y+y*2/zoom};
  };
})();
