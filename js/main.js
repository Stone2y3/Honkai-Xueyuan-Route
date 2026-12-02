'use strict';

(() => {
  const canvas=document.getElementById('scene');
  const game=new Sky.Game(canvas);
  game.ui=new Sky.Interface(game);
  game.console=new Sky.Console(game);
  window.__skyGame=game;
  const fullscreen=document.getElementById('fullscreen');
  const shell=document.querySelector('.shell');
  const putLabel=(el,text)=>{ const span=el.querySelector('span'); if (span&&span.textContent!==text) span.textContent=text; };
  // 游戏现在默认就铺满整个窗口；点“开始/继续”时再顺手申请浏览器全屏（需用户手势）。
  // iOS Safari 没有元素级 Fullscreen API，失败就静默留在窗口内铺满的状态。
  const enterFullscreen=()=>{
    if (document.fullscreenElement||!shell.requestFullscreen) return;
    const pending=shell.requestFullscreen({navigationUI:'hide'});
    if (pending&&pending.catch) pending.catch(()=>{});
  };
  fullscreen.addEventListener('click',()=>{
    if (document.fullscreenElement) document.exitFullscreen();
    else enterFullscreen();
  });
  // 暂停面板里的全屏开关也走同一套逻辑。
  game.toggleFullscreen=()=>{
    if (document.fullscreenElement) document.exitFullscreen();
    else enterFullscreen();
  };
  for (const id of ['start','continue']) {
    const button=document.getElementById(id);
    if (button) button.addEventListener('click',enterFullscreen);
  }
  document.addEventListener('fullscreenchange',()=>{
    fullscreen.setAttribute('aria-pressed',String(Boolean(document.fullscreenElement)));
    putLabel(fullscreen,document.fullscreenElement?'退出全屏':'全屏');
  });
  addEventListener('keydown',event=>{
    const editing=/^(INPUT|TEXTAREA)$/.test(event.target?.tagName||'');
    if(event.code==='Slash'&&!editing) {
      event.preventDefault();
      game.console?.toggle();
      return;
    }
    if(game.consoleOpen) {
      if(event.code==='Escape') {
        event.preventDefault();
        game.console?.close();
      }
      return;
    }
    if (event.code==='Escape' && game.openPanel && (game.state==='menu'||game.state==='result')) {
      event.preventDefault();
      game.ui.close();
      return;
    }
    game.key(event,true);
  });
  addEventListener('keyup',event=>game.key(event,false));
  addEventListener('blur',()=>{ game.keys.clear();game.mouseButton(0,false);game.mouseButton(2,false); });
  addEventListener('pagehide',()=>{ game.sceneEffects.stop();game.save(); });
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) { game.sceneEffects.stop();game.keys.clear();game.mouseButton(0,false);game.mouseButton(2,false);game.save(); }
  });
  document.querySelector('.viewport').addEventListener('contextmenu',event=>event.preventDefault());
  // Ctrl + 滚轮缩放画面：阻止浏览器自身缩放，镜头立即跟随新的视野。
  addEventListener('wheel',event=>{
    if (!event.ctrlKey) return;
    event.preventDefault();
    Sky.setZoom(Sky.zoom()*(event.deltaY<0?1.08:1/1.08));
    game.zoom=Sky.worldZoom(game);
    game.setCamera(true);
  },{passive:false});
  // 布局跟着 HUD 显隐走：标题页/暂停露键位条，对局中把这块让给 HUD。
  const hud=document.getElementById('hud');
  const syncLayout=()=>document.body.classList.toggle('in-play',!hud.hidden);
  if (window.MutationObserver) new MutationObserver(syncLayout).observe(hud,{attributes:true,attributeFilter:['hidden']});
  syncLayout();
  canvas.addEventListener('pointermove',event=>{
    const frame=canvas.getBoundingClientRect();
    game.pointer={x:(event.clientX-frame.left)/frame.width,y:(event.clientY-frame.top)/frame.height};
  });
  canvas.addEventListener('pointerleave',()=>{ game.pointer=null; });
  // 鼠标：左键近战、右键远程；触屏有自己的按钮，这里不抢。
  canvas.addEventListener('pointerdown',event=>{
    if (event.pointerType==='touch') return;
    game.mouseButton(event.button,true);
    event.preventDefault();
  });
  addEventListener('pointerup',event=>{
    if (event.pointerType==='touch') return;
    game.mouseButton(event.button,false);
  });
  canvas.addEventListener('contextmenu',event=>event.preventDefault());
})();
