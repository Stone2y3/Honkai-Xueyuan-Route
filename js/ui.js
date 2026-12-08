'use strict';

(() => {
  const {flight,progress,storage,clamp,resources,items,weapons,byId}=Sky;
  const $=id=>document.getElementById(id);
  const pad=n=>String(n).padStart(2,'0');
  function time(seconds) {
    const whole=Math.max(0,Math.ceil(seconds));
    return `${pad(Math.floor(whole/60))}:${pad(whole%60)}`;
  }
  function put(node,value) {
    if (node.textContent!==String(value)) node.textContent=value;
  }
  function fill(node,value) {
    node.style.width=`${clamp(value*100,0,100).toFixed(1)}%`;
  }
  function make(tag,classes,text) {
    const el=document.createElement(tag);
    if (classes) el.className=classes;
    if (text!==undefined) el.textContent=text;
    return el;
  }
  function itemImage(id,classes='item-art') {
    const image=make('img',classes);
    image.alt='';
    image.draggable=false;
    if(id)image.src=Sky.assets.itemFile(id);
    return image;
  }

  function button(text,onClick,disabled=false,classes='action') {
    const b=make('button',classes,text);
    b.type='button'; b.disabled=disabled;
    b.addEventListener('click',onClick);
    return b;
  }
  function row(title,details,b) {
    const el=make('div','action-row');
    const labels=make('div');
    labels.append(make('strong','',title),make('small','',details));
    el.append(labels);
    if (b) el.append(b);
    return el;
  }

  const prebuilt=['hp','hunger','energy','dur','boss'].map(k=>[k,$(`${k}-text`),$(`${k}-fill`)]);
  function stat(key,text,ratio) {
    const [_,out,bar]=prebuilt.find(entry=>entry[0]===key);
    put(out,text); fill(bar,ratio);
  }

  // 航图统一蓝白风格：浅蓝底 + 白色圆角岛屿卡片 + 蓝色描边，目标用橙色高亮。
  function minimap(canvas,game,detail=false,enlarged=false) {
    const ctx=canvas.getContext('2d');
    const ratio=enlarged?2:1;
    const {p,land}=game,w=canvas.width/ratio,h=canvas.height/ratio,pad=detail?24:4;
    const sc=Math.min((w-pad*2)/Sky.WORLD.width,(h-pad*2)/Sky.WORLD.height);
    const ox=(w-Sky.WORLD.width*sc)/2, oy=(h-Sky.WORLD.height*sc)/2;
    const x=v=>Math.round(ox+v*sc),y=v=>Math.round(oy+v*sc);
    const target=byId[Sky.objective(game).island];
    const card=(a,b,c,d,r,fill,stroke,line=1)=>{
      const rad=Math.min(r,c/2,d/2);
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(a,b,c,d,rad);
      else ctx.rect(a,b,c,d);
      ctx.fillStyle=fill;ctx.fill();
      if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=line;ctx.stroke();}
    };
    ctx.save();ctx.scale(ratio,ratio);
    ctx.fillStyle='#edf6fd';ctx.fillRect(0,0,w,h);
    if(detail){
      ctx.strokeStyle='#dbeaf8';ctx.lineWidth=1;ctx.beginPath();
      for(let a=ox%24;a<w;a+=24){ctx.moveTo(a,0);ctx.lineTo(a,h);}
      for(let b=oy%24;b<h;b+=24){ctx.moveTo(0,b);ctx.lineTo(w,b);}
      ctx.stroke();
    }
    const wall=Sky.eastWall;
    ctx.fillStyle='#d3e6f8';ctx.fillRect(x(wall.x),y(wall.y),wall.width*sc,wall.height*sc);
    if(detail){
      ctx.save();ctx.translate(x(wall.x)+wall.width*sc/2,y(wall.y)+wall.height*sc/2);
      ctx.rotate(Math.PI/2);ctx.fillStyle='#79a6d6';ctx.font='600 12px system-ui';ctx.textAlign='center';
      ctx.fillText('东侧风墙 · 学院路',0,4);ctx.restore();
    }
    const labels=[],bounds=[];
    ctx.fillStyle='#2daf8b22';
    ctx.strokeStyle='#25836b';ctx.lineWidth=detail?1.6:1;
    for(const zone of Sky.airCombat.safeZones){
      const left=x(zone.left),top=y(zone.top),width=x(zone.right)-left,height=y(zone.bottom)-top;
      ctx.fillRect(left,top,width,height);
      ctx.strokeRect(left,top,width,height);
    }
    for(const island of Sky.islands) {
      const a=x(island.x),b=y(island.y),iw=Math.max(3,island.width*sc),ih=Math.max(3,island.height*sc);
      const green=['park','camp','dorm','track'].includes(island.kind);
      const isTarget=island===target,isHere=island===land;
      if(detail) card(a+1,b+2,iw,ih,4,'#c6dcf0',null);
      card(a,b,iw,ih,detail?4:2,green?'#e5f4e9':'#ffffff',
        isTarget?'#e8912d':isHere?'#1f5fd0':'#8fb9e6',isTarget||isHere?2:1);
      if(detail){
        const blocks=Sky.campus.blocks[island.id]||(island.building?[[18,17,64,49]]:[]);
        if(!blocks.length){
          ctx.fillStyle='#cfe7d3';
          for(let k=0;k<5;k++){
            const gx=a+iw*(.16+k*.17),gy=b+ih*(.25+(k%2)*.35);
            ctx.beginPath();ctx.arc(gx,gy,Math.max(1,iw*.035),0,Math.PI*2);ctx.fill();
          }
        }
        for(const [u,v,bw,bh,sign] of blocks){
          const bx=a+iw*u/100,by=b+ih*v/100,sw=iw*bw/100,sh=ih*bh/100;
          card(bx,by,sw,sh,2,island.kind==='food'?'#f7e5cf':'#dfeaf7','#b9d1ea',.8);
          if(enlarged && sign && sw>8 && sh>6){
            ctx.font='bold 7px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#3b6ba8';
            ctx.fillText(sign,bx+sw/2,by+sh/2,sw-1);
          }
        }
        labels.push({island,a,b,iw,ih,isTarget});
        bounds.push([a-1,b-1,iw+2,ih+2]);
      }
    }
    if (!game.isBoss){
      ctx.strokeStyle='#e8912d';ctx.lineWidth=detail?2.4:1.4;
      ctx.setLineDash(detail?[8,5]:[3,2]);ctx.beginPath();
      ctx.moveTo(x(p.x),y(p.y));ctx.lineTo(x(target.cx),y(target.cy));ctx.stroke();ctx.setLineDash([]);
    }
    if(!game.isBoss&&p.bed>=2) {
      const drawRange=(point,range,color,label)=>{
        const radius=range*sc;
        if(radius<1)return;
        ctx.save();
        ctx.strokeStyle=color;ctx.lineWidth=detail?1.5:1;
        ctx.setLineDash(detail?[7,4]:[2,2]);
        ctx.globalAlpha=detail?.72:.58;
        ctx.beginPath();ctx.arc(x(point.x),y(point.y),radius,0,Math.PI*2);ctx.stroke();
        ctx.setLineDash([]);
        if(detail) {
          ctx.globalAlpha=.9;
          ctx.fillStyle=color;
          ctx.font='700 10px system-ui';
          ctx.textAlign='center';ctx.textBaseline='middle';
          ctx.fillText(label,x(point.x),y(point.y)-radius-5);
        }
        ctx.restore();
      };
      for(const source of Sky.airCombat.radarSources(game))
        drawRange(source,source.range,source.owner==='main'?'#2f80e0':'#28a99d',
          source.owner==='main'?`${source.label} ${source.range}px`:source.label);
    }
    if(detail){
      const occupied=[];
      const overlap=([a,b,c,d],[e,f,g,h])=>a<e+g&&a+c>e&&b<f+h&&b+d>f;
      ctx.font='600 12px "Microsoft YaHei",system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
      for(const {island,a,b,iw,ih,isTarget} of labels){
        const name=Sky.airCombat.safeZoneAt({x:island.cx,y:island.cy})?island.name+' · 防空安全区':island.name;
        const tw=Math.ceil(ctx.measureText(name).width)+12,th=17;
        const spots=[[a+(iw-tw)/2,b+ih+4],[a+(iw-tw)/2,b-th-4],[a+iw+4,b+(ih-th)/2],[a-tw-4,b+(ih-th)/2]];
        const options=spots.map(([lx,ly])=>[Math.round(clamp(lx,2,w-tw-2)),Math.round(clamp(ly,2,h-th-2)),tw,th]);
        const score=r=>occupied.filter(o=>overlap(o,r)).length*10+bounds.filter(o=>overlap(o,r)).length;
        const best=options.reduce((best,r)=>score(r)<score(best)?r:best);
        occupied.push(best);
        const [lx,ly]=best;
        card(lx,ly,tw,th,5,isTarget?'#f8bd68':'#ffffff',isTarget?'#e8912d':'#cfe0f2',1);
        ctx.fillStyle=isTarget?'#7a3d05':'#1c4a86';
        ctx.fillText(name,lx+tw/2,ly+th/2+.4);
      }
      card(10,10,44,22,6,'#1f5fd0',null);
      ctx.fillStyle='#fff';ctx.font='700 11px system-ui';ctx.textAlign='center';ctx.fillText('↑ 北',32,21);
    }
    const hotspot=Sky.map.hotspot(game)?.node||null;
    for(const node of game.nodes.all) if(Sky.map.available(node,game)){
      const pt=Sky.map.location(node);
      const hot=node===hotspot;
      ctx.fillStyle=hot?'#fff2a8':node.scoutedUntil>game.elapsed?'#66c9dc':'#efb958';
      ctx.fillRect(x(pt.x)-(hot?2:1),y(pt.y)-(hot?2:1),detail?3:hot?2:2,detail?3:hot?2:2);
      if(hot&&detail) {
        ctx.strokeStyle='#e8912d';ctx.lineWidth=1;
        ctx.beginPath();ctx.arc(x(pt.x),y(pt.y),5,0,Math.PI*2);ctx.stroke();
      }
    }
    for(const node of game.salvage||[]) {
      if(node.taken||node.expiresAt<=game.elapsed)continue;
      const sx=x(node.x),sy=y(node.y);
      ctx.strokeStyle='#ef8b6f';ctx.lineWidth=1;
      ctx.beginPath();ctx.arc(sx,sy,detail?4:2.5,0,Math.PI*2);ctx.stroke();
    }
    const timeClue=Sky.progress.currentTimeClue(game);
    if(timeClue) {
      const cx=x(timeClue.x),cy=y(timeClue.y);
      ctx.strokeStyle='#42bfc9';ctx.fillStyle='#dffcff';ctx.lineWidth=1;
      ctx.beginPath();ctx.arc(cx,cy,detail?4.5:3,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.beginPath();ctx.moveTo(cx,cy-2);ctx.lineTo(cx,cy);ctx.lineTo(cx+2,cy);ctx.stroke();
    }
    for(const node of game.nodes.air) {
      if(!(node.scoutedUntil>game.elapsed))continue;
      const px=x(node.x),py=y(node.y);
      ctx.strokeStyle='#66c9dc';ctx.lineWidth=1;
      ctx.beginPath();ctx.arc(px,py,detail?4:2.4,0,Math.PI*2);ctx.stroke();
    }
    for(const wm of game.wingmen||[]) {
      const wx=x(wm.x),wy=y(wm.y),r=detail?3.5:1.8;
      ctx.fillStyle=wm.mode==='evade'?'#e8912d':'#66c9dc';
      ctx.strokeStyle='#fff';ctx.lineWidth=1;
      ctx.beginPath();ctx.arc(wx,wy,r,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
    for(const enemy of game.airEnemies||[]) {
      if(enemy.dead||enemy.detectedUntil<=game.elapsed)continue;
      const ex=x(enemy.x),ey=y(enemy.y);
      ctx.fillStyle=enemy===game.airLock?'#ef6a63':'#e8912d';
      ctx.beginPath();
      ctx.moveTo(ex,ey-3);ctx.lineTo(ex+3,ey);ctx.lineTo(ex,ey+3);ctx.lineTo(ex-3,ey);
      ctx.closePath();ctx.fill();
    }
    for(const field of game.airfields||[]) {
      if(!field.discovered||field.destroyed||field.dead)continue;
      const fx=x(field.x),fy=y(field.y);
      ctx.save();ctx.translate(fx,fy);
      ctx.fillStyle='#173a4c';ctx.strokeStyle='#ef8b6f';ctx.lineWidth=1;
      ctx.fillRect(-5,-2.5,10,5);ctx.strokeRect(-5,-2.5,10,5);
      ctx.strokeStyle='#fff4dc';ctx.beginPath();
      ctx.moveTo(-3.5,0);ctx.lineTo(3.5,0);
      ctx.stroke();
      ctx.restore();
    }
    if(!game.isBoss){
      const px=x(p.x),py=y(p.y),r=detail?5:2.6;
      if(detail){ctx.strokeStyle='#1f5fd055';ctx.lineWidth=1;ctx.beginPath();ctx.arc(px,py,r+4,0,Math.PI*2);ctx.stroke();}
      ctx.fillStyle='#1f5fd0';ctx.strokeStyle='#fff';ctx.lineWidth=detail?2.5:1.5;
      ctx.beginPath();ctx.arc(px,py,r,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
    ctx.restore();
  }

  class Interface {
    constructor(game) {
      this.game=game;
      this.body=$('panel-body');
      this.base=$('backdrop');
      this.dialog=this.base.querySelector('.panel');
      this.previous=0;
      this.pending=null;
      this.lastFocus=null;
      this.storyLayer=$('story');
      this.storyCard=$('story-card');
      this.storyText=$('story-text');
      this.storyKicker=$('story-kicker');
      this.storyProgress=$('story-progress');
      this.storyNext=$('story-next');
      this.materials=new Map();
      this.itemTip=make('div','item-tooltip');
      this.itemTip.id='item-tooltip';
      this.itemTip.setAttribute('role','tooltip');
      this.itemTip.hidden=true;
      document.querySelector('.shell').append(this.itemTip);
      this.dialog.addEventListener('scroll',()=>this.hideItemTip(),{passive:true});
      // 武器槽对应鼠标左右键，用纯文本小标签；道具槽点击后直接使用。
      this.slots=['weapon-one','weapon-two','quick-one','quick-two','quick-three','quick-four'].map((id,index)=>{
        const outer=$(id), key=index<2?make('span','slot-key',index===0?'左键':'右键'):null, value=make('small');
        if (key) outer.append(key);
        const icon=itemImage(null,'item-art hud-item-art');
        icon.hidden=true;
        outer.append(icon,value);
        this.watchItem(outer,()=>index<2?this.game.p.slots[index]:this.game.p.hot[index-2]);
        if (index>=2) {
          outer.style.pointerEvents='auto';
          outer.title='点击使用道具';
          outer.addEventListener('click',event=>{
            event.stopPropagation();
            const {p}=this.game;
            p.selected=index-2;
            this.game.useItem();
          });
        }
        return {outer,key,value,icon};
      });
      for (const key of Object.keys(game.p.stock)) {
        const r=resources[key], item=make('span');
        const total=make('strong','','0');
        item.append(itemImage(key,'item-art hud-item-art'),document.createTextNode(r.name),total);
        this.watchItem(item,()=>key);
        $('materials').append(item);
        this.materials.set(key,total);
      }

      $('start').addEventListener('click',()=>this.startNew());
      $('start-sandbox').addEventListener('click',()=>this.start(undefined,{sandbox:true}));
      $('continue').addEventListener('click',()=>{
        const saved=storage.saved();
        if (saved) this.start(saved);
      });
      $('mission').addEventListener('click',()=>game.panel('quests'));
      $('inventory').addEventListener('click',()=>game.panel('inventory'));
      $('updates').addEventListener('click',()=>game.panel('updates'));
      $('scores').addEventListener('click',()=>game.panel('leaderboard'));
      $('audio').addEventListener('click',()=>this.toggleAudio());
      document.addEventListener('fullscreenchange',()=>{
        if (this.game.openPanel==='pause') this.refresh();
      });
      $('close').addEventListener('click',()=>this.close());
      $('pause').addEventListener('click',()=>game.panel('pause'));
      $('mini-button').addEventListener('click',()=>game.panel('map'));
      $('gear').addEventListener('click',()=>game.panel('gear'));
      $('stamps').addEventListener('click',()=>game.panel('stamps'));
      this.storyLayer.addEventListener('pointerdown',event=>{
        event.preventDefault();
        event.stopPropagation();
        game.advanceStory();
      });
      this.base.addEventListener('pointerdown',event=>{ if (event.target===this.base) this.close(); });
      this.refreshMenu();
      this.audio();
      $('start').focus();
    }

    refreshMenu() {
      $('continue').hidden=!storage.saved();
    }

    audio() {
      $('audio').setAttribute('aria-pressed',String(this.game.sfxEnabled));
      put($('audio').querySelector('span'),this.game.sfxEnabled?'音效开启':'音效关闭');
    }

    toggleAudio() {
      const game=this.game;
      game.sfxEnabled=!game.sfxEnabled;
      game.audioEnabled=game.sfxEnabled;
      if (game.sfxEnabled) game.sceneEffects.unlock();
      else game.sceneEffects.stop();
      storage.preferences({...storage.settings(),audio:game.audioEnabled,sfx:game.sfxEnabled});
      this.audio();
      game.sound(440,.08,.03);
    }

    toggleMusic() {
      const game=this.game;
      game.musicEnabled=!game.musicEnabled;
      game.music?.setEnabled(game.musicEnabled);
      storage.preferences({...storage.settings(),music:game.musicEnabled});
    }

    cycleMusicVolume() {
      const game=this.game;
      const levels=[.25,.4,.55,.7,1];
      const next=levels.find(level=>level>game.musicVolume+.001)??levels[0];
      game.musicVolume=next;
      game.music?.setVolume(next);
      storage.preferences({...storage.settings(),musicVolume:next});
    }

    toggleSceneMusic() {
      const game=this.game;
      game.sceneMusicEnabled=!game.sceneMusicEnabled;
      game.dynamicMusic?.setEnabled(game.sceneMusicEnabled);
      game.dynamicCueName=null;
      storage.preferences({...storage.settings(),sceneMusic:game.sceneMusicEnabled});
    }

    cycleSceneMusicVolume() {
      const game=this.game;
      const levels=[.2,.3,.45,.6,.8];
      const next=levels.find(level=>level>game.sceneMusicVolume+.001)??levels[0];
      game.sceneMusicVolume=next;
      game.dynamicMusic?.setVolume(next);
      storage.preferences({...storage.settings(),sceneMusicVolume:next});
    }


    startNew() {
      if (!storage.saved()) return this.start();
      this.game.panel('new');
    }

    start(record,options) {
      this.inventoryPage=0;
      this.pending=null;
      if (this.game.sfxEnabled) this.game.sceneEffects.unlock();
      this.game.music?.unlock();
      this.game.dynamicMusic?.unlock();
      this.base.hidden=true;
      $('menu').hidden=true;
      $('hud').hidden=false;
      this.game.canvas.classList.add('is-playing');
      this.game.start(record,options);
      if (this.game.sandbox) this.game.panel('sandbox');
      this.game.sound(320,.2,.05);
      if(!this.game.openPanel&&!this.game.story) this.game.canvas.focus();
      this.update(performance.now(),true);
    }

    menu() {
      this.game.reset();
      this.game.music?.stop(.2);
      this.game.dynamicMusic?.stop(.2);
      this.game.state='menu';
      this.base.hidden=true;
      $('menu').hidden=false;
      $('hud').hidden=true;
      this.game.canvas.classList.remove('is-playing');
      this.refreshMenu();
      $('start').focus();
    }

    close() {
      if (this.game.state==='result') return this.menu();
      this.game.openPanel=null;
      this.show(null);
    }

    story(model) {
      const visible=Boolean(model);
      this.storyLayer.hidden=!visible;
      document.body.classList.toggle('story-playing',visible);
      if (!visible) {
        this.storyText.replaceChildren();
        this.storyText.classList.remove('quote');
        if (this.game.state!=='menu'&&this.game.state!=='result') this.game.canvas.focus();
        return;
      }
      const line=model.lines[model.index]||{};
      const speaker=line.speaker||(line.quote?'主角':'旁白');
      put(this.storyKicker,`${model.title||'剧情'} · ${speaker}`);
      put(this.storyProgress,`${pad(model.index+1)} / ${pad(model.lines.length)}`);
      put(this.storyText,line.text||'');
      this.storyText.classList.remove('story-line-in');
      void this.storyText.offsetWidth;
      this.storyText.classList.add('story-line-in');
      this.storyText.classList.toggle('quote',Boolean(line.quote));
      const label=model.index>=model.lines.length-1?'点击醒来':'点击继续';
      this.storyNext.replaceChildren(document.createTextNode(label+' '),make('span','','▾'));
      if (model.index===0) this.storyCard.focus({preventScroll:true});
    }

    heading(kicker,title) {
      put($('panel-kicker'),kicker);
      put($('panel-title'),title);
    }

    actions() {
      const area=make('div','action-list');
      this.body.append(area);
      return area;
    }

    paragraph(text,classes) { this.body.append(make('p',classes||'',text)); }

    hideItemTip(owner) {
      if(owner&&owner!==this.tipOwner)return;
      this.tipOwner?.removeAttribute('aria-describedby');
      this.tipOwner=null;
      this.itemTip.hidden=true;
    }

    watchItem(el,getId) {
      const show=()=>{
        const id=getId();
        if(!id)return;
        this.hideItemTip();
        const name=progress.name(id);
        this.itemTip.replaceChildren(itemImage(id,'item-tip-art'),make('strong','',name),
          make('span','','效果：待定'),make('span','','描述：'+name));
        this.tipOwner=el;
        el.setAttribute('aria-describedby',this.itemTip.id);
        this.itemTip.hidden=false;
        const bounds=el.getBoundingClientRect(),tip=this.itemTip.getBoundingClientRect();
        const x=clamp(bounds.left,8,Math.max(8,window.innerWidth-tip.width-8));
        const down=bounds.bottom+8;
        const y=down+tip.height<=window.innerHeight?down:Math.max(8,bounds.top-tip.height-8);
        this.itemTip.style.left=x+'px';
        this.itemTip.style.top=y+'px';
      };
      el.addEventListener('pointerenter',show);
      el.addEventListener('pointerleave',()=>this.hideItemTip(el));
      el.addEventListener('focus',show);
      el.addEventListener('blur',()=>this.hideItemTip(el));
    }

    itemRow(id,...args) {
      const el=row(...args);
      el.querySelector('strong').prepend(itemImage(id,'item-art item-row-art'));
      el.tabIndex=0;
      this.watchItem(el,()=>id);
      return el;
    }

    stock() {
      const grid=make('div','stock');
      const {p}=this.game;
      for (const [key,n] of Object.entries(p.stock)) {
        const card=make('div');
        card.tabIndex=0;
        this.watchItem(card,()=>key);
        card.append(itemImage(key,'item-art item-row-art'),make('span','',resources[key].name),make('strong','',n));
        grid.append(card);
      }
      this.body.append(grid);
    }

    show(id,refresh=false) {
      this.hideItemTip();
      this.dialog.classList.toggle('map-panel',id==='map');
      this.dialog.classList.toggle('quest-panel',id==='quests');
      if (!id) {
        this.base.hidden=true;
        this.pending=null;
        if (this.game.state==='menu') (this.lastFocus||$('start')).focus();
        else this.game.canvas.focus({preventScroll:true});
        return;
      }
      if (!refresh) {
        this.bagSelection=null;
        if(id==='trade') { this.tradeMode=null;this.tradeNotice=''; }
        if(id==='quests') this.questPage=Sky.quests.currentIndex(this.game);
        if(id==='updates') this.releaseIndex=0;
        this.pending=null;
        this.lastFocus=document.activeElement;
        this.game.keys.clear();
      }
      this.base.hidden=false;
      this.body.replaceChildren();
      const draw={
        new:()=>this.newGame(),prologue:()=>this.prologue(),pause:()=>this.pause(),gear:()=>this.gear(),
        workshop:()=>this.workshop(),trade:()=>this.trade(),
        air:()=>this.airCombat(),itemGuide:()=>this.itemGuide(),map:()=>this.map(),stamps:()=>this.stamps(),
        inventory:()=>this.inventory(),quests:()=>this.quests(),updates:()=>this.updates(),
        sandbox:()=>this.sandbox(),mainPuzzle:()=>this.mainPuzzle(),leaderboard:()=>this.leaderboard(),
      }[id];
      draw?.();
      if (!refresh) $('close').focus();
    }

    refresh() { this.show(this.game.openPanel,true); }

    inventory() {
      const game=this.game,p=game.p,bag=Sky.inventory;
      const saved=bag.sync(p);
      const count=saved.findLastIndex(Boolean)+1;
      const pages=Math.max(1,Math.ceil(count/bag.PAGE_SIZE));
      this.inventoryPage=Math.min(this.inventoryPage||0,pages-1);
      this.heading('物资','背包');
      this.paragraph('拖动或依次点击两个格子以移动物品。');
      const same=(a,b)=>a&&b&&a.kind===b.kind&&a.index===b.index;
      const move=(from,to)=>{
        if(!same(from,to)&&!bag.move(p,from,to)) this.bagNotice='这个格子不能放入该物品';
        else { this.bagNotice='';game.save(); }
        this.bagSelection=null;
        this.refresh();
      };
      const cell=(kind,index,label)=>{
        const slot={kind,index},id=bag.value(p,slot);
        const quantity=id?bag.count(p,id):0;
        const el=button('',()=>{
          if(this.bagSelection) move(this.bagSelection,slot);
          else if(id){this.bagSelection=slot;this.refresh();}
        },false,'inventory-cell');
        el.dataset.slot=kind;
        el.dataset.index=index;
        el.draggable=Boolean(id);
        el.classList.toggle('picked',Boolean(same(this.bagSelection,slot)));
        el.setAttribute('aria-label',[label,id?progress.name(id):'空格',quantity>1?'数量 '+quantity:''].filter(Boolean).join(' · '));
        if(label)el.append(make('small','slot-label',label));
        if(id) {
          el.append(itemImage(id,'item-art inventory-item-art'),make('span','slot-name',progress.name(id)));
          this.watchItem(el,()=>id);
          if(quantity>1)el.append(make('span','slot-count',quantity===Infinity?'∞':'×'+quantity));
          el.dataset.item=id;
        }
        el.addEventListener('dragstart',event=>{
          this.hideItemTip();
          event.dataTransfer.setData('application/x-buaa-slot',JSON.stringify(slot));
          event.dataTransfer.effectAllowed='move';
        });
        el.addEventListener('dragover',event=>event.preventDefault());
        el.addEventListener('drop',event=>{
          event.preventDefault();
          const value=event.dataTransfer.getData('application/x-buaa-slot');
          if(!value)return;
          try {
            const from=JSON.parse(value);
            if(['bag','weapon','item'].includes(from.kind)&&Number.isInteger(from.index)&&from.index>=0) move(from,slot);
          } catch {}
        });
        return el;
      };
      const grid=make('div','inventory-grid');
      for(let i=0;i<bag.PAGE_SIZE;i++) grid.append(cell('bag',this.inventoryPage*bag.PAGE_SIZE+i,''));
      this.body.append(grid);
      if(pages>1){
        const pagesBar=make('div','quest-nav');
        pagesBar.append(button('上一页',()=>{this.inventoryPage--;this.bagSelection=null;this.refresh();},this.inventoryPage===0),
          make('span','',`${this.inventoryPage+1} / ${pages}`),
          button('下一页',()=>{this.inventoryPage++;this.bagSelection=null;this.refresh();},this.inventoryPage===pages-1));
        this.body.append(pagesBar);
      }
      const bar=make('div','inventory-quick');
      for(let i=0;i<2;i++)bar.append(cell('weapon',i,i===0?'左键武器':'右键武器'));
      for(let i=0;i<4;i++)bar.append(cell('item',i,'道具 '+(i+1)));
      this.body.append(bar);
      if(this.bagNotice)this.paragraph(this.bagNotice);
    }

    turnQuestPage(delta) {
      if(!Sky.quests.canTurn(this.game,this.questPage,delta))return;
      this.questPage+=delta;
      this.refresh();
      this.body.querySelector('.quest-nav button:not(:disabled)')?.focus({preventScroll:true});
    }

    quests() {
      const game=this.game,book=Sky.quests,index=this.questPage,task=book.tasks[index];
      const submitted=book.completed(game,index);
      this.heading(`任务 ${task.id} / ${book.tasks.length}`,task.text);
      const details=make('div','quest-details');
      details.append(make('p','',task.hint),make('p','quest-check',submitted?'已提交':book.requirements(game,index)));
      const nav=make('div','quest-nav');
      nav.append(book.canTurn(game,index,-1)?button('← 上一任务',()=>this.turnQuestPage(-1)):make('span'),
        button(submitted?'已提交':'检测并提交',()=>{
          if(!book.submit(game,index))game.pulse('尚未满足任务条件','warn');
          this.refresh();
          (this.body.querySelector('.quest-next')||this.body.querySelector('.quest-nav button:not(:disabled)'))?.focus({preventScroll:true});
        },submitted),
        book.canTurn(game,index,1)?button('下一任务 →',()=>this.turnQuestPage(1),false,'action quest-next'):make('span'));
      this.body.append(details,nav,make('p','quest-controls','← / → 翻页 · J 或 Esc 返回游戏'));
    }

    updates() {
      const releases=JSON.parse($('release-notes').textContent);
      const current=releases[this.releaseIndex];
      this.heading(`版本 ${current.version}`,'更新公告');
      const tabs=make('div','panel-buttons trade-tabs');
      releases.forEach(({version},index)=>{
        const tab=button(`版本 ${version}`,()=>{
          this.releaseIndex=index;
          this.refresh();
          this.body.querySelector('.release-tabs [aria-pressed="true"]')?.focus({preventScroll:true});
        });
        tab.setAttribute('aria-pressed',String(index===this.releaseIndex));
        tabs.append(tab);
      });
      tabs.classList.add('release-tabs');
      this.body.append(tabs,make('div','release-notes',current.notes.split('\n').slice(2).join('\n')));
    }

    newGame() {
      this.heading('NEW GAME','开始新游戏');
      this.paragraph('开局会覆盖当前校园进度。本地排行榜仍会保留。');
      const area=this.actions();
      area.append(row('重新从求是广场起飞','确定后建立新的存档',button('确认开局',()=>this.start(),false,'action confirm')));
    }

    prologue() {
      this.heading('序章 · 折叠之前','图书馆一层的晚自习');
      for (const line of Sky.prologue) this.paragraph(line.text,line.quote?'quote':'');
      this.actions().append(row('从求是广场出发','到飞床旁按 E 登床',button('去看飞床',()=>this.close(),false,'action confirm')));
    }

    sandbox() {
      const game=this.game;
      if (!game.sandbox) return;
      this.heading('SANDBOX','调试模式');
      this.paragraph('校园卡 Lv4 · 材料、道具和弹药无限。正式存档和排行榜独立。按 F3 可随时打开这个面板。');
      const actions=this.actions();
      actions.append(
        row('快速整备','B 键也可以打开整备界面',button('全道具与武器',()=>game.panel('gear'))),
        row('恢复状态','补满生命、饱食、耐久和电量',button('恢复',()=>{game.restoreDebugVitals();this.close();})),
        row('黑寡妇 P-61','直接进入博物馆停机坪，可重复挑战',button('开始挑战',()=>{
          const museum=byId.museum;
          if (!game.debugTravel(museum)) return;
          Sky.buildings.enter(game);
          Sky.boss.start(game);
          this.close();
        })),
      );
      this.body.append(make('h3','','召唤怪物'));
      this.paragraph('在可战斗的空岛或建筑内召唤。可以先跳转到求是广场。');
      const summons=make('div','panel-buttons');
      for (const [id,type] of Object.entries(Sky.creatures.types)) {
        summons.append(button(type.name,()=>{
          if (Sky.creatures.spawn(game,id)) {
            game.pulse(`已召唤${type.name}`);
            this.close();
          } else game.pulse('请找一处宽敞的空岛或房间再召唤','warn');
        },game.isBoss||!game.land||Sky.flight.isAirborne(game)||game.land.id==='concert'));
      }
      this.body.append(summons);
      this.body.append(make('h3','','跳转到空岛'));
      const locations=make('div','panel-buttons');
      for (const island of Sky.islands) locations.append(button(island.name,()=>{
        if (game.debugTravel(island)) this.close();
      }));
      this.body.append(locations);
    }

    pause() {
      this.heading('PAUSED','游戏暂停');
      const area=this.actions();
      area.append(
        row('继续飞行','',button('继续',()=>this.close())),
        row('保存校园进度',this.game.sandbox?'本局为临时试玩':this.game.isBoss?'离开挑战后可存档':'',button('保存',()=>{
          const b=area.querySelector('[data-save]');
          const ok=this.game.save();
          if (b) put(b,ok?'已保存':'浏览器禁止存档');
        },this.game.isBoss||this.game.sandbox)),
        row('音效','',button(this.game.sfxEnabled?'关闭':'开启',()=>{
          this.toggleAudio();
          this.refresh();
        })),
        row('剧情/主题音乐',this.game.musicEnabled?`开启 · ${Math.round(this.game.musicVolume*100)}%`:'关闭',button(this.game.musicEnabled?'关闭':'开启',()=>{
          this.toggleMusic();
          this.refresh();
        })),
        row('剧情音乐音量',`${Math.round(this.game.musicVolume*100)}%`,button('调节',()=>{
          this.cycleMusicVolume();
          this.refresh();
        })),
        row('探索/战斗音乐',this.game.sceneMusicEnabled?`开启 · ${Math.round(this.game.sceneMusicVolume*100)}%`:'关闭',button(this.game.sceneMusicEnabled?'关闭':'开启',()=>{
          this.toggleSceneMusic();
          this.refresh();
        })),
        row('场景音乐音量',`${Math.round(this.game.sceneMusicVolume*100)}%`,button('调节',()=>{
          this.cycleSceneMusicVolume();
          this.refresh();
        })),
        row('飞机与机场美术',Sky.art.classicAircraft?'整合版 · 8 朝向':'文件夹版 · 16 朝向',button('切换',()=>{
          Sky.art.classicAircraft=!Sky.art.classicAircraft;
          storage.preferences({...storage.settings(),aircraftStyle:Sky.art.classicAircraft?'classic':'animated'});
          this.refresh();
        })),
        row('全屏','',button(document.fullscreenElement?'退出':'进入',()=>this.game.toggleFullscreen?.())),
        row('返回标题页','',button('返回',()=>{
          this.game.save();
          this.menu();
        })),
      );
      const saveButton=area.querySelectorAll('button')[1];
      if (saveButton) saveButton.dataset.save='';
      if (this.game.sandbox) area.append(row('调试工具','跳转、召唤和挑战 Boss',button('打开',()=>this.game.panel('sandbox'))));
      if (this.game.debug) {
        area.append(row('调试 · 清空续航','在云层中触发滑翔，用于演示迫降',button('续航归零',()=>{
          this.game.p.energy=0;
          this.close();
        },Boolean(this.game.land)||this.game.isBoss)));
      }
    }

    workshop() {
      const game=this.game,{p}=game;
      this.heading('QIU SHI PLAZA',game.land.id==='plaza'?'求是广场 · 工作台':'主楼 · 航模社工作台');
      this.stock();
      const levels=this.actions();
      const nextBench=p.bench===1?'bench2':p.bench===2?'bench3':null;
      if (nextBench) {
        const allowed=p.manual&&(game.land.id==='plaza'||p.bench===1);
        levels.append(row(`工作台 Lv${p.bench} → Lv${p.bench+1}`,
          `${progress.costText(Sky.prices[nextBench])}${allowed?'':' · 先去图书馆取手册'}`,
          button('升级',()=>{progress.craft(game,nextBench);this.refresh();},!allowed||!progress.canPay(p,Sky.prices[nextBench]))));
      } else levels.append(row(`工作台 Lv3${p.stamps.length===16?'+':''}`,'已可制作全部滑翔机零件'));
      if (game.land.id!=='plaza') return;
      if (p.bed<Sky.levels.length) {
        const next=p.bed+1, data=Sky.levels[next-1], key='bed'+next;
        const requirements={
          2:'工作台 Lv2 · 校园卡 Lv1',
          3:'已合成首个滑翔机零件',
          4:'已完成音乐厅兑换并合成滑翔引擎',
          5:'工作台 Lv3 · 已完成音乐厅兑换并合成滑翔引擎',
        }[next];
        levels.append(row(`${Sky.vehicleName(game)} → ${data.name} · ${data.energy} 电量 / 耐久 ${data.dur}`,
          `${progress.costText(Sky.prices[key])} · ${requirements}`,
          button('升级载具',()=>{progress.craft(game,key);this.refresh();},!progress.canUpgrade(game,next)||!progress.canPay(p,Sky.prices[key]))));
      } else levels.append(row(`${Sky.vehicleName(game)} · Lv5`,'完整试飞构型 · Boss 前最终升级'));
      const repair=progress.repairCost(p),maxDur=flight.stats(p).dur;
      levels.append(row(`结构修复 · 耐久 ${Math.round(p.dur)}/${maxDur}`,
        repair?`${progress.costText(repair)} · 修复至满耐久`:'载具结构完好',
        repair?button('修复',()=>{progress.repairVehicle(game);this.refresh();},!progress.canPay(p,repair)):null));
      this.body.append(make('h3','',`滑翔机 · ${p.parts.length}/3`));
      const parts=this.actions();
      for (const [id,name] of Object.entries(Sky.components)) {
        const price=progress.recipe(p,id);
        const min=id==='tail'?3:2;
        const done=p.parts.includes(id);
        parts.append(row(name,done?'已完成':`${progress.costText(price)} · 工作台 Lv${min}`,
          button(done?'已组装':'合成',()=>{progress.craft(game,id);this.refresh();},done||p.bench<min||!progress.canPay(p,price))));
      }
      const actions=make('div','panel-buttons');
      actions.append(button('武器整备与强化',()=>game.panel('gear')));
      actions.append(button('空中系统',()=>game.panel('air')));
      this.body.append(actions);
    }

    trade() {
      const game=this.game,market=Sky.trade;
      this.heading(game.land.name,'霓虹交易终端');
      this.stock();
      const tabs=make('div','panel-buttons trade-tabs');
      for(const [mode,label] of [['buy','购买'],['sell','出售']]){
        const tab=button(label,()=>{
          this.tradeMode=mode;
          this.tradeNotice='';
          this.refresh();
        });
        tab.setAttribute('aria-pressed',String(this.tradeMode===mode));
        tabs.append(tab);
      }
      this.body.append(tabs);
      if(this.tradeMode) {
        const buy=this.tradeMode==='buy';
        const offers=buy?market.offers(game):market.sales(game);
        const area=this.actions();
        if(!offers.length)this.paragraph('背包中没有可出售的物品。');
        for(const offer of offers){
          const {id,amount}=offer;
          const details=buy?progress.costText(offer.price):`获得食堂券 ×${offer.tickets}`;
          const sold=buy&&offer.limit!==undefined&&(game.p.bought[id]||0)>=offer.limit;
          area.append(this.itemRow(id,`${progress.name(id)} ×${amount}`,details,
            button(sold?'售罄':buy?'购买':'出售',()=>{
              const ok=buy?market.buy(game,id):market.sell(game,id);
              this.tradeNotice=ok?`${buy?'已购买':'已出售'} ${progress.name(id)} ×${amount}`:'交易失败';
              this.refresh();
            },buy&&!market.canBuy(game,offer))));
        }
      }
      if(this.tradeNotice) {
        const status=make('p','',this.tradeNotice);
        status.setAttribute('role','status');
        this.body.append(status);
      }
      if(game.land.id==='concert') {
        const actions=make('div','panel-buttons');
        actions.append(button('载具与武器整备',()=>game.panel('gear')),
          button('空中系统',()=>game.panel('air')),
          button(this.pending==='return'?'确认返回求是广场':'单程返回求是广场',()=>{
            if(this.pending!=='return') {this.pending='return';this.refresh();return;}
            flight.returnCamp(game);
            game.setCamera(true);
            game.hint=null;
            this.close();
            game.save();
          }));
        this.body.append(actions);
      }
    }

    gear() {
      const game=this.game,{p}=game;
      const canEquip=game.sandbox||game.land?.id==='plaza'||game.land?.id==='concert'&&game.inside==='concert';
      this.heading('LOADOUT','飞床整备');
      const mass=game.sandbox?0:flight.weight(p),cap=flight.capacity(p);
      this.paragraph(`${Sky.vehicleName(game)} · Lv${p.bed} · 电量上限 ${flight.maxEnergy(p).toFixed(0)} · 载重 ${game.sandbox?'免载重':`${mass}/${cap}`}${game.sandbox?'':game.demoSupply?'（演示补给）':mass>cap?`（超载 · 移速 ×${flight.loadFactor(mass,cap).toFixed(2)}）`:''}`);
      const detail=p.bed>=2&&Sky.assets.meta('beijingOneDetail')?.file;
      if (detail) {
        const image=make('img','vehicle-detail');
        image.alt='北京一号双发飞机';
        image.src=detail;
        this.body.append(image);
      }
      const airActions=make('div','panel-buttons');
      airActions.append(button('雷达、机枪与导弹',()=>game.panel('air')),
        button('道具获取图鉴',()=>game.panel('itemGuide')));
      this.body.append(airActions);
      this.stock();
      this.body.append(make('h3','','双武器槽'));
      const arms=this.actions();
      for (const [id,level] of Object.entries(p.weapons)) {
        const def=weapons[id];
        const pack=make('div','panel-buttons');
        if (canEquip) for (const slot of [0,1]) {
          pack.append(button(slot===0?'装到左键':'装到右键',()=>{
            Sky.inventory.equip(p,id,'weapon',slot);
            game.save();
            this.refresh();
          },p.slots[slot]===id));
        }
        const price=progress.weaponPrice(level);
        if (game.land?.id==='plaza'&&price) pack.append(button('强化',()=>{
          progress.upgradeWeapon(game,id);
          this.refresh();
        },!progress.canPay(p,price)));
        arms.append(this.itemRow(id,`${def.name} +${level}`,
          `${p.slots.includes(id)?`已装备 ${p.slots.indexOf(id)===0?'左键':'右键'} · `:''}${def.damage} 伤害 · ${def.range}px 射程${def.ammo?` · 弹药 ${p.ammo[id]}/${def.ammo}`:''}${price&&game.land?.id==='plaza'?` · 强化 ${progress.costText(price)}`:''}`,pack.children.length?pack:null));
      }
      if (!canEquip) this.paragraph('回求是广场或晨兴音乐厅后可更换武器。');
      this.body.append(make('h3','','道具'));
      const supplies=this.actions();
      const carried=Object.entries(p.items).filter(([,count])=>count>0);
      if (!carried.length) this.paragraph('暂时没有道具。打捞、抢饭和音乐厅兑换都能获得。');
      for (const [id,n] of carried) {
        const pack=make('div','panel-buttons');
        if (!Sky.passiveItems.includes(id)) {
          for (const slot of [0,1,2,3]) {
            pack.append(button(`放入 ${slot+1}`,()=>{
              Sky.inventory.equip(p,id,'item',slot);
              game.save();
              this.refresh();
            },p.hot[slot]===id));
          }
          pack.append(button('使用',()=>{
            game.useItem(id);
            this.refresh();
          }));
        }
        supplies.append(this.itemRow(id,`${items[id]} ×${n}`,p.hot.includes(id)?`快捷格 ${p.hot.indexOf(id)+1}`:'',pack.children.length?pack:null));
      }
      this.body.append(make('h3','','卸货'));
      const drops=make('div','panel-buttons');
      for (const [key,n] of Object.entries(p.stock)) {
        const count=Math.min(n,5);
        drops.append(button(this.pending===key?`确认丢弃${count}份`:`丢弃${resources[key].name} ×${count}`,()=>{
          if (this.pending===key) { p.stock[key]-=count;this.pending=null; }
          else this.pending=key;
          this.refresh();
        },!n,this.pending===key?'action confirm':'action'));
      }
      this.body.append(drops);
    }

    airCombat() {
      const game=this.game,p=game.p,air=Sky.airCombat;
      this.heading('AIR SYSTEMS','雷达与空中武器');
      this.paragraph('空中作战：左键机炮，右键发射导弹。雷达负责发现和锁定；主机还可安装太阳能发电机与电机散热器。翻滚不再使用冷却时间，而是积累电机热量。');
      this.paragraph(`当前载具 Lv${p.bed} · 僚机平台固定为 Lv2 · 雷达 Lv0 仍可探测近距离目标。升级需要停在求是广场。`);
      const effects={
        radar:level=>`探测半径 ${air.radarRange(level)}px`,
        gun:level=>{const s=air.gunStats(level);return `伤害 ${s.damage.toFixed(1)} · 射速 ${s.rate.toFixed(1)}/s · 射程 ${Math.round(s.range)}px`;},
        missile:level=>{const s=air.missileStats(level);return `伤害 ${s.damage} · 冷却 ${s.cooldown.toFixed(1)}s · 锁定 ${Math.round(s.range)}px`;},
        stealth:level=>`敌方有效探测距离 ×${air.stealthFactor(level).toFixed(2)}`,
        generator:level=>`飞行回充 ${air.generatorRate(level).toFixed(2)} 电量/s · 悬停 ×1.25 · 冲刺/射击效率降低`,
        cooling:level=>`散热 ${air.coolingRate(level)}/s · 单次翻滚发热 ${air.rollHeatBurst(level)} · 翻滚持续发热 ${air.rollHeatRate(level)}/s`,
      };
      for(const target of air.owners(game)) {
        this.body.append(make('h3','',`${target.name} · 平台 Lv${target.platform}`));
        const rows=this.actions();
        for(const [part,definition] of Object.entries(air.PARTS)) {
          if((part==='generator'||part==='cooling')&&target.id!=='player')continue;
          if(p.bed<definition.unlock) {
            rows.append(row(definition.name,'',make('small','','载具 Lv'+definition.unlock+' 解锁')));
            continue;
          }
          const level=target.systems[part]||0;
          if(level>=definition.max) {
            rows.append(row(`${definition.name} Lv${level}`,`${effects[part](level)} · 已满级`));
            continue;
          }
          const price=air.upgradeCost(part,level);
          rows.append(row(`${definition.name} Lv${level} → Lv${level+1}`,
            `${effects[part](level)} → ${effects[part](level+1)} · ${progress.costText(price)}`,
            button('升级',()=>{air.upgrade(game,target.id,part);this.refresh();},
              game.land?.id!=='plaza'||!progress.canPay(p,price))));
        }
      }
    }

    map() {
      this.heading('XUEYUANLU FLIGHT CHART','学院路空岛航图');
      const obj=Sky.objective(this.game),target=byId[obj.island];
      const route=flight.estimateRoute(this.game,Sky.center(target));
      this.paragraph(`目的地 ${target.name} · 直线距离 ${Math.round(route.distance)} px · 预计 ${route.seconds.toFixed(1)} 秒，耗电 ${route.energy.toFixed(1)}`);
      const canvas=make('canvas','map-large');
      canvas.width=990;canvas.height=670;
      canvas.setAttribute('aria-label','学院路校区 22 座空岛。蓝点表示当前位置，橙色虚线指向任务目的地。');
      const bar=make('div','chart-tools');
      bar.append(
        make('span','chart-player','当前位置'),
        make('span','chart-target','任务航线'),
        make('span','chart-resource','资源'),
        make('span','chart-airfield','机场'),
        make('span','chart-enemy','敌机'),
        make('span','chart-radar','雷达范围'),
      );
      const frame=make('div','chart-frame');
      frame.tabIndex=0;
      frame.setAttribute('aria-label','航图，放大后可滚动查看');
      const zoom=button('放大航图',()=>{
        const enlarged=frame.classList.toggle('zoomed');
        zoom.textContent=enlarged?'显示全图':'放大航图';
        zoom.setAttribute('aria-pressed',String(enlarged));
        canvas.width=enlarged?1980:990;canvas.height=enlarged?1340:670;
        minimap(canvas,this.game,true,enlarged);
        if(enlarged){
          const player=this.game.isBoss?Sky.center(byId.museum):this.game.p;
          const sc=Math.min((canvas.width-88)/Sky.WORLD.width,(canvas.height-88)/Sky.WORLD.height);
          const u=.5+(player.x-Sky.WORLD.width/2)*sc/canvas.width;
          const v=.5+(player.y-Sky.WORLD.height/2)*sc/canvas.height;
          frame.scrollLeft=u*canvas.clientWidth-frame.clientWidth/2;
          frame.scrollTop=v*canvas.clientHeight-frame.clientHeight/2;
        }
      });
      zoom.setAttribute('aria-pressed','false');
      bar.append(zoom);frame.append(canvas);this.body.append(bar,frame);
      minimap(canvas,this.game,true);
    }

    stamps() {
      const p=this.game.p;
      this.heading('CAMPUS STAMPS',`校园图鉴 · ${p.stamps.length}/16`);
      this.paragraph(`拾取效率加成 +${p.stamps.length*2}% · 集齐可解锁毕业设计图纸。`);
      this.actions().append(row('道具获取图鉴','查看消耗品、素材和武器分别从哪里获得',
        button('打开',()=>this.game.panel('itemGuide'))));
      this.body.append(make('h3','',`时间回声 · ${(p.timeClues||[]).length}/${Sky.timeClues.length}`));
      const active=Sky.progress.currentTimeClue(this.game);
      const archive=Sky.progress.mainPuzzleState(p);
      const clues=this.actions();
      for(const clue of Sky.timeClues) {
        const found=(p.timeClues||[]).includes(clue.id);
        const current=active?.id===clue.id;
        const detail=current&&clue.id==='flight-log'?
          `主楼档案残片 ${archive.fragments.length}/${Sky.progress.mainFragments.length}${archive.solved?' · 密码已解':''}`:
          current?`前往${byId[clue.island].name}寻找`:'随主线和前一条线索解锁';
        clues.append(row(
          found?`${clue.stage} · ${clue.title}`:current?`${clue.stage} · ${clue.title} · 等待读取`:
            `时间线索 ${String(Sky.timeClues.indexOf(clue)+1).padStart(2,'0')} · ${clue.stage}`,
          found?clue.summary:detail,
          make('small','',found?'已收集':current?'发现时间回声':'未解锁'),
        ));
      }
      const guide=make('details');guide.append(make('summary','action','建筑楼层与资料来源'));
      guide.append(make('p','','下表列出游戏可探索的楼层。已查到的建筑层数或开放区域见各条资料；室内家具与动线为游戏设计。'));
      for(const i of Sky.islands.filter(i=>i.building)){
        const seen=new Set();
        for(const e of Sky.buildings.entries(i)){
          const d=Sky.floors.info(i,e.name);
          const key=i.id==='family'?i.name:e.name;if(seen.has(key))continue;seen.add(key);
          const item=row(key,(d.basement?'B1、':'')+'1–'+d.max+'F · '+d.note);
          if(d.source){const [title,url]=Sky.floors.refs[d.source],a=make('a','',title);a.href=url;a.target='_blank';a.rel='noopener noreferrer';item.append(a);}
          guide.append(item);
        }
      }
      this.body.append(guide);
      const grid=make('div','stamp-grid');
      for (const [id,description] of Object.entries(Sky.stamps)) {
        const found=p.stamps.includes(id);
        const card=make('div',found?'':'locked');
        card.append(make('strong','',byId[id].name),make('small','',found?description:'未盖章'));
        grid.append(card);
      }
      this.body.append(grid);
    }

    itemGuide() {
      const game=this.game;
      this.heading('ITEM FIELD GUIDE','道具获取图鉴');
      this.paragraph('岛内打捞点先按建筑类型抽取物品。普通建筑单次掉落率约 6%–15%，连续 12 次未中后必定获得一次。');
      this.stock();
      this.body.append(make('h3','','道具'));
      const supplies=this.actions();
      for(const [id,name] of Object.entries(items)) {
        supplies.append(this.itemRow(id,name,Sky.itemSources[id]||'暂无固定来源',
          make('small','',Sky.passiveItems.includes(id)?'素材':'可使用/可装备')));
      }
      this.body.append(make('h3','','武器'));
      const arms=this.actions();
      for(const [id,def] of Object.entries(weapons)) {
        const level=game.p.weapons[id];
        arms.append(this.itemRow(id,level===undefined?`${def.name} · 未获得`:`${def.name} · +${level}`,
          Sky.weaponSources[id]||'暂无固定来源'));
      }
      this.paragraph('随机掉落只会从对应建筑的道具池中抽取；晨兴音乐厅商品属于稳定兑换来源。');
    }

    mainPuzzle() {
      const game=this.game,p=game.p;
      const state=Sky.progress.mainPuzzleState(p);
      this.heading('MAIN BUILDING ARCHIVE','主楼时间档案');
      this.paragraph('主楼一层终端只剩一个四位密码锁。入口铭牌留下首位 0，三段档案分别保存在不同楼层和翼楼。');
      this.paragraph('档案共鸣会招来程序设计、高等代数与数学分析书怪。它们会攻击玩家并发射符号弹幕，击败后约 16 秒重新出现。');
      const list=this.actions();
      for(const fragment of Sky.progress.mainFragments) {
        const found=state.fragments.includes(fragment.id);
        list.append(row(
          found?fragment.title:`${fragment.title} · ${fragment.wing} ${Sky.floors.fmt(fragment.floor)}`,
          found?`档案片段 ${fragment.segment} 已归档`:`前往${fragment.wing} ${Sky.floors.fmt(fragment.floor)}寻找蓝色时间标记`,
          make('small','',found?'已读取':'未找到'),
        ));
      }
      if(state.fragments.length<Sky.progress.mainFragments.length) {
        this.paragraph('凑齐三段档案后回到主楼一层档案终端输入密码。');
        return;
      }
      if(state.solved) {
        this.paragraph('密码 0310 已确认。折叠空间留下的北京一号飞行记录可以读取。');
        const action=button((p.timeClues||[]).includes('flight-log')?'档案已读取':'读取飞行记录',()=>{
          if((p.timeClues||[]).includes('flight-log'))return;
          this.close();
          Sky.progress.collectTimeClue(game);
        },(p.timeClues||[]).includes('flight-log'));
        this.actions().append(row('北京一号的飞行记录','第 4 段主线时间线索',action));
        return;
      }
      this.mainEntry='';
      const entry=make('strong','points','····');
      const status=make('p','');
      const update=()=>{entry.textContent=(this.mainEntry||'').padEnd(4,'·').slice(0,4);};
      const keypad=make('div','panel-buttons');
      const append=digit=>{
        if(this.mainEntry.length>=4)return;
        this.mainEntry+=String(digit);update();status.textContent='';
      };
      for(const digit of ['1','2','3','4','5','6','7','8','9','0']) {
        keypad.append(button(digit,()=>append(digit)));
      }
      keypad.append(button('清除',()=>{this.mainEntry='';update();}));
      keypad.append(button('确认密码',()=>{
        if(Sky.progress.solveMainPuzzle(game,this.mainEntry)) {
          this.mainEntry='';
          this.refresh();
        } else {
          this.mainEntry='';
          update();
          status.textContent='密码错误。回想钟表、零点和档案里的三组数字。';
          status.className='quote';
        }
      },false,'action confirm'));
      this.body.append(entry,keypad,status);
    }

    leaderboard() {
      this.heading('GLOBAL RECORDS','全服排行榜');
      this.paragraph('按通关分数从高到低展示前十名。排行榜仅显示玩家名称与分数。');
      const online=make('div','online-score-list');
      online.textContent='正在加载在线排行榜……';
      this.body.append(online);
      Sky.onlineLeaderboard.refresh(online);
      Sky.onlineLeaderboard.watch(online);
      this.paragraph('本地历史成绩仍保存在当前浏览器中。');
    }

    scoreList(list) {
      if (!list.length) return this.paragraph('暂无记录。从博物馆停机坪离校后生成成绩。');
      const scores=make('ol','scores');
      list.forEach(entry=>{
        const li=make('li');
        li.append(make('strong','',entry.score),document.createTextNode(` 分　·　${time(entry.seconds)}`));
        scores.append(li);
      });
      this.body.append(scores);
    }

    result(score,breakdown,list) {
      this.base.hidden=false;
      this.body.replaceChildren();
      this.heading('CHAPTER CLEAR','飞出学院路');
      this.paragraph(this.game.p.reformed?
        '她醒来时台灯还亮着。共享文档里，别人替她写好的答案一行行排着，右上角仍然是“待提交”。':
        '她醒来时天还没有亮。共享文档仍然开着，浏览器标签在屏幕上发白。');
      this.paragraph(this.game.p.reformed?
        '她把手放上键盘，从第一行开始删。删到第三行时，手指有些抖。最后，她把草稿箱里那句“宝宝救我”也删掉了。':
        '她关掉了网页，却没有删除那些答案。手机里没有新消息。她盯着空白对话框，第一次意识到，自己一直在等另一个人替她决定。');
      this.body.append(make('strong','points',`${score} 分`));
      const submitBox=make('section','online-submit');
      submitBox.append(make('h3','','提交全服成绩'));
      const nameInput=make('input','online-name');
      nameInput.type='text';nameInput.maxLength=20;nameInput.autocomplete='nickname';
      nameInput.placeholder='输入玩家名称（最多 20 字）';nameInput.setAttribute('aria-label','玩家名称');
      const submitButton=button('提交成绩',async()=>{
        submitButton.disabled=true;status.textContent='正在提交……';
        try{await Sky.onlineLeaderboard.submit(nameInput.value,score);status.textContent='提交成功！可在全服排行榜中查看。';}
        catch(error){status.textContent=error.message||'提交失败，请稍后重试。';}
        finally{submitButton.disabled=false;}
      });
      const status=make('p','online-status','填写名称后提交本次成绩。');
      submitBox.append(nameInput,submitButton,status);
      this.body.append(submitBox);
      const grid=make('div','breakdown');
      for (const [title,value] of breakdown) {
        const item=make('div');
        item.append(make('span','',title),make('strong','',value));
        grid.append(item);
      }
      this.body.append(grid,make('h3','','本地排行'));
      this.scoreList(list);
      this.paragraph('学院路篇 · 完');
      const area=this.actions();
      area.append(row('回到标题页','可再次出发或查看排行榜',button('返回',()=>this.menu())));
      $('close').focus();
    }

    update(now,force=false) {
      if (this.game.state==='menu'||!force&&now-this.previous<85) return;
      this.previous=now;
      const game=this.game,{p,land,elapsed}=game;
      const max=flight.maxEnergy(p), condition=p.dur/flight.stats(p).dur;
      stat('hp',Math.ceil(p.hp),p.hp/100);
      stat('hunger',Math.ceil(p.hunger),p.hunger/100);
      stat('energy',p.energy.toFixed(1),p.energy/max);
      stat('dur',`${Math.round(condition*100)}%`,condition);
      $('energy-meter').classList.toggle('danger',p.energy/max<.25);
      const fold=game.events.foldEnd>elapsed;
      put($('timer'),time((fold?game.events.foldEnd:game.events.fold)-elapsed));
      const airborne=Sky.flight.isAirborne(game);
      put($('place'),game.isBoss?'博物馆停机坪':game.inside?p.wing+' · '+Sky.floors.fmt(p.floor):
        airborne?land?`${land.name}上空`:'空岛之间':land?.name||'空岛之间');
      const arenaStatus=p.aboard?'驾驶中 · '+Sky.vehicleName(game):'步行 · 靠近载具可登机';
      let flightStatus=game.statusWarning || (game.isBoss?arenaStatus:airborne?
        (p.glide>0?'无动力滑翔':p.hover>.3?'悬停 · 发电机回充':'巡航 · 岛上空飞行'):
        land?(p.aboard?'已登机 · ':game.inside===land.id?'室内 · ':'步行 · ')+`充能 +${game.chargeRate.toFixed(1)}/s`:'');
      const wingStatus=Sky.wingman.status(game);
      if(!game.isBoss&&Sky.airCombat.safeZoneAt(p))flightStatus+=' · 防空安全区';
      if(wingStatus)flightStatus+=` · ${wingStatus}`;
      put($('flight-status'),flightStatus);
      const air=Sky.airCombat.status(game);
      $('air-hud').hidden=!air;
      if(air) {
        put($('air-radar'),`雷达 Lv${air.radar} · ${air.contacts?air.contacts+' 个目标':'扫描中'} · ${air.airfields} 个机场`);
        if(air.lock)put($('air-lock'),`锁定 ${air.lock.name} · ${Math.round(Sky.distance(p,air.lock))}px`);
        else put($('air-lock'),air.contacts?'目标超出导弹范围':'无接触');
        const missile=air.missile===null?'导弹未解锁':`导弹 Lv${air.missile}`;
        const stealth=air.stealth===null?'隐身未解锁':`隐身 Lv${air.stealth}`;
        put($('air-weapons'),`机枪 Lv${air.gun} · ${air.generator?`发电机 +${air.generator.toFixed(2)}/s · `:''}${missile} · ${stealth}`);
        put($('air-gun-cd'),air.gunCooldown>0?`机炮 ${air.gunCooldown.toFixed(1)}s`:'机炮 就绪');
        put($('air-missile-cd'),air.missile===null?'导弹 未解锁':
          air.missileCooldown>0?`导弹 ${air.missileCooldown.toFixed(1)}s`:'导弹 就绪');
        const roll=flight.rollStatus(game);
        put($('air-roll-cd'),roll.active?'翻滚中 · 无敌':
          roll.overheated?'电机过热 · 无法翻滚':roll.ready?'翻滚 就绪 · Space':'电量不足');
        put($('air-heat-text'),`${Math.round(roll.heat)}% · 散热 Lv${air.cooling||0}`);
        const heatFill=$('air-heat-fill');
        heatFill.style.width=`${clamp(roll.heat,0,100).toFixed(1)}%`;
        heatFill.classList.toggle('danger',roll.heat>=75);
      }
      const wingmen=game.wingmen||[];
      $('wingman-hud').hidden=!wingmen.length;
      if(wingmen.length) {
        const list=$('wingman-list');
        list.replaceChildren();
        for(const wm of wingmen) {
          const row=make('div','wingman-row'+(wm.hp/wm.maxHp<.3?' danger':''));
          const name=make('strong','',wm.id==='wingman-a'?'A':'B');
          const action=Sky.wingman.label(wm,game),command=Sky.wingman.commandLabel(wm);
          const state=make('em','',action===command?command:`${command} · ${action}`);
          const hp=make('div','track');
          const bar=make('i');
          bar.style.width=`${clamp(wm.hp/wm.maxHp*100,0,100).toFixed(1)}%`;
          hp.append(bar);
          row.append(name,state,hp);
          list.append(row);
        }
      }
      $('boss-hud').hidden=!game.isBoss;
      $('mini-button').hidden=game.isBoss||Boolean(game.inside);
      if (game.isBoss) {
        const b=game.boss;
        stat('boss',`${Math.ceil(b.hp)} / ${b.maxHp}`,b.hp/b.maxHp);
        const warning={dash:'冲撞预警 · 离开航线',missile:'导弹预警 · 离开落点',swarm:'机群预警 · 离开航线'};
        const phase={warn:warning[b.attack],dash:'高速冲撞',rest:'瘫痪 · 攻击窗口',patrol:'锁定目标',
          transform:'愤怒变身',volley:'导弹齐射 · 注意新落点',swarm:'机群来袭'};
        put($('boss-state'),phase[b.phase]);
      }
      put($('quest-status'),p.questDone.length+'/'+Sky.quests.tasks.length);
      for (const [key,out] of this.materials) put(out,p.stock[key]);
      for (const [index,slot] of this.slots.entries()) {
        const id=index<2?p.slots[index]:p.hot[index-2];
        const text=index<2
          ? (weapons[id]?weapons[id].name+(weapons[id].ammo?` ${p.ammo[id]}`:''):'空')
          : `${p.items[id]?items[id]+' ×'+p.items[id]:'空'}`;
        put(slot.value,text);
        slot.icon.hidden=!id;
        if(id){
          const file=Sky.assets.itemFile(id);
          if(slot.icon.getAttribute('src')!==file)slot.icon.src=file;
        }
        slot.outer.classList.toggle('selected',index===p.selected+2);
      }
      put($('card-text'),`${game.sandbox?'调试 · ':''}校园卡 Lv${p.card}`);
      put($('stamp-text'),`${p.stamps.length}/16 · 线索${(p.timeClues||[]).length}/${Sky.timeClues.length}`);
      $('hint').hidden=!game.hint;
      if (game.hint) {
        put($('hint-text'),game.hint.label);
        $('hint').classList.toggle('disabled',Boolean(game.hint.disabled));
        $('hint').classList.toggle('holding',Number.isFinite(game.hint.holdProgress));
        $('hint').style.setProperty('--hold',String(clamp(game.hint.holdProgress||0,0,1)));
      }
      const canteen=Sky.npc.status(game);
      $('canteen-status').hidden=!canteen;
      if (canteen) {
        const remaining=Math.max(0,canteen.due-elapsed);
        put($('canteen-count'),canteen.alive?`${canteen.alive} / ${canteen.size}`:`${Math.ceil(remaining)} 秒后刷新`);
      }
      $('toast').hidden=!game.notice||now>game.notice.until;
      if (!$('toast').hidden) {
        put($('toast'),game.notice.text);
        $('toast').classList.toggle('warn',game.notice.tone==='warn');
      }
      $('debug').hidden=!game.debug;
      if (game.debug) put($('debug'),`${Math.round(game.fps)} FPS\n${Math.round(p.x)}, ${Math.round(p.y)} · ${game.isBoss?'BOSS':land?'DOCKED':p.glide?'GLIDING':'FLYING'}\nWGT ${game.sandbox?0:flight.weight(p)} / ${flight.capacity(p)}`);
      if (!game.isBoss&&!game.inside) {
        minimap($('mini'),game);
        const target=byId[Sky.objective(game).island];
        const route=flight.estimateRoute(game,Sky.center(target));
        put($('mini-distance'),route.distance<52?'目标附近':
          `${route.seconds.toFixed(1)}s · 耗电 ${route.energy.toFixed(1)} · ${game.sandbox?'免载重':`载重 ${flight.weight(p)}/${flight.capacity(p)}`}`);
        $('mini-distance').classList.toggle('low-charge',route.energy>p.energy);
      }
    }
  }

  Sky.Interface=Interface;
})();
