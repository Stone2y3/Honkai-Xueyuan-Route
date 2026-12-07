'use strict';

(() => {
  const canteen=[
    {id:'food',amount:1,price:{ticket:1}},
    {id:'plastic',amount:3,price:{ticket:1}},
    {id:'metal',amount:2,price:{ticket:2}},
  ];
  const sellAmounts={plastic:4,metal:3,circuit:1};
  const height=72;

  function marker(game) {
    const {land,p}=game;
    if(!land||game.inside!==land.id||game.isBoss)return null;
    if(land.kind==='food'&&p.floor===Sky.floors.current(game).max)return {x:438,y:137};
    if(land.id==='concert'&&p.floor===2)return {x:220,y:135};
    return null;
  }

  function nearby(game) {
    const at=marker(game);
    return at&&game.p.card>=game.land.card&&
      Sky.distance(game.p,Sky.floors.project(game.land,at.x,at.y,true))<=52;
  }

  function action(game) {
    if(!nearby(game))return null;
    return {label:'交易',act:()=>{if(nearby(game))game.panel('trade');}};
  }

  function offers(game) {
    if(game.land.id!=='concert')return canteen;
    return Sky.shop.map(([id,price,limit,desc])=>({id,price,limit,desc,amount:1}));
  }

  function canBuy(game,offer) {
    const {p}=game;
    return Boolean(offer)&&nearby(game)&&Sky.progress.canPay(p,offer.price)&&
      (offer.limit===undefined||((p.bought[offer.id]||0)<offer.limit&&
        (game.sandbox||Sky.weapons[offer.id]||Sky.progress.count(p,offer.id)<5)));
  }

  function buy(game,id) {
    if(!nearby(game))return false;
    const offer=offers(game).find(item=>item.id===id);
    if(!canBuy(game,offer))return false;
    if(game.land.id==='concert')return Sky.progress.buy(game,id);
    if(!Sky.progress.pay(game.p,offer.price))return false;
    game.gain(id,offer.amount,'终端购买');
    game.facilityFeedback(id==='food'?'food':'supply',`领取${Sky.progress.name(id)} ×${offer.amount}`);
    game.save();
    return true;
  }

  function sales(game) {
    const {p}=game;
    return [...Object.entries(sellAmounts),...Object.keys(p.items).filter(id=>Sky.items[id]).map(id=>[id,1])]
      .filter(([id,amount])=>Sky.progress.count(p,id)>=amount)
      .map(([id,amount])=>({id,amount,tickets:1}));
  }

  function sell(game,id) {
    if(!nearby(game))return false;
    const sale=sales(game).find(item=>item.id===id);
    if(!sale||!Sky.progress.pay(game.p,{[id]:sale.amount}))return false;
    Sky.inventory.sync(game.p);
    game.gain('ticket',sale.tickets,'终端出售');
    game.save();
    return true;
  }

  Sky.trade={height,marker,nearby,action,offers,canBuy,buy,sales,sell};
})();
