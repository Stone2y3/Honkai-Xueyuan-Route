'use strict';

// Positions are percentages of each island. The flight chart and the outdoor
// scenery use the same plans so a landmark is on the same side in both views.
(() => {
  const blocks = {
    teach_4:[[8,23,34,46,'五号楼'],[57,23,34,46,'四号楼']],
    main_hall:[
      [80,13,10,62,'主楼'],[53,13,29,14,'主北楼'],[53,39,29,14,'主M楼'],[53,65,29,14,'主南楼']
    ],
    library:[[11,9,33,12,'学术交流厅'],[13,27,31,12,'国际学院'],[12,48,62,26,'图书馆']],
    dorm_north:[[25,19,24,22,'13 公寓'],[62,17,25,22,'12 公寓'],[7,56,29,20,'思源楼']],
    dorm_south:[[6,24,18,37,'4 公寓'],[29,24,18,37,'9 公寓'],[52,24,18,37,'10 公寓'],[75,24,18,37,'8 公寓']],
    gym:[[9,18,28,23,'游泳馆'],[53,14,32,22,'体育馆'],[56,44,29,17,'乒乓球馆'],[54,69,31,13,'第十馆']],
    new_main:[[8,9,26,12,'G'],[34,9,30,12,'H'],[64,9,28,12,'A'],[8,21,13,52,'F'],[79,21,13,52,'B'],[8,73,26,12,'E'],[34,73,12,12,'D'],[54,73,10,12,''],[64,73,28,12,'C']],
    family:Array.from({length:8},(_,row)=>[8,7+row*10,34,6,'']).concat(Array.from({length:7},(_,row)=>[55,12+row*11,36,6,'']))
  };
  function grounds(ctx,id,x,y,w,h) {
    ctx.save();
    ctx.translate(x,y); ctx.scale(w/100,h/100);
    const box=(color,a,b,c,d)=>{ctx.fillStyle=color;ctx.fillRect(a,b,c,d)};
    const path=(points,color,width=1,closed=false)=>{
      ctx.beginPath();points.forEach(([a,b],i)=>i?ctx.lineTo(a,b):ctx.moveTo(a,b));
      if(closed){ctx.closePath();ctx.fillStyle=color;ctx.fill();}
      else {ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineJoin='round';ctx.lineCap='round';ctx.stroke();}
    };
    function oval(a,b,rx,ry,color,line=0){
      ctx.beginPath();ctx.ellipse(a,b,rx,ry,0,0,Math.PI*2);
      if(line){ctx.lineWidth=line;ctx.strokeStyle=color;ctx.stroke();}
      else {ctx.fillStyle=color;ctx.fill();}
    }
    const lawn='#9ed1a8',walk='#eef5fb',light='#ffffff';
    function pitch(a,b,c,d,basket=false){
      box(basket?'#a8d8bb':'#7cc79b',a,b,c,d);
      ctx.lineWidth=.48;ctx.strokeStyle=light;ctx.strokeRect(a+.4,b+.4,c-.8,d-.8);
      path([[a,b+d/2],[a+c,b+d/2]],light,.45);
      oval(a+c/2,b+d/2,c*.12,c*.12,light,.45);
      for(const far of [false,true]){
        const ly=far?b+d-d*.16:b;
        ctx.strokeRect(a+c*.26,ly,c*.48,d*.16);
      }
    }
    if(id==='green'){
      box(lawn,4,6,92,87);
      const trails=[
        [[5,76],[14,61],[21,32],[36,42],[48,63],[62,69],[72,87],[92,90]],
        [[5,27],[24,25],[40,12],[58,18],[65,30],[68,47],[61,61],[47,81],[34,88],[12,85],[5,76]],
        [[17,86],[30,70],[37,50],[46,42],[51,23],[58,18],[74,13],[84,20],[91,38],[95,67],[92,90]],
        [[30,70],[23,60],[14,61]],[[37,50],[36,42],[40,12]],[[51,23],[62,35],[68,47]]
      ];
      for(const pts of trails){path(pts,walk,2.6);path(pts,light,1);}
      const pond=[[71,31],[75,24],[80,23],[85,31],[88,47],[91,67],[88,78],[79,80],[75,74],[74,58],[69,45]];
      path(pond,'#c8e6d6',1,true);
      path(pond.map(([a,b])=>[80+(a-80)*.9,52+(b-52)*.94]),'#6fb6df',1,true);
      path([[72,40],[76,29],[80,27],[84,34]],'#a9d8ef',1);
      path([[81,67],[86,66]],'#b6dff2',.8);
    } else if(id==='stadium'){
      box('#dbe7f2',4,6,92,88);
      // Vertical oval on the west, a bank of smaller playing courts to the east.
      ctx.fillStyle='#e0a99a';
      ctx.beginPath();ctx.roundRect(8,9,37,80,18);ctx.fill();
      for(let i=1;i<=4;i++){
        const inset=i*1.1;ctx.lineWidth=.38;ctx.strokeStyle=light;
        ctx.beginPath();ctx.roundRect(8+inset,9+inset,37-2*inset,80-2*inset,18-inset);ctx.stroke();
      }
      pitch(15,24,23,50);
      pitch(50,12,18,21);pitch(50,37,18,48);
      for(let i=0;i<3;i++)for(let j=0;j<2;j++)pitch(71+j*11,12+i*25,9.5,22,true);
    } else if(id==='new_main'){
      box(lawn,22,24,56,47);
      for(const a of [34,50,65])path([[a,24],[a,71]],walk,1.5);
      for(const b of [35,57])path([[22,b],[78,b]],walk,1.4);
      path([[38,34],[61,34],[61,57],[38,57],[38,34]],light,1.1);
    } else if(id==='main_hall'){
      box(lawn,6,10,40,76);
      for(const b of [28,65]){
        path([[6,b-13],[26,b],[46,b-13]],walk,2);
        path([[6,b+15],[26,b],[46,b+15]],walk,2);
        oval(26,b,3.6,4.2,walk,1.5);
      }
      path([[6,47],[48,47]],light,2.1);
      box('#8fb0c9',23.6,76,2.4,3.4);
    } else if(id==='library'){
      box(lawn,78,9,14,69);path([[84,10],[87,29],[81,43],[85,64],[84,77]],walk,1.8);
      path([[7,80],[90,80],[90,86]],walk,2.3);
    } else if(id==='family'||id==='dorm_south'||id==='dorm_north'||id==='gym'){
      path([[5,50],[93,50]],walk,2.3);path([[48,6],[48,89]],walk,2);
    }
    ctx.restore();
  }
  Sky.campus={blocks,grounds};
})();
