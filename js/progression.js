'use strict';

(() => {
  const {resources,items,weapons,components}=Sky;
  const name=id=>resources[id]?.name||items[id]||weapons[id]?.name||components[id]||id;
  const costText=price=>Object.entries(price).map(([key,count])=>`${name(key)} ×${count}`).join(' · ');
  const count=(p,id)=>p.stock[id] ?? p.items[id] ?? 0;
  const canPay=(p,price)=>Object.entries(price).every(([key,n])=>count(p,key)>=n);
  const mainFragments=[
    {
      id:'main-zero-three',wing:'主楼',floor:2,screen:[320,145],title:'零点修正记录',
      segment:'03',text:'第一段档案写着：时钟越过零点后的第三次修正，被折叠空间反复重放。',
    },
    {
      id:'main-one',wing:'主北楼',floor:3,screen:[150,190],title:'一号试飞批注',
      segment:'1',text:'第二段档案只有一道批注：北京一号的首架机体，来自没有被放弃的第一版图纸。',
    },
    {
      id:'main-zero',wing:'主南楼',floor:4,screen:[470,190],title:'归零的试飞记录',
      segment:'0',text:'最后一段记录停在 03:10，所有参数重新归零，等待一次由自己完成的计算。',
    },
  ];
  function pay(p,price) {
    if (!canPay(p,price)) return false;
    for (const [key,n] of Object.entries(price)) {
      const bag=key in p.stock?p.stock:p.items;
      bag[key]-=n;
    }
    return true;
  }

  function objective(game) {
    const p=game.p;
    if (!p.takeoff) return {id:'01',text:'充好电，驾驶飞床离开求是广场',hint:'WASD 或方向键 · 到飞床旁按 E 登床，再飞出岛边',island:'plaza'};
    if (!p.manual) return {id:'02',text:'飞往图书馆，取回《航模手册》',hint:'图书馆在求是广场正北 · 到门口按 E',island:'library'};
    if (p.canteenTickets<3) return {id:'03',text:`在学二食堂楼攒到 3 张食堂券（${p.canteenTickets}/3）`,hint:'捡餐券，或击退学二食堂的蓝白学生',island:'canteen2'};
    if (p.scared<5) return {id:'04',text:`累计击退 5 名抢饭学生（${p.scared}/5）`,hint:'鼠标左键近战、右键远程 · 清场 12 秒后学生会刷新',island:'canteen2'};
    if (p.bed<2) return {id:'05',text:'返回求是广场，把载具升级到 Lv2',hint:'先升工作台 · 主楼可找金属，图书馆可找电路',island:'plaza'};
    if (!p.shopDone) return {id:'06',text:'到晨兴音乐厅兑换一件商品',hint:'校园卡 Lv2 已解锁 · 海报需要 3 张食堂券',island:'concert'};
    if (!p.parts.includes('engine')) return {id:'07',text:'返回求是广场，合成滑翔引擎',hint:'需要金属、塑料和电路 · 缺电路可去 3 号教学楼',island:'plaza'};
    if (p.bed<5) return {id:'08',text:'在求是广场把北京一号升级到 Lv5',hint:'先完成音乐厅兑换并合成滑翔引擎 · 挑战 P-61 前完成',island:'plaza'};
    if (!p.bossWon) return {id:'09',text:'在航空航天博物馆击退黑寡妇 P-61',hint:'避开冲撞航线和导弹落点 · 瘫痪时反击',island:'museum'};
    if (p.parts.length<3) return {id:'10',text:`完成滑翔机（${p.parts.length}/3），准备离校`,hint:'在求是广场合成机翼与尾翼',island:'plaza'};
    return {id:'11',text:'回到博物馆停机坪，驾驶滑翔机离开学院路',hint:'降落后到门口按 E 起飞',island:'museum'};
  }

  function clueReady(p,id) {
    if(id==='frozen-clock')return true;
    if(id==='unsent-message')return Boolean(p.manual);
    if(id==='shared-document')return (p.canteenTickets||0)>=3;
    if(id==='flight-log')return (p.bed||1)>=2;
    if(id==='concert-ticket')return Boolean(p.shopDone);
    if(id==='black-box')return Boolean(p.bossWon);
    if(id==='unsent-reply')return (p.parts||[]).length>=3;
    return false;
  }

  function currentTimeClue(game) {
    const found=new Set(game?.p?.timeClues||[]);
    for(const clue of Sky.timeClues) {
      if(found.has(clue.id))continue;
      if(!clueReady(game.p,clue.id))return null;
      const island=Sky.byId[clue.island];
      return {...clue,x:island.x+island.width*clue.at[0],y:island.y+island.height*clue.at[1]};
    }
    return null;
  }

  function collectTimeClue(game) {
    const clue=currentTimeClue(game);
    if(!clue||(game.p.timeClues||[]).includes(clue.id))return false;
    if(clue.id==='flight-log'&&!mainPuzzleState(game.p).solved) {
      game.pulse('主楼档案尚未解密 · 前往主楼一层档案终端','warn');
      game.panel?.('mainPuzzle');
      return false;
    }
    game.p.timeClues=[...(game.p.timeClues||[]),clue.id];
    if(clue.id==='shared-document')game.p.canteenPauseUntil=game.elapsed+9;
    const complete=game.p.timeClues.length===Sky.timeClues.length;
    if(complete)game.p.reformed=true;
    game.sound(complete?760:610,.2,.035);
    game.save();
    game.startStory(clue.lines.map(text=>({speaker:'时间回声',text})),{
      title:`${clue.stage||'梦'} · ${clue.title} · ${game.p.timeClues.length}/${Sky.timeClues.length}`,
      resume:'play',
      music:clue.id==='flight-log'?'hallEcho':'echo',
      echoStage:Sky.timeClues.indexOf(clue),
    });
    return true;
  }

  function mainPuzzleState(p) {
    p.mainPuzzle=p.mainPuzzle&&typeof p.mainPuzzle==='object'?p.mainPuzzle:{fragments:[],solved:false};
    if(!Array.isArray(p.mainPuzzle.fragments))p.mainPuzzle.fragments=[];
    return p.mainPuzzle;
  }

  function mainHallStation(game) {
    if(game.inside!=='main_hall'||currentTimeClue(game)?.id!=='flight-log')return null;
    const state=mainPuzzleState(game.p);
    const at=Sky.floors.project(game.land,game.p.x,game.p.y);
    const fragment=mainFragments.find(item=>!state.fragments.includes(item.id)&&
      item.wing===game.p.wing&&item.floor===game.p.floor);
    if(fragment)return {...fragment,kind:'fragment'};
    if(game.p.wing==='主楼'&&game.p.floor===1) {
      return {kind:'terminal',wing:'主楼',floor:1,screen:[320,138],title:'主楼档案终端',at};
    }
    return null;
  }

  function mainHallAction(game) {
    const station=mainHallStation(game);
    if(!station)return null;
    const at=Sky.floors.project(game.land,game.p.x,game.p.y);
    if(Math.hypot(at.x-station.screen[0],at.y-station.screen[1])>38)return null;
    const guard=Sky.creatures?.mainGuard?.(game);
    if(guard)return {
      label:`先击退${guard.name} · 档案被干扰`,
      act:()=>game.pulse(`${guard.name}挡住了档案 · 先清空本层书怪`,'warn'),
    };
    const state=mainPuzzleState(game.p);
    if(station.kind==='fragment') {
      return {label:`读取主楼档案残片 · ${station.title}`,act:()=>collectMainFragment(game,station.id)};
    }
    if(!state.solved) {
      return {label:`主楼档案终端 · 残片 ${state.fragments.length}/${mainFragments.length}`,
        act:()=>game.panel('mainPuzzle')};
    }
    if(!(game.p.timeClues||[]).includes('flight-log')) {
      return {label:'读取北京一号的飞行记录',act:()=>collectTimeClue(game)};
    }
    return {label:'主楼档案已读取',act:()=>game.pulse('三段档案已经归档')};
  }

  function collectMainFragment(game,id) {
    const fragment=mainFragments.find(item=>item.id===id);
    const state=mainPuzzleState(game.p);
    if(!fragment||state.fragments.includes(id))return false;
    if(game.inside!=='main_hall'||game.p.wing!==fragment.wing||game.p.floor!==fragment.floor)return false;
    state.fragments.push(id);
    game.save();
    game.startStory([{speaker:'主楼档案',text:fragment.text}],{
      title:`主楼档案 · ${state.fragments.length}/${mainFragments.length} · ${fragment.title}`,
      resume:'play',
      music:'archive',
    });
    return true;
  }

  function solveMainPuzzle(game,code) {
    const state=mainPuzzleState(game.p);
    if(state.fragments.length<mainFragments.length||state.solved)return false;
    if(String(code)!=='0310')return false;
    state.solved=true;
    game.pulse('主楼档案解锁 · 密码 0310 正确');
    game.sound(720,.22,.04);
    game.save();
    return true;
  }

  function craft(game,key) {
    const p=game.p, price=Sky.prices[key];
    if (!price || game.land?.id!=='plaza' && !(key==='bench2' && game.land?.id==='main_hall' && game.inside)) return;
    if (game.events.workdown>game.elapsed) return game.pulse('选课系统忙线 · 一会儿再试','warn');
    if (key==='bench2'||key==='bench3') {
      const next=Number(key.at(-1));
      if (!p.manual||p.bench!==next-1||!pay(p,price)) return;
      p.bench=next;
      game.pulse(`工作台升至 Lv${next}`);
    } else if (key.startsWith('bed')) {
      const next=Number(key.at(-1));
      if (!canUpgrade(game,next) || !pay(p,price)) return;
      p.bed=next;
      p.dur=Sky.flight.stats(p).dur;
      p.energy=Sky.flight.maxEnergy(p);
      if (next===2) p.card=Math.max(p.card,2);
      game.flash=.34;
      game.pulse(next===2?`${Sky.vehicleName(game)} · 雷达与机枪已上线`:
        next===3?`${Sky.vehicleName(game)} · 导弹已解锁`:
          next===4?`${Sky.vehicleName(game)} · 双僚机编队已上线`:
            `${Sky.vehicleName(game)} · 完整试飞构型已就绪`);
    } else if (components[key]) {
      if (p.bench<(key==='tail'?3:2)||p.parts.includes(key)||!pay(p,recipe(p,key))) return;
      p.parts.push(key);
      if (key==='engine') p.card=Math.max(p.card,3);
      game.pulse(`已合成${components[key]} · 滑翔机 ${p.parts.length}/3`);
    } else return;
    game.sound(575,.18,.04);
    game.save();
  }

  function repairCost(p) {
    const missing=Sky.flight.stats(p).dur-p.dur;
    if(missing<=0)return null;
    const units=Math.ceil(missing/25);
    return {metal:units*2,plastic:units};
  }

  function repairVehicle(game) {
    const p=game.p,price=repairCost(p);
    const atBench=game.land?.id==='plaza'||game.land?.id==='main_hall'&&game.inside==='main_hall';
    if(!atBench||!price||!pay(p,price))return false;
    p.dur=Sky.flight.stats(p).dur;
    p.repair=0;
    game.pulse(`载具已修复 · 耐久 ${p.dur}/${Sky.flight.stats(p).dur}`);
    game.sound(590,.2,.04);
    game.save();
    return true;
  }

  function recipe(p,id) {
    if (p.stamps.length<16) return Sky.prices[id];
    return Object.fromEntries(Object.entries(Sky.prices[id]).map(([key,n])=>[key,Math.max(1,Math.round(n*.8))]));
  }

  function canUpgrade(game,next) {
    const p=game.p;
    return game.land?.id==='plaza'&&p.bed===next-1&&p.dur/Sky.flight.stats(p).dur>=.3
      &&(next!==2||p.bench>=2&&p.card>=1)
      &&(next!==3||p.parts.length>0)
      &&(next!==4||p.shopDone&&p.parts.includes('engine'))
      &&(next!==5||p.bench>=3&&p.shopDone&&p.parts.includes('engine'));
  }

  function buy(game,id) {
    const p=game.p;
    if (game.land?.id!=='concert'||!game.inside||p.card<2) return false;
    const offer=Sky.shop.find(row=>row[0]===id);
    if (!offer || (p.bought[id]||0)>=offer[2] || (!game.sandbox && !weapons[id] && count(p,id)>=5)||!pay(p,offer[1])) return false;
    p.bought[id]=(p.bought[id]||0)+1;
    game.giveItem(id);
    if (!p.shopDone) {
      p.shopDone=true;
      p.stock.circuit+=2;
      game.pulse(`兑换成功 · ${name(id)} · 首次兑换奖励电路 ×2`);
    } else game.pulse(`已兑换${name(id)}`);
    game.sound(780,.15,.026);
    game.save();
    return true;
  }

  function weaponPrice(level) {
    return [{metal:3,carbon_prop:1},{metal:5,circuit:1},{metal:8,circuit:3,carbon_prop:1}][level];
  }

  function upgradeWeapon(game,id) {
    const p=game.p,level=p.weapons[id],price=weaponPrice(level);
    if (game.land?.id!=='plaza'||!price||!pay(p,price)) return;
    p.weapons[id]++;
    game.pulse(`${name(id)}已强化到 +${p.weapons[id]}`);
    game.save();
  }

  Sky.progress={name,costText,count,canPay,pay,craft,repairCost,repairVehicle,canUpgrade,recipe,buy,upgradeWeapon,weaponPrice,
    currentTimeClue,collectTimeClue,mainFragments,mainPuzzleState,mainHallStation,mainHallAction,
    collectMainFragment,solveMainPuzzle};
  Sky.objective=objective;
})();
