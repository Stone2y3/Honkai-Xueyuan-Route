const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const records=new Map();
const runtime=vm.createContext({
  performance,requestAnimationFrame(){},setTimeout(){},
  localStorage:{getItem:k=>records.get(k),setItem:(k,v)=>records.set(k,v)},
  console,
});
const root=path.resolve(__dirname,'..');
const files=['data','assets','map','flight','campus','pixel','props','terrain','art','buildings','architecture','floors','indoors','inventory','quests','progression','trade','render','storage','combat','npc','creatures','boss','events','wingman','aircombat','music','sfx','loot','game','console','prologue'];
for (const file of files) vm.runInContext(fs.readFileSync(path.join(root,'js',file+'.js'),'utf8'),runtime,{filename:file+'.js'});
const sky=vm.runInContext('Sky',runtime);
sky.Renderer=class {};
vm.runInContext('Math.random=Sky.random(283827)',runtime);

function setup() {
  const game=new sky.Game({});
  game.ui={show(){}, result(score){ game.score=score; }};
  game.start();
  assert.equal(game.state,'story');
  while(game.story) game.advanceStory();
  assert.equal(game.state,'play');
  game.p.seenEnemies=Object.keys(sky.enemyIntros);
  return game;
}

function step(g,seconds) {
  for (let i=0;i<Math.ceil(seconds/.025);i++) g.update(.025);
}

function go(g,dest) {
  const target=sky.map.islandAt(dest.x,dest.y);
  if (g.inside&&g.land!==target) {
    const roomDoor=sky.door(g.land,true);
    // Approach the south doorway squarely, then step across the threshold.
    drive(g,{x:roomDoor.x,y:roomDoor.y-14});
    g.keys.clear();
    g.keys.add('KeyS');
    for(let i=0;i<120&&g.inside;i++) g.update(.025);
    g.keys.clear();
    assert.equal(g.inside,null,'Door '+JSON.stringify([g.p.x,g.p.y,roomDoor,g.p.vx,g.p.vy,g.openPanel]));
  }
  if (g.land!==target&&!g.p.aboard) {
    drive(g,sky.flight.parkedAt(g.p));
    assert.match(interact(g),/登机/);
  }
  if(g.land?.building && target!==g.land && dest.y<g.p.y) {
    const side=dest.x<g.p.x?g.land.x+12:g.land.x+g.land.width-12;
    drive(g,{x:side,y:g.p.y+4});
  }
  if(target?.building&&!g.inside) {
    const door=sky.door(target);
    // Use the south access road when approaching a solid building from its rear.
    if(g.p.y<door.y-10) {
      const side=g.p.x<target.cx?target.x+12:target.x+target.width-12;
      drive(g,{x:side,y:Math.min(g.p.y,target.y-12)});
      drive(g,{x:side,y:door.y+8});
    }
  }
  if (g.p.aboard&&target) {
    drive(g,{x:dest.x,y:Math.min(dest.y+32,target.y+target.height-8)});
    if(sky.flight.isAirborne(g)) {
      assert.match(interact(g),/降落/);
    } else if(g.p.aboard&&g.land===target) {
      // Emergency glide can already put the aircraft down at the destination.
      assert.match(interact(g),/下机/);
    }
    assert.equal(g.p.aboard,false,'Manual landing should disembark at the destination');
  }
  drive(g,dest);
}
function drive(g,dest) {
  const destinationIsland=sky.map.islandAt(dest.x,dest.y);
  // A straight line is not always walkable: landings can leave the aircraft
  // pinned to a wall corner. A player slides along the wall, so the bot does
  // the same by adding a perpendicular key once it stops making progress.
  let stuck=0,lastX=g.p.x,lastY=g.p.y;
  for (let tick=0;tick<1600;tick++) {
    const x=dest.x-g.p.x,y=dest.y-g.p.y;
    if (Math.hypot(x,y)<11 && Math.hypot(g.p.vx,g.p.vy)<21) {
      g.keys.clear();
      return;
    }
    g.keys.clear();
    if (Math.abs(x)>9) g.keys.add(x>0?'KeyD':'KeyA');
    if (Math.abs(y)>9) g.keys.add(y>0?'KeyS':'KeyW');
    if (stuck>24) g.keys.add(tick%2?'KeyD':'KeyA');
    const piloting=g.p.aboard;
    g.update(.025);
    if (Math.hypot(g.p.x-lastX,g.p.y-lastY)<.05) stuck++; else stuck=0;
    lastX=g.p.x; lastY=g.p.y;
    if (piloting&&!g.p.aboard&&g.land!==destinationIsland) {
      // An intermediate island is a mandatory stop on this route.
      drive(g,sky.flight.parkedAt(g.p));
      assert.match(interact(g),/登机/);
    }
  }
  assert.fail(`Could not reach ${dest.x}, ${dest.y} from ${g.p.x},${g.p.y} at t=${g.elapsed.toFixed(1)}. ${g.statusWarning} land=${g.land?.id} inside=${g.inside} panel=${g.openPanel} state=${g.state}`);
}

function press(g,code) {
  const event={code,repeat:false,preventDefault(){}};
  g.key(event,true);
  g.key(event,false);
}

function interact(g) {
  const action=g.interactable();
  assert(action,'Expected an interaction at the player position');
  press(g,'KeyE');
  return action.label;
}

const storyGame=new sky.Game({});
storyGame.ui={show(){},story(){},update(){},result(){}};
storyGame.start();
assert.equal(storyGame.state,'story');
assert.equal(storyGame.story.index,0);
assert.equal(storyGame.shots.length,0);
storyGame.mouseButton(0,true);
storyGame.mouseButton(0,false);
assert.equal(storyGame.story.index,1,'A left click should advance story instead of attacking');
assert.equal(storyGame.shots.length,0);
while(storyGame.story)storyGame.advanceStory();
assert.equal(storyGame.state,'play');
const indoorStory=setup(),storyCanteen=sky.byId.canteen2;
indoorStory.land=storyCanteen;
indoorStory.inside='canteen2';
indoorStory.state='story';
indoorStory.story={lines:[{text:'室内剧情'}],index:0,title:'场景保持测试'};
assert(sky.indoorScene(indoorStory),'Story dialogue must keep rendering the current indoor scene');
indoorStory.state='play';
assert(sky.indoorScene(indoorStory));
indoorStory.state='menu';
assert(!sky.indoorScene(indoorStory));

const firstEnemy=setup(),enemyLand=sky.byId.canteen2;
firstEnemy.p.seenEnemies=[];
firstEnemy.land=enemyLand;
firstEnemy.inside='canteen2';
Object.assign(firstEnemy.p,{card:1,wing:sky.buildings.entries(enemyLand)[0].name,floor:1});
sky.npc.update(firstEnemy,.025);
assert(firstEnemy.introduceVisibleEnemies());
assert.equal(firstEnemy.state,'story');
assert(firstEnemy.p.seenEnemies.includes('student'));
assert.match(firstEnemy.story.title,/蓝白学生/);
while(firstEnemy.story)firstEnemy.advanceStory();
assert(!firstEnemy.introduceVisibleEnemies(),'Enemy introductions should only play once');

const musicProbe=setup();
musicProbe.startStory([{speaker:'时间回声',text:'测试动机'}],{title:'回声测试',music:'echo',echoStage:4});
assert.equal(musicProbe.music.snapshot().cue,'echo');
assert.equal(musicProbe.music.snapshot().track,'juebie');
assert.equal(musicProbe.music.snapshot().duration,9);
while(musicProbe.story)musicProbe.advanceStory();
assert.equal(musicProbe.music.snapshot().cue,'explore');

const dynamicProbe=setup();
dynamicProbe.state='play';
dynamicProbe.story=null;
dynamicProbe.isBoss=false;
dynamicProbe.airEnemies=[];
dynamicProbe.enemies=[];
dynamicProbe.creatures=[];
dynamicProbe.updateDynamicMusic();
assert.equal(dynamicProbe.dynamicMusic.snapshot().cue,'exploreDynamic');
assert.equal(dynamicProbe.dynamicMusic.snapshot().track,'kaze');
assert(sky.MUSIC_CUES.exploreDynamic.loop);
dynamicProbe.airEnemies=[{dead:false,alert:true,detectedUntil:dynamicProbe.elapsed+4}];
dynamicProbe.dynamicCueName=null;
dynamicProbe.music.play('boss');
dynamicProbe.updateDynamicMusic();
assert.equal(dynamicProbe.dynamicMusic.snapshot().cue,'combatDynamic');
assert.equal(dynamicProbe.dynamicMusic.snapshot().track,'underground');
assert.equal(dynamicProbe.music.snapshot().cue,'boss','Original theme must remain active during combat');
dynamicProbe.startStory([{text:'场景音乐测试'}],{title:'测试'});
dynamicProbe.dynamicCueName=null;
dynamicProbe.updateDynamicMusic();
assert.equal(dynamicProbe.dynamicMusic.snapshot().cue,'silence');

const clueGame=setup();
const firstClue=sky.progress.currentTimeClue(clueGame);
assert.equal(firstClue.id,'frozen-clock');
assert.equal(firstClue.stage,'卧');
Object.assign(clueGame.p,{x:firstClue.x,y:firstClue.y});
assert.match(clueGame.interactable().label,/时间线索/);
clueGame.interactable().act();
assert.deepEqual(Array.from(clueGame.p.timeClues),['frozen-clock']);
assert.equal(clueGame.state,'story');
assert.match(clueGame.story.title,/1\/7/);
assert.match(clueGame.story.title,/卧/);
const restoredClue=new sky.Game({});
restoredClue.ui={show(){},story(){},update(){}};
restoredClue.start(sky.storage.saved());
assert.deepEqual(Array.from(restoredClue.p.timeClues),['frozen-clock'],
  'Collected time clues should survive a save');
while(clueGame.story)clueGame.advanceStory();
clueGame.p.manual=true;
const secondClue=sky.progress.currentTimeClue(clueGame);
assert.equal(secondClue.id,'unsent-message');
assert.equal(secondClue.island,'library');
const documentClueGame=setup();
Object.assign(documentClueGame.p,{
  manual:true,canteenTickets:3,timeClues:['frozen-clock','unsent-message'],
});
const documentClue=sky.progress.currentTimeClue(documentClueGame);
assert.equal(documentClue.id,'shared-document');
Object.assign(documentClueGame.p,{x:documentClue.x,y:documentClue.y});
documentClueGame.land=sky.byId.canteen2;
assert(sky.progress.collectTimeClue(documentClueGame));
assert(documentClueGame.p.canteenPauseUntil>=documentClueGame.elapsed+8.9,
  'The shared-document clue should only pause cafeteria behavior temporarily');
while(documentClueGame.story)documentClueGame.advanceStory();

const finalClueGame=setup();
finalClueGame.p.timeClues=sky.timeClues.slice(0,6).map(clue=>clue.id);
Object.assign(finalClueGame.p,{
  manual:true,canteenTickets:3,bed:2,shopDone:true,bossWon:true,parts:['engine','wing','tail'],
});
const finalClue=sky.progress.currentTimeClue(finalClueGame);
assert.equal(finalClue.id,'unsent-reply');
assert(sky.progress.collectTimeClue(finalClueGame));
assert(finalClueGame.p.reformed,'Collecting every time clue should complete the reform arc');
assert.match(finalClueGame.story.title,/7\/7/);

const encounterGame=setup();
Object.assign(encounterGame.p,{
  bed:2,manual:true,canteenTickets:3,
  timeClues:['frozen-clock','unsent-message','shared-document'],
});
encounterGame.land=sky.byId.main_hall;
encounterGame.inside='main_hall';
for(const [wing,floor,id] of [['主楼',2,'code'],['主北楼',3,'algebra'],['主南楼',4,'analysis']]) {
  Object.assign(encounterGame.p,{wing,floor});
  sky.creatures.update(encounterGame,.025);
  const guards=sky.creatures.visible(encounterGame).filter(unit=>unit.mainEncounter);
  assert.equal(guards.length,1,`${wing} ${floor}F should spawn one archive guard`);
  assert.equal(guards[0].id,id);
  assert(sky.combat.targets(encounterGame).includes(guards[0]),'Archive guards must be valid ground targets');
  const station=sky.floors.project(sky.byId.main_hall,sky.progress.mainFragments.find(item=>item.wing===wing).screen[0],
    sky.progress.mainFragments.find(item=>item.wing===wing).screen[1],true);
  Object.assign(encounterGame.p,station);
  assert.match(encounterGame.interactable().label,/先击退/,'Archive interaction must wait for the guard to be defeated');
  guards[0].hp=0;
  assert.match(encounterGame.interactable().label,/档案残片/);
}
Object.assign(encounterGame.p,{wing:'主楼',floor:1});
sky.creatures.update(encounterGame,.025);
let terminalGuard=sky.creatures.visible(encounterGame).find(unit=>unit.mainEncounter);
assert.equal(terminalGuard.id,'code');
terminalGuard.hp=0;
sky.creatures.update(encounterGame,.025);
assert.equal(sky.creatures.visible(encounterGame).filter(unit=>unit.mainEncounter&&unit.hp>0).length,0);
encounterGame.elapsed+=15.9;
sky.creatures.update(encounterGame,.025);
assert.equal(sky.creatures.visible(encounterGame).filter(unit=>unit.mainEncounter&&unit.hp>0).length,0,
  'Archive guards should wait for the full respawn delay');
encounterGame.elapsed+=.2;
sky.creatures.update(encounterGame,.025);
terminalGuard=sky.creatures.visible(encounterGame).find(unit=>unit.mainEncounter);
assert(terminalGuard&&terminalGuard.hp>0,'Archive guards should respawn while the archive is unsolved');
encounterGame.p.mainPuzzle.solved=true;
sky.creatures.update(encounterGame,.025);
assert.equal(encounterGame.creatures.filter(unit=>unit.mainEncounter).length,0,
  'Solving the archive should stop and clear its guard encounter');

const archiveGame=setup();
Object.assign(archiveGame.p,{
  bed:2,manual:true,canteenTickets:3,
  timeClues:['frozen-clock','unsent-message','shared-document'],
});
archiveGame.land=sky.byId.main_hall;
archiveGame.inside='main_hall';
for(const fragment of sky.progress.mainFragments) {
  Object.assign(archiveGame.p,{wing:fragment.wing,floor:fragment.floor});
  const station=sky.floors.project(sky.byId.main_hall,fragment.screen[0],fragment.screen[1],true);
  Object.assign(archiveGame.p,station);
  const action=archiveGame.interactable();
  assert.match(action.label,/档案残片/);
  action.act();
  while(archiveGame.story)archiveGame.advanceStory();
}
assert.equal(archiveGame.p.mainPuzzle.fragments.length,3);
assert(!sky.progress.solveMainPuzzle(archiveGame,'3100'),'Wrong archive codes must be rejected');
assert(sky.progress.solveMainPuzzle(archiveGame,'0310'));
Object.assign(archiveGame.p,{wing:'主楼',floor:1});
Object.assign(archiveGame.p,sky.floors.project(sky.byId.main_hall,320,138,true));
assert.match(archiveGame.interactable().label,/飞行记录/);
assert(sky.progress.collectTimeClue(archiveGame));
assert(archiveGame.p.timeClues.includes('flight-log'));
assert.match(archiveGame.story.title,/4\/7/);

const commandGame=setup();
sky.consoleExecute(commandGame,'give circuit 3');
assert.equal(commandGame.p.stock.circuit,3);
sky.consoleExecute(commandGame,'bed 4');
assert.equal(commandGame.p.bed,4);
sky.consoleExecute(commandGame,'air a radar 5');
assert.equal(commandGame.p.wingmanSystems[0].radar,5);
assert.match(sky.consoleExecute(commandGame,'status').join('\n'),/载具: Lv4/);
assert.match(sky.consoleExecute(commandGame,'not-a-command').join('\n'),/未知命令/);
const backdoorResult=sky.consoleExecute(commandGame,'backdoor');
assert.match(backdoorResult.join('\n'),/后门指令已生效/);
assert.equal(commandGame.p.card,2);
assert.equal(commandGame.p.bed,3);
assert.equal(Object.keys(commandGame.p.airSystems).length,6);
assert(Object.values(commandGame.p.airSystems).every(level=>level===3));
assert(commandGame.p.wingmanSystems.every(systems=>
  Object.values(systems).every(level=>level===3)));
assert.match(sky.consoleExecute(commandGame,'air main generator 4').join('\n'),/generator/);
assert.match(sky.consoleExecute(commandGame,'air a generator 2').join('\n'),/只能安装在主机/);

const bindings=setup();
const plane=sky.flight.parkedAt(bindings.p);
Object.assign(bindings.p,{x:plane.x,y:plane.y});
// 右键远程、左键近战；槽 1 托盘、槽 2 弹弓。R / Q / E 不再触发攻击。
bindings.mouseButton(2,true);
assert.equal(bindings.shots.length,1);
assert.equal(bindings.shots[0].art,'pencil','远程应当扔文具');
assert.equal(bindings.shots[0].range,sky.weapons.slingshot.range);
bindings.mouseButton(2,false);
bindings.mouseButton(0,true);
assert(bindings.effects.some(effect=>effect.form==='swing'&&effect.art==='bag'),'近战应当挥书包');
bindings.mouseButton(0,false);
assert.equal(bindings.p.slots.join(','),'tray,slingshot');
press(bindings,'KeyQ');
press(bindings,'KeyR');
assert.equal(bindings.shots.length,1,'Q / R 不应再开火');
assert(!bindings.p.aboard,'R 不应再上下飞床');
press(bindings,'KeyE');
assert(bindings.p.aboard);
press(bindings,'KeyE');
assert(!bindings.p.aboard);

// 鼠标：右键扔文具、左键挥书包（按下即打一次，按住由 update 轮询）
const mouse=setup();
Object.assign(mouse.p,sky.center(sky.byId.plaza));
mouse.mouseButton(2,true);
assert.equal(mouse.shots.length,1,'右键应当扔出文具');
assert.equal(mouse.shots[0].art,'pencil');
mouse.mouseButton(2,false);
mouse.mouseButton(0,true);
assert(mouse.effects.some(effect=>effect.form==='swing'&&effect.art==='bag'),'左键应当挥书包');
mouse.mouseButton(0,false);
const cdBefore=mouse.shots.length;
sky.combat.update(mouse,.025);
assert.equal(mouse.shots.length,cdBefore,'松开鼠标后 update 不应继续发射');
assert.equal(mouse.mouse.left,false);

const game=setup();
assert.equal(sky.islands.length,22);
assert.equal(Object.keys(sky.stamps).length,16);
assert.equal(game.nodes.ground.length,45);
assert.equal(game.nodes.air.length,32);
assert(game.nodes.air.every(n=>!sky.map.islandAt(n.x,n.y)));
assert(game.nodes.ground.filter(n=>['plaza','library','canteen2'].includes(n.island.id)).every(n=>!n.guarded));
const chest=setup();
const guardedNode=chest.nodes.ground.find(n=>n.guarded&&!n.sealed&&!n.island.building);
assert(guardedNode,'Non-safe ground loot should be a guarded chest');
chest.land=guardedNode.island;
chest.inside=null;
Object.assign(chest.p,{...sky.map.location(guardedNode),aboard:false,flying:false});
sky.creatures.update(chest,.025);
const rifleGuard=sky.creatures.visible(chest).find(unit=>unit.treasureNode===guardedNode);
assert.equal(rifleGuard?.id,'rifle',JSON.stringify({
  land:chest.land?.id,inside:chest.inside,scope:sky.creatures.scope(chest),
  node:{id:guardedNode.island.id,guarded:guardedNode.guarded,ready:guardedNode.ready,type:guardedNode.guardType},
  creatures:chest.creatures.map(unit=>({id:unit.id,scope:unit.scope,hp:unit.hp,node:unit.treasureNode?.island.id})),
}));
Object.assign(rifleGuard,{x:chest.p.x+100,y:chest.p.y,phase:'idle',until:chest.elapsed});
sky.creatures.update(chest,.03);
assert.equal(rifleGuard.phase,'warn');
rifleGuard.until=chest.elapsed;
sky.creatures.update(chest,.03);
assert(chest.shots.some(shot=>shot.art==='rifle'),'Rifle guards should fire visible rifle rounds');
chest.shots=[];
assert(chest.guardBlocks(guardedNode));
assert(!chest.collect(guardedNode),'Guarded chests cannot be opened while the rifleman is alive');
rifleGuard.hp=0;
sky.creatures.update(chest,.025);
assert(!chest.guardBlocks(guardedNode));
assert(chest.collect(guardedNode),'Chests should open after their guard is defeated');
const collision=setup(),building=sky.byId.library,wall=sky.buildings.plan(building)[0];
const chestWallX=building.x+wall.x,chestWallY=building.y+wall.y+wall.h/2;
const stopped=sky.buildings.move(building,chestWallX-24,chestWallY,120,0,10);
assert(stopped.x<=chestWallX-9.9,'Vehicle collision must stop at the building wall without tunneling');
assert(Math.abs(stopped.y-chestWallY)<.001);
collision.land=building;
collision.inside=null;
Object.assign(collision.p,{x:chestWallX+3,y:chestWallY,aboard:true,flying:false,vx:0,vy:0});
sky.buildings.recover(collision);
assert(!sky.buildings.occupied(building,collision.p.x,collision.p.y,10));
assert(Math.hypot(collision.p.x-(chestWallX+3),collision.p.y-chestWallY)<40,
  'Wall recovery should push the vehicle to a nearby clear point instead of teleporting to the building door');
for (const a of sky.islands) for (const b of sky.islands) {
  if (a===b) continue;
  const gap=Math.max(a.x-b.x-b.width,b.x-a.x-a.width,a.y-b.y-b.height,b.y-a.y-a.height);
  assert(gap>=64,`Islands too close: ${a.id}, ${b.id}`);
}

const land=sky.byId;
{
  const hall=land.main_hall;
  const [main,...wings]=sky.buildings.plan(hall);
  assert(wings.every(wing=>main.x>wing.x));
  assert.deepEqual(Array.from(wings,wing=>wing.name),['主北楼','主M楼','主南楼']);
  const legacy=new sky.Game({});
  legacy.reset({inside:hall.id,p:{...sky.door(hall,true),card:4,wing:'主中楼',floor:3},
    loot:[{id:'loot_soldier',x:hall.cx,y:hall.cy,scope:'main_hall:主中楼:3'}]});
  assert.equal(legacy.p.wing,'主M楼');
  assert.equal(legacy.p.floor,3);
  assert.equal(legacy.loot[0].scope,'main_hall:主M楼:3');
}
assert.deepEqual(Array.from(sky.levels,l=>l.energy),[10,17,26,40,52]);
assert.deepEqual(Array.from(sky.levels,l=>l.name),
  ['太阳能飞床','北京一号','北京一号 · 单僚机','北京一号 · 双僚机','北京一号 · 完整试飞']);
for(const key of ['beijingOne','beijingFive','f84','f86','b29','p61']) {
  const m=sky.assets.meta(key), file=path.join(root,m.file);
  if(key==='p61'&&!fs.existsSync(file)){
    assert(fs.existsSync(path.join(root,sky.assets.meta('p61-patrol').file)));
    continue;
  }
  const png=fs.readFileSync(file);
  const cell=png.readUInt32BE(16)/8;
  assert.equal(m.frames,16);
  assert.equal(png.readUInt32BE(20),cell*(m.frames/8)*(m.parked===undefined?m.phases:m.parked+1));
  const attack=fs.readFileSync(path.join(root,sky.assets.meta(key+'Attack').file));
  assert.equal(attack.readUInt32BE(16),8*cell);
  assert.equal(attack.readUInt32BE(20),(key==='f84'||key==='f86'?4:8)*2*cell);
}
assert.equal(game.p.energy,10);
for (const island of sky.islands) {
  const [left,top,right,bottom]=island.planTiles;
  assert.equal(island.width,(right-left+2)*32);
  assert.equal(island.height,(bottom-top+2)*32);
  assert.equal(island.cx,(left+right)*16);
  assert.equal(island.cy,(top+bottom)*16);
}
assert(land.library.cy<land.plaza.cy && land.library.cx===land.plaza.cx);
assert(land.green.cx<land.library.cx && land.canteen2.cx<land.plaza.cx);
assert(land.teach_4.cx<land.teach_3.cx && land.teach_2.cy>land.stadium.cy);
assert(land.teach_4.cy<land.main_hall.cy && land.teach_3.cy<land.main_hall.cy);
assert(land.teach_2.cy>land.main_hall.cy && land.teach_1.cy>land.main_hall.cy);
assert(land.museum.cx<land.concert.cx && land.museum.cy<land.concert.cy);
assert(land.stadium.cx<land.gym.cx && land.gym.cx<land.new_main.cx);
assert(land.gate_e.cy<land.gate_ne.cy && land.gate_ne.cy<land.gate_e3.cy);
assert.equal(land.plaza.y-land.library.y-land.library.height,128);
for (const [source,destination] of [
  [land.plaza,land.library],[land.library,land.canteen2],[land.canteen2,land.plaza],[land.plaza,land.main_hall],
]) {
  const previous={x:game.p.x,y:game.p.y};
  Object.assign(game.p,sky.center(source));
  const route=sky.flight.estimateRoute(game,sky.center(destination));
  assert(route.energy>0&&route.energy<game.p.energy,`Starter flight is too expensive: ${source.id} to ${destination.id}`);
  Object.assign(game.p,previous);
}

go(game,sky.door(sky.byId.library));
assert(game.p.takeoff);
assert.equal(game.land.id,'library');
assert.match(interact(game),/航模手册/);
assert.equal(game.p.card,1);
assert(game.facilityFx.some(effect=>effect.kind==='manual'&&/航模手册/.test(effect.label)),
  'Taking the aeromodelling manual should trigger its facility reward animation');
assert.equal(sky.indoors.facilityMarker(game)?.state,'done');
const circuit=game.nodes.ground.find(n=>n.island.id==='library'&&n.type==='circuit');
go(game,sky.map.location(circuit));
assert.match(interact(game),/电路/);
assert.equal(game.p.stock.circuit,2,'First visit should add a route bonus to the base circuit');

const service=setup(),serviceLand=sky.byId.canteen2;
for(const [id,top] of [['canteen2',3],['heyi',4],['north_canteen',3]]) {
  const island=sky.byId[id],wing=sky.buildings.entries(island)[0].name;
  for(let floor=1;floor<=top;floor++) {
    const at=sky.trade.marker({land:island,inside:id,p:{wing,floor}});
    assert.equal(Boolean(at),floor===top,id+' 交易终端只能放在顶楼');
  }
}
service.land=serviceLand;
service.inside='canteen2';
Object.assign(service.p,{card:1,wing:sky.buildings.entries(serviceLand)[0].name,floor:1});
assert.equal(sky.trade.marker(service),null);
service.p.floor=sky.floors.current(service).max;
const cafeteriaTerminal=sky.trade.marker(service);
Object.assign(service.p,sky.floors.project(serviceLand,cafeteriaTerminal.x,cafeteriaTerminal.y+5,true));
const buildingGuard={id:'rifle',hp:1,stun:0,x:service.p.x,y:service.p.y};
sky.combat.strike(service,buildingGuard,2);
assert(service.loot.some(node=>node.id==='loot_soldier'));
assert.equal(service.interactable().label,'交易');
assert.equal(sky.indoors.facilityMarker(service),null);
const through=sky.floors.project(serviceLand,cafeteriaTerminal.x,cafeteriaTerminal.y-20,true);
const blocked=sky.indoors.move(service,through.x,through.y);
assert(sky.floors.project(serviceLand,blocked.x,blocked.y).y>=cafeteriaTerminal.y);
service.interactable().act();
assert.equal(service.openPanel,'trade');
service.p.stock.ticket=2;
assert(sky.trade.buy(service,'food'));
assert.equal(service.p.stock.ticket,1);
service.p.items.bandage=1;
assert(sky.trade.sell(service,'bandage'));
assert.equal(service.p.items.bandage,0);
assert.equal(service.p.stock.ticket,2);
assert(!sky.trade.sell(service,'bandage'));
service.p.floor=2;
assert.equal(sky.trade.marker(service),null);
assert(!sky.trade.buy(service,'food'));
service.p.floor=1;
assert(service.facilityFx.some(effect=>effect.kind==='food'&&effect.scene.includes('canteen2')),
  'Cafeteria rewards should trigger a food sticker animation');
const facilityCtx={
  save(){},restore(){},translate(){},rotate(){},scale(){},beginPath(){},moveTo(){},lineTo(){},
  closePath(){},arc(){},fill(){},stroke(){},fillRect(){},fillText(){},
};
assert.equal(typeof sky.art.facilitySticker,'function');
assert.equal(typeof sky.art.facilityBurst,'function');
sky.art.facilitySticker(facilityCtx,40,40,'manual',1.2,'ready','航模手册');
sky.art.facilityBurst(facilityCtx,40,40,'food',.6,service.facilityFx[0]);

const quietCanteen=setup();
quietCanteen.land=serviceLand;
quietCanteen.inside='canteen2';
Object.assign(quietCanteen.p,{
  card:1,wing:sky.buildings.entries(serviceLand)[0].name,floor:1,
  timeClues:['shared-document'],canteenPauseUntil:quietCanteen.elapsed+9,
});
sky.npc.update(quietCanteen,.025);
const quietStudent=quietCanteen.enemies[0];
assert(quietStudent);
Object.assign(quietCanteen.p,{x:quietStudent.x+12,y:quietStudent.y,hp:100});
const quietHp=quietCanteen.p.hp;
sky.npc.update(quietCanteen,.03);
assert.equal(quietCanteen.p.hp,quietHp,'Shared document should stop cafeteria students from attacking');
assert(!sky.npc.inCombat(quietCanteen));
quietCanteen.elapsed+=10;
Object.assign(quietCanteen.p,{x:quietStudent.x+12,y:quietStudent.y,hp:100});
sky.npc.update(quietCanteen,.03);
assert(sky.npc.inCombat(quietCanteen),'Blue-white students must resume normal behavior after the story pause');

const namedFlight=setup();
Object.assign(namedFlight.p,{bed:2,timeClues:['flight-log']});
assert.match(sky.vehicleName(namedFlight),/第一版/);

const harvest=setup();
const cache=harvest.nodes.air.find(node=>node.sealed);
assert(cache,'The map should include at least one sealed air cache');
Object.assign(harvest.p,{bed:2,aboard:true,parked:null,x:cache.x,y:cache.y,hover:1});
harvest.land=null;
harvest.airEnemies=[{x:cache.x+100,y:cache.y,hp:10,dead:false,alert:false}];
const cacheAction=harvest.interactable();
assert.match(cacheAction.label,/长按拆解/);
assert.match(cacheAction.label,/载重/,'Collection prompts should preview cargo weight');
assert(harvest.beginCollect(cache));
harvest.keys.add('KeyE');
for(let i=0;i<Math.ceil(cache.hold/.05)+1;i++)harvest.updateCollection(.05);
assert(harvest.p.stock.circuit>=2,'A completed sealed cache should yield its bonus');
assert.equal(harvest.collectHold,null);
assert(harvest.airEnemies[0].alert,'Opening a sealed cache should alert nearby aircraft');

const routing=setup();
routing.land=sky.byId.green;
routing.inside=null;
const plastics=routing.nodes.ground.filter(node=>node.island.id==='green'&&node.type==='plastic').slice(0,3);
for(const node of plastics){
  Object.assign(routing.p,sky.map.location(node));
  assert(routing.collect(node));
}
assert.equal(routing.p.stock.plastic,8,
  'Route first-visit and third-pickup chain bonuses should both apply');
assert.equal(routing.p.collectChain.count,0,'The third pickup should close the chain');
const firstHotspot=sky.map.hotspot(routing).node;
routing.elapsed+=240;
const nextHotspot=sky.map.hotspot(routing).node;
assert.equal(firstHotspot.type,'circuit');
assert.notEqual(firstHotspot,nextHotspot,'High-value resource hotspot should rotate by time');

const overflow=setup();
overflow.p.items.bandage=5;
const metalBeforeOverflow=overflow.p.stock.metal;
overflow.giveItem('bandage');
assert.equal(overflow.p.items.bandage,5);
assert.equal(overflow.p.stock.metal,metalBeforeOverflow+1,
  'Full item stacks should salvage into metal instead of wasting a drop');

go(game,sky.door(sky.byId.canteen2));
if (!game.inside) {assert.match(interact(game),/食堂/);game.openPanel=null;}
assert.equal(game.inside,'canteen2');
const ticket=game.nodes.ground.find(n=>n.island.id==='canteen2'&&n.type==='ticket');
go(game,sky.map.location(ticket));
assert.match(interact(game),/食堂券/);
game.mouseButton(2,true);
game.mouseButton(0,true);
step(game,70);
game.mouseButton(2,false);
game.mouseButton(0,false);
assert(game.p.canteenTickets>=3,'Canteen tickets should advance through pickups and battle');
assert(game.p.scared>=5,'The player should be able to repel five blue-white students');
while(sky.quests.currentIndex(game)<4) assert(sky.quests.submit(game,sky.quests.currentIndex(game)));
assert.equal(sky.objective(game).id,'05');

game.debugFill();
go(game,sky.door(sky.byId.plaza));
assert.equal(game.land.id,'plaza');
game.events.workdown=0;
sky.progress.craft(game,'bench2');
sky.progress.craft(game,'bed2');
assert.equal(game.p.bed,2);
assert.equal(game.p.energy,17);
assert.equal(game.p.card,2);

const lateUpgrade=setup();
Object.assign(lateUpgrade.p,{
  bench:3,card:2,manual:true,shopDone:true,parts:['engine'],bossWon:false,
  dur:100,energy:10,stock:{plastic:100,metal:100,circuit:100,ticket:100},
});
lateUpgrade.land=sky.byId.plaza;
lateUpgrade.events.workdown=0;
for(const key of ['bed2','bed3','bed4','bed5'])sky.progress.craft(lateUpgrade,key);
assert.equal(lateUpgrade.p.bed,5,'Lv5 must be obtainable before the P-61 fight');
assert.equal(lateUpgrade.p.bossWon,false);
assert.equal(sky.levels.length,5);
assert.equal(Object.keys(sky.itemSources).length,Object.keys(sky.items).length);
assert.equal(sky.loot.ids.loot_student,'破损学生卡');
const oldLoot={items:{loot_student:2,student_card_fragment:3,loot_p61:1,loot_f84:1,loot_f86:1,loot_b29:1},
  bagSlots:['student_card_fragment']};
sky.loot.migrate(oldLoot);
assert.equal(oldLoot.items.loot_student,5);
assert.equal(oldLoot.bagSlots[0],'loot_student');
for (const key of ['p61','f84','f86','b29']) {
  const id='loot_'+key;
  assert(!Object.hasOwn(oldLoot.items,id)&&!Object.hasOwn(sky.loot.ids,id)&&!Object.hasOwn(sky.items,id));
}
for(const id of ['plastic','metal','circuit','ticket','loot_code','loot_algebra','loot_analysis',
  'loot_sock','loot_soldier','canteen_meal','pork_rice','griddle_rice','pickled_rice_roll',
  'trade_coin','loot_student','student_card_youth','hacker_computer','unknown_fist']) {
  const file=sky.assets.itemFile(id);
  assert(file.endsWith('.webp'),id+' should have dedicated artwork');
  assert(fs.existsSync(path.join(root,file)),file);
  if(!sky.resources[id]&&!sky.loot.ids[id]){
    assert(sky.passiveItems.includes(id));
    assert(Object.values(sky.itemPools).some(pool=>pool.includes(id)),id+' must be obtainable');
  }
}
assert.equal(Object.keys(sky.weaponSources).length,Object.keys(sky.weapons).length);
{
  const g=new sky.Game({});
  g.reset({p:{weapons:{tray:0,slingshot:0,propeller:1,megaphone:2},ammo:{megaphone:3},
    slots:['propeller','megaphone'],hot:['tape','solar_patch'],
    items:{tape:2,bandage:1,poster:1,solar_patch:1,loot_rifle:2,loot_soldier:1},
    bought:{poster:1},shopDone:true,buffs:{tape:80,solar:30,thermos:30}},
    loot:[{id:'loot_rifle',scope:'plaza',x:10,y:10},{id:'loot_soldier',scope:'plaza',x:10,y:10}]});
  assert.deepEqual(Array.from(g.p.slots),['tray','slingshot']);
  assert(g.p.hot.every(id=>id===null));
  assert.equal(g.p.items.bandage,1);
  assert.equal(g.p.items.poster,undefined);
  assert.equal(g.p.ammo.megaphone,undefined);
  assert.equal(g.p.buffs.tape,undefined);
  assert.equal(g.p.buffs.solar,undefined);
  assert.equal(g.p.buffs.thermos,30);
  assert.equal(g.p.items.solar_patch,undefined);
  assert.equal(g.p.items.loot_rifle,undefined);
  assert.equal(g.p.items.loot_soldier,1);
  assert.deepEqual(Array.from(g.loot,node=>node.id),['loot_soldier']);
  assert(g.p.shopDone,'已完成的兑换进度应随旧存档保留');
}
const repairGame=setup(),repairLand=sky.byId.plaza;
repairGame.land=repairLand;
repairGame.inside=null;
Object.assign(repairGame.p,{dur:40,stock:{plastic:20,metal:20,circuit:0,ticket:0}});
const repairPrice=sky.progress.repairCost(repairGame.p);
assert(repairPrice&&repairPrice.metal>0&&repairPrice.plastic>0);
assert(sky.progress.repairVehicle(repairGame));
assert.equal(repairGame.p.dur,sky.flight.stats(repairGame.p).dur);
assert.equal(repairGame.p.stock.metal,20-repairPrice.metal);
assert.equal(repairGame.p.stock.plastic,20-repairPrice.plastic);
const chargeGame=setup(),chargeLand=sky.byId.green;
chargeGame.land=chargeLand;
chargeGame.inside=null;
Object.assign(chargeGame.p,{
  bed:2,aboard:true,flying:true,parked:null,energy:0,dur:140,
  x:chargeLand.cx,y:chargeLand.cy,
});
assert(sky.flight.landAircraft(chargeGame));
assert(chargeGame.chargeRate>0,'Landing on an island must expose its charge rate immediately');
assert(chargeGame.p.energy>0,'The first touchdown tick should begin charging immediately');
const bossGate=setup(),museum=sky.byId.museum;
bossGate.land=museum;
bossGate.inside='museum';
Object.assign(bossGate.p,{...sky.door(museum,true),card:3,bed:4,aboard:false,flying:false,bossWon:false,
  wing:sky.buildings.entries(museum)[0].name,floor:1});
assert.match(bossGate.interactable().label,/Lv5/,'P-61 challenge must remain locked before Lv5');
bossGate.p.bed=5;
assert.match(bossGate.interactable().label,/黑寡妇/);

go(game,sky.door(sky.byId.concert));
assert.match(interact(game),/音乐厅/);
assert.equal(game.inside,'concert');
assert.equal(sky.trade.marker(game),null);
game.p.floor=2;
const concertMarker=sky.trade.marker(game);
const concertCounter=sky.floors.project(sky.byId.concert,concertMarker.x,concertMarker.y+4,true);
Object.assign(game.p,concertCounter);
assert.equal(game.interactable().label,'交易',
  'Concert exchange interaction must share the trade terminal anchor');
assert.equal(sky.indoors.facilityMarker(game),null);
assert.equal(concertMarker.x,220);
assert.equal(concertMarker.y,135);
assert(sky.trade.buy(game,'trade_coin'));
assert(!sky.trade.buy(game,'trade_coin'),'Sold-out item should not be charged again');
assert(game.p.shopDone);
game.p.floor=1;
game.openPanel=null;
go(game,sky.door(sky.byId.plaza));
for (const name of ['engine','bench3','wing','tail']) sky.progress.craft(game,name);
assert.equal(game.p.parts.length,3);
assert.equal(game.p.card,3);
while(sky.quests.currentIndex(game)<7) assert(sky.quests.submit(game,sky.quests.currentIndex(game)));
assert.equal(sky.objective(game).id,'08','Lv5 must be the step immediately before the Boss');
game.p.bed=5;
sky.wingman.sync(game);
assert.equal(game.wingmen.length,2);

go(game,sky.door(sky.byId.museum));
assert.match(interact(game),/进入航空航天博物馆/);
assert.match(interact(game),/黑寡妇/);
assert(game.isBoss);
assert.equal(game.music.snapshot().cue,'boss');
assert.equal(game.wingmen.length,2,'Wingmen must survive the boss transition');
assert(game.wingmen.every(wm=>wm.order==='attack'),'Wingmen should enter P-61 combat on attack orders');
press(game,'Digit1');
assert(game.wingmen.every(wm=>wm.order==='avoid'),'Wingman commands must work during the boss fight');
press(game,'Digit3');
assert(game.wingmen.every(wm=>wm.order==='attack'));
assert.equal(sky.wingman.commandLabel(game.wingmen[0]),'进攻');
game.airShots=[];
Object.assign(game.wingmen[0],{
  x:game.boss.x,y:game.boss.y+80,fx:0,fy:-1,mode:'formation',order:'attack',
  disabledUntil:0,hp:75,airGunAt:0,
});
sky.airCombat.wingmanCombat(game);
assert(game.airShots.some(shot=>shot.owner==='wingman-a'),
  'Boss combat must explicitly run wingman firing logic');
game.airShots=[];
const bossDamage=setup();
Object.assign(bossDamage.p,{bed:5,dur:300,aboard:true});
sky.boss.start(bossDamage);
bossDamage.p.aboard=true;bossDamage.p.invulnerable=0;
const durabilityBefore=bossDamage.p.dur;
bossDamage.hitPlayer(15,0);
assert(bossDamage.p.dur<durabilityBefore,'Vehicle damage during boss combat must reduce durability');
sky.boss.leave(bossDamage,false,true);
const trial=setup();
sky.boss.start(trial);
const idle={x:0,y:0,sprint:false};
const advanceBoss=(seconds)=>{
  for (let i=0;i<Math.ceil(seconds/.025);i++) {
    trial.elapsed+=.025;
    sky.boss.update(trial,idle,.025);
  }
};
const challenger=trial.boss;
challenger.turn=1;
challenger.timer=0;
advanceBoss(.025);
assert.equal(challenger.attack,'missile');
assert.equal(challenger.markers.length,3);
assert(challenger.markers.every(m=>m.radius===116));
assert.equal(trial.p.hp,100);
const initialLock=challenger.markers[0];
Object.assign(trial.p,{x:365,y:318});
advanceBoss(.95);
assert.equal(challenger.hazards[0].toX,initialLock.x);
assert.equal(challenger.hazards[0].toY,initialLock.y);
advanceBoss(.85);
assert.equal(trial.p.hp,86);
challenger.hp=500;
advanceBoss(.025);
assert.equal(challenger.phase,'transform');
trial.aim=challenger;
sky.combat.fire(trial,'slingshot');
trial.elapsed+=.45;
sky.combat.update(trial,.45);
assert.equal(challenger.hp,500);
advanceBoss(1.65);
assert.equal(challenger.angry,true);
assert.deepEqual(Array.from(challenger.soldiers,s=>s.hp),[300,300]);
const guard=challenger.soldiers[0];
trial.aim=guard;
Object.assign(trial.p,{x:guard.x,y:guard.y+40});
sky.combat.fire(trial,'tray');
trial.elapsed+=sky.attackFrames.swing.contact+.005;
sky.combat.update(trial,.025);
assert(guard.hp<300);
guard.next=trial.elapsed;
advanceBoss(.05);
assert(trial.shots.some(shot=>shot.soldier));
trial.p.invulnerable=0;
const beforeRifle=trial.p.hp;
sky.combat.update(trial,.2);
assert.equal(trial.p.hp,beforeRifle-7);
trial.shots=[];
challenger.soldiers.forEach(unit=>{unit.next=trial.elapsed+60;unit.aim=null;});
challenger.turn=0;
challenger.timer=0;
advanceBoss(.025);
for (let n=1;n<=3;n++) {
  assert.equal(challenger.phase,'warn');
  assert.equal(challenger.dashNumber,n);
  challenger.timer=0;
  advanceBoss(.025);
  assert.equal(challenger.phase,'dash');
  challenger.timer=0;
  advanceBoss(.025);
}
assert.equal(challenger.phase,'rest');
assert.equal(challenger.timer,.65);
challenger.timer=0;
advanceBoss(.025);
assert.equal(challenger.attack,'missile');
assert.equal(challenger.markers.length,6);
assert(challenger.markers.every(m=>m.radius===73.5));
let rageLock=challenger.markers[0];
challenger.timer=0;
advanceBoss(.025);
assert.equal(challenger.phase,'volley');
for (let wave=0;wave<4;wave++) {
  if (wave) {
    Object.assign(trial.p,{x:160+wave*130,y:236});
    advanceBoss(.30);
    rageLock=challenger.markers[0];
    assert.equal(rageLock.x,trial.p.x);
    assert.equal(rageLock.y,trial.p.y);
    trial.p.y=300;
    advanceBoss(.25);
  }
  const rockets=challenger.hazards.filter(h=>h.kind==='missile'&&h.wave===wave);
  assert.equal(rockets.length,6);
  assert.equal(rockets[0].toX,rageLock.x);
  assert.equal(rockets[0].toY,rageLock.y);
}
challenger.hazards=[];
challenger.turn=4;
challenger.phase='rest';
challenger.timer=0;
advanceBoss(.025);
assert.equal(challenger.attack,'swarm');
assert.equal(challenger.markers.length,12);
advanceBoss(.875);
const fleet=challenger.hazards.filter(h=>h.kind==='scout');
assert.equal(fleet.length,36);
let previousStarts;
for (let wave=0;wave<3;wave++) {
  const group=fleet.filter(h=>h.wave===wave);
  assert.equal(group.length,12);
  const starts=group.map(h=>[h.x,h.y]);
  if (previousStarts) assert.notDeepEqual(starts,previousStarts);
  previousStarts=starts;
}
assert(fleet.some(h=>h.wave===0&&h.age>=0));
assert(fleet.some(h=>h.wave===1&&h.age<0));
for (const wave of [1,2]) {
  assert(Math.abs(fleet.find(h=>h.wave===wave-1).age-fleet.find(h=>h.wave===wave).age-1)<1e-8);
}
advanceBoss(.9);
assert(challenger.hazards.every(h=>h.wave!==1||h.age<0));
advanceBoss(.15);
assert(challenger.hazards.some(h=>h.wave===1&&h.age>=0));
assert(challenger.hazards.some(h=>h.wave===0&&h.age<h.life));
const attacks=[[],[]];
let previousWarn=-1, transforms=0, previousPhase;
assert.equal(game.boss.hp,1000);
game.keys.add('ShiftLeft');
game.mouseButton(2,true);
game.p.items.bandage=5;
game.p.hot[0]='bandage';
game.p.selected=0;
for (let tick=0;tick<12000&&game.isBoss;tick++) {
  const enemy=game.boss, p=game.p, phase=Number(enemy.angry);
  if (p.hp<=60&&p.items.bandage) game.useItem();
  if (enemy.phase==='transform'&&previousPhase!=='transform') {
    transforms++;
    assert.equal(enemy.hp,500);
    assert.equal(enemy.hazards.length,0);
  }
  previousPhase=enemy.phase;
  if (enemy.phase==='warn' && previousWarn!==enemy.turn+phase*1000) {
    previousWarn=enemy.turn+phase*1000;
    attacks[phase].push(enemy.attack);
  }
  for (const key of ['KeyW','KeyA','KeyS','KeyD']) game.keys.delete(key);
  const {x:bx,y:by,dx,dy}=enemy;
  let best=Infinity, steering;
  for (const moveX of [-1,0,1]) for (const moveY of [-1,0,1]) {
    const norm=Math.max(1,Math.hypot(moveX,moveY));
    const x=sky.clamp(p.x+moveX*90/norm,26,790);
    const y=sky.clamp(p.y+moveY*90/norm,27,431);
    let cost=Math.abs(Math.hypot(x-bx,y-by)-92)*.24;
    if (enemy.phase==='dash'||enemy.phase==='warn'&&enemy.attack==='dash') {
      const ahead=(x-bx)*dx+(y-by)*dy;
      if (ahead>-48) cost+=Math.max(0,90-Math.abs((x-bx)*dy-(y-by)*dx))*4;
    }
    if (enemy.phase==='warn'||enemy.phase==='volley') for (const mark of enemy.markers) {
      if (enemy.attack==='missile') cost+=Math.max(0,mark.radius+18-Math.hypot(x-mark.x,y-mark.y))*6;
      if (enemy.attack==='swarm') cost+=Math.max(0,53-Math.abs(mark.x===mark.toX?x-mark.x:y-mark.y))*4;
    }
    for (const h of enemy.hazards) {
      if (h.age>=h.life||h.age<-.4) continue;
      if (h.kind==='missile') {
        cost+=Math.max(0,h.radius+28-Math.hypot(x-h.toX,y-h.toY))*5;
      } else {
        const part=sky.clamp((h.age+.35)/h.life,0,1);
        const hx=h.x+(h.toX-h.x)*part,hy=h.y+(h.toY-h.y)*part;
        cost+=Math.max(0,78-Math.hypot(x-hx,y-hy))*6;
      }
    }
    for (const unit of enemy.soldiers) if (unit.hp>0&&unit.aim) {
      const {dx,dy}=unit.aim;
      const ahead=(x-unit.x)*dx+(y-unit.y)*dy;
      if (ahead>0) cost+=Math.max(0,49-Math.abs((x-unit.x)*dy-(y-unit.y)*dx))*5;
    }
    for (const shot of game.shots) if (shot.soldier) {
      cost+=Math.max(0,52-Math.hypot(x-shot.x-shot.dx*108,y-shot.y-shot.dy*108))*5;
    }
    cost+=Math.max(0,42-Math.min(x,816-x,y,458-y));
    if (cost<best) { best=cost;steering=[moveX,moveY]; }
  }
  const [x,y]=steering;
  if (x) game.keys.add(x>0?'KeyD':'KeyA');
  if (y) game.keys.add(y>0?'KeyS':'KeyW');
  game.update(.025);
}
assert(game.p.bossWon,`P-61 should fall to the starting weapons with healing supplies: HP ${game.boss.hp}, player ${game.p.hp}, phase ${game.boss.phase}`);
assert.equal(transforms,1);
assert.deepEqual(attacks[0].slice(0,4),['dash','missile','dash','missile']);
assert.deepEqual(attacks[1].slice(0,5),['dash','missile','dash','missile','swarm']);
assert.equal(game.p.card,4);
assert.equal(game.wingmen.length,2,'Wingmen must return after the boss battle');
assert.equal(game.state,'play');
assert.equal(sky.storage.scores().length,0);

while(sky.quests.currentIndex(game)<10) assert(sky.quests.submit(game,sky.quests.currentIndex(game)));
assert.equal(sky.objective(game).id,'11');
assert(sky.quests.submit(game,10));
while(game.interactable()?.label.includes('-掉落物'))interact(game);
assert.match(interact(game),/驾驶滑翔机离校/);
assert.equal(game.state,'story');
assert.match(game.story.title,/七 · 升华/);
assert(game.story.lines.some(line=>/1952 年/.test(line.text)));
assert(game.story.lines.some(line=>/好好学习程设/.test(line.text)));
while(game.story)game.advanceStory();
assert.equal(game.state,'result');
assert.equal(game.music.snapshot().cue,'resultIncomplete');
assert(Number.isFinite(game.score));
assert.equal(sky.storage.scores().length,1);

const save=sky.storage.saved();
assert(save.p.bossWon);
assert.equal(save.p.parts.length,3);
const restored=new sky.Game({});
restored.start(save);
assert.equal(restored.p.card,4);

assert.equal(sky.VIEW.width,640/1.5);
assert.equal(sky.VIEW.height,240);
assert.deepEqual({...sky.pointerToWorld({camera:{x:100,y:200},zoom:3},{x:.5,y:.5})},{x:100+640/3,y:320});
assert(Math.abs(sky.zoom()-1.08)<1e-9,'默认应略放大');
assert(sky.viewForZoom(6).width<sky.VIEW.width,'放大后视野应变窄');
assert(sky.setZoom(1.2)>1.19);
sky.setZoom(1.08);
const character=sky.art.citizenSize(false);
const scaledCharacter=sky.art.citizenSize(false,27,sky.art.CHARACTER_MAGNIFICATION);
assert.equal(scaledCharacter.w,character.w*1.5);
assert.equal(scaledCharacter.h,character.h*1.5);
const arenaAim=sky.pointerToWorld({isBoss:true},{x:.5,y:.5});
assert(Math.abs(arenaAim.x-408)<1e-8&&Math.abs(arenaAim.y-229)<1e-8);

const missions=setup();
{
  const g=missions,p=g.p,bag=sky.inventory;
  assert.equal(p.slots.length,2);
  assert.equal(p.hot.length,4);
  g.giveItem('screwgun');
  const second={kind:'weapon',index:1};
  assert(bag.equip(p,'screwgun','weapon',1));
  assert.equal(bag.value(p,second),'screwgun');
  assert(!bag.sync(p).includes('screwgun'));
  assert(bag.sync(p).includes('slingshot'));
  const base={kind:'bag',index:12};
  assert(bag.move(p,second,base));
  assert.equal(bag.value(p,second),null);
  assert.equal(bag.value(p,base),'screwgun');
  assert(!bag.move(p,base,{kind:'item',index:0}));
  g.p.items.bandage=2;
  assert(bag.equip(p,'bandage','item',3));
  assert(!bag.sync(p).includes('bandage'));
  assert.equal(bag.count(p,'bandage'),2);
  press(g,'KeyI');
  assert.equal(g.openPanel,'inventory');
  press(g,'KeyJ');
  assert.equal(g.openPanel,'quests');
  press(g,'KeyJ');
  assert.equal(g.openPanel,null);
  press(g,'KeyJ');
  const startX=p.x;
  const move={code:'KeyD',repeat:false,preventDefault(){}};
  g.key(move,true);
  assert.equal(g.openPanel,null,'移动键应关闭任务书');
  step(g,.2);
  g.key(move,false);
  assert(p.x>startX,'关闭任务书的同一次按键应继续驱动角色');
  assert(!sky.quests.canTurn(g,0,1));
}
const checkpoints=[
  {},
  {takeoff:true},
  {manual:true},
  {canteenTickets:3},
  {scared:5},
  {bed:2},
  {shopDone:true},
  {parts:['engine']},
  {bed:5},
  {bossWon:true},
  {parts:['engine','wing','tail']},
];
checkpoints.forEach((fields,index)=>{
  Object.assign(missions.p,fields);
  if(index===3){
    assert(!sky.quests.submit(missions,2),'餐券不在手上时无法提交');
    missions.p.stock.ticket=3;
  }
  if(index) {
    assert(sky.quests.submit(missions,index-1));
    assert(sky.quests.canTurn(missions,index-1,1));
    assert(sky.quests.canTurn(missions,index,-1));
  }
  assert.equal(sky.objective(missions).id,String(index+1).padStart(2,'0'));
});
const mess=setup();
for (const [id,card,count] of [['canteen2',1,1],['heyi',2,2],['north_canteen',3,4]]) {
  const island=land[id];
  mess.land=island;
  mess.p.card=card;
  sky.buildings.enter(mess);
  const alive=()=>mess.enemies.filter(enemy=>enemy.key===id&&enemy.hp>0);
  sky.npc.update(mess,.025);
  assert.equal(alive().length,count);
  mess.p.floor=2;
  assert.equal(sky.npc.key(mess),null);
  mess.p.floor=1;
  for (const enemy of alive()) { enemy.hp=0;enemy.flee=mess.elapsed+2;mess.scare(enemy); }
  mess.elapsed+=11.9;
  sky.npc.update(mess,.025);
  assert.equal(alive().length,0);
  mess.elapsed+=.15;
  sky.npc.update(mess,.025);
  assert.equal(alive().length,count);
}

// 5) 门禁：卡级不够时进不了食堂
const gate=setup();
for (const [id,card] of [['canteen2',1],['heyi',2],['north_canteen',3]]) {
  const island=land[id];
  gate.p.card=card-1;
  gate.land=island;
  Object.assign(gate.p,sky.door(island));
  gate.arrived(island,null);
  sky.npc.update(gate,.025);
  assert.equal(gate.inside,null);
  assert.match(gate.interactable().label,new RegExp(`Lv${card}`));
}

const lockedSave=setup();
lockedSave.start({p:{...lockedSave.p,...sky.center(land.north_canteen),card:2},inside:'north_canteen'});
assert.equal(lockedSave.inside,null);

// Contact tests use the same geometry as the baked scenery, including moved islands.
for (const i of sky.islands.filter(i=>i.building)) {
  const door=sky.door(i);
  assert(!sky.buildings.occupied(i,door.x,door.y),i.id+' entrance is obstructed');
}
const tower=land.new_main;
const courtyardX=tower.x+tower.width*.5;
const courtyard=sky.buildings.move(tower,courtyardX,tower.y+tower.height*.93,0,-tower.height*.39);
assert(Math.abs(courtyard.y-(tower.y+tower.height*.54))<.001,'South passage must lead into courtyard');
const classroom=land.teach_1, block=sky.buildings.plan(classroom)[0];
const wallX=classroom.x+block.x,midY=classroom.y+block.y+block.h/2;
const slide=sky.buildings.move(classroom,wallX-12,midY,500,12);
assert(Math.abs(slide.x-wallX+6)<.1&&Math.abs(slide.y-(midY+12))<.1,
  'Sweep must stop at a wall and preserve sliding');
const savedInWall=setup();
savedInWall.start({p:{...savedInWall.p,...sky.center(classroom)}});
assert(!sky.buildings.occupied(classroom,savedInWall.p.x,savedInWall.p.y),'Old outdoor saves must spawn clear');
const vitals=setup();
Object.assign(vitals.p,{dur:80,hunger:0});
step(vitals,2.975);
assert.equal(vitals.p.dur,80);
assert.equal(vitals.p.hp,100);
step(vitals,.025);
assert.equal(vitals.p.dur,81);
assert.equal(vitals.p.hp,99);
step(vitals,3);
assert.equal(vitals.p.dur,82);
assert.equal(vitals.p.hp,98);
vitals.gain('food',1,'测试');
step(vitals,3);
assert.equal(vitals.p.hp,98);

const pilot=setup();
const parked=sky.flight.parkedAt(pilot.p);
pilot.keys.add('KeyD');pilot.keys.add('ShiftLeft');
step(pilot,3);
assert.equal(pilot.land,land.plaza);
assert.equal(pilot.p.aboard,false);
assert.equal(pilot.p.takeoff,false);
assert.equal(pilot.p.energy,10);
assert.equal(sky.flight.parkedAt(pilot.p).x,parked.x);
assert.equal(sky.flight.boardingDistance(pilot),Infinity);
pilot.keys.clear();
drive(pilot,parked);
assert.match(interact(pilot),/登机/);
pilot.keys.add('KeyD');
step(pilot,3);
assert(pilot.p.aboard&&!pilot.land&&pilot.p.takeoff);
pilot.save();
const inFlight=setup();
inFlight.start({p:{...pilot.p},elapsed:pilot.elapsed});
assert(inFlight.p.aboard&&!inFlight.land);
const legacy={...pilot.p};delete legacy.aboard;delete legacy.parked;
inFlight.start({p:legacy});
assert(inFlight.p.aboard&&!inFlight.land);
const ground=setup();
Object.assign(ground.p,{aboard:true,parked:null});
const original={x:ground.p.x,y:ground.p.y};
assert.match(interact(ground),/下机/);
ground.keys.add('KeyD');step(ground,.4);ground.keys.clear();
ground.save();
const parkedSave=sky.storage.saved();
ground.start(parkedSave);
assert.equal(ground.p.aboard,false);
assert.equal(sky.flight.parkedAt(ground.p).x,original.x);
assert.equal(sky.flight.parkedAt(ground.p).y,original.y);

const glide=setup();
glide.p.stock.metal=7;
Object.assign(glide.p,{aboard:true,parked:null,x:land.plaza.cx,y:land.plaza.y-35,energy:.01,dur:80});
step(glide,.06);
assert(glide.p.glide>0);
assert.equal(glide.p.dur,40);
step(glide,1.7);
assert(glide.land);
assert(!glide.p.aboard&&sky.flight.parkedAt(glide.p).island===glide.land);
assert.equal(glide.p.hp,100);
assert.equal(glide.p.dur,40);
step(glide,1.275);
assert.equal(glide.p.dur,41);
assert.equal(glide.p.stock.metal,7);

const overflight=setup();
const overIsland=land.green;
Object.assign(overflight.p,{
  bed:2,aboard:true,flying:true,parked:null,
  x:overIsland.x-24,y:overIsland.cy,energy:10,dur:100,vx:180,vy:0,
});
overflight.land=null;
overflight.inside=null;
sky.flight.update(overflight,{x:1,y:0,sprint:true},.2);
assert(overflight.p.aboard&&overflight.p.flying,
  'Crossing an island edge should keep the aircraft airborne');
assert.equal(overflight.land.id,'green','The island may be overflown without landing');
assert.match(interact(overflight),/降落并下机/);
assert(!overflight.p.aboard,'Manual landing should disembark at the chosen island');

const hover=setup();
Object.assign(hover.p,{bed:2,aboard:true,flying:true,parked:null,x:600,y:600,energy:17,dur:140});
hover.land=null;
sky.flight.update(hover,{x:Math.SQRT1_2,y:Math.SQRT1_2,sprint:false},.025);
sky.flight.update(hover,{x:0,y:0,sprint:false},.025);
assert(hover.p.fx>.5&&hover.p.fy>.5,'Releasing diagonal controls must preserve a diagonal hover heading');
assert.equal(sky.art.flyingBedDirection(hover.p.fx,hover.p.fy),'se');
const rollEnergyBefore=hover.p.energy;
assert(sky.flight.roll(hover));
assert(hover.p.energy<rollEnergyBefore,'Roll acceleration must consume energy immediately');
assert(hover.p.motorHeat>0,'Roll acceleration must add motor heat');
assert(sky.flight.rollStatus(hover).active);
assert(sky.flight.rollStatus(hover).invulnerable);
assert(!sky.flight.roll(hover),'Roll cannot restart before its animation ends');
hover.elapsed+=.18;
const rollVisual=sky.flight.rollVisual(hover);
assert(rollVisual&&Math.abs(rollVisual.wingScale)<.5,
  'Roll should foreshorten the wings instead of spinning the whole sprite');
assert(Math.abs(rollVisual.heading-Math.atan2(hover.p.fy,hover.p.fx))<1e-8,
  'The nose heading must stay fixed throughout the roll');
const rollHeatBefore=hover.p.motorHeat,rollEnergyDuring=hover.p.energy;
sky.flight.updateMotorHeat(hover,.1);
assert(hover.p.motorHeat>rollHeatBefore,'Rolling must keep increasing motor heat');
assert(hover.p.energy<rollEnergyDuring,'Rolling must add extra energy drain');
const hoverHp=hover.p.hp;
hover.airShots=[{
  kind:'bullet',enemy:true,x:hover.p.x-10,y:hover.p.y,dx:1,dy:0,speed:500,
  travel:0,range:80,damage:20,radius:3,
}];
sky.airCombat.updateProjectiles(hover,.03);
assert.equal(hover.p.hp,hoverHp,'Rolling invulnerability should block incoming bullets');
hover.elapsed+=.6;
assert.equal(sky.flight.rollStatus(hover).invulnerable,false);
assert(sky.flight.roll(hover),'Roll should have no time-based cooldown once the animation ends');
const overheat=setup();
Object.assign(overheat.p,{
  bed:2,aboard:true,flying:true,parked:null,x:600,y:600,energy:17,dur:140,motorHeat:100,
});
overheat.land=null;
assert(!sky.flight.roll(overheat),'Full motor heat must block roll acceleration');
overheat.p.airSystems.cooling=5;
sky.flight.updateMotorHeat(overheat,2);
assert(overheat.p.motorHeat<100);
assert(sky.flight.roll(overheat),'Cooling should allow another roll without a cooldown');

// 北京五号是独立实体；LV3 一架、LV4 两架，落地后继续保留。
const escorts=setup();
Object.assign(escorts.p,{bed:3,aboard:true,parked:null,x:4*32,y:55*32});
escorts.land=null;
sky.wingman.update(escorts,.025);
assert.equal(escorts.wingmen.length,1);
assert.equal(escorts.wingmen[0].role,'侦察');
const scout=escorts.wingmen[0];
escorts.airEnemies=[{x:scout.x+80,y:scout.y,hp:10,attackUntil:escorts.elapsed+2}];
sky.wingman.update(escorts,.2);
assert.equal(scout.mode,'evade','Wingmen should independently evade nearby attacks');
escorts.airEnemies=[];
escorts.p.airSystems.radar=2;
press(escorts,'Digit1');
assert.equal(scout.order,'avoid');
press(escorts,'Digit2');
sky.wingman.update(escorts,.025);
assert.equal(scout.mode,'recon','The scout wingman should leave formation to reconnoiter');
assert(scout.reconTarget);
assert(sky.distance(escorts.p,scout.reconTarget)<=sky.airCombat.radarRange(2)+.001,
  'Recon targets must stay inside the player radar range');
Object.assign(scout,{x:scout.reconTarget.x,y:scout.reconTarget.y});
sky.wingman.update(escorts,.025);
assert.equal(scout.mode,'formation');
assert(escorts.wingmanIntel&&escorts.wingmanIntel.until>escorts.elapsed);
escorts.p.bed=4;
sky.wingman.update(escorts,.025);
assert.equal(escorts.wingmen.length,2);
assert.deepEqual(Array.from(escorts.wingmen,wm=>wm.role),['侦察','护航']);
press(escorts,'Digit3');
assert(escorts.wingmen.every(wm=>wm.order==='attack'));
press(escorts,'Digit4');
assert(escorts.wingmen.every(wm=>wm.order==='standby'));
escorts.p.airSystems.radar=0;
escorts.wingmen[0].x=escorts.p.x+150;
press(escorts,'KeyR');
assert(escorts.wingmen[0].order==='standby','Recall must fail outside player radar range');
escorts.wingmen[0].x=escorts.p.x+50;
press(escorts,'KeyR');
assert(escorts.wingmen.every(wm=>wm.order==='formation'));

const courier=setup();
const cargoNode=courier.nodes.air[0];
Object.assign(courier.p,{
  bed:3,aboard:true,parked:null,x:cargoNode.x-80,y:cargoNode.y,hover:1,
});
courier.p.airSystems.radar=5;
courier.land=null;
courier.airEnemies=[];
sky.wingman.update(courier,.025);
const courierWing=courier.wingmen[0];
sky.wingman.command(courier,'recon');
courierWing.reconTarget={kind:'supply',x:cargoNode.x,y:cargoNode.y,ref:cargoNode};
courierWing.reconUntil=courier.elapsed+5;
Object.assign(courierWing,{x:cargoNode.x,y:cargoNode.y});
sky.wingman.update(courier,.025);
assert(courierWing.cargo,'Safe recon should assign one supply item to the wingman');
const cargoType=courierWing.cargo.type,cargoBefore=courier.p.stock[cargoType];
courier.elapsed=courierWing.cargo.at;
sky.wingman.update(courier,.025);
assert.equal(courierWing.cargo,null);
assert(courier.p.stock[cargoType]>cargoBefore,'The wingman should deliver its marked supply');

escorts.p.aboard=false;
escorts.land=sky.byId.plaza;
sky.wingman.update(escorts,.025);
assert.equal(escorts.wingmen.length,2,'Wingmen must remain after the player disembarks');

// 空战：雷达发现、机炮、锁定导弹、分机型编队和逐机升级。
const air=setup();
assert(air.airfields.length>=10);
assert(air.airfields.every(field=>!['plaza','library','canteen2'].includes(field.island.id)));
assert(air.airfields.every(field=>!sky.map.islandAt(field.x,field.y)));
for(let i=0;i<air.airfields.length;i++)for(let j=i+1;j<air.airfields.length;j++)
  assert(sky.distance(air.airfields[i],air.airfields[j])>=74,'Airfields should not overlap');
const field=air.airfields[0];
Object.assign(air.p,{bed:2,card:2,aboard:true,parked:null,x:field.x,y:field.y+20});
air.land=null;
air.p.flying=true;
air.airWave.next=air.elapsed;
field.nextSpawn=air.elapsed;
assert(sky.airCombat.spawnField(air,field));
sky.airCombat.update(air,.025);
assert.equal(air.airEnemies.length,1);
assert.equal(air.airEnemies[0].type,'f86');
assert.equal(air.airEnemies[0].level,2);
assert(field.discovered,'Radar should discover the nearby airfield');
air.p.airSystems.radar=5;
sky.airCombat.update(air,.025);
assert(air.airLock,'High-level radar should lock the spawned enemy');
const airShotsBefore=air.airShots.length;
assert(sky.airCombat.attack(air,0));
assert(air.airShots.length>airShotsBefore);
air.p.vx=0;air.p.vy=0;air.p.fx=-1;air.p.fy=0;
air.p.aim={x:air.p.x+100,y:air.p.y};
air.airCooldown={};
sky.airCombat.fireGun(air,'player');
assert(air.airShots.at(-1).dx<-.9,'Machine-gun rounds must follow the aircraft nose');
air.p.fx=0;air.p.fy=-1;air.airCooldown={};
sky.airCombat.fireGun(air,'player');
assert(air.airShots.at(-1).dy<-.99,'A due north muzzle flash and tracer must stay aligned');
assert(air.airEffects.some(effect=>effect.kind==='muzzle'));
assert(sky.airCombat.status(air).gunCooldown>0,'HUD should expose machine-gun cooldown');
assert(!sky.airCombat.fireMissile(air,'player'),'Missiles should remain locked before vehicle LV3');
air.p.bed=3;
air.airCooldown={};
assert(sky.airCombat.fireMissile(air,'player'));
assert(air.airShots.some(shot=>shot.kind==='missile'&&shot.target));
assert(air.airEffects.some(effect=>effect.kind==='missile-launch'));
assert.equal(sky.airCombat.attackFrame(air.p,air.elapsed+.02),0);
assert.equal(sky.airCombat.attackFrame(air.p,air.elapsed+.19),6);
assert.equal(sky.airCombat.attackFrame(air.p,air.elapsed+.4),-1);
air.airEnemies=[];
air.p.bed=4;
air.p.card=3;
field.spawnCount=2;
air.airWave.next=air.elapsed;
field.nextSpawn=air.elapsed;
assert(sky.airCombat.spawnField(air,field));
assert.equal(air.airEnemies[0].type,'b29');
assert.equal(air.airEnemies[0].level,3);
assert.equal(sky.airCombat.owners(air).find(owner=>owner.id==='wingman-0').platform,2);
assert(sky.airCombat.stealthFactor(5)<sky.airCombat.stealthFactor(0));
sky.wingman.update(air,.025);
const support=air.wingmen[0];
support.airGunAt=0;
air.airShots=[];
assert(sky.airCombat.fireGun(air,support));
assert.equal(sky.airCombat.attackFrame(support,air.elapsed+.055),1);
assert(air.airShots[0].damage<sky.airCombat.gunStats(0).damage,'Wingman guns should be weaker than the player gun');
air.airEnemies=[];
field.detectedUntil=air.elapsed+10;
field.hp=1;
air.airShots=[{
  kind:'bullet',enemy:false,x:field.x-10,y:field.y,dx:1,dy:0,speed:760,travel:0,
  range:80,damage:10,radius:3,
}];
sky.airCombat.update(air,.025);
assert(field.destroyed,'Gunfire should be able to destroy an airfield');
let destroyedFieldDrawn=false;
const hiddenCtx=new Proxy({}, {get(){destroyedFieldDrawn=true;return()=>{};}});
sky.art.airfield(hiddenCtx,field,0,0,0,air.elapsed);
assert(!destroyedFieldDrawn,'Destroyed airfields should be removed from the world render');
assert.equal(sky.airCombat.status(air).airfields,
  air.airfields.filter(item=>item.discovered&&!item.destroyed).length,
  'Destroyed airport wrecks should not count as active airports');
field.nextSpawn=air.elapsed;
assert(!sky.airCombat.spawnField(air,field),'Destroyed airfields should stop spawning enemies');
sky.wingman.update(air,.025);
const damagedWingman=air.wingmen[0];
damagedWingman.hp=3;
air.airShots=[{
  kind:'bullet',enemy:true,x:damagedWingman.x-8,y:damagedWingman.y,dx:1,dy:0,speed:500,travel:0,
  range:30,damage:5,radius:3,
}];
sky.airCombat.update(air,.025);
assert(damagedWingman.hp===0&&damagedWingman.disabledUntil>air.elapsed);
assert(!sky.airCombat.radarSources(air).some(source=>source.owner==='wingman-a'),
  'Disabled wingmen must not contribute a radar circle or detection');
air.elapsed=damagedWingman.disabledUntil+.01;
sky.wingman.update(air,.025);
assert.equal(damagedWingman.hp,damagedWingman.maxHp);
const salvageBefore={...air.p.stock};
air.airEnemies=[];
assert(sky.airCombat.spawn(air,'f86',1));
const salvageTarget=air.airEnemies[0];
salvageTarget.hp=1;
air.airShots=[{
  kind:'bullet',enemy:false,x:salvageTarget.x-8,y:salvageTarget.y,dx:1,dy:0,
  speed:760,travel:0,range:30,damage:10,radius:3,
}];
sky.airCombat.update(air,.025);
assert(salvageTarget.dead,'Enemy should be destroyed by the test round');
assert(air.p.stock.metal>salvageBefore.metal&&air.p.stock.circuit>salvageBefore.circuit,
  'Destroying an aircraft should grant guaranteed resources');
const wreck=air.salvage.find(node=>node.kind==='salvage'&&!node.taken);
assert(wreck,'A destroyed aircraft should leave a temporary salvage node');
Object.assign(air.p,{x:wreck.x,y:wreck.y,aboard:true,hover:1});
air.land=null;
const wreckBefore=air.p.stock[wreck.type];
assert(air.collect(wreck));
assert(!air.salvage.includes(wreck),'Collected aircraft salvage should be removed');
assert(air.p.stock[wreck.type]>wreckBefore,'Aircraft salvage should add extra material');
air.save();
const savedAirfields=sky.storage.saved().airfields;
assert(savedAirfields.some(item=>item.id===field.id&&item.discovered&&item.destroyed));
const restoredAir=new sky.Game({});
restoredAir.ui={show(){},story(){},update(){}};
restoredAir.start(sky.storage.saved());
assert(restoredAir.airfields.find(item=>item.id===field.id).destroyed);

const persistent=setup();
persistent.p.bed=4;
persistent.p.card=2;
sky.wingman.update(persistent,.025);
const savedWingman=persistent.wingmen[0];
savedWingman.hp=37;
savedWingman.order='standby';
savedWingman.mode='standby';
savedWingman.holdX=savedWingman.x;
savedWingman.holdY=savedWingman.y;
const damagedAirfield=persistent.airfields[2];
damagedAirfield.discovered=true;
damagedAirfield.hp=123;
persistent.save();
const restoredState=new sky.Game({});
restoredState.ui={show(){},story(){},update(){}};
restoredState.start(sky.storage.saved());
assert.equal(restoredState.airfields.find(item=>item.id===damagedAirfield.id).hp,123,
  'Damaged airfield durability should survive a save');
assert.equal(restoredState.wingmen[0].hp,37,'Wingman durability should survive a save');
assert.equal(restoredState.wingmen[0].order,'standby','Wingman orders should survive a save');

const respawnAir=setup();
const respawnField=respawnAir.airfields[1];
Object.assign(respawnAir.p,{bed:4,card:2,aboard:true,parked:null,x:respawnField.x+1000,y:respawnField.y});
respawnAir.land=null;
respawnField.destroyed=true;
respawnField.dead=true;
respawnField.hp=0;
respawnField.discovered=true;
respawnField.respawnAt=respawnAir.elapsed;
sky.airCombat.update(respawnAir,.025);
assert(!respawnField.destroyed&&!respawnField.dead);
assert.equal(respawnField.hp,respawnField.maxHp);
assert(!respawnField.discovered,'Rebuilt airports must be rediscovered by radar');
assert(!sky.map.islandAt(respawnField.x,respawnField.y));

const airZoom=sky.worldZoom({isBoss:false,land:null,p:{aboard:true}});
const groundZoom=sky.worldZoom({isBoss:false,land:{width:180,height:120},p:{aboard:false}});
assert(airZoom<groundZoom,'Airborne combat should use a wider camera view');

{
  const g=setup(),air=sky.airCombat;
  g.elapsed=100;
  Object.assign(g.p,{x:land.green.cx,y:land.green.cy,bed:2});
  g.land=land.green;
  for(const [bed,limit,delay] of [[2,1,24],[3,2,15],[4,4,9]]) {
    g.p.bed=bed;g.airEnemies=[];g.airWave.next=g.elapsed;
    for(const f of g.airfields)f.nextSpawn=0;
    for(let i=0;i<limit;i++) {
      assert(air.spawnField(g,g.airfields[i]));
      assert(!air.spawnField(g,g.airfields[i+1]),'第二座机场也须等待全局出击间隔');
      g.elapsed+=delay;
    }
    assert(!air.spawnField(g,g.airfields[limit]),'多个机场共享同一上限');
    assert.equal(air.spawn(g,'f84',6),0);
    assert.equal(g.airEnemies.length,limit);
  }
  g.p.bed=2;g.airEnemies=[];
  assert.equal(air.spawn(g,'f84',6),1);
  const first=g.airEnemies[0];
  Object.assign(first,{x:g.p.x+1,y:g.p.y,hp:1});
  g.airShots=[{kind:'bullet',enemy:false,x:g.p.x,y:g.p.y,dx:1,dy:0,
    speed:700,range:400,radius:3,damage:9,travel:0}];
  air.update(g,.025);
  assert(first.dead);
  assert.equal(g.airWave.next,g.elapsed+24);
  assert(g.save());
  const saved=sky.storage.saved();
  g.start(saved);
  assert.equal(g.airWave.next,saved.elapsed+24,'读档保留击落后的休整时间');
  const f=g.airfields[0];f.nextSpawn=0;
  g.elapsed+=23.99;assert(!air.spawnField(g,f));
  g.elapsed+=.02;assert(air.spawnField(g,f));

  for(const z of air.safeZones) {
    g.airEnemies=[];
    Object.assign(g.p,{x:z.left+6,y:z.island.cy,invulnerable:0});
    const hp=g.p.hp;
    g.airWave.next=0;f.nextSpawn=0;
    assert(!air.spawnField(g,f),'安全区内停止自动出击');
    assert.equal(air.spawn(g,'f84'),1);
    const e=g.airEnemies[0];
    assert(!air.safeZoneAt(e,e.radius));
    Object.assign(e,{x:z.left-e.radius-1,y:g.p.y,vx:100,vy:0,
      anchor:{x:z.left+120,y:g.p.y},alert:true,target:g.p,detectAt:Infinity});
    g.airShots=['bullet','missile'].map(kind=>({kind,enemy:true,
      target:kind==='missile'?g.p:null,turn:2,x:z.left-8,y:g.p.y,dx:1,dy:0,
      speed:520,travel:0,range:720,radius:3,damage:12}));
    for(let i=0;i<40;i++){
      g.elapsed+=.025;air.update(g,.025);
      assert(!air.safeZoneAt(e,e.radius),'整架敌机必须留在界外');
    }
    assert.equal(e.target,null);assert(!e.alert);
    assert.equal(g.airShots.length,0);assert.equal(g.p.hp,hp);
  }
}
const groundedAir=setup();
const groundedIsland=land.green;
Object.assign(groundedAir.p,{
  bed:2,card:2,aboard:false,flying:false,parked:null,
  x:groundedIsland.cx,y:groundedIsland.cy,hp:100,
});
groundedAir.land=groundedIsland;
groundedAir.inside=null;
for(const airport of groundedAir.airfields){airport.dead=true;airport.nextSpawn=Infinity;}
assert(sky.airCombat.spawn(groundedAir,'f86',1));
const groundAttacker=groundedAir.airEnemies[0];
Object.assign(groundAttacker,{
  x:groundedAir.p.x+100,y:groundedAir.p.y,vx:-80,vy:0,
  alert:true,target:groundedAir.p,targetAt:groundedAir.elapsed,
  detectAt:Infinity,lastSeenAt:groundedAir.elapsed,detectedUntil:groundedAir.elapsed+5,
  nextGun:Infinity,nextMissile:Infinity,
});
sky.airCombat.update(groundedAir,.025);
assert.equal(groundedAir.airEnemies.length,1,'Landing must not delete airborne enemies');
assert.equal(groundAttacker.target,groundedAir.p,'Grounded players remain valid air targets');
const groundedHp=groundedAir.p.hp;
groundedAir.airShots.push({
  kind:'bullet',enemy:true,source:groundAttacker,x:groundedAir.p.x-12,y:groundedAir.p.y,
  dx:1,dy:0,speed:520,travel:0,range:30,damage:5,radius:3,
});
groundedAir.p.invulnerable=0;
sky.airCombat.update(groundedAir,.025);
assert(groundedAir.p.hp<groundedHp,'Air enemies should still damage a player after disembark');
assert(sky.airCombat.status(groundedAir),'Ground threats should remain visible in the air HUD');

const squad=setup();
const squadNode=squad.nodes.air[5];
Object.assign(squad.p,{bed:4,card:3,aboard:true,parked:null,x:squadNode.x,y:squadNode.y,fx:1,fy:0,vx:55,vy:15});
squad.land=null;
squad.inside=null;
for(const airport of squad.airfields){airport.dead=true;airport.nextSpawn=Infinity;}
sky.wingman.update(squad,.025);
assert.equal(squad.wingmen.length,2,'The coordination test needs both player escorts');
assert(sky.airCombat.spawn(squad,'f86',3));
assert(sky.airCombat.spawn(squad,'b29',1));
const flight=squad.airEnemies;
const formation=[[235,-125],[275,135],[245,15],[430,-15]];
flight.forEach((enemy,index)=>{
  Object.assign(enemy,{
    x:squad.p.x+formation[index][0],y:squad.p.y+formation[index][1],
    vx:0,vy:0,alert:true,detectAt:Infinity,lastSeenAt:squad.elapsed,
    airfield:null,squadId:'smoke-flight',nextGun:Infinity,nextMissile:Infinity,
  });
  enemy.anchor={x:enemy.x,y:enemy.y};
});
sky.airCombat.update(squad,.016);
const fighterRoles=Array.from(flight.filter(enemy=>enemy.type!=='b29').map(enemy=>enemy.role));
assert.deepEqual(fighterRoles,['leader','wing','pincer'],
  'Fighters in one flight should receive stable complementary roles');
assert.equal(flight.find(enemy=>enemy.type==='b29').role,'artillery');
assert.equal(flight.find(enemy=>enemy.role==='leader').target,squad.p,
  'The flight leader should prioritize the player');
const assignedTargets=new Set(flight.filter(enemy=>enemy.target)
  .map(enemy=>enemy.target===squad.p?'player':enemy.target.id));
assert(assignedTargets.size>=2,
  'A coordinated flight should spread pressure across the player and escorts');
for(const enemy of flight){enemy.alert=false;enemy.target=null;enemy.lastSeenAt=0;}
const flightScout=flight.find(enemy=>enemy.role==='leader');
flightScout.alert=true;
flightScout.lastSeenAt=squad.elapsed;
sky.airCombat.update(squad,.016);
assert(flight.every(enemy=>enemy.alert),
  'Nearby teammates should receive the leader’s sighting');

const aiming=setup();
const aimingNode=aiming.nodes.air[6];
Object.assign(aiming.p,{
  bed:2,card:2,aboard:true,parked:null,x:aimingNode.x,y:aimingNode.y,
  fx:1,fy:0,vx:0,vy:80,invulnerable:Infinity,
});
aiming.land=null;
for(const airport of aiming.airfields){airport.dead=true;airport.nextSpawn=Infinity;}
assert(sky.airCombat.spawn(aiming,'f86',1));
const gunner=aiming.airEnemies[0];
Object.assign(gunner,{
  x:aiming.p.x+220,y:aiming.p.y,vx:-145,vy:0,fx:-1,fy:0,
  alert:true,target:aiming.p,targetAt:aiming.elapsed,detectAt:Infinity,
  lastSeenAt:aiming.elapsed,airfield:null,squadId:'aim-test',nextGun:0,
  nextMissile:Infinity,aiPhase:'attack',phaseUntil:Infinity,burstLeft:2,
});
aiming.elapsed+=.016;
sky.airCombat.update(aiming,.016);
const leadingShot=aiming.airShots.find(shot=>shot.enemy&&shot.kind==='bullet');
assert(leadingShot,'An aligned enemy should fire during an attack run');
assert(leadingShot.dy>.02,'Enemy gunfire should lead a moving target instead of aiming at its old position');

const overloaded=setup();
Object.assign(overloaded.p,{aboard:true,parked:null,energy:10,x:land.plaza.x+land.plaza.width-2,y:land.plaza.cy});
overloaded.p.stock.plastic=60;
sky.flight.update(overloaded,{x:1,y:0,sprint:false},.5);
assert.equal(overloaded.land,null,'Overweight aircraft should still be able to take off');
assert(sky.flight.loadFactor(60,30)<.5);

const airUpgrade=setup();
airUpgrade.p.bed=2;
Object.assign(airUpgrade.p.stock,{metal:20,circuit:10,plastic:20,ticket:20});
assert(sky.airCombat.upgrade(airUpgrade,'player','radar'));
assert.equal(airUpgrade.p.airSystems.radar,1);
assert(sky.airCombat.upgrade(airUpgrade,'player','generator'));
assert.equal(airUpgrade.p.airSystems.generator,1);
assert(sky.airCombat.upgrade(airUpgrade,'player','cooling'));
assert.equal(airUpgrade.p.airSystems.cooling,1);
assert(!sky.airCombat.upgrade(airUpgrade,'player','missile'),'Missile upgrades require vehicle LV3');
airUpgrade.p.bed=4;
assert(sky.airCombat.upgrade(airUpgrade,'wingman-0','radar'));
assert.equal(airUpgrade.p.wingmanSystems[0].radar,1);
assert(!sky.airCombat.upgrade(airUpgrade,'wingman-0','generator'),'Generators belong to the main aircraft');
assert(!sky.airCombat.upgrade(airUpgrade,'wingman-0','cooling'),'Cooling equipment belongs to the main aircraft');
assert.equal(airUpgrade.p.wingmanSystems[1].radar,0,'Wingman upgrades must remain independent');

const generatorFlight=setup();
const generatorPoint=generatorFlight.nodes.air[0];
Object.assign(generatorFlight.p,{
  bed:2,aboard:true,parked:null,x:generatorPoint.x,y:generatorPoint.y,energy:5,
});
generatorFlight.land=null;
generatorFlight.p.airSystems.generator=3;
const generatorBefore=generatorFlight.p.energy;
sky.flight.update(generatorFlight,{x:0,y:0,sprint:false},1);
assert(generatorFlight.p.energy>generatorBefore,
  'The solar generator should recover energy while hovering');

const fall=setup();
fall.p.stock.metal=7;
Object.assign(fall.p,{aboard:true,parked:null,x:sky.WORLD.width-30,y:sky.WORLD.height-30,energy:.01});
step(fall,1.7);
assert(fall.land);
assert(!fall.p.aboard&&sky.flight.parkedAt(fall.p).island===fall.land);
assert.equal(fall.p.hp,90);
assert.equal(fall.p.dur,50);
assert.equal(fall.p.stock.metal,7);

for (const [keys,expected] of [
  [[],.75],[['KeyD'],1.25],[['KeyD','ShiftLeft'],2.25],
]) {
  const run=setup();
  Object.assign(run.p,{aboard:true,parked:null,x:4*32,y:55*32,energy:10});
  keys.forEach(key=>run.keys.add(key));
  step(run,1);
  assert(!run.land);
  assert(Math.abs(run.p.energy-(10-expected))<.001);
}

const old={version:1,elapsed:10,p:{x:47*32,y:25*32,stock:{plastic:11}},inside:'library',
  nodes:Array(77).fill(7)};
records.set('buaa_sky_xueyuanlu_v1',JSON.stringify(old));
const migrated=sky.storage.saved();
assert.equal(migrated.layout,4);
assert.equal(sky.map.islandAt(migrated.p.x,migrated.p.y).id,'library');
assert.equal(migrated.inside,'library');
assert.equal(migrated.p.stock.plastic,11);
assert.equal(migrated.nodes.length,45);
old.p.x=44*32;
old.p.y=21*32;
records.set('buaa_sky_xueyuanlu_v1',JSON.stringify(old));
const airSave=sky.storage.saved();
assert.equal(sky.map.islandAt(airSave.p.x,airSave.p.y).id,'library');
assert.equal(airSave.inside,null);

const priorLayout={...old,layout:2,inside:'library',p:{...old.p,bed:1,energy:14,x:94*32,y:43*32}};
records.set('buaa_sky_xueyuanlu_v1',JSON.stringify(priorLayout));
const resized=sky.storage.saved();
assert.equal(resized.inside,'library');
assert.equal(resized.p.energy,7);
assert.equal(resized.p.x,land.library.x+land.library.width*.3);
assert.equal(resized.p.y,land.library.y+land.library.height/3);
restored.start(resized);
assert.equal(sky.storage.saved().p.energy,7);

const lastLayout={...old,layout:3,inside:null,p:{...old.p,x:64*32,y:98*32,energy:9}};
records.set('buaa_sky_xueyuanlu_v1',JSON.stringify(lastLayout));
const formerStadium=sky.storage.saved();
assert.equal(sky.map.islandAt(formerStadium.p.x,formerStadium.p.y).id,'stadium');
assert.equal(formerStadium.p.energy,9);
const olderProgress={...lastLayout,p:{...lastLayout.p,bed:2,card:2,takeoff:true,manual:true,
  canteenTickets:3,scared:5,shopDone:true,parts:[]}};
records.set('buaa_sky_xueyuanlu_v1',JSON.stringify(olderProgress));
restored.start(sky.storage.saved());
assert.equal(sky.objective(restored).id,'07');
assert.equal(restored.p.stock.plastic,11);
assert.equal(restored.p.card,2);
// 像素工具箱：带原点偏移的画布裁剪、小数取整、描边，以及岛屿分块烘焙的接缝。
{
  // vm 沙箱不做 JIT：整岛烘焙和 201 个房间逐像素上色放到主环境里跑，快约 50 倍。
  const fastSky=new Function('localStorage','requestAnimationFrame','setTimeout',[
    'data','assets','map','flight','campus','pixel','props','terrain','art','buildings','architecture','floors','indoors',
  ].map(file=>fs.readFileSync(path.join(root,'js',file+'.js'),'utf8')).join('\n;\n')+'\n;return Sky;')(
    {getItem:k=>records.get(k),setItem:(k,v)=>records.set(k,v)},()=>{},()=>{});
  const {Buf,outline}=sky.Pixel,T=sky.terrain.T,count=b=>{let n=0;for(const v of b.d)if(v)n++;return n;};
  const red=sky.Pixel.parse('#ff0000'),white=sky.Pixel.parse('#ffffff');
  const b=new Buf(8,8,10,20);
  b.rect(12,22,3,2,'#ff0000').rect(12,22,-5,3,'#00ff00').rect(2,22,5,2,'#00ff00').rect(12,40,3,2,'#00ff00').rect(30,22,3,2,'#00ff00');
  assert.equal(count(b),6,'Rect must clip to its buffer and ignore empty spans');
  for(let y=22;y<24;y++)for(let x=12;x<15;x++)assert.equal(b.get(x,y),red);
  assert.equal(b.get(11,22),0);assert.equal(b.get(15,22),0);
  const s=new Buf(2,2);s.rect(0,0,2,2,'#ffffff');
  b.clear(10,20,8,8);b.stamp(s,13.4,24.6);
  assert.equal(count(b),4,'Stamp rounds fractional positions');assert.equal(b.get(13,25),white);assert.equal(b.get(13,24),0);assert.equal(b.get(15,25),0);
  b.clear(10,20,8,8);b.stamp(s,17,27);
  assert.equal(count(b),1,'Only the overlapping texel of an off-edge stamp is copied');
  const r=new Buf(30,30,100,100);r.round(105,105,20,20,4,'#123456');
  assert.equal(r.get(115,115),sky.Pixel.parse('#123456'));assert.equal(r.get(105,105),0);assert.equal(r.get(124,124),0);
  assert.equal(count(r),20*20-12,'Rounded corners (insets 2,1,0,0 per corner row) at an offset origin');
  const o=new Buf(9,9);o.rect(3,3,3,3,'#ffffff');outline(o,()=>sky.Pixel.parse('#000000'));
  assert.equal(o.get(4,4),white);assert.equal(o.get(2,2),sky.Pixel.parse('#000000'));assert.equal(o.get(0,0),0,'Outline leaves the interior untouched');
  for(const id of ['plaza','library','green','stadium']){
    const island=fastSky.byId[id],w=island.width/2*T,h=island.height/2*T,whole=fastSky.terrain.whole(island,false);
    // 分块边界（48 格 = 144 像素）上不能出现透明的接缝：顶面与岩壁都必须连续。
    for(let x=144;x<w-30;x+=144)for(let dx=-1;dx<=1;dx++)for(let y=30;y<h-30;y++)
      assert(whole.get(x+dx,y),'Chunk seam at x='+(x+dx)+' on '+id);
    for(let y=144;y<h-30;y+=144)for(let dy=-1;dy<=1;dy++)for(let x=30;x<w-30;x++)
      assert(whole.get(x,y+dy),'Chunk seam at y='+(y+dy)+' on '+id);
  }
  console.log('像素工具箱的裁剪、取整、描边与分块烘焙接缝测试通过。');
  // 道具库：对外接口齐全，每个精灵都能在无浏览器的画布桩上烘焙出来。
  runtime.document={createElement:()=>{const c={width:0,height:0};c.getContext=()=>({
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}});return c;}};
  for(const name of ['shadow','cloud','tree','lamp','pickup','crate','puff','door','card','pencil','bag','gatehouse','tower',
    'monument','sprite','bomber','helipad','groundShadow','sky','cloudTexture'])
    assert.equal(typeof sky.props[name],'function','Sky.props.'+name);
  const crate=sky.props.sprite('crate:metal',()=>sky.props.crate('metal'));
  assert.equal(crate.width,33);assert.equal(crate.height,29);
  // 渲染器只给有楼的岛烘焙建筑模型：没有楼的岛 plan() 只返回占位区域，不能送去烘焙。
  for(const island of sky.islands) {
    if(!island.building) continue;
    for(const b of sky.buildings.plan(island)) {
      const model=sky.architecture.bake(island,b,false);
      assert(model.buf.w>0&&model.buf.h>0&&model.base>model.y,island.id+' model');
    }
  }
  // 每种楼层场景的像素层都是整幅不透明的（半透明像素会在画布上露出黑底）。
  // vm 沙箱不做 JIT，201 个房间逐像素烘焙要跑一分多钟；换成主环境加载同一批脚本只要几秒。
  const seen=new Set(),tinted=[],t0=Date.now();
  for(const island of fastSky.islands.filter(i=>i.building)) {
    for(const wing of fastSky.buildings.entries(island)) {
      const info=fastSky.floors.info(island,wing.name);
      for(let f=info.basement?-1:1;f<=info.max;f++) {
        const key=island.kind+'/'+wing.name+'/'+f;
        if(seen.has(key)) continue;seen.add(key);
        const rgba=fastSky.indoors.room({land:island,p:{floor:f,wing:wing.name}}).buf.rgba();
        for(let i=3;i<rgba.length;i+=4) if(rgba[i]!==255) {tinted.push(key);break;}
      }
    }
  }
  assert.deepEqual(tinted,[],'Room pixel layers must be fully opaque');
  console.log(seen.size+' 个楼层场景的像素层不透明测试通过（'+(Date.now()-t0)+' ms）。');
}
const sandbox=new sky.Game({});
sandbox.ui={show(){},result(score){ sandbox.score=score; }};
const formalSave=records.get('buaa_sky_xueyuanlu_v1');
const formalScores=records.get('buaa_sky_leaderboard_v1');
sandbox.start(undefined,{sandbox:true});
assert.equal(sandbox.openPanel,null);
assert.equal(sandbox.p.card,4);
assert(Object.values(sandbox.p.stock).every(n=>n===Infinity));
assert(Object.keys(sky.items).every(id=>sandbox.p.items[id]===Infinity));
assert(Object.keys(sky.weapons).every(id=>id in sandbox.p.weapons));
assert(sky.progress.pay(sandbox.p,{plastic:99999,trade_coin:100}));
sandbox.p.hot[0]='bandage';
sandbox.p.hp=50;
sandbox.useItem();
assert.equal(sandbox.p.hp,70);
assert.equal(sandbox.p.items.bandage,Infinity);
press(sandbox,'F3');
assert.equal(sandbox.openPanel,'sandbox');
sandbox.openPanel=null;
assert(sandbox.debugTravel(land.north_canteen));
assert.equal(sandbox.inside,'north_canteen');
sky.combat.fire(sandbox,'screwgun');
sandbox.elapsed=sandbox.nextReload+1;
sky.combat.update(sandbox,.025);
assert.equal(sandbox.p.ammo.screwgun,Infinity);
assert(sandbox.debugTravel(land.concert));
sky.buildings.enter(sandbox);
assert(sky.progress.buy(sandbox,'trade_coin'));
assert.equal(sandbox.p.stock.ticket,Infinity);
assert(sandbox.debugTravel(land.museum));
sky.buildings.enter(sandbox);
sky.boss.start(sandbox);
assert(sandbox.isBoss);
assert(sandbox.debugTravel(land.plaza));
assert(!sandbox.isBoss);
assert.equal(sandbox.beforeBossWingmen,null);
assert(sandbox.debugTravel(land.museum));
sky.buildings.enter(sandbox);
sky.boss.start(sandbox);
assert.equal(sandbox.boss.hp,1000);
sky.boss.leave(sandbox,true);
sandbox.p.parts=['engine','wing','tail'];
sandbox.finish();
assert.equal(sandbox.state,'story');
assert.match(sandbox.story.title,/七 · 升华/);
while(sandbox.story)sandbox.advanceStory();
assert.equal(sandbox.state,'result');
assert(Number.isFinite(sandbox.score));
assert.equal(records.get('buaa_sky_xueyuanlu_v1'),formalSave);
assert.equal(records.get('buaa_sky_leaderboard_v1'),formalScores);
sandbox.start(sky.storage.saved());
assert.equal(sandbox.sandbox,false);
assert(!Object.values(sandbox.p.stock).includes(Infinity));
assert.equal(sandbox.debugTravel(land.concert),false);

assert(!sky.creatures.spawn(game,'code'),'Normal play should not spawn test creatures');
assert(!sky.creatures.spawn(game,'sock'));
const summoner=new sky.Game({});
summoner.ui={show(){},result(){}};
summoner.start(undefined,{sandbox:true});
for (const id of ['student','code','algebra','analysis','sock']) {
  assert(sky.creatures.spawn(summoner,id),id);
}
assert.equal(sky.creatures.visible(summoner).length,5);
const [student,code,algebra,analysis,sock]=summoner.creatures;
assert.equal(sock.hp,100);
for (const unit of summoner.creatures) assert.equal(unit.radius,sky.creatures.types[unit.id].radius*2);
const initialCodeHp=code.hp;
summoner.aim=code;
Object.assign(summoner.p,{x:code.x,y:code.y+sky.weapons.tray.range+code.radius+4});
sky.combat.fire(summoner,'tray');
summoner.elapsed+=sky.attackFrames.swing.contact+.005;
sky.combat.update(summoner,.025);
assert.equal(code.hp,initialCodeHp,'书包横扫应在射程外落空');
summoner.cooldowns.tray=0;
Object.assign(summoner.p,{x:code.x,y:code.y+37});
sky.combat.fire(summoner,'tray');
summoner.elapsed+=sky.attackFrames.swing.contact+.005;
sky.combat.update(summoner,.025);
assert(code.hp<initialCodeHp);
assert(summoner.meleeHit?.count>=1,'Melee hits should expose hit-count feedback');
assert(sky.combat.swingTouches(sky.weapons.tray,{x:1,y:0},20,0,10));
assert(!sky.combat.swingTouches(sky.weapons.tray,{x:1,y:0},sky.weapons.tray.range+30,0,10));
for (const unit of [student,code,algebra,analysis,sock]) {
  summoner.p.invulnerable=0;
  summoner.p.hp=100;
  summoner.shots=[];
  unit.phase='idle';
  unit.until=summoner.elapsed;
  Object.assign(unit,{x:summoner.p.x+(unit===student?25:55),y:summoner.p.y});
  const before=summoner.p.hp;
  sky.creatures.update(summoner,.03);
  assert.equal(unit.attackKind,'bite');
  unit.until=summoner.elapsed;
  sky.creatures.update(summoner,.03);
  assert(summoner.p.hp<before,unit.name);
  assert.equal(summoner.shots.length,0);
}
for (const unit of [code,algebra,analysis]) {
  summoner.shots=[];
  unit.phase='idle';
  unit.until=summoner.elapsed;
  Object.assign(unit,{x:summoner.p.x-110,y:summoner.p.y});
  sky.creatures.update(summoner,.03);
  assert.equal(unit.attackKind,'barrage');
  unit.until=summoner.elapsed;
  sky.creatures.update(summoner,.03);
  assert.equal(summoner.shots.length,5);
  assert(summoner.shots.every(shot=>shot.color===unit.ink&&shot.art==='book'&&unit.symbols.includes(shot.glyph)));
  assert(summoner.shots.every(shot=>shot.radius===6));
  summoner.p.invulnerable=0;
  const before=summoner.p.hp;
  sky.combat.update(summoner,.45);
  assert(summoner.p.hp<before,unit.name);
}
summoner.shots=[];
Object.assign(sock,{phase:'idle',until:summoner.elapsed,x:summoner.p.x-110,y:summoner.p.y});
const sockStartX=sock.x;
sky.creatures.update(summoner,.03);
assert(sock.x>sockStartX,'袜子怪物应该追近玩家');
assert.equal(sock.phase,'idle');
assert.equal(summoner.shots.length,0);
assert(summoner.debugTravel(land.library));
assert.equal(sky.creatures.visible(summoner).length,0);
assert(summoner.debugTravel(land.plaza));
assert.equal(sky.creatures.visible(summoner).length,5);
summoner.start(undefined,{sandbox:true});
assert.equal(summoner.creatures.length,0);

const pack=fs.readFileSync(path.join(root,'index.html'),'utf8');
// 入口有两种产物：外链版 index.html（默认）把 CSS / JS / 贴图留在 css/、js/、assets/，
// 单文件版（package.cjs --single）把它们全部内联。检查“某段内容是否存在”的断言，
// 一律到“入口 + 样式 + 全部源码”的合并文本里找，两种产物都成立。
const inlined=pack.includes('data:image/');
const everywhere=[pack,fs.readFileSync(path.join(root,'css/style.css'),'utf8'),
  ...fs.readdirSync(path.join(root,'js')).filter(file=>file.endsWith('.js'))
    .map(file=>fs.readFileSync(path.join(root,'js',file),'utf8'))].join('\n');
// 单文件版：这张图必须以 base64 内嵌；外链版：任何图都不内嵌，由 assets/ 外链提供。
const embeddedImage=(mime,data)=>inlined
  ?pack.includes(`data:image/${mime};base64,${data.toString('base64')}`)
  :!pack.includes('data:image/');
assert.match(pack,/id="start-sandbox"/);
assert.match(pack,/id="release-notes"/);
assert.match(pack,/版本 1\.0/);
for(const audio of ['assets/audio/juebie.m4a','assets/audio/buaa-anthem.m4a','assets/audio/kaze.m4a','assets/audio/underground.m4a']) {
  assert(fs.statSync(path.join(root,audio)).size>1_000_000,audio+' should be a full audio asset');
  assert(everywhere.includes(audio),audio+' should stay available beside the packaged HTML');
}
assert(!everywhere.includes('data:audio/mp4;base64,'),'Large music files must stay external');
assert(!/沙河|杭州|西湖醋鱼|未完待续/.test(everywhere),
  'The complete College Road story must not advertise future campus chapters');
for (const id of ['p61-patrol','p61-warn','p61-dash','p61-rest','p61-hit','p61-soldier',
  'book-code','book-algebra','book-analysis','sock-monster']) {
  const file=sky.assets.meta(id).file;
  const data=fs.readFileSync(path.join(root,file));
  assert(embeddedImage(id==='sock-monster'?'png':'webp',data),id);
}

const explorer=setup();
explorer.p.card=4;explorer.p.manual=true;
let entrances=0,rooms=0;
for(const island of sky.islands.filter(i=>i.building)){
  for(const wing of sky.buildings.entries(island)){
    ++entrances;
    explorer.land=island;
    Object.assign(explorer.p,sky.door(island,false,wing.name));
    interact(explorer);
    assert.equal(explorer.p.wing,wing.name);
    const floors=sky.floors.current(explorer);
    const useStairs=dir=>{
      const stair=sky.floors.stairs.find(s=>s.dir===dir);
      Object.assign(explorer.p,sky.floors.project(island,stair.x,stair.y,true));
      return sky.floors.action(explorer);
    };
    const change=dir=>{
      const dest=sky.floors.destination(explorer,dir);
      assert.match(interact(explorer),dir>0?/上楼/:/下楼/);
      assert.equal(explorer.p.floor,dest);
    };
    if(floors.basement){
      useStairs(-1);change(-1);
      assert.equal(explorer.p.floor,-1);assert.equal(useStairs(-1),null);
      const savedRoom=sky.storage.saved();
      explorer.start(savedRoom);
      assert.equal(explorer.p.floor,-1);assert.equal(explorer.p.wing,wing.name);
      useStairs(1);change(1);
    }else assert.equal(useStairs(-1),null);
    for(let f=2;f<=floors.max;f++){useStairs(1);change(1);}
    assert.equal(useStairs(1),null);
    for(let f=floors.max;f>1;f--){useStairs(-1);change(-1);}
    rooms+=floors.max+Number(floors.basement);
    Object.assign(explorer.p,sky.door(island,true));
    explorer.keys.add('KeyS');
    for(let t=0;t<60&&explorer.inside;t++)explorer.update(.025);
    explorer.keys.clear();
    assert.equal(explorer.inside,null,'Cannot leave '+wing.name);
    assert(sky.distance(explorer.p,sky.door(island,false,wing.name))<1);
  }
}
assert.equal(sky.floors.info(land.new_main,'新主楼 H 座').max,2);
assert.equal(sky.floors.info(land.gym,'游泳馆').basement,true);
console.log(entrances+' 个建筑入口、'+rooms+' 个楼层场景的上下楼和原门返回测试通过。');
for (const [key,width,height] of [['graduate',432,256],
    ['student',432,256],['studentB',432,256],['flightBed'],['airframeDetail']]) {
  const picture=fs.readFileSync(path.join(root,sky.assets.meta(key).file));
  if (width) assert.equal(picture.readUInt32BE(16),width);
  if (height) assert.equal(picture.readUInt32BE(20),height);
  assert(embeddedImage('png',picture));
}
const flightDirections=[[1,0,'e'],[1,1,'se'],[0,1,'s'],[-1,1,'sw'],
  [-1,0,'w'],[-1,-1,'nw'],[0,-1,'n'],[1,-1,'ne']];
const allFrames=new Set();
for (const [x,y,direction] of flightDirections) {
  assert.equal(sky.art.flyingBedDirection(x,y),direction);
  for (let index=0;index<7;index++) {
    const picture=fs.readFileSync(path.join(root,sky.assets.meta(`flight-${direction}-${index}`).file));
    const encoded=picture.toString('base64');
    assert.equal(picture.toString('ascii',8,12),'WEBP');
    assert(embeddedImage('webp',picture));
    allFrames.add(encoded);
  }
}
assert.equal(allFrames.size,56);
{
  const g=setup(),p=g.p;
  p.bed=3;
  const outside={x:p.x,y:p.y,berth:p.parked,shots:g.airShots,lock:g.airLock,energy:p.energy};
  sky.boss.start(g);
  assert(!p.aboard);
  assert.match(interact(g),/登机/);
  assert(p.aboard&&p.flying);
  const hp=g.boss.hp;
  const faceBoss=()=>{
    const dx=g.boss.x-p.x,dy=g.boss.y-p.y,d=Math.hypot(dx,dy)||1;
    p.fx=dx/d;p.fy=dy/d;
  };
  faceBoss();
  g.mouseButton(0,true);g.mouseButton(2,true);
  assert.deepEqual(Array.from(g.airShots,s=>s.kind),['bullet','missile']);
  assert.equal(g.airShots[1].target,g.boss);
  step(g,.45);
  assert(g.boss.hp<hp);
  g.mouseButton(0,false);g.mouseButton(2,false);
  const berth={x:p.x,y:p.y};
  assert.match(interact(g),/下机/);
  assert(!p.aboard&&!p.flying);
  g.keys.add('KeyS');step(g,.35);g.keys.clear();
  assert.equal(g.interactable(),null,'要走回停机点才能再次登机');
  assert.equal(g.boss.parked.x,berth.x);assert.equal(g.boss.parked.y,berth.y);
  g.mouseButton(2,true);g.mouseButton(2,false);
  assert(g.shots.some(s=>s.art==='pencil'),'下机后右键恢复地面武器');
  drive(g,berth);
  assert.match(interact(g),/登机/);
  g.mouseButton(0,true);g.mouseButton(2,true);
  // Isolate weapon/phase transitions from pilot survival in this stationary firing test.
  p.invulnerable=Infinity;
  const guardHp=g.boss.hp;
  g.boss.hp=1;
  g.airShots=[{
    kind:'bullet',enemy:false,owner:'wingman-a',x:g.boss.x-10,y:g.boss.y,dx:1,dy:0,
    speed:700,travel:0,range:100,damage:999,radius:3,
  }];
  sky.airCombat.updateProjectiles(g,.03);
  assert.equal(g.boss.hp,1,'Wingmen must not land the final hit on P-61');
  assert(g.finalShotNotice);
  assert.equal(g.music.snapshot().cue,'final');
  g.boss.hp=guardHp;
  g.finalShotNotice=false;
  let transformed=false;
  for(let i=0;i<16000&&g.isBoss;i++){
    faceBoss();g.update(.025);
    transformed||=g.boss.angry;
  }
  assert(transformed&&p.bossWon&&!g.isBoss,'机载武器可以打完两个阶段');
  assert.deepEqual([p.x,p.y,p.parked,g.airShots,g.airLock,p.energy],
    [outside.x,outside.y,outside.berth,outside.shots,outside.lock,outside.energy]);
  assert(!p.aboard&&!p.flying);
  sky.boss.start(g);press(g,'KeyE');p.hp=0;g.update(.025);
  assert(!g.isBoss&&!p.aboard&&p.parked===outside.berth,'战败也应恢复原停机位置');
}
{
  const pilot=setup(), p=pilot.p, assets=sky.assets;
  const sprite=key=>({key,naturalWidth:256,naturalHeight:256});
  const samples=[];
  const ctx={save(){},restore(){},translate(){},rotate(){},
    drawImage(image,x,y,w,h){samples.push({key:image.key,h});}};
  const draw=()=>sky.art.vehicle(ctx,pilot,0,0,pilot.elapsed,sky.flight.isAirborne(pilot),p.fx,p.fy);
  const {get,flightFrame}=assets;
  try {
    assets.get=sprite;
    assets.flightFrame=(direction,index)=>sprite(`flight-${direction}-${index}`);
    draw();
    assert.equal(samples.at(-1).key,'flightBed');
    drive(pilot,sky.flight.parkedAt(p));
    assert.match(interact(pilot),/登机/);
    draw();
    assert.match(samples.at(-1).key,/^flight-/,'登床后应立即显示载人飞床');
    const ridingHeight=samples.at(-1).h;
    pilot.keys.add('KeyD');
    const taxiFrames=new Set();
    for(let i=0;i<160&&!p.flying;i++){
      pilot.update(.025);
      draw();
      const {key,h}=samples.at(-1);
      assert.match(key,/^flight-/);
      assert.equal(h,ridingHeight,'越过岛沿时载人飞床应保持大小');
      if(!p.flying)taxiFrames.add(key.split('-').at(-1));
    }
    assert(taxiFrames.size>1,'岛面滑行时应播放载人动画');
    assert(p.flying);
  } finally {
    Object.assign(assets,{get,flightFrame});
  }
}
assert(!everywhere.includes('Sky.story'));
assert.match(everywhere,/图书馆一层的晚自习/);
assert(sky.prologue.length>=12);
assert(sky.prologue.some(line=>String(line.text).includes('1952 年的旧合影')));
assert(sky.prologue.some(line=>String(line.text).includes('第 1 版图纸')));
assert(sky.prologue.some(line=>String(line.text).includes('宝宝救我')));
assert(sky.prologue.at(-1).text.includes('飞床'));
assert.match(pack,/id="scene" width="1280" height="720"/);
assert.match(pack,/class="story-layer" id="story"/);
assert.match(pack,/id="air-hud"/);
assert.match(everywhere,/chart-radar/);
assert.match(everywhere,/#scene\.hungry \{ filter:blur/);
if (inlined) assert(!/<script\b[^>]*\bsrc=|<link\b[^>]*\bhref="css\//i.test(pack));
else {
  // 外链版：入口只负责引用，被引用的文件必须都在磁盘上，入口自身远小于 25 MB。
  const refs=[...pack.matchAll(/\b(?:src|href)="([^"]+)"/g)].map(m=>m[1]).filter(ref=>!/^[a-z][\w+.-]*:/i.test(ref));
  for(const ref of ['css/style.css','js/main.js']) assert(refs.includes(ref),ref+' must be linked by index.html');
  for(const ref of refs) assert(fs.existsSync(path.join(root,ref)),ref+' is referenced but missing');
  assert(refs.length>=30,'index.html must link every script in js/');
  assert(!pack.includes('data:image/'),'Split edition must not embed images');
  assert(Buffer.byteLength(pack)<25*1024*1024,'index.html must stay under 25 MB');
  console.log('外链版入口 '+(Buffer.byteLength(pack)/1024).toFixed(1)+' KB，引用 '+refs.length+' 个文件，全部存在。');
}
console.log('校区方位、主楼时间档案解密与书怪干扰、设施贴纸与领取动画、岛上空飞行/手动降落、宽视野空战、击落资源、超重飞行、双方机头弹道、机场间距/刷新/耐久、小地图雷达、剧情点击、逐机升级、僚机命令/耐久/召回/读档、Boss僚机保留和单文件打包测试通过。');
