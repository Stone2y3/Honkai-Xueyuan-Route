'use strict';
const Sky = {};

(() => {
  // Campus plan: north is up, Xueyuan Road is on the east edge.
  const rows = [
    ['plaza','求是广场','camp',[90,53,102,59],3,0,'plastic plastic'],
    ['library','图书馆','library',[87,38,105,47],1.8,0,'plastic circuit'],
    ['green','绿园','park',[42,30,79,44],1,0,'plastic plastic plastic'],
    ['dorm_south','4/9/10/8 公寓','dorm',[43,49,77,55],1,0,'plastic plastic'],
    ['dorm_north','12/13 公寓与思源楼','dorm',[46,17,77,25],1,0,'plastic plastic'],
    ['family','家属区','dorm',[13,19,33,76],1,0,'plastic plastic'],
    ['stadium','田径场与球场','track',[53,87,84,103],1,0,'plastic metal metal'],
    ['heyi','合一楼','food',[48,63,58,69],1,2,'ticket ticket food'],
    ['gym','体育馆','gym',[90,87,107,103],1,0,'metal'],
    ['north_canteen','北区食堂楼','food',[46,6,58,13],1,3,'ticket ticket ticket food'],
    ['main_hall','主楼与主楼广场','hall',[112,30,135,46],1.8,1,'plastic plastic metal metal'],
    ['teach_1','1 号教学楼','class',[125,52,134,57],1,1,'plastic'],
    ['teach_2','南区 2 号楼','class',[60,108,67,112],1,1,'plastic'],
    ['teach_3','3 号教学楼','class',[125,19,134,24],1,1,'circuit'],
    ['teach_4','四号楼与五号楼','class',[90,18,114,24],1,1,'metal circuit'],
    ['canteen2','学二食堂楼','food',[77,67,87,74],1.8,1,'ticket food'],
    ['museum','航空航天博物馆','museum',[112,65,120,71],1.8,3,'metal circuit circuit'],
    ['concert','晨兴音乐厅','concert',[124,73,131,79],4,2,''],
    ['new_main','新主楼 A–H','towers',[113,87,139,104],1.8,2,'metal metal circuit circuit'],
    ['gate_e','东门平台','gate',[143,36,148,41],1,2,'plastic'],
    ['gate_e3','东 3 门平台','gate',[144,101,149,106],1,2,'plastic'],
    ['gate_ne','新东门平台','gate',[144,79,149,84],1,3,'circuit'],
  ];

  const stamps = {
    plaza:'雕像下压着一张没写完的社团招新表。', library:'闭馆音乐还在放。',
    main_hall:'M 座走廊尽头还挂着航模社的牌子。', teach_1:'黑板上的高数还没擦。',
    teach_2:'通宵自习室的灯亮着。', teach_3:'机房的空调还在吹。',
    teach_4:'材料实验室的拉伸试验机停在半途。', new_main:'A–H 座的指示牌全歪了。',
    museum:'停机坪上的 P-61 不见了。', concert:'门口的海报写着「毕业音乐会」。',
    canteen2:'刷卡机还能用，余额 12.5 元。', heyi:'四层食堂，一层都没开火。',
    north_canteen:'「今日供应」还停在折叠那天。', stadium:'跑道尽头悬着一只足球。',
    gym:'羽毛球卡在天花板上。', green:'长椅上有半杯没喝完的奶茶。',
  };

  const timeClues = [
    {
      id:'frozen-clock',island:'plaza',at:[.18,.76],stage:'卧',title:'停在 03:10 的钟',
      summary:'她还没有真正醒来，眼前的校园像一场没做完的梦。',
      lines:[
        '钟一直停在 03:10。秒针走完一圈，又回到原来的位置。',
        '我听见自己的呼吸，越来越慢。这里不像现实，更像一场还没做完的梦。',
      ],
    },
    {
      id:'unsent-message',island:'library',at:[.5,.8],stage:'寤梦',title:'未发送的求救',
      summary:'她发现，那封求救其实一直是她自己写的。',
      lines:[
        '我打开和薛同学的聊天记录，发件人的名字闪了几下，最后变成了我的名字。',
        '那条消息一直躺在我的草稿箱里。不是他来求我救他，是我一直不敢承认，我也需要有人帮我。',
      ],
    },
    {
      id:'shared-document',island:'canteen2',at:[.5,.8],stage:'思梦',title:'共享文档残页',
      summary:'她终于看清：共享文档里的答案，大部分都不是她写的。',
      lines:[
        '共享文档的修改记录里没有我的名字。函数是别人补的，公式也是别人推的，我只差按下提交。',
        '食堂忽然安静下来。学生们不再抢饭，排成一排看着我，像是在问：这份答案到底算谁的？',
      ],
    },
    {
      id:'flight-log',island:'main_hall',at:[.5,.8],stage:'入他梦',title:'北京一号的飞行记录',
      summary:'北京一号能飞，不是因为它完美，而是有人愿意先完成第一版。',
      lines:[
        '飞行记录里没有正式编号，只有一页页被划掉的日期，每页都写着“第 1 版图纸”。',
        '我总想等到一个不会出错、不会被看穿的版本。但北京一号能飞，是因为有人先把不完美的第一版做了出来。',
      ],
    },
    {
      id:'concert-ticket',island:'concert',at:[.5,.8],stage:'入他界',title:'没有散场的票根',
      summary:'她看见了自己靠别人的答案获得成功后的另一种人生。',
      lines:[
        '票根上的时间已经被水泡花了。我坐下时演出刚好结束，可掌声一直响了二十年。',
        '那另一个我拿着满分，去了很多地方。可从来没人问过我：那些答案，真的是你写的吗？',
      ],
    },
    {
      id:'black-box',island:'museum',at:[.5,.8],stage:'大梦',title:'黑寡妇的最后录音',
      summary:'黑匣子让她明白，P-61 一直在找的是不敢面对自己的她。',
      lines:[
        '黑匣子里没有战报，只有一句话一遍遍播放：答案是谁写的？',
        '探照灯照过来时，我终于明白了。P-61 不是在找敌人，它是在找那个想蒙混过去、又怕被别人看出来的我。',
      ],
    },
    {
      id:'unsent-reply',island:'plaza',at:[.5,.82],stage:'无梦',title:'写给另一条时间线的回信',
      summary:'她决定不再逃避，回去亲手删掉不属于自己的答案。',
      lines:[
        '我写下：“别救我，明天我自己交。”按下发送键之前，草稿箱里的旧消息开始一条条消失。',
        '秒针第一次走过 03:10。外面的飞机慢慢停下，像是在放我回去。',
        '这次不是逃跑，是回去面对。醒来以后，我会打开那份共享文档，把别人写的答案一行一行删掉。',
      ],
    },
  ];

  const islands = rows.map(([id,name,kind,planTiles,charge,card,loot]) => {
    const [left,top,right,bottom] = planTiles;
    const tiles = [left-1,top-1,right+1,bottom+1];
    const [x1,y1,x2,y2] = tiles.map(n => n*32);
    const width = x2-x1, height = y2-y1;
    return {
      id,name,kind,tiles,planTiles,charge,card,x:x1,y:y1,width,height,
      cx:x1+width/2,cy:y1+height/2,
      building:!['camp','park','track','gate'].includes(kind),
      loot:loot ? loot.split(' ') : [], stamp:stamps[id],
    };
  });
  const byId = Object.fromEntries(islands.map(i=>[i.id,i]));
  const enemyIntros = {
    student:{
      title:'首次遭遇 · 蓝白学生',
      lines:[
        {speaker:'主角',text:'食堂里怎么还有人？他们连脸都看不清，却还端着餐盘在排队。'},
        {speaker:'主角',text:'我明白了。折叠的学院路把所有人抢同一个结果时的焦虑，变成了这些学生。'},
      ],
    },
    rifle:{
      title:'首次遭遇 · 步枪守卫',
      lines:[
        {speaker:'主角',text:'补给箱旁边怎么会站着士兵？枪栓的声音近得像有人贴着我的耳朵。'},
        {speaker:'主角',text:'不是现实里的部队。学校没有物资、没有飞机时留下的急迫，被这片空间变成了一把枪。'},
      ],
    },
    code:{
      title:'首次遭遇 · 程序设计书怪',
      lines:[
        {speaker:'主角',text:'我的程设课本站起来了？它连函数名都在自己往答案里填。'},
        {speaker:'主角',text:'因为它记得我一直希望有东西替我写完。现在，那份答案真的长出了牙。'},
      ],
    },
    algebra:{
      title:'首次遭遇 · 高等代数书怪',
      lines:[
        {speaker:'主角',text:'矩阵和行列式从书页里挤了出来。它们看上去像我背过却从没懂过的结论。'},
        {speaker:'主角',text:'原来被折叠放大的不是公式，而是我只想得到结果、不想交出推演过程的习惯。'},
      ],
    },
    analysis:{
      title:'首次遭遇 · 数学分析书怪',
      lines:[
        {speaker:'主角',text:'那些符号在飞。每一条证明都像别人替我写好的，只等我签上名字。'},
        {speaker:'主角',text:'它守在这里，是因为我曾经真的以为，只要答案看起来属于我，过程就不重要。'},
      ],
    },
    sock:{
      title:'首次遭遇 · 袜子怪物',
      lines:[
        {speaker:'主角',text:'为什么连一只袜子都在追我？这比空岛本身还不讲道理。'},
        {speaker:'主角',text:'大概是我把太多没洗、没做完、没面对的小事塞进了同一个晚上。它们一起醒过来了。'},
      ],
    },
  };

  Object.assign(Sky, {
    WORLD:{width:156*32,height:115*32}, islands, byId, stamps, timeClues, enemyIntros,
    attackFrames:{
      swing:{row:0,windup:.056,contact:.126,recover:.222,end:.36},
      throw:{row:1,windup:.042,contact:.096,recover:.172,end:.29},
    },
    spawn:{x:byId.plaza.cx,y:byId.plaza.cy},
    eastWall:{x:140*32,y:28*32,width:16*32,height:83*32},
    lanes:[
      [36,26,139,29,5],[36,46,139,49,5],[37,81,140,85,5],[139,29,143,108,4],
      [36,18,40,89,4],[106,28,111,89,4],[60,74,76,84,3],[50,13,76,16,2],
    ],
    canteenStudents:{canteen2:1,heyi:2,north_canteen:4},
    levels:[
      {name:'太阳能飞床',energy:10,dur:100,capacity:30,vehicle:'bed',wingmen:0},
      {name:'北京一号',energy:17,dur:140,capacity:45,vehicle:'beijing1',wingmen:0},
      {name:'北京一号 · 单僚机',energy:26,dur:190,capacity:60,vehicle:'beijing1',wingmen:1},
      {name:'北京一号 · 双僚机',energy:40,dur:250,capacity:80,vehicle:'beijing1',wingmen:2},
      {name:'北京一号 · 完整试飞',energy:52,dur:320,capacity:100,vehicle:'beijing1',wingmen:2},
    ],
    resources:{
      plastic:{name:'塑料',color:'#9bdbd6',cooldown:20},
      metal:{name:'金属',color:'#d1d8df',cooldown:35},
      circuit:{name:'电路',color:'#b7e28e',cooldown:50},
      ticket:{name:'食堂券',color:'#f3d483',cooldown:30},
      food:{name:'食物',color:'#e9a56e',cooldown:25},
      energy:{name:'能量碎片',color:'#92e6ff',cooldown:45},
      item:{name:'漂浮道具',color:'#d8b6e9',cooldown:45},
    },
    items:{
      energy_bar:'能量棒', old_battery:'旧电池', solar_patch:'便携太阳能板',
      thermite:'铝热剂', tape:'绝缘胶带', bandage:'创可贴', thermos:'保温桶',
      uniform:'附中校服', whistle:'体育老师哨', spare_motor:'备用电机',
      carbon_prop:'碳纤维桨', brass_resonator:'铜管共鸣器',
      spotlight:'追光灯', tuning_fork:'定音叉', encore:'返场安可', poster:'毕业演出海报',
    },
    passiveItems:['spare_motor','carbon_prop','brass_resonator','poster'],
    itemSources:{
      energy_bar:'主楼、新主楼、食堂、体育馆等岛内打捞点的随机道具掉落；通用补给池也可能出现。',
      old_battery:'新主楼、北区食堂、3 号教学楼和通用补给池的随机道具掉落。',
      solar_patch:'北区食堂和通用补给池的随机道具掉落。',
      thermite:'主楼、新主楼、4 号教学楼和通用补给池的随机道具掉落。',
      tape:'主楼、3 号教学楼、图书馆和通用补给池的随机道具掉落。',
      bandage:'主楼、图书馆和通用补给池的随机道具掉落。',
      thermos:'学二食堂、合一楼和北区食堂的随机道具掉落。',
      uniform:'北区食堂道具池；击退北区食堂学生时也有概率获得。',
      whistle:'体育馆、田径场道具池。',
      spare_motor:'主楼、新主楼道具池。',
      carbon_prop:'新主楼、4 号教学楼道具池。',
      brass_resonator:'晨兴音乐厅兑换站购买。',
      spotlight:'晨兴音乐厅兑换站购买。',
      tuning_fork:'晨兴音乐厅兑换站购买。',
      encore:'晨兴音乐厅兑换站购买。',
      poster:'晨兴音乐厅兑换站购买。',
    },
    weaponSources:{
      tray:'初始武器。',
      slingshot:'初始武器。',
      screwgun:'主楼、新主楼道具池。',
      extinguisher:'学二食堂、合一楼、北区食堂和主楼道具池。',
      propeller:'新主楼道具池。',
      megaphone:'晨兴音乐厅兑换站购买。',
      solar_beam:'晨兴音乐厅兑换站购买。',
    },
    itemPools:{
      main_hall:[.12,'thermite','bandage','spare_motor','tape','screwgun'],
      new_main:[.15,'spare_motor','carbon_prop','old_battery','thermite','propeller','screwgun'],
      canteen2:[.08,'thermos','energy_bar','extinguisher'],
      heyi:[.1,'thermos','energy_bar','old_battery','extinguisher'],
      north_canteen:[.12,'old_battery','uniform','solar_patch','extinguisher'],
      teach_4:[.1,'carbon_prop','thermite'], teach_3:[.06,'old_battery','tape'],
      library:[.06,'bandage','tape'], dorm_south:[.05,'bandage','thermos'],
      dorm_north:[.05,'bandage','thermos'], gym:[.1,'whistle'], stadium:[.08,'whistle'],
      common:[.03,'energy_bar','tape','bandage'],
    },
    prices:{
      bench2:{plastic:5,metal:3}, bench3:{metal:8,circuit:3},
      bed2:{metal:4,plastic:6,circuit:1}, bed3:{metal:8,plastic:10,circuit:3},
      bed4:{metal:12,circuit:6,brass_resonator:1}, bed5:{metal:18,plastic:14,circuit:9},
      engine:{metal:3,plastic:3,circuit:2}, wing:{plastic:5,metal:3},
      tail:{plastic:3,metal:2,circuit:1},
    },
    components:{engine:'滑翔引擎',wing:'主机翼',tail:'尾翼'},
    weapons:{
      // 主角的两把起手武器：远程丢文具、近身挥书包。
      // 数值按守军体型配：小学生卡牌射程 210，文具 240 能站在外圈点它；
      // 书包的扇形半径和半角同时用于地面提示与命中判定。
      slingshot:{name:'投掷文具',damage:9,rate:2.2,range:240,form:'shot',art:'pencil',speed:560},
      tray:{name:'书包横扫',damage:20,rate:1.55,range:56,halfAngle:100*Math.PI/180,form:'swing',art:'bag',knock:72},
      screwgun:{name:'螺丝枪',damage:12,rate:3.2,range:420,form:'shot',ammo:30},
      extinguisher:{name:'灭火器',damage:30,rate:1.2,range:120,form:'cone',ammo:6},
      propeller:{name:'航模螺旋桨',damage:18,rate:.9,range:260,form:'boomerang'},
      megaphone:{name:'扩音喇叭',damage:0,rate:.5,range:660,form:'stun',ammo:3},
      solar_beam:{name:'太阳能聚光束',damage:45,rate:1.1,range:520,form:'beam'},
    },
    shop:[
      ['megaphone',{metal:6,circuit:2,ticket:5},1,'全场短暂眩晕'],
      ['solar_beam',{metal:8,circuit:8,ticket:12},1,'贯穿光束 · 3 电量／发'],
      ['spotlight',{plastic:4,ticket:5},3,'在小地图标亮补给和敌人，持续 15 秒'],
      ['tuning_fork',{metal:3,ticket:3},5,'下一击贯穿，并使对手眩晕'],
      ['encore',{ticket:8,circuit:2},3,'回满续航，并免费飞行 8 秒'],
      ['brass_resonator',{metal:10,circuit:5,ticket:10},1,'飞床 Lv4 升级件'],
      ['poster',{ticket:3},1,'收藏品 · 解锁演出彩蛋'],
    ],
  });
  Sky.SMALL_ENEMY_SCALE=2;
  Sky.clamp = (value,min,max) => Math.min(max,Math.max(min,value));
  Sky.distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  Sky.random = seed => () => ((seed = (Math.imul(1664525,seed)+1013904223)>>>0) / 4294967296);
  Sky.choose = values => values[Math.floor(Math.random()*values.length)];
  Sky.center = island => ({x:island.cx,y:island.cy});
  Sky.door = island => ({x:island.cx,y:island.y+island.height*.69});
  Sky.vehicleName = game => {
    const name=Sky.levels[game?.p?.bed-1]?.name||'载具';
    return game?.p?.timeClues?.includes('flight-log')?name.replace('北京一号','北京一号 · 第一版'):name;
  };
})();
