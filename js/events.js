'use strict';

(() => {
  const {choose,map,distance}=Sky;

  const broadcast=[
    '选课系统通知：浮空期间迟到暂不计入考勤。',
    '请勿在东侧风墙附近开启自动拾取。',
    '航模社失物招领：一块写着「别用，会掉电」的太阳能板。',
  ];

  function create() {
    return {at:32,fold:190,foldEnd:0,shifted:[],show:0,showAt:300,eclipse:0,eclipsed:false,
      cargo:0,breakfast:0,workdown:0,reversed:0,club:false};
  }

  function fold(game) {
    const e=game.events;
    e.foldEnd=game.elapsed+30;
    e.fold=game.elapsed+255;
    for (const [id,dx,dy] of [['teach_4',0,-96],['heyi',0,96]]) {
      const island=Sky.byId[id];
      const on=map.islandAt(game.p.x,game.p.y)===island;
      shift(island,game.enemies,dx,dy);
      if (on) {
        game.p.x+=dx; game.p.y+=dy;
      }
      e.shifted.push(island);
    }
    game.flash=.35;
    game.pulse('折叠完成 · 再睡下去就醒不来了','warn');
  }

  function shift(island,enemies,dx=0,dy=0) {
    const moveX=dx-(island.dx||0),moveY=dy-(island.dy||0);
    map.shiftIsland(island,dx,dy);
    for (const enemy of enemies) {
      if (enemy.island!==island) continue;
      enemy.x+=moveX;
      enemy.y+=moveY;
    }
  }

  function reset(events,player,enemies=[]) {
    for (const island of events.shifted) {
      if (player && map.islandAt(player.x,player.y)===island) {
        player.x-=island.dx; player.y-=island.dy;
      }
      shift(island,enemies);
    }
    events.shifted=[];
  }

  function update(game) {
    const {events:e,elapsed:t,land,p}=game;
    if (t>=e.fold && !game.isBoss) fold(game);
    if (e.shifted.length && t>=e.foldEnd) reset(e,p,game.enemies);
    if (t>=e.showAt) {
      e.show=t+120;
      e.showAt=t+300;
      if (land?.id==='concert') game.pulse('毕业音乐会开始 · 音乐厅充能翻倍');
    }
    if (t<e.at || game.isBoss) return;
    e.at=t+20+Math.random()*20;
    const choices=['radio','bell','rain','cargo','workdown'];
    if (land?.kind==='food' && game.inside===land.id) choices.push('lunch');
    if (!land && map.windAt(p.x,p.y).turbulence) choices.push('wind');
    if (!e.eclipsed && t>160) choices.push('eclipse');
    if (land?.id==='main_hall' && game.inside && !e.club) choices.push('club');
    const event=choose(choices);
    if (event==='radio') game.pulse(choose(broadcast));
    if (event==='bell') { e.breakfast=t+5; game.pulse('早八铃响 · 饥饿下降加快','warn'); }
    if (event==='rain') game.gain(choose(['plastic','metal','circuit']),1,'零件雨');
    if (event==='cargo') {
      e.cargo=t+60;
      for (const node of game.nodes.air) node.ready=Math.min(node.ready,t+5);
      game.pulse('空中货运 · 悬浮补给刷新加快');
    }
    if (event==='workdown') { e.workdown=t+3; game.pulse('选课系统繁忙 · 工作台暂缓使用','warn'); }
    if (event==='lunch') { p.hunger=clampHunger(p.hunger+20); game.pulse('食堂开饭 · 饱食 +20'); }
    if (event==='wind') { e.reversed=t+1.5; game.pulse('乱流 · 操控短暂反转','warn'); }
    if (event==='eclipse') { e.eclipsed=true; e.eclipse=t+90; game.pulse('日食 · 充能效率减半','warn'); }
    if (event==='club') { e.club=true; game.giveItem('tape'); game.pulse('社团招新 · 社员送来绝缘胶带'); }
  }

  const clampHunger=value=>Math.min(100,value);
  Sky.events={create,update,reset};
})();
