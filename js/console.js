'use strict';

(() => {
  const STOCK=['plastic','metal','circuit','ticket'];
  const AIR_PARTS=['radar','gun','missile','stealth','generator','cooling'];
  const WING_AIR_PARTS=['radar','gun','missile','stealth'];
  const ENEMY_TYPES=['f84','f86','b29'];
  const HELP=[
    'help                         显示命令',
    'status                       查看载具、空战和僚机状态',
    'give <资源> <数量>           资源: plastic/metal/circuit/ticket',
    'heal                         回满生命、饱食、电量和耐久',
    'bed <1-4>                    设置载具等级',
    'air <main|a|b> <系统> <0-5>  设置雷达/机枪/导弹/隐身/发电机等级',
    'spawn <f84|f86|b29> [数量]   召唤空中敌机',
    'clear                        清除空中敌机和弹药',
    'version                      显示版本信息',
  ];

  const owner=id=>{
    if(['main','player','p'].includes(id))return 'player';
    if(['a','wingman-a','wm-a'].includes(id))return 'wingman-0';
    if(['b','wingman-b','wm-b'].includes(id))return 'wingman-1';
    return null;
  };

  function execute(game,line) {
    const input=String(line||'').trim(),parts=input.split(/\s+/),command=(parts.shift()||'').toLowerCase();
    if(!command)return [];
    if(command==='help')return HELP;
    if(command==='version')return ['北航空中求生 · 学院路空岛篇 · 开发控制台 v1'];
    if(command==='status') {
      const p=game.p;
      return [
        `载具: Lv${p.bed} ${Sky.vehicleName(game)}`,
        `生命 ${Math.round(p.hp)} · 饱食 ${Math.round(p.hunger)} · 电量 ${p.energy.toFixed(1)} · 耐久 ${Math.round(p.dur)}`,
        `空间: ${game.isBoss?'博物馆停机坪':game.inside?`${p.wing} ${Sky.floors.fmt(p.floor)}F`:game.land?.name||'空中'}`,
        `主机系统: 雷达 L${p.airSystems.radar} · 机枪 L${p.airSystems.gun} · 导弹 L${p.airSystems.missile} · 隐身 L${p.airSystems.stealth} · 发电机 L${p.airSystems.generator||0} · 散热 L${p.airSystems.cooling||0}`,
        `僚机: ${game.wingmen.length?game.wingmen.map(wm=>`${wm.id} ${wm.mode}`).join(' / '):'未部署'}`,
        `空中目标: ${game.airEnemies?.length||0} · 击落 ${p.airKills||0}`,
      ];
    }
    if(command==='give') {
      const type=(parts[0]||'').toLowerCase(),amount=Math.floor(Number(parts[1]));
      if(!STOCK.includes(type)||!Number.isFinite(amount)||amount<1)return [`错误: give <${STOCK.join('|')}> <正数>`];
      const add=Math.min(999,amount);
      game.p.stock[type]+=add;
      return [`已添加 ${Sky.resources[type].name} ×${add}。`];
    }
    if(command==='heal') {
      const p=game.p;
      p.hp=100;p.hunger=100;p.dur=Sky.flight.stats(p).dur;p.energy=Sky.flight.maxEnergy(p);
      p.repair=0;p.glide=0;p.starvationTime=0;
      return ['生命、饱食、电量和耐久已回满。'];
    }
    if(command==='bed') {
      const level=Math.floor(Number(parts[0]));
      if(!Number.isFinite(level)||level<1||level>Sky.levels.length)return [`错误: bed <1-${Sky.levels.length}>`];
      game.p.bed=level;
      game.p.card=Math.max(game.p.card,Math.min(3,level));
      game.p.energy=Sky.flight.maxEnergy(game.p);
      game.p.dur=Sky.flight.stats(game.p).dur;
      Sky.wingman.sync(game);
      return [`载具已设为 Lv${level} ${Sky.vehicleName(game)}。`];
    }
    if(command==='air') {
      const target=owner((parts[0]||'').toLowerCase()),part=(parts[1]||'').toLowerCase(),level=Math.floor(Number(parts[2]));
      if(!target||!AIR_PARTS.includes(part)||!Number.isFinite(level)||level<0||level>5) {
        return ['错误: air <main|a|b> <radar|gun|missile|stealth|generator|cooling> <0-5>'];
      }
      if((part==='generator'||part==='cooling')&&target!=='player')return ['错误: 发电机和散热器只能安装在主机。'];
      if(target==='player')game.p.airSystems[part]=level;
      else {
        const index=Number(target.at(-1));
        if(index>=(game.p.bed>=4?2:game.p.bed>=3?1:0))return [`错误: 当前载具等级尚未部署僚机 ${index?'B':'A'}。`];
        game.p.wingmanSystems[index][part]=level;
      }
      return [`${target==='player'?'主机':target} 的 ${part} 已设为 Lv${level}。`];
    }
    if(command==='spawn') {
      const type=(parts[0]||'').toLowerCase(),count=Math.max(1,Math.min(6,Math.floor(Number(parts[1])||1)));
      if(!ENEMY_TYPES.includes(type))return [`错误: spawn <${ENEMY_TYPES.join('|')}> [1-6]`];
      if(!Sky.airCombat.active(game))return ['错误: 只能在空中且载具达到 Lv2 后召唤敌机。'];
      const added=Sky.airCombat.spawn(game,type,count);
      return [`已召唤 ${type.toUpperCase()} ×${added}。当前敌机上限 ${Sky.airCombat.enemyLimit(game)} 架。`];
    }
    if(command==='clear') {
      game.airEnemies=[];
      game.airShots=[];
      game.airLock=null;
      return ['空中敌机与弹药已清除。'];
    }
    if(command==='backdoor'||command==='buaa') {
      game.p.card=2;
      game.p.bed=3;
      for(const part of AIR_PARTS)game.p.airSystems[part]=3;
      for(const systems of game.p.wingmanSystems)for(const part of WING_AIR_PARTS)systems[part]=3;
      game.p.dur=Sky.flight.stats(game.p).dur;
      game.p.energy=Sky.flight.maxEnergy(game.p);
      Sky.wingman.sync(game);
      game.save();
      return [
        '后门指令已生效。',
        '校园卡 Lv2 · 载具 Lv3',
        '主机系统：雷达/机枪/导弹/隐身/发电机均 Lv3',
        '僚机系统：雷达/机枪/导弹/隐身均 Lv3',
      ];
    }
    return [`未知命令: ${command}`, '输入 help 查看可用命令。'];
  }

  class Console {
    constructor(game) {
      this.game=game;
      this.layer=document.getElementById('console');
      this.output=document.getElementById('console-output');
      this.form=document.getElementById('console-form');
      this.input=document.getElementById('console-input');
      this.closeButton=document.getElementById('console-close');
      this.history=[];
      this.cursor=0;
      this.form.addEventListener('submit',event=>{
        event.preventDefault();
        this.submit(this.input.value);
      });
      this.input.addEventListener('keydown',event=>{
        if(event.code==='Escape') {
          event.preventDefault();event.stopPropagation();this.close();
        } else if(event.code==='ArrowUp') {
          event.preventDefault();this.recall(-1);
        } else if(event.code==='ArrowDown') {
          event.preventDefault();this.recall(1);
        }
      });
      this.closeButton.addEventListener('click',()=>this.close());
      this.print('开发控制台已就绪。输入 help 查看命令。','system');
    }

    open() {
      if(this.game.consoleOpen||!['play','boss'].includes(this.game.state))return false;
      if(this.game.openPanel) {
        this.game.openPanel=null;
        this.game.ui?.show?.(null);
      }
      this.game.consoleOpen=true;
      this.game.keys.clear();
      this.game.mouse={left:false,right:false};
      this.layer.hidden=false;
      document.body.classList.add('console-open');
      this.input.focus();
      return true;
    }

    close() {
      if(!this.game.consoleOpen)return false;
      this.game.consoleOpen=false;
      this.layer.hidden=true;
      document.body.classList.remove('console-open');
      this.game.canvas.focus();
      return true;
    }

    toggle() { return this.game.consoleOpen?this.close():this.open(); }

    submit(line) {
      const value=String(line||'').trim();
      if(!value)return;
      this.print(`> ${value}`,'command');
      this.history.push(value);
      this.cursor=this.history.length;
      this.input.value='';
      const result=execute(this.game,value);
      for(const row of result)this.print(row,/^错误/.test(row)?'error':'');
      this.output.scrollTop=this.output.scrollHeight;
    }

    recall(step) {
      if(!this.history.length)return;
      this.cursor=Sky.clamp(this.cursor+step,0,this.history.length);
      this.input.value=this.history[this.cursor]||'';
      const end=this.input.value.length;
      this.input.setSelectionRange(end,end);
    }

    print(text,classes='') {
      const row=document.createElement('div');
      if(classes)row.className=classes;
      row.textContent=text;
      this.output.append(row);
      this.output.scrollTop=this.output.scrollHeight;
    }
  }

  Sky.consoleExecute=execute;
  Sky.Console=Console;
})();
