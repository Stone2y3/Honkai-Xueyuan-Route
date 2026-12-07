'use strict';

(() => {
  const PAGE_SIZE=27;
  const size={weapon:2,item:4};
  const quick=(p,kind)=>kind==='weapon'?p.slots:p.hot;
  const usable=id=>Boolean(Sky.items[id])&&!Sky.passiveItems.includes(id);
  const owned=(p,id)=>Sky.weapons[id]?p.weapons[id]!==undefined:(p.stock[id]??p.items[id]??0)>0;
  const count=(p,id)=>Sky.weapons[id]?Number(owned(p,id)):p.stock[id]??p.items[id]??0;

  function sync(p) {
    const assigned=new Set();
    for (const kind of Object.keys(size)) {
      const bar=quick(p,kind);
      while (bar.length<size[kind]) bar.push(null);
      for(let i=0;i<bar.length;i++){
        const id=bar[i];
        const eligible=kind==='weapon'?Sky.weapons[id]:usable(id);
        if(i>=size[kind]||!eligible||!owned(p,id)||assigned.has(id))bar[i]=null;
        else assigned.add(id);
      }
      bar.length=size[kind];
    }
    const bag=p.bagSlots??=[];
    for(let i=0;i<bag.length;i++){
      const id=bag[i];
      if(!owned(p,id)||assigned.has(id))bag[i]=null;
      else assigned.add(id);
    }
    for(const id of [...Object.keys(p.stock),...Object.keys(p.weapons),...Object.keys(p.items)]){
      if(!owned(p,id)||assigned.has(id))continue;
      const index=bag.indexOf(null);
      bag[index<0?bag.length:index]=id;
      assigned.add(id);
    }
    return bag;
  }

  function value(p,slot) {
    return (slot.kind==='bag'?p.bagSlots:quick(p,slot.kind))[slot.index]||null;
  }

  function move(p,from,to) {
    sync(p);
    const accepts=(slot,id)=>{
      if(!Number.isInteger(slot.index)||slot.index<0)return false;
      if(slot.kind==='bag')return true;
      if(slot.index>=size[slot.kind])return false;
      return !id||(slot.kind==='weapon'?Boolean(Sky.weapons[id]):usable(id));
    };
    const a=value(p,from),b=value(p,to);
    if(!a||!accepts(from,b)||!accepts(to,a))return false;
    const set=(slot,id)=> {
      const bar=slot.kind==='bag'?p.bagSlots:quick(p,slot.kind);
      while(bar.length<=slot.index)bar.push(null);
      bar[slot.index]=id;
    };
    set(from,b);
    set(to,a);
    return true;
  }

  function equip(p,id,kind,index) {
    const bag=sync(p), previous=quick(p,kind).indexOf(id);
    return move(p,previous<0?{kind:'bag',index:bag.indexOf(id)}:{kind,index:previous},{kind,index});
  }

  Sky.inventory={PAGE_SIZE,sync,value,move,equip,count};
})();
