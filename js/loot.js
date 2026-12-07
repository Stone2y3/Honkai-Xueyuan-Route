'use strict';

(() => {
  const names={
    student:'蓝白学生',code:'程序设计书怪',algebra:'高等代数书怪',analysis:'数学分析书怪',
    sock:'袜子怪物',soldier:'步枪兵',
  };
  const ids=Object.fromEntries(Object.entries(names).map(([key,name])=>['loot_'+key,name+'-掉落物']));
  ids.loot_student='破损学生卡';
  Object.assign(Sky.items,ids);
  for(const [key,name] of Object.entries(names)) Sky.itemSources['loot_'+key]='击败'+name+'后，靠近掉落物按 E 拾取。';
  Sky.passiveItems.push(...Object.keys(ids));
  const scope=g=>g.isBoss?'arena':(Sky.flight.isAirborne(g)?'air':Sky.creatures.scope(g));
  const visible=g=>(g.loot||[]).filter(node=>node.scope===scope(g));

  function migrate(p) {
    const items={...p.items};
    if(items.student_card_fragment>0) {
      items.loot_student=(items.loot_student||0)+items.student_card_fragment;
      p.bagSlots=p.bagSlots.map(id=>id==='student_card_fragment'?'loot_student':id);
    }
    for(const id of ['student_card_fragment','loot_p61','loot_f84','loot_f86','loot_b29'])delete items[id];
    p.items=items;
  }

  function spawn(g,key,point) {
    const id='loot_'+(key==='rifle'?'soldier':key),here=scope(g);
    if(!ids[id]||!here||!g.loot)return;
    g.loot.push({id,x:point.x,y:point.y,scope:here});
  }

  function action(game) {
    const node=visible(game).filter(n=>Sky.distance(n,game.p)<=37)
      .sort((a,b)=>Sky.distance(a,game.p)-Sky.distance(b,game.p))[0];
    if(!node)return null;
    return {label:'拾取 · '+ids[node.id],act:()=>{
      if(!visible(game).includes(node)||Sky.distance(node,game.p)>37)return;
      game.p.items[node.id]=(game.p.items[node.id]||0)+1;
      game.loot=game.loot.filter(item=>item!==node);
      game.pulse('获得'+ids[node.id]);
      game.sound(610,.07,.035);
      game.save();
    }};
  }

  function leaveArena(game,won) {
    const remaining=game.loot.filter(n=>n.scope==='arena');
    game.loot=game.loot.filter(n=>n.scope!=='arena');
    if(!won)return;
    for(const item of remaining) spawn(game,item.id.slice(5),game.p);
  }

  function draw(ctx,g,xy,t) {
    for(const node of visible(g)){
      const [x,y]=xy(node.x,node.y);
      const art=Sky.art,top=y-6+Math.sin(t*4)*1.5;
      if(art.drawItem(ctx,node.id,x,top+6,20))continue;
      art.rect(ctx,'#223656',x-5,top,10,7);
      art.rect(ctx,'#bd8bde',x-4,top-1,8,6);
      art.rect(ctx,'#eedaff',x-3,top,6,1);
      art.rect(ctx,'#fff6c9',x-1,top+2,2,2);
    }
  }

  Sky.loot={ids,migrate,spawn,action,leaveArena,draw};
})();
