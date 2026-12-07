'use strict';

(() => {
  const tasks=[
    ['plaza','驾驶飞床离开求是广场','到飞床旁按 E 登机，再飞出岛边。',g=>g.p.takeoff],
    ['library','取回《航模手册》','进入图书馆并取得航模手册。',g=>g.p.manual],
    ['canteen2','收集 3 张食堂券','在学二食堂拾取餐券，或击退蓝白学生。提交时检查背包，餐券可以继续用于兑换。',g=>g.p.canteenTickets>=3&&Sky.inventory.count(g.p,'ticket')>=3],
    ['canteen2','累计击退 5 名抢饭学生','在食堂用左键近战或右键远程。清场后学生会重新出现。',g=>g.p.scared>=5],
    ['plaza','将飞床升级到 Lv2','先在求是广场升级工作台，再升级载具。主楼有金属，图书馆有电路。',g=>g.p.bed>=2],
    ['concert','在晨兴音乐厅兑换商品','携带 Lv2 校园卡进入晨兴音乐厅，到 2F 靠近交易终端按 E。可用 3 张食堂券购买交易币。',g=>g.p.shopDone],
    ['plaza','合成滑翔引擎','在求是广场的工作台用金属、塑料和电路合成。',g=>g.p.parts.includes('engine')],
    ['plaza','将北京一号升级到 Lv5','完成音乐厅兑换并合成滑翔引擎后继续升级。',g=>g.p.bed>=5],
    ['museum','击退黑寡妇 P-61','前往航空航天博物馆。避开冲撞航线和导弹落点，趁瘫痪反击。',g=>g.p.bossWon],
    ['plaza','完成滑翔机','合成滑翔引擎、主机翼和尾翼。',g=>g.p.parts.length>=3],
    ['museum','准备离开学院路','带齐滑翔机的三个部件，进入航空航天博物馆，在任务书提交后即可离校。',g=>g.p.parts.length>=3&&g.p.bossWon&&g.inside==='museum'],
  ].map(([island,text,hint,ready],index)=>({island,text,hint,ready,id:String(index+1).padStart(2,'0')}));
  const completed=(g,index)=>g.p.questDone.includes(tasks[index].id);
  const currentIndex=g=>{
    const i=tasks.findIndex((_,index)=>!completed(g,index));
    return i<0?tasks.length-1:i;
  };

  function migrate(game) {
    const done=[];
    for(let i=0;i<tasks.length-1;i++){
      const ready=i===2?game.p.canteenTickets>=3:tasks[i].ready(game);
      if(!ready)break;
      done.push(tasks[i].id);
    }
    return done;
  }

  function submit(game,index) {
    const task=tasks[index];
    if(!task||completed(game,index)||index!==currentIndex(game)||!task.ready(game))return false;
    game.p.questDone.push(task.id);
    game.save();
    return true;
  }

  function canTurn(game,index,delta) {
    if(delta===-1)return index>0;
    return delta===1&&index<tasks.length-1&&completed(game,index);
  }

  function requirements(g,index) {
    if(index===2)return `学二累计取得 ${g.p.canteenTickets}/3 张 · 背包持有 ${Sky.inventory.count(g.p,'ticket')}/3 张`;
    if(index===3)return `已击退 ${g.p.scared}/5 名`;
    if(index===9)return `已合成 ${g.p.parts.length}/3 个部件`;
    return tasks[index].ready(g)?'已满足条件':'尚未满足条件';
  }

  Sky.quests={tasks,completed,currentIndex,migrate,submit,canTurn,requirements,current:g=>tasks[currentIndex(g)]};
})();
