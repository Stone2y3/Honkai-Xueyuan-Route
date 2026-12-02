'use strict';

(() => {
  const game = window.__skyGame;
  const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0 ||
    (window.matchMedia && matchMedia('(pointer: coarse)').matches);
  if (!hasTouch || !game) return;
  document.documentElement.classList.add('touch');

  const $ = id => document.getElementById(id);
  // 按住型按键（移动/冲刺/开火）直接读写 game.keys，避免面板打开时无法释放的边界问题。
  const hold = code => ({ down: () => game.keys.add(code), up: () => game.keys.delete(code) });
  // 点按型按键：交互/暂停走 game.key，其余直接点界面功能。
  const tap = code => ({
    down: () => game.key({ code, repeat: false, preventDefault() {} }, true),
    up: () => game.keys.delete(code),
  });
  const action = fn => ({ down: fn, up: () => {} });

  function bind(id, onDown, onUp) {
    const el = $(id);
    if (!el) return;
    const down = e => { e.preventDefault(); el.setPointerCapture?.(e.pointerId); onDown(); };
    const up = e => { e.preventDefault(); onUp && onUp(); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  const fire1 = action(()=>game.mouseButton(0,true)), fire2 = action(()=>game.mouseButton(2,true));
  const release1 = ()=>game.mouseButton(0,false), release2 = ()=>game.mouseButton(2,false);
  const sprint = hold('ShiftLeft');
  bind('t-fire', fire1.down, release1);
  bind('t-alt', fire2.down, release2);
  bind('t-sprint', sprint.down, sprint.up);
  for (const [id,handler] of [
    ['t-interact',tap('KeyE')],
    ['t-roll',tap('Space')],
    ['t-item',action(()=>game.useItem())],
    ['t-b',action(()=>game.panel('gear'))],
    ['t-m',action(()=>game.panel('map'))],
    ['t-g',action(()=>game.panel('stamps'))],
    ['t-pause',tap('Escape')],
  ]) bind(id,handler.down,handler.up);

  // 虚拟摇杆：把拖动向量映射成 W/A/S/D 四键。
  const MOVE = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' };
  const stick = $('joystick'), knob = $('stick');
  const R = 42;
  let joyId = null, joyCx = 0, joyCy = 0;

  function applyJoy(dx, dy) {
    const want = { up: dy < -14, down: dy > 14, left: dx < -14, right: dx > 14 };
    for (const [dir, code] of Object.entries(MOVE)) {
      if (want[dir]) game.keys.add(code);
      else game.keys.delete(code);
    }
    knob.style.transform = `translate(${Math.round(dx)}px, ${Math.round(dy)}px)`;
  }
  function releaseJoy() {
    for (const code of Object.values(MOVE)) game.keys.delete(code);
    knob.style.transform = 'translate(0,0)';
    joyId = null;
  }
  stick.addEventListener('pointerdown', e => {
    e.preventDefault();
    joyId = e.pointerId;
    stick.setPointerCapture?.(e.pointerId);
    const r = stick.getBoundingClientRect();
    joyCx = r.left + r.width / 2;
    joyCy = r.top + r.height / 2;
    applyJoy(0, 0);
  });
  stick.addEventListener('pointermove', e => {
    if (e.pointerId !== joyId) return;
    e.preventDefault();
    let dx = e.clientX - joyCx, dy = e.clientY - joyCy;
    const len = Math.hypot(dx, dy);
    if (len > R) { dx = dx / len * R; dy = dy / len * R; }
    applyJoy(dx, dy);
  });
  stick.addEventListener('pointerup', e => { if (e.pointerId === joyId) releaseJoy(); });
  stick.addEventListener('pointercancel', e => { if (e.pointerId === joyId) releaseJoy(); });
})();
