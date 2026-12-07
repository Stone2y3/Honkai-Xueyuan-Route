'use strict';

(() => {
  // 可换肤贴图层：把同名 PNG 放进 assets/ 目录即可替换对应精灵。
  // 图片缺失、加载失败或文件名不符时，游戏自动回退到原生的方块像素画，
  // 因此不会影响任何玩法逻辑（碰撞/数值/战斗都在其它模块，与画图无关）。
  //
  // 每一项的几何含义：
  //   file  —— 相对 index.html 的图片路径（打包时会内联为 data URI）
  //   w / h —— 在游戏画面坐标系里绘制成的宽高（单位与原生像素精灵一致）
  //   ax/ay —— 图片左上角相对精灵锚点 (x, y) 的偏移（像素）
  // 建议按 w×h 的整数倍尺寸出图，保留 image-rendering:pixelated 的锐利感。
  const MANIFEST = {
    tradeTerminal: { file: 'assets/facilities/trade-terminal.webp' },
    'item-canteen-meal': { file: 'assets/items/canteen-meal.webp' },
    'item-circuit': { file: 'assets/items/circuit.webp' },
    'item-griddle-rice': { file: 'assets/items/griddle-rice.webp' },
    'item-hacker-computer': { file: 'assets/items/hacker-computer.webp' },
    'item-loot-algebra': { file: 'assets/items/loot-algebra.webp' },
    'item-loot-analysis': { file: 'assets/items/loot-analysis.webp' },
    'item-loot-code': { file: 'assets/items/loot-code.webp' },
    'item-loot-sock': { file: 'assets/items/loot-sock.webp' },
    'item-loot-soldier': { file: 'assets/items/loot-soldier.webp' },
    'item-metal': { file: 'assets/items/metal.webp' },
    'item-pickled-rice-roll': { file: 'assets/items/pickled-rice-roll.webp' },
    'item-plastic': { file: 'assets/items/plastic.webp' },
    'item-pork-rice': { file: 'assets/items/pork-rice.webp' },
    'item-student-card-fragment': { file: 'assets/items/student-card-fragment.webp' },
    'item-student-card-youth': { file: 'assets/items/student-card-youth.webp' },
    'item-ticket': { file: 'assets/items/ticket.webp' },
    'item-trade-coin': { file: 'assets/items/trade-coin.webp' },
    'item-unknown-fist': { file: 'assets/items/unknown-fist.webp' },
    'item-generic': { file: 'assets/items/generic.png' },
    flightBed: { file: 'assets/flight-bed.png' },
    beijingOne: { file: 'assets/aircraft/beijingOne.png', frames: 16, phases: 4, parked: 4 },
    beijingFive: { file: 'assets/aircraft/beijingFive.png', frames: 16, phases: 4 },
    f86: { file: 'assets/aircraft/f86.png', frames: 16, phases: 1 },
    f84: { file: 'assets/aircraft/f84.png', frames: 16, phases: 1 },
    b29: { file: 'assets/aircraft/b29.png', frames: 16, phases: 4 },
    p61: { file: 'assets/aircraft/p61.png', frames: 16, phases: 4 },
    beijingOneAttack: { file: 'assets/aircraft/beijingOne-attack.png' },
    beijingFiveAttack: { file: 'assets/aircraft/beijingFive-attack.png' },
    f86Attack: { file: 'assets/aircraft/f86-attack.png' },
    f84Attack: { file: 'assets/aircraft/f84-attack.png' },
    b29Attack: { file: 'assets/aircraft/b29-attack.png' },
    p61Attack: { file: 'assets/aircraft/p61-attack.png' },
    floatingAirfield: { file: 'assets/aircraft/floating-airfield.png' },
    launchSmoke: { file: 'assets/aircraft/launch-smoke.png' },
    beijingOneClassic: { file: 'assets/player-evolution/lv2-beijing1-hd-8dir.png', w: 96, h: 64, ax: 48, ay: 32, frames: 8 },
    beijingOneDetail: { file: 'assets/player-evolution/beijing1-detail-hd.webp' },
    beijingFiveClassic: { file: 'assets/player-evolution/beijing5-wingman-8dir.png', w: 68, h: 45, ax: 34, ay: 23, frames: 8 },
    f86Classic: { file: 'assets/enemies-2.5d/f-86-sabre-8dir.png', w: 54, h: 54, ax: 27, ay: 27, frames: 8 },
    f84Classic: { file: 'assets/enemies-2.5d/f-84-thunderjet-8dir.png', w: 56, h: 56, ax: 28, ay: 28, frames: 8 },
    b29Classic: { file: 'assets/enemies-2.5d/b-29-superfortress-8dir.png', w: 82, h: 82, ax: 41, ay: 41, frames: 8 },
    airframeDetail: { file: 'assets/airframe-detail.png' },
    graduateAttacks: { file: 'assets/graduate-attacks.png' },
    graduate:  { file: 'assets/graduate.png' },
    // 蓝白学生：与 graduate 相同的 3 帧版式（每帧 144×256），B 版带马尾与眼镜。
    student:   { file: 'assets/student.png' },
    studentB:  { file: 'assets/student-b.png' },
    citizen:  { file: 'assets/citizen.png',   w: 10, h: 16, ax: 5,  ay: 11 },
    enemy:    { file: 'assets/enemy.png',     w: 10, h: 16, ax: 5,  ay: 11 },
    'p61-patrol': { file: 'assets/p61/patrol.webp' },
    'p61-warn': { file: 'assets/p61/warn.webp' },
    'p61-dash': { file: 'assets/p61/dash.webp' },
    'p61-rest': { file: 'assets/p61/rest.webp' },
    'book-code': { file: 'assets/books/code.webp' },
    'book-algebra': { file: 'assets/books/algebra.webp' },
    'book-analysis': { file: 'assets/books/analysis.webp' },
    'sock-monster': { file: 'assets/creatures/sock.png' },
    'p61-soldier': { file: 'assets/p61/soldier.webp' },
    'p61-hit': { file: 'assets/p61/hit.webp' },
    plane:    { file: 'assets/plane.png',     w: 68, h: 48, ax: 34, ay: 24 },
    pickup:   { file: 'assets/pickup.png',    w: 13, h: 12, ax: 6,  ay: 7  },
  };

  const flightFrames = {
    e: [
      'assets/flight/e-01.webp',
      'assets/flight/e-02.webp',
      'assets/flight/e-03.webp',
      'assets/flight/e-04.webp',
      'assets/flight/e-05.webp',
      'assets/flight/e-06.webp',
      'assets/flight/e-07.webp',
    ],
    se: [
      'assets/flight/se-01.webp',
      'assets/flight/se-02.webp',
      'assets/flight/se-03.webp',
      'assets/flight/se-04.webp',
      'assets/flight/se-05.webp',
      'assets/flight/se-06.webp',
      'assets/flight/se-07.webp',
    ],
    s: [
      'assets/flight/s-01.webp',
      'assets/flight/s-02.webp',
      'assets/flight/s-03.webp',
      'assets/flight/s-04.webp',
      'assets/flight/s-05.webp',
      'assets/flight/s-06.webp',
      'assets/flight/s-07.webp',
    ],
    sw: [
      'assets/flight/sw-01.webp',
      'assets/flight/sw-02.webp',
      'assets/flight/sw-03.webp',
      'assets/flight/sw-04.webp',
      'assets/flight/sw-05.webp',
      'assets/flight/sw-06.webp',
      'assets/flight/sw-07.webp',
    ],
    w: [
      'assets/flight/w-01.webp',
      'assets/flight/w-02.webp',
      'assets/flight/w-03.webp',
      'assets/flight/w-04.webp',
      'assets/flight/w-05.webp',
      'assets/flight/w-06.webp',
      'assets/flight/w-07.webp',
    ],
    nw: [
      'assets/flight/nw-01.webp',
      'assets/flight/nw-02.webp',
      'assets/flight/nw-03.webp',
      'assets/flight/nw-04.webp',
      'assets/flight/nw-05.webp',
      'assets/flight/nw-06.webp',
      'assets/flight/nw-07.webp',
    ],
    n: [
      'assets/flight/n-01.webp',
      'assets/flight/n-02.webp',
      'assets/flight/n-03.webp',
      'assets/flight/n-04.webp',
      'assets/flight/n-05.webp',
      'assets/flight/n-06.webp',
      'assets/flight/n-07.webp',
    ],
    ne: [
      'assets/flight/ne-01.webp',
      'assets/flight/ne-02.webp',
      'assets/flight/ne-03.webp',
      'assets/flight/ne-04.webp',
      'assets/flight/ne-05.webp',
      'assets/flight/ne-06.webp',
      'assets/flight/ne-07.webp',
    ],
  };

  for (const [direction,files] of Object.entries(flightFrames)) {
    files.forEach((file,index)=>{ MANIFEST[`flight-${direction}-${index}`]={file}; });
  }

  // key -> {img, ready:true}，加载失败时记录为 null。
  const registry = {};
  let loading;

  const inBrowser = () => typeof document !== 'undefined' && typeof Image !== 'undefined';

  function load(key, entry) {
    if (!entry.file) return;
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        registry[key] = {img, ready:true};
        resolve();
      };
      img.onerror = () => resolve();
      img.src = entry.file;
    });
  }

  function preload() {
    if (!inBrowser()) return Promise.resolve();
    return loading ||= Promise.all(Object.entries(MANIFEST).map(([key, entry]) => load(key, entry)));
  }

  function get(key) {
    const rec = registry[key];
    return rec && rec.ready ? rec.img : null;
  }

  function meta(key) {
    return MANIFEST[key] || null;
  }

  function flightFrame(direction,index) {
    return get(`flight-${direction}-${index}`)||get(`flight-${direction}-0`);
  }

  const itemKey=id=>'item-'+({food:'canteen-meal',loot_student:'student-card-fragment'}[id]||String(id).replaceAll('_','-'));
  function itemFile(id) {
    return (meta(itemKey(id))||meta('item-generic')).file;
  }

  Sky.assets = { MANIFEST, get, meta, preload, flightFrame, itemKey, itemFile };

  // 浏览器里尽早开始预加载；失败与否都不阻塞开局。
  if (inBrowser()) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', preload);
    } else {
      preload();
    }
  }
})();
