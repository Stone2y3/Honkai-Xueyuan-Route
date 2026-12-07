'use strict';

(() => {
  const {clamp,distance,map,flight,storage,progress,resources,items,weapons}=Sky;
  const fresh=()=>({
    ...Sky.spawn,hp:100,hunger:100,energy:Sky.levels[0].energy,dur:100,bed:1,bench:1,card:0,parts:[],
    takeoff:false,manual:false,bossWon:false,shopDone:false,canteenTickets:0,flying:false,
    stock:{plastic:0,metal:0,circuit:0,ticket:0}, items:{}, bought:{}, stamps:[], timeClues:[], seenEnemies:[], reformed:false,
    mainPuzzle:{fragments:[],solved:false}, pity:{},
    routeVisits:{}, collectChain:{count:0,until:0},
    weapons:{slingshot:0,tray:0}, ammo:{}, slots:['tray','slingshot'], hot:[null,null,null,null],bagSlots:[],questDone:[],selected:0,
    buffs:{thermos:0,slow:0},
    auto:false,vx:0,vy:0,fx:1,fy:0,hover:0,glide:0,repair:0,bounce:0,wall:false,invulnerable:0,
    wasMoving:false,rollUntil:0,rollInvulnUntil:0,rollDir:1,rollVX:0,rollVY:0,motorHeat:0,motorHeatWarned:false,
    scared:0,canteenRespawn:{},canteenPauseUntil:0,durRecovery:0,starvationTime:0,totalPlastic:0,mouse:{left:false,right:false},
    airSystems:{radar:0,gun:0,missile:0,stealth:0,generator:0,cooling:0},
    wingmanSystems:[{radar:0,gun:0,missile:0,stealth:0},{radar:0,gun:0,missile:0,stealth:0}],
    airKills:0,
  });

  class Game {
    constructor(canvas) {
      this.canvas=canvas;
      this.renderer=new Sky.Renderer(canvas);
      const preferences=storage.settings();
      this.sfxEnabled=preferences.sfx===undefined?Boolean(preferences.audio):Boolean(preferences.sfx);
      this.audioEnabled=this.sfxEnabled;
      this.sceneEffects=new Sky.SceneEffects();
      this.musicEnabled=preferences.music===undefined?true:Boolean(preferences.music);
      this.musicVolume=Number.isFinite(preferences.musicVolume)?preferences.musicVolume:.55;
      this.sceneMusicEnabled=preferences.sceneMusic===undefined?true:Boolean(preferences.sceneMusic);
      this.sceneMusicVolume=Number.isFinite(preferences.sceneMusicVolume)?preferences.sceneMusicVolume:.45;
      this.music=new Sky.Music({
        enabled:this.musicEnabled,volume:this.musicVolume,sources:['juebie','anthem'],
      });
      this.dynamicMusic=new Sky.Music({
        enabled:this.sceneMusicEnabled,volume:this.sceneMusicVolume,sources:['kaze','underground'],
      });
      this.dynamicCueName=null;
      Sky.art.classicAircraft=preferences.aircraftStyle==='classic';
      this.keys=new Set();
      this.camera={x:0,y:0};
      this.zoom=1;
      this.reset();
      this.state='menu';
      this.previous=performance.now();
      requestAnimationFrame(this.frame.bind(this));
    }

    reset(record) {
      this.sceneEffects.stop();
      if (this.events) Sky.events.reset(this.events);
      this.story=null;
      this.music?.stop(.05);
      this.dynamicMusic?.stop(.05);
      this.dynamicCueName=null;
      this.ui?.story?.(null);
      this.p=fresh();
      if (record) {
        this.p={...this.p,...record.p,vx:0,vy:0,glide:0};
        // Preserve the default shape when a saved build precedes a new field.
        const buffs=fresh().buffs;
        for(const id of Object.keys(buffs))buffs[id]=record.p.buffs?.[id]??buffs[id];
        this.p.buffs=buffs;
        this.p.weapons=Object.fromEntries(Object.entries(this.p.weapons).filter(([id])=>weapons[id]));
        this.p.ammo=Object.fromEntries(Object.entries(this.p.ammo).filter(([id])=>weapons[id]?.ammo));
        this.p.bought=Object.fromEntries(Object.entries(this.p.bought).filter(([id])=>Sky.shop.some(([offer])=>offer===id)));
        this.p.airSystems={...fresh().airSystems,...record.p.airSystems};
        this.p.wingmanSystems=fresh().wingmanSystems.map((base,index)=>({...base,...record.p.wingmanSystems?.[index]}));
        // Old saves had the two weapon slots reversed; left is melee, right is ranged now.
        this.p.slots=Array.isArray(this.p.slots)?[...this.p.slots]:fresh().slots;
        this.p.hot=Array.isArray(this.p.hot)?[...this.p.hot]:fresh().hot;
        this.p.bagSlots=Array.isArray(this.p.bagSlots)?[...this.p.bagSlots]:[];
        if (!record.p.bagSlots&&this.p.slots?.[0]==='slingshot'&&this.p.slots?.[1]==='tray') this.p.slots=['tray','slingshot'];
        this.p.bed=clamp(Number(this.p.bed)||1,1,Sky.levels.length);
        this.p.energy=clamp(this.p.energy,0,flight.maxEnergy(this.p));
        this.p.routeVisits={...(record.p.routeVisits||{})};
        this.p.collectChain={count:0,until:0,...(record.p.collectChain||{})};
        const knownClues=new Set(Sky.timeClues.map(clue=>clue.id));
        this.p.timeClues=Array.isArray(record.p.timeClues)?record.p.timeClues.filter(id=>knownClues.has(id)):[];
        this.p.seenEnemies=Array.isArray(record.p.seenEnemies)?record.p.seenEnemies.filter(id=>Sky.enemyIntros[id]):[];
        this.p.reformed=Boolean(record.p.reformed)||this.p.timeClues.length===Sky.timeClues.length;
        this.p.mainPuzzle=record.p.mainPuzzle&&typeof record.p.mainPuzzle==='object'?
          {fragments:Array.isArray(record.p.mainPuzzle.fragments)?[...record.p.mainPuzzle.fragments]:[],
            solved:Boolean(record.p.mainPuzzle.solved)}:{fragments:[],solved:false};
      }
      this.p.questDone=Array.isArray(record?.p.questDone)?[...record.p.questDone]:record?Sky.quests.migrate(this):[];
      if(record) {
        Sky.loot.migrate(this.p);
        this.p.items=Object.fromEntries(Object.entries(this.p.items).filter(([id])=>items[id]));
        this.p.slots.forEach((id,index)=>{
          const fallback=index===0?'tray':'slingshot';
          if(id&&!weapons[id]&&this.p.weapons[fallback]!==undefined&&!this.p.slots.includes(fallback)) {
            this.p.slots[index]=fallback;
          }
        });
      }
      Sky.inventory.sync(this.p);
      this.nodes=map.createNodes();
      if (record?.nodes) this.nodes.all.forEach((n,i)=>{n.ready=Number(record.nodes[i])||0;});
      this.elapsed=Number(record?.elapsed)||0;
      this.events=record?.events?{...Sky.events.create(),...record.events,shifted:[]}:Sky.events.create();
      this.enemies=[];
      this.creatures=[];
      this.mainEncounter={};
      this.sandbox=false;
      this.airEnemies=[];
      this.airfields=[];
      this.wingmen=[];
      this.wingmanIntel=null;
      this.scoutedResources={};
      this.airShots=[];
      this.airEffects=[];
      this.salvage=(record?.salvage||[]).filter(node=>node&&node.expiresAt>this.elapsed);
      this.loot=(record?.loot||[]).filter(node=>node&&Sky.loot.ids[node.id]&&typeof node.scope==='string'&&Number.isFinite(node.x)&&Number.isFinite(node.y))
        .map(node=>node.scope.startsWith('main_hall:主中楼:')?{...node,scope:node.scope.replace('主中楼','主M楼')}:node);
      this.collectHold=null;
      this.timeClueSeen=null;
      this.airLock=null;
      this.airCooldown={};
      this.airWave={next:Number.isFinite(record?.nextAirSpawn)?record.nextAirSpawn:this.elapsed+7,count:0};
      Sky.airCombat?.createAirfields(this);
      for(const saved of record?.airfields||[]) {
        const field=this.airfields.find(field=>field.id===saved.id);
        if(field&&saved.discovered)field.discovered=true;
        if(field&&Number.isFinite(saved.localX)&&Number.isFinite(saved.localY)) {
          field.localX=saved.localX;
          field.localY=saved.localY;
          field.x=field.island.x+field.localX;
          field.y=field.island.y+field.localY;
        }
        if(field&&Number.isFinite(saved.maxHp))field.maxHp=saved.maxHp;
        if(field&&Number.isFinite(saved.hp))field.hp=clamp(saved.hp,0,field.maxHp);
        if(field&&Number.isFinite(saved.level))field.level=saved.level;
        if(field&&Number.isFinite(saved.capacity))field.capacity=saved.capacity;
        if(field&&Number.isFinite(saved.nextSpawn))field.nextSpawn=saved.nextSpawn;
        if(field&&Number.isFinite(saved.spawnCount))field.spawnCount=saved.spawnCount;
        if(field&&saved.destroyed) {
          field.destroyed=true;
          field.dead=true;
          field.hp=0;
          field.respawnAt=Number.isFinite(saved.respawnAt)?saved.respawnAt:this.elapsed+60;
        }
      }
      this.savedWingmen=Array.isArray(record?.wingmen)?record.wingmen:[];
      this.cards=[];
      this.floorKey=null;
      this.mouse={left:false,right:false};
      this.shots=[];
      this.effects=[];
      this.facilityFx=[];
      this.cooldowns={};
      this.nextReload=this.elapsed+2;
      this.nextSave=this.elapsed+18;
      this.isBoss=false;
      this.land=map.islandAt(this.p.x,this.p.y);
      this.inside=this.land?.building&&this.land.id===record?.inside&&this.p.card>=this.land.card ? record.inside : null;
      this.pointer=null;
      this.aim=null;
      this.statusWarning='';
      this.flash=0;
      this.hint=null;
      this.demoSupply=Boolean(record?.demoSupply);
      Sky.floors.normalize(this);
      Sky.buildings.recover(this);
      const p=this.p;
      // In an older save, being in open air means that the pilot was already flying.
      p.aboard=!this.inside&&(record?.p.aboard===true||(!this.land&&record?.p.aboard===undefined));
      if (p.aboard) {
        p.flying=record?.p.flying===undefined?!this.land:Boolean(record.p.flying);
        p.parked=null;
      } else {
        p.flying=false;
        if (this.land&&flight.parkedAt(p)?.island!==this.land) flight.placeAircraft(this);
      }
      this.chargeRate=this.land?.charge||0;
      this.landingStep=null;
      this.debug=typeof location!=='undefined'&&new URLSearchParams(location.search).has('debug');
      this.keys.clear();
      this.openPanel=null;
      this.consoleOpen=false;
      this.zoom=Sky.worldZoom(this);
      this.setCamera(true);
    }

    start(record,{sandbox=false}={}) {
      this.reset(sandbox?undefined:record);
      this.sandbox=sandbox;
      this.state='play';
      Sky.wingman.sync(this);
      if (sandbox) {
        this.p.card=4;
        this.demoSupply=true;
        Object.keys(this.p.stock).forEach(id=>{ this.p.stock[id]=Infinity; });
        Object.keys(items).forEach(id=>{ this.p.items[id]=Infinity; });
        Object.entries(weapons).forEach(([id,weapon])=>{
          this.p.weapons[id]=0;
          if (weapon.ammo) this.p.ammo[id]=Infinity;
        });
        this.arrived(this.land,null);
        this.pulse('调试模式 · F3 打开调试工具');
        return;
      }
      this.arrived(this.land,null);
      if (record && record.p.auto && Date.now()-record.lastQuit>5*60*1000) {
        const haul=Math.min(60,Math.floor((Date.now()-record.lastQuit)/30000));
        this.p.stock.plastic+=haul;
        this.pulse(`无人机带回塑料 ×${haul} · 整备面板可卸货`);
      } else this.pulse(record?'已读取校园存档':'从求是广场出发 · 到飞床旁按 E 登床');
      this.save();
      if (!record) this.startStory(Sky.prologue,{title:'序章 · 折叠之前',music:'prologue'});
    }

    save() { return storage.save(this); }

    debugTravel(island) {
      if (!this.sandbox || !island) return false;
      if (this.isBoss) Sky.boss.leave(this,false,true);
      const p=this.p;
      this.state='play';
      this.isBoss=false;
      this.land=island;
      this.inside=null;
      Object.assign(p,Sky.door(island),{vx:0,vy:0,glide:0,hover:0,wall:false,floor:1,wing:null});
      this.shots=[];
      this.effects=[];
      this.hint=null;
      this.aim=null;
      this.pointer=null;
      flight.placeAircraft(this);
      this.arrived(island,null);
      this.chargeRate=island.charge;
      this.zoom=Sky.worldZoom(this);
      this.setCamera(true);
      this.pulse(`已抵达${island.name}`);
      return true;
    }

    restoreDebugVitals() {
      if (!this.sandbox) return;
      const p=this.p;
      p.dur=flight.stats(p).dur;
      p.energy=flight.maxEnergy(p);
      Object.assign(p,{hp:100,hunger:100,repair:0,glide:0,durRecovery:0,starvationTime:0});
      this.pulse('生命、饱食、耐久和电量已补满');
    }

    startStory(lines,options={}) {
      const queue=(lines||[]).filter(line=>line&&line.text);
      if (!queue.length) return false;
      this.story={lines:queue,index:0,title:options.title||'剧情',resume:options.resume||'play',onDone:options.onDone};
      this.state='story';
      this.openPanel=null;
      this.keys.clear();
      this.mouse={left:false,right:false};
      this.aim=null;
      this.hint=null;
      this.ui?.show?.(null);
      this.ui?.story?.(this.story);
      if(options.music==='echo')this.music?.echo(options.echoStage||0);
      else this.music?.play(options.music||'silence',options.musicOptions);
      return true;
    }

    advanceStory() {
      const story=this.story;
      if (!story) return false;
      if (story.index<story.lines.length-1) {
        story.index++;
        this.ui?.story?.(story);
        this.sound(390,.045,.012);
        return true;
      }
      const finish=story.onDone,resume=story.resume||'play';
      this.story=null;
      this.state=resume;
      this.ui?.story?.(null);
      this.ui?.update?.(performance.now(),true);
      this.music?.play('explore');
      this.save();
      finish?.();
      return false;
    }

    setCamera(snap=false,dt=.016) {
      const {width,height}=Sky.viewForZoom(this.zoom||Sky.worldZoom(this)),p=this.p;
      const x=clamp(p.x-width*.585,0,Sky.WORLD.width-width);
      const y=clamp(p.y-height*.51,0,Sky.WORLD.height-height);
      const ease=snap?1:1-Math.exp(-dt*5.2);
      this.camera.x+=(x-this.camera.x)*ease;
      this.camera.y+=(y-this.camera.y)*ease;
    }

    combatSound(name) {
      if (this.sfxEnabled && !document.hidden) this.sceneEffects.combat(name);
    }

    sound(frequency,span,gain) {
      if (!this.sfxEnabled) return;
      try {
        if (!this.sceneEffects.context) this.sceneEffects.unlock();
        const audio=this.sceneEffects.context;
        if (!audio) return;
        const time=audio.currentTime;
        const wave=audio.createOscillator(),volume=audio.createGain();
        wave.type='triangle';
        wave.frequency.setValueAtTime(frequency,time);
        wave.frequency.exponentialRampToValueAtTime(frequency*.82,time+span);
        volume.gain.setValueAtTime(gain,time);
        volume.gain.exponentialRampToValueAtTime(.0002,time+span);
        wave.connect(volume);
        volume.connect(audio.destination);
        wave.start(time); wave.stop(time+span);
      } catch {}
    }

    pulse(text,tone='') {
      this.notice={text,tone,until:performance.now()+3700};
    }

    facilityFeedback(kind,label) {
      const now=performance.now()/1000;
      const p=this.p,island=this.land;
      this.facilityFx.push({
        kind,label,x:p.x,y:p.y,start:now,until:now+1.8,
        scene:this.inside?`${island.id}:${p.wing}:${p.floor}`:island?`${island.id}:outside`:'air',
      });
      if(this.facilityFx.length>6)this.facilityFx.splice(0,this.facilityFx.length-6);
      this.sound(kind==='manual'?720:kind==='food'?650:590,.18,.032);
    }

    introduceEnemy(id) {
      const intro=Sky.enemyIntros[id];
      if(!intro||this.p.seenEnemies.includes(id))return false;
      this.p.seenEnemies.push(id);
      this.startStory(intro.lines,{title:intro.title,resume:'play'});
      return true;
    }

    introduceVisibleEnemies() {
      const ids=[];
      const floorKey=Sky.npc.key(this);
      for(const enemy of this.enemies) {
        if(floorKey&&enemy.key===floorKey&&enemy.hp>0)ids.push(enemy.type||'student');
      }
      for(const creature of Sky.creatures.visible(this)) {
        if(creature.hp>0)ids.push(creature.id);
      }
      for(const id of new Set(ids)) {
        if(this.introduceEnemy(id))return true;
      }
      return false;
    }

    dynamicCue() {
      if(this.state!=='play'&&this.state!=='boss')return 'silence';
      if(this.story)return 'silence';
      if(this.isBoss)return 'combatDynamic';
      const groundFight=Sky.npc.inCombat(this)||Sky.creatures.visible(this).some(unit=>
        unit.hp>0&&distance(this.p,unit)<430);
      const airFight=(this.airEnemies||[]).some(enemy=>
        !enemy.dead&&(enemy.alert||enemy.detectedUntil>this.elapsed))
        ||(this.airShots||[]).some(shot=>shot.enemy);
      return groundFight||airFight?'combatDynamic':'exploreDynamic';
    }

    updateDynamicMusic() {
      const cue=this.dynamicCue();
      if(cue===this.dynamicCueName)return;
      this.dynamicCueName=cue;
      this.dynamicMusic?.play(cue);
    }

    arrived(island,from) {
      if (this.inside!==island?.id) this.inside=null;
      if (!island) {
        if (!this.p.takeoff && from?.id==='plaza') {
          this.p.takeoff=true;
          this.gain('ticket',2,'首次起飞奖励');
        }
        return;
      }
      const p=this.p;
      // Flying over an island should not stamp it or pull the player through a doorway.
      if (p.flying) return;
      if (island.stamp&&!p.stamps.includes(island.id)) {
        p.stamps.push(island.id);
        this.pulse(`图鉴盖章 · ${island.name}`);
      }
      if (!p.aboard && island.kind==='food' && p.card>=island.card && !this.inside && Sky.distance(p,Sky.door(island))<=18) {
        Sky.buildings.enter(this);
      }
      if (island.id==='concert' && p.card>=island.card && island!==from) {
        this.pulse('晨兴音乐厅 · 充能 4.0 电量／秒');
      }
    }

    hitPlayer(hp,wear) {
      if (this.p.invulnerable>this.elapsed) return;
      this.p.invulnerable=this.elapsed+.55;
      if(this.p.aboard&&wear<=0)wear=Math.max(2,Math.round(hp*.4));
      flight.damage(this,hp,wear);
      this.flash=.2;
      this.combatSound('hurt');
    }

    scare(enemy) {
      this.p.scared++;
      Sky.npc.defeated(this,enemy);
      if (enemy.island.id==='canteen2') this.p.canteenTickets++;
      this.gain('ticket',1,'击退蓝白学生');
      if (Math.random()<.4) this.p.hunger=clamp(this.p.hunger+30,0,100);
      if (Math.random()<.12) this.giveItem(Sky.choose(['bandage','energy_bar']));
      if (this.p.scared===5) this.gain('metal',4,'守住食堂 · 主线奖励');
    }

    gain(type,amount,reason) {
      const p=this.p;
      if (type==='food') p.hunger=clamp(p.hunger+30,0,100);
      else if (type==='energy') p.energy=clamp(p.energy+6,0,flight.maxEnergy(p));
      else if (type==='item') {
        this.giveItem(Sky.choose(['energy_bar','bandage']));
        return;
      } else {
        p.stock[type]+=amount;
        if (type==='plastic') {
          p.totalPlastic+=amount;
          if (p.totalPlastic>=30) p.card=Math.max(p.card,1);
        }
      }
      const delta=type==='food'?'饱食 +30':type==='energy'?'电量 +6':`${resources[type].name} ×${amount}`;
      this.pulse(`${reason} · ${delta}`);
      this.sound(type==='ticket'?820:595,.085,.023);
    }

    giveItem(id) {
      const p=this.p;
      if (weapons[id]) {
        if (p.weapons[id]!==undefined) {
          this.gain('metal',1,'重复武器拆解');
          return true;
        }
        p.weapons[id]=0;
        if (weapons[id].ammo) p.ammo[id]=weapons[id].ammo;
      } else {
        if (!items[id]) return false;
        if ((p.items[id]||0)>=5) {
          p.stock.metal+=1;
          this.pulse(`${items[id]}已满 · 自动拆解为金属 ×1`);
          this.sound(460,.07,.018);
          return false;
        }
        p.items[id]=(p.items[id]||0)+1;
        if (!Sky.passiveItems.includes(id)) {
          const free=p.hot.findIndex(key=>!p.items[key]&&key!==id);
          if (!p.hot.includes(id)&&free>=0) p.hot[free]=id;
        }
      }
      this.pulse(`获得${progress.name(id)}`);
      return true;
    }

    validCollectionNode(node) {
      if(!node)return false;
      if(node.kind==='salvage')return !node.taken&&node.expiresAt>this.elapsed;
      return map.available(node,this);
    }

    guardBlocks(node) {
      return Boolean(node?.guarded&&Sky.creatures.treasureGuardAlive(this,node,Sky.creatures.scope(this)));
    }

    collectionDistance(node) {
      return node.kind==='salvage'?distance(this.p,node):distance(this.p,map.location(node));
    }

    projectedAmount(node,cache=node.sealed) {
      let amount=node.amount||1;
      if(cache)amount+=node.bonus||1;
      const hotspot=map.hotspot(this);
      if(hotspot?.node===node)amount+=Math.max(1,node.amount||1);
      if(node.island&&this.elapsed-(this.p.routeVisits?.[node.island.id]??-Infinity)>=150)
        amount+=Math.max(1,Math.ceil(amount*.5));
      return amount;
    }

    projectedWeight(node,cache=node.sealed) {
      const mass=flight.weight(this.p);
      if(node.type in this.p.stock)return mass+this.projectedAmount(node,cache);
      if(node.type==='item')return mass+((this.p.items[node.type]||0)>=5?1:2);
      return mass;
    }

    collectionLabel(node) {
      const hotspot=map.hotspot(this)?.node===node;
      const firstVisit=node.island&&this.elapsed-(this.p.routeVisits?.[node.island.id]??-Infinity)>=150;
      const kind=node.kind==='salvage'?'残骸回收':node.guarded?'守卫宝箱':node.sealed?'密封箱':hotspot?'热点物资':
        firstVisit?'路线首访':node.island?'岛内补给':'悬浮物资';
      const amount=this.projectedAmount(node,node.sealed);
      const mass=flight.weight(this.p),cap=flight.capacity(this.p);
      const item=node.type==='item'?'随机道具':resources[node.type]?.name||node.type;
      const chain=this.p.collectChain?.until>=this.elapsed?this.p.collectChain.count+1:1;
      const load=this.sandbox?'免载重':`载重 ${mass}→${this.projectedWeight(node,node.sealed)}/${cap}`;
      return `${kind} · ${item}${node.type==='item'?'':' ×'+amount} · ${load}`+
        (chain>1?` · 连锁 ${Math.min(3,chain)}/3`:'');
    }

    beginCollect(node) {
      if(this.guardBlocks(node)){
        this.pulse('宝箱上锁 · 先击退步枪守卫','warn');
        return false;
      }
      if(!this.validCollectionNode(node)||this.collectionDistance(node)>42)return false;
      if(!node.sealed)return this.finishCollection(node,{cache:false});
      if(this.collectHold?.node===node)return true;
      this.collectHold={node,elapsed:0,duration:node.hold||1.4,total:node.hold||1.4};
      this.pulse(`开始拆解密封箱 · 保持 E（${this.collectHold.duration.toFixed(1)} 秒）`);
      return true;
    }

    updateCollection(dt) {
      const hold=this.collectHold;
      if(!hold)return;
      const node=hold.node;
      if(!this.keys.has('KeyE')||!this.validCollectionNode(node)||this.collectionDistance(node)>44) {
        this.collectHold=null;
        return;
      }
      hold.elapsed+=dt;
      if(hold.elapsed+1e-8<hold.duration)return;
      this.collectHold=null;
      this.finishCollection(node,{cache:true});
    }

    collect(node,options={}) {
      if(this.guardBlocks(node)){
        this.pulse('宝箱上锁 · 先击退步枪守卫','warn');
        return false;
      }
      if(!this.validCollectionNode(node)||this.collectionDistance(node)>42)return false;
      if(node.sealed&&!options.cache)return this.beginCollect(node);
      return this.finishCollection(node,options);
    }

    finishCollection(node,{cache=false}={}) {
      const {p,elapsed:t}=this;
      if(this.guardBlocks(node))return false;
      if(!this.validCollectionNode(node))return false;
      if(node.kind!=='salvage') {
        if(node.island&&(this.land!==node.island||node.island.building&&this.inside!==node.island.id))return false;
        if(!node.island&&(this.land||p.hover<.3))return false;
        node.ready=t+node.cooldown*(!node.island&&(this.events.cargo>t||this.events.foldEnd>t)?.5:1);
      } else {
        node.taken=true;
        this.salvage=this.salvage.filter(item=>item!==node);
      }
      let amount=node.amount+Number(node.amount>1&&Math.random()<p.stamps.length*.02);
      const tags=[];
      if(cache) {
        amount+=node.bonus||1;
        tags.push('密封箱');
      }
      const hotspot=map.hotspot(this);
      if(hotspot?.node===node) {
        amount+=Math.max(1,node.amount);
        tags.push('轮换热点');
      }
      if(node.island) {
        const id=node.island.id,last=p.routeVisits[id];
        if(last===undefined||t-last>=150) {
          amount+=Math.max(1,Math.ceil(amount*.5));
          tags.push('路线首访');
        }
        p.routeVisits[id]=t;
      }
      p.collectChain=p.collectChain||{count:0,until:0};
      const chain=p.collectChain.until>=t?p.collectChain.count+1:1;
      p.collectChain.until=t+10;
      if(chain>=3) {
        p.collectChain.count=0;
        tags.push('连锁 ×3');
        if(node.type in p.stock)amount+=1;
      } else p.collectChain.count=chain;
      if (node.island?.id==='canteen2'&&node.type==='ticket') {
        const previous=p.canteenTickets;
        p.canteenTickets+=amount;
        if (previous<3 && p.canteenTickets>=3) p.hunger=100;
      }
      const reason=node.kind==='salvage'?'从残骸回收':
        node.island?'搜到补给':'拾到悬浮物';
      this.gain(node.type,amount,tags.length?`${reason} · ${tags.join(' · ')}`:reason);
      if(cache)this.alertCollection(node);
      if (!node.island) return true;
      const id=node.island.id,misses=p.pity[id]||0;
      const [chance,...pool]=Sky.itemPools[id]||Sky.itemPools.common;
      if (misses>=12 || Math.random()<chance) {
        p.pity[id]=0;
        this.giveItem(Sky.choose(pool));
      } else p.pity[id]=misses+1;
      return true;
    }

    alertCollection(node) {
      const t=this.elapsed;
      const point=map.location(node);
      for(const enemy of this.airEnemies||[]) {
        if(enemy.dead||distance(point,enemy)>650)continue;
        enemy.alert=true;
        enemy.detectAt=t+.2;
        enemy.lastSeenAt=t;
        enemy.lostAt=0;
      }
      for(const field of this.airfields||[]) {
        if(field.destroyed||field.dead||distance(point,field)>720)continue;
        field.nextSpawn=Math.min(field.nextSpawn||Infinity,t+2.5);
      }
    }

    nearbyNode(range) {
      const {land,p}=this;
      if(this.inside&&!Sky.floors.main(this))return null;
      const allowed=land?this.nodes.ground:this.nodes.air.concat(this.salvage||[]);
      let best=null;
      let nearest=range;
      for (const node of allowed) {
        if (node.island&&(node.island!==land||land.building&&this.inside!==land.id)) continue;
        if (!this.validCollectionNode(node)) continue;
        const d=this.collectionDistance(node);
        if (d<nearest) { nearest=d; best=node; }
      }
      return best;
    }

    nearbyTimeClue(range=40) {
      if(this.inside)return null;
      const clue=Sky.progress.currentTimeClue(this);
      return clue&&distance(this.p,clue)<=range?clue:null;
    }

    interactable() {
      const drop=Sky.loot.action(this);
      if (this.isBoss) return drop||Sky.boss.vehicleAction(this);
      const island=this.land;
      const p=this.p;
      if(Sky.flight.isAirborne(this)&&island)
        return {label:`降落并下机 · ${island.name}`,act:()=>flight.landAircraft(this)};
      if (island&&p.aboard) return {label:'下机步行',act:()=>flight.disembark(this)};
      const reach=flight.boardingDistance(this);
      const boarding={label:'登机驾驶',act:()=>flight.board(this)};
      if (reach<=13) return boarding;
      const nearby=reach<=36?boarding:null;
      if (this.inside) {
        const stairs=Sky.floors.action(this);
        if(stairs)return stairs;
        const archive=Sky.progress.mainHallAction(this);
        if(archive)return archive;
        const trade=Sky.trade.action(this);
        if(trade)return trade;
        if(p.floor!==1)return drop;
      }
      const clue=this.nearbyTimeClue(40);
      if(clue) {
        const locked=clue.id==='flight-log'&&!Sky.progress.mainPuzzleState(p).solved;
        return {
          label:locked?`调查主楼时间回声 · 档案未解锁`:`读取时间线索 · ${clue.title}`,
          act:()=>Sky.progress.collectTimeClue(this),
        };
      }
      const node=this.nearbyNode(40);
      if (node) {
        if(this.guardBlocks(node)) return {
          label:'宝箱上锁 · 先击退步枪守卫',
          act:()=>this.pulse('步枪守卫还在看守宝箱','warn'),
        };
        const disabled=!island && this.p.hover<.3;
        const holding=this.collectHold?.node===node;
        const label=disabled?'松开方向键，悬停后拾取':
          holding?`拆解中 ${Math.min(100,Math.round(this.collectHold.elapsed/this.collectHold.duration*100))}%`:
            node.sealed?`长按拆解 · ${this.collectionLabel(node)}`:`拾取 · ${this.collectionLabel(node)}`;
        return {
          label,disabled,holdProgress:holding?this.collectHold.elapsed/this.collectHold.duration:0,
          act:()=>node.sealed?this.beginCollect(node):this.collect(node),
        };
      }
      if (drop) return drop;
      if (!island) return null;
      const inside=this.inside===island.id;
      let wing=p.wing;
      if(island.building&&!inside){
        const dx=p.x-island.x,dy=p.y-island.y;
        const entry=Sky.buildings.entries(island)
          .filter(e=>Math.abs(dx-e.x)<=18&&Math.abs(dy-e.y)<=14)
          .sort((a,b)=>Math.hypot(dx-a.x,dy-a.y)-Math.hypot(dx-b.x,dy-b.y))[0];
        if(!entry)return nearby;
        wing=entry.name;
      }else if(distance(p,Sky.door(island,inside))>(inside?20:42))return nearby;
      if (island.id==='plaza') return {label:'使用工作台',act:()=>{
        this.facilityFeedback('workshop','打开工作台');
        this.panel('workshop');
      }};
      if (!island.building) return nearby;
      if (p.card<island.card) return {
        label:`门禁 · 需要校园卡 Lv${island.card}`,
        act:()=>this.pulse(`楼门上锁 · 需要校园卡 Lv${island.card}`,'warn'),
      };
      if (island.id==='library' && wing==='图书馆' && !p.manual) return {label:'取回《航模手册》',act:()=>{
        p.manual=true;
        p.card=Math.max(p.card,1);
        Sky.buildings.enter(this);
        this.facilityFeedback('manual','获得航模手册');
        this.pulse('找到《航模手册》 · 校园卡 Lv1');
        this.save();
      }};
      if (!inside) return {label:'进入'+wing,act:()=>{
        Sky.buildings.enter(this,wing);
        if(island.id==='concert')this.playConcert();
        this.save();
      }};
      if (island.id==='concert') return {label:'离开晨兴音乐厅',act:()=>{
        Sky.buildings.leave(this);
        this.save();
      }};
      if (island.id==='museum' && p.bossWon && p.parts.length===3) {
        if (!Sky.quests.completed(this,Sky.quests.tasks.length-1)) {
          return {label:'打开任务书 · 提交离校准备',act:()=>this.panel('quests')};
        }
        return {label:'驾驶滑翔机离校',act:()=>this.finish()};
      }
      if (island.id==='museum' && !p.bossWon) {
        if(p.bed<5)return {
          label:'停机坪被探照灯封锁 · 先将载具升级到 Lv5',
          act:()=>this.pulse('北京一号尚未完成试飞 · 回求是广场升级到 Lv5','warn'),
        };
        return {label:'进入停机坪挑战黑寡妇',act:()=>Sky.boss.start(this)};
      }
      if (island.id==='main_hall'&&p.bench===1&&p.manual&&this.inside===island.id) {
        return {label:'使用航模社工作台',act:()=>{
          this.facilityFeedback('workshop','打开航模社工作台');
          this.panel('workshop');
        }};
      }
      return {label:this.inside===island.id?'离开建筑':`进入${island.name}`,act:()=>{
        if (this.inside===island.id) Sky.buildings.leave(this);
        else Sky.buildings.enter(this);
      }};
    }

    playConcert() {
      if (!this.audioEnabled) return;
      const motif=[392,523,440,587,494,659,587,523,659,784,698,587,523,392,440,523];
      for (const [i,note] of motif.entries()) {
        setTimeout(()=>{ if (this.inside==='concert') this.sound(note,.26+(i%3)*.07,.031); },i*550);
      }
    }

    useItem(id=this.p.hot[this.p.selected]) {
      const {p,elapsed:t}=this;
      if (!p.items[id]) return this.pulse('该快捷格没有道具 · 点击装备栏整备','warn');
      p.items[id]--;
      if(!p.items[id]&&p.hot.includes(id))p.hot[p.hot.indexOf(id)]=null;
      if (id==='energy_bar') p.energy+=8;
      if (id==='bandage') p.hp=Math.min(100,p.hp+20);
      if (id==='thermos') { p.hunger=Math.min(100,p.hunger+30); p.buffs.thermos=t+60; }
      p.energy=clamp(p.energy,0,flight.maxEnergy(p));
      p.dur=clamp(p.dur,0,flight.stats(p).dur);
      this.pulse(`使用了${items[id]}`);
      this.sound(664,.11,.031);
    }

    panel(id) {
      this.keys.clear();
      this.openPanel=id;
      this.ui.show(id);
    }

    finish() {
      const p=this.p;
      if (this.inside!=='museum'||!p.bossWon||p.parts.length!==3) return;
      this.openPanel=null;
      if (p.result) {
        this.state='result';
        this.music?.play(p.reformed?'resultComplete':'resultIncomplete');
        this.ui.result(p.result.score,p.result.breakdown,this.sandbox?[]:storage.scores());
        return;
      }
      const breakdown=[
        ['章节基础',1000],['生命',Math.round(p.hp*5)],['饱食',Math.round(p.hunger*2)],
        ['续航',Math.round(p.energy*3)],['耐久',Math.round(p.dur)],['材料',this.sandbox?0:Object.values(p.stock).reduce((a,b)=>a+b,0)],
        ['地标印章',p.stamps.length*30],['时间线索',(p.timeClues||[]).length*40],
        ['击退人数',p.scared*10],['通关用时',-Math.round(this.elapsed*2)],
      ];
      const score=breakdown.reduce((a,[,v])=>a+v,0);
      p.result={score,breakdown};
      this.save();
      const board=this.sandbox?[]:storage.record({score,seconds:Math.round(this.elapsed),date:new Date().toISOString()});
      const showResult=()=>{
        this.state='result';
        this.music?.play(p.reformed?'resultComplete':'resultIncomplete');
        this.ui.result(score,breakdown,board);
      };
      this.startStory(Sky.epilogue,{title:'七 · 升华',resume:'play',music:'epilogue',onDone:showResult});
    }

    // 鼠标：左键使用槽 1（默认食堂铝托盘，近战），右键使用槽 2（默认橡皮筋弹弓，远程）。
    // 按下立刻打一次，按住由 update 里轮询连发；面板、整备与道具都改用界面按钮。
    mouseButton(button,down) {
      if (!this.mouse) this.mouse={left:false,right:false};
      const id=button===0?'left':button===2?'right':null;
      if (!id) return;
      this.mouse[id]=down;
      if (this.consoleOpen) return;
      if (this.story) {
        if (down&&button===0) this.advanceStory();
        return;
      }
      if (!down||this.openPanel||(this.state!=='play'&&this.state!=='boss')) return;
      this.aim=this.pointer?Sky.pointerToWorld(this,this.pointer):null;
      if(Sky.flight.isAirborne(this)&&this.p.bed>=2)Sky.airCombat.attack(this,button);
      else Sky.combat.attack(this,id==='left'?0:1);
    }

    // 只保留 WASD（方向键兼容）、Shift、鼠标左右键、E 交互和 Esc 暂停。
    key(event,down) {
      const key=event.code;
      if (this.state==='menu'||this.state==='result') return;
      if (this.consoleOpen) return;
      if (this.story) {
        if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(key)) event.preventDefault();
        if (down&&!event.repeat&&['Enter','Space','KeyE'].includes(key)) this.advanceStory();
        return;
      }
      if (this.sandbox&&(key==='F2'||key==='F3')) {
        event.preventDefault();
        if (down&&!event.repeat) {
          if (key==='F2') this.restoreDebugVitals();
          else this.panel(this.openPanel==='sandbox'?null:'sandbox');
        }
        return;
      }
      if ((key==='KeyJ'||key==='KeyI')&&(!this.openPanel||['quests','inventory'].includes(this.openPanel))) {
        event.preventDefault();
        if (down&&!event.repeat) {
          const panel=key==='KeyJ'?'quests':'inventory';
          this.panel(this.openPanel===panel?null:panel);
        }
        return;
      }
      if (this.openPanel==='quests'&&down) {
        if (key==='ArrowLeft'||key==='ArrowRight') {
          event.preventDefault();
          if (!event.repeat) this.ui.turnQuestPage(key==='ArrowLeft'?-1:1);
          return;
        }
        if (['KeyW','KeyA','KeyS','KeyD'].includes(key)&&!event.repeat) {
          this.panel(null);
        }
      }
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(key)) event.preventDefault();
      if (!down) { this.keys.delete(key); return; }
      if (this.openPanel && key!=='Escape') return;
      if (key==='Space'&&!event.repeat&&this.state!=='menu'&&Sky.flight.isAirborne(this)) {
        this.keys.delete(key);
        Sky.flight.roll(this);
        return;
      }
      this.keys.add(key);
      if (event.repeat) return;
      if (key==='Escape') {
        this.keys.clear();
        this.panel(this.openPanel?null:'pause');
        return;
      }
      if (this.openPanel) return;
      const wingmanOrders={Digit1:'avoid',Digit2:'recon',Digit3:'attack',Digit4:'standby',KeyR:'recall'};
      if (wingmanOrders[key]) {
        this.keys.delete(key);
        Sky.wingman.command(this,wingmanOrders[key]);
        return;
      }
      if (key==='KeyE') this.interactable()?.act();
    }

    debugFill() {
      if (this.sandbox) return this.restoreDebugVitals();
      this.demoSupply=true;
      Object.assign(this.p.stock,{plastic:64,metal:64,circuit:36,ticket:32});
      this.p.dur=flight.stats(this.p).dur;
      this.p.energy=flight.maxEnergy(this.p);
      this.p.hp=100; this.p.hunger=100; this.p.repair=0; this.p.glide=0;
      this.p.durRecovery=0; this.p.starvationTime=0;
      this.pulse('演示补给已送达 · 本局演示补给不计入载重');
    }

    input() {
      const has=(a,b)=>this.keys.has(a)||this.keys.has(b);
      const x=Number(has('KeyD','ArrowRight'))-Number(has('KeyA','ArrowLeft'));
      const y=Number(has('KeyS','ArrowDown'))-Number(has('KeyW','ArrowUp'));
      const d=Math.max(1,Math.hypot(x,y))*(this.events.reversed>this.elapsed?-1:1);
      return {x:x/d,y:y/d,sprint:has('ShiftLeft','ShiftRight')};
    }

    updateVitals(dt) {
      const p=this.p;
      const maxDur=flight.stats(p).dur;
      if (p.dur>0 && p.dur<maxDur && !p.repair) {
        p.durRecovery+=dt;
        if (p.durRecovery>=3-1e-8) {
          p.dur=Math.min(maxDur,p.dur+1);
          p.durRecovery=Math.max(0,p.durRecovery-3);
        }
      } else p.durRecovery=0;

      const hungerRate=.4*(this.events.breakfast>this.elapsed?2:1)*(p.buffs.thermos>this.elapsed?.5:1);
      const fedTime=p.hunger/hungerRate;
      p.hunger=Math.max(0,p.hunger-dt*hungerRate);
      if (fedTime>0) p.starvationTime=0;
      p.starvationTime+=Math.max(0,dt-fedTime);
      if (p.starvationTime>=3-1e-8) {
        p.hp=Math.max(0,p.hp-1);
        p.starvationTime=Math.max(0,p.starvationTime-3);
      }
    }

    update(dt) {
      const p=this.p;
      const input=this.input();
      if (input.x||input.y) { p.fx=input.x; p.fy=input.y; }
      this.elapsed+=dt;
      this.updateCollection(dt);
      const timeClue=Sky.progress.currentTimeClue(this);
      if(timeClue&&this.timeClueSeen!==timeClue.id) {
        this.timeClueSeen=timeClue.id;
        this.pulse(`发现时间回声 · ${timeClue.title}`);
      }
      this.flash=Math.max(0,this.flash-dt*2.8);
      this.statusWarning='';
      this.updateVitals(dt);
      if (this.isBoss) {
        Sky.wingman.update(this,dt);
        Sky.flight.updateMotorHeat(this,dt);
        Sky.boss.update(this,input,dt);
        if (!this.isBoss) return;
        Sky.airCombat.wingmanCombat(this);
        Sky.airCombat.updateProjectiles(this,dt);
      } else {
        Sky.events.update(this);
        flight.update(this,input,dt);
        Sky.wingman.update(this,dt);
        Sky.airCombat.update(this,dt);
        const previousZoom=this.zoom;
        this.zoom+=(Sky.worldZoom(this)-this.zoom)*(1-Math.exp(-dt*6));
        // Scale around the camera's tracking point while following the moving player.
        const {width,height}=Sky.viewForZoom(this.zoom), zoomShift=previousZoom/this.zoom-1;
        this.camera.x=clamp(this.camera.x+width*.585*zoomShift,0,Sky.WORLD.width-width);
        this.camera.y=clamp(this.camera.y+height*.51*zoomShift,0,Sky.WORLD.height-height);
        if (p.auto) {
          const item=this.nearbyNode(60);
          if (item&&!item.sealed) this.collect(item);
        }
        this.setCamera(false,dt);
        Sky.npc.update(this,dt);
        Sky.creatures.update(this,dt);
        if(this.introduceVisibleEnemies())return;
        if (this.elapsed>=this.nextSave && this.land) {
          this.save();
          this.nextSave=this.elapsed+18;
        }
      }
      this.aim=this.pointer?Sky.pointerToWorld(this,this.pointer):null;
      if(Sky.flight.isAirborne(this)&&this.p.bed>=2&&!this.openPanel) {
        if (this.mouse?.right) Sky.airCombat.fireMissile(this,'player');
        if (this.mouse?.left) Sky.airCombat.fireGun(this,'player');
      } else {
        if (this.mouse?.right) Sky.combat.attack(this,1);
        if (this.mouse?.left) Sky.combat.attack(this,0);
      }
      Sky.combat.update(this,dt);
      this.hint=this.interactable();
    }

    frame(now) {
      const dt=Math.min(.04,Math.max(0,(now-this.previous)/1000));
      this.previous=now;
      this.music?.update(dt);
      this.dynamicMusic?.update(dt);
      this.updateDynamicMusic();
      const fxNow=performance.now()/1000;
      this.facilityFx=this.facilityFx.filter(effect=>effect.until>fxNow);
      if ((this.state==='play'||this.state==='boss')&&!this.openPanel&&!this.consoleOpen) this.update(dt);
      this.sceneEffects.update(this);
      this.fps=(this.fps||60)*.93 + (dt?1/dt:60)*.07;
      this.renderer.render(this,this.state==='menu'?now/1000:this.elapsed);
      this.ui?.update(now);
      requestAnimationFrame(next=>this.frame(next));
    }
  }

  Sky.Game=Game;
})();
