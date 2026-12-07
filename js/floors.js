'use strict';
(() => {
  const refs={
    wiki:['学院路校区建筑资料','https://zh.wikipedia.org/wiki/北京航空航天大学学院路校区'],
    lib:['北航阅览室开放通知','https://www.me.buaa.edu.cn/__local/0/17/67/17C83C44FECAE97D5822C398935_E81E5A54_4105A.pdf'],
    third:['北航总务部 · 三号楼改造','https://zwb.buaa.edu.cn/info/1298/3244.htm'],
    fourth:['北航总务部 · 四号楼改造','https://zwb.buaa.edu.cn/info/1538/5263.htm'],
    fifth:['北航总务部 · 五号楼与一馆','https://zwb.buaa.edu.cn/info/1289/3243.htm'],
    towers:['北航新主楼建筑设计资料','https://www.51wendang.com/doc/31866b97fd714c8a5a814fd2/7'],
    bridge:['新主楼建筑资料 · H 座连桥','https://www.51wendang.com/doc/31866b97fd714c8a5a814fd2/8'],
    pool:['游泳馆采购需求 · 场馆分层','https://yfbzb.com/procurement-intention/detail/page/469043056866230272.html'],
    international:['北航教务部 · 国际学院办公地点','https://jiaowu.buaa.edu.cn/jgsz/jxdwryyl.htm'],
    campus:['北航新闻网 · 学院路建筑名录','https://news.buaa.edu.cn/info/1010/52629.htm'],
    housing:['北航资产处 · 家属区房源楼层','https://zsc.buaa.edu.cn/info/1014/3984.htm'],
    food:['北航 · 学院路校区食堂','https://buaa.edu.cn/info/1065/1757.htm'],
    concert:['海淀区文旅局 · 晨兴音乐厅','https://www.bjhd.gov.cn/ztzx/2022/hdwl/hdwhsz/jjc/202212/t20221208_4578127_m.shtml'],
    museum:['北京旅游网 · 博物馆展陈','https://www.visitbeijing.com.cn/article/47QnnNxZaYa'],
    twelve:['北航资产经营公司 · 12公寓','https://buaaholdings.buaa.edu.cn/info/1041/1753.htm'],
    dorm:['北航 · 学生公寓名录','https://buaa.edu.cn/info/1065/1760.htm'],
    gym:['北航后勤 · 校园场馆','https://bhhq.buaa.edu.cn/info/1019/2778.htm']
  };
  const config=(max,note,source,names=[],basement=false)=>({max,note,source,names,basement});
  const unknown=config(2,'游戏示意开放两层，逐栋总层数待核实。');
  const catalog={
    图书馆:config(6,'已核实 1–6 层阅览空间，建筑总层数未定。','lib',['报刊阅览','图书借阅','中文阅览','图书借阅','新书阅览','中文借阅']),
    国际学院:config(2,'教务部列有东配楼 209 室，游戏开放至二层；整栋层数待核实。','international',['接待大厅','教学办公室']),
    学术交流厅:config(2,'校方确认位于图书馆北配楼；两层为游戏示意。','campus',['报告厅','交流休息区']),
    teach_1:config(4,'校区建筑资料记载为四层。','wiki'),
    teach_2:config(4,'校区建筑资料记载为四层。','wiki'),
    teach_3:config(4,'地上四层。','third'),
    四号楼:config(4,'主体四层，两翼三层；楼梯通向主体。','fourth'),
    五号楼:config(4,'五号楼地上四层；同项目的一馆地上五层。','fifth'),
    主楼:config(6,'主体五层，局部六层。','wiki'),
    主南楼:config(4,'南翼四层。','wiki'),主北楼:config(4,'北翼四层。','wiki'),主M楼:config(4,'主 M 楼四层。','wiki'),
    new_main:config(11,'七座主塔各十一层，连接副塔六层。楼梯沿主塔开放。','towers'),
    '新主楼 H 座':config(2,'A、G 之间的连桥有两层。游戏用 1F、2F 表示连桥的下层、上层。','bridge',['连桥下层','连桥上层']),
    heyi:config(4,'校方公布的就餐楼层为一至四层。','food',['学一食堂','学一食堂','学四食堂','清真食堂 · 合一厅']),
    canteen2:config(3,'校方公布的就餐楼层为一、二层；三层为使分层守军成立而补足。','food',['学二食堂','教工食堂','三层餐厅']),
    north_canteen:config(3,'就餐区在 B1、一层和二层；三层为使分层守军成立而补足。','food',['学五食堂','学六食堂','三层餐厅'],true),
    concert:config(2,'观众席分为两层。','concert',['池座','楼座']),
    museum:config(2,'按已核实的一、二层展览动线开放。','museum',['航空展厅','航天展厅']),
    '12 公寓':config(6,'校方物业记录全楼六层。','twelve'),
    游泳馆:config(2,'采购资料列有地下一层设备用房、首层泳池、二层通风机房。','pool',['泳池大厅','通风机房'],true),
    第十馆:config(2,'校方名录标为 IRC 楼，场景按科研楼设计；总层数待核实。','campus',['科研展示区','研究工作室']),
    思源楼:config(2,'校方名录列有思源楼；两层公共空间为游戏示意。','campus',['公共大厅','活动室']),
    family:config(2,'各楼高度不同，校方房源中有六层和十三层的住户。地图住宅未对应真实楼号，游戏开放两层。','housing'),
    dorm_north:config(2,'逐栋总层数待核实；开放两层游戏场景。','dorm'),
    dorm_south:config(2,'校方名录确认楼号，未列总层数；游戏开放两层。','dorm'),
    gym:config(2,'资料确认场馆用途，未列逐馆总层数；游戏开放两层。','gym')
  };
  function info(i,wing) {return catalog[wing]||catalog[i.id]||unknown;}
  const fmt=f=>f<0?'B'+(-f):f+'F';
  function current(g){return info(g.land,g.p.wing);}
  function label(g){
    const {floor:f,wing}=g.p;
    if(f<0)return wing==='游泳馆'?'水处理设备间':'学三食堂';
    return current(g).names[f-1]||({
      class:['教学大厅','研讨教室','实验教学区','绘图教室'][(f-1)%4],
      hall:f===1?'教学大厅':wing==='主M楼'?'阶梯教室':'教学研讨区',
      towers:f>6?'科研办公室':f===1?'教学大厅':'教学科研区',
      gym:wing==='乒乓球馆'?(f===1?'球台区':'观赛区'):(f===1?'运动场地':'看台'),
      dorm:f===1?'门厅与信报箱':'居住走廊',library:'学习交流区'
    }[g.land.kind]||'公共空间');
  }
  function normalize(g){
    if(!g.inside||!g.land)return;
    if(g.land.id==='main_hall'&&g.p.wing==='主中楼')g.p.wing='主M楼';
    const list=Sky.buildings.entries(g.land);
    if(!list.some(e=>e.name===g.p.wing))g.p.wing=list[0].name;
    const d=current(g),f=g.p.floor;
    if(!Number.isInteger(f)||f>d.max||f===0||f<(d.basement?-1:1)){
      g.p.floor=1;
      Object.assign(g.p,Sky.door(g.land,true));
    }
  }
  function main(g){return !g.inside || (g.p.floor===1 && g.p.wing===Sky.buildings.entries(g.land)[0].name);}
  // The same projection serves drawing, mouse aiming and proximity to the stairs.
  function project(i,x,y,inverse=false){
    const b=Sky.buildings.room(i),left=i.x+b.x,top=i.y+b.y;
    return inverse?{x:left+(x-10)*b.w/620,y:top+(y-93)*b.h/236}:
      {x:10+(x-left)*620/b.w,y:93+(y-top)*236/b.h};
  }
  const stairs=[{x:524,y:128,dir:-1},{x:578,y:128,dir:1}];
  function destination(g,d){
    const next=g.p.floor+d;
    return next||d;
  }
  function enabled(g,d){const f=destination(g,d),c=current(g);return f<=c.max&&f>=(c.basement?-1:1);}
  function action(g){
    const at=project(g.land,g.p.x,g.p.y);
    for(const stair of stairs)if(enabled(g,stair.dir)&&Math.hypot(at.x-stair.x,at.y-stair.y)<28){
      const f=destination(g,stair.dir);
      return {label:(stair.dir>0?'上楼至 ':'下楼至 ')+fmt(f),act:()=>{
        g.p.floor=f;g.shots=[];g.effects=[];
        const arrival=stairs.find(s=>s.dir===-stair.dir);
        Object.assign(g.p,project(g.land,arrival.x,148,true),{vx:0,vy:0});
        g.pulse(g.p.wing+' · '+fmt(f)+'　'+label(g));
        g.save();
      }};
    }
    return null;
  }
  Sky.floors={info,refs,fmt,current,label,normalize,main,project,stairs,destination,enabled,action};
})();
