'use strict';
(() => {
  const URL='https://biixwzxckyzqgwumfzhc.supabase.co';
  const KEY='sb_publishable_8XxjIKHtdtPv4eInT8pp2w_iniLpWq1';
  let client=null, channel=null;
  const statusText={
    unavailable:'在线排行榜暂不可用，请检查网络连接。',
    empty:'暂无在线成绩。',
    failed:'提交失败，请稍后重试。'
  };
  function getClient(){
    if(!window.supabase?.createClient) throw new Error('Supabase 客户端未加载');
    return client ||= window.supabase.createClient(URL,KEY);
  }
  async function top10(){
    const {data,error}=await getClient().from('leaderboard').select('player_name,score,created_at').order('score',{ascending:false}).order('created_at',{ascending:true}).limit(10);
    if(error) throw error;
    return data||[];
  }
  async function submit(name,score){
    const player_name=String(name||'').trim().slice(0,20);
    const points=Math.floor(Number(score));
    if(!player_name) throw new Error('请先填写玩家名称');
    if(!Number.isSafeInteger(points)||points<0) throw new Error('分数无效');
    const {error}=await getClient().from('leaderboard').insert({player_name,score:points});
    if(error) throw error;
  }
  function renderList(container,rows){
    container.replaceChildren();
    if(!rows.length){container.textContent=statusText.empty;return;}
    const ol=document.createElement('ol');ol.className='scores';
    rows.forEach((entry,index)=>{
      const li=document.createElement('li');
      const rank=document.createElement('span');rank.textContent=`${index+1}. `;
      const name=document.createElement('span');name.textContent=entry.player_name;
      const score=document.createElement('strong');score.textContent=`${entry.score} 分`;
      li.append(rank,name,score);ol.append(li);
    });
    container.append(ol);
  }
  async function refresh(container){
    container.textContent='正在加载在线排行榜……';
    try{renderList(container,await top10());}
    catch(error){console.error('在线排行榜读取失败：',error);container.textContent=statusText.unavailable;}
  }
  function watch(container){
    try{
      const c=getClient();
      if(channel)c.removeChannel(channel);
      channel=c.channel('public-leaderboard-live').on('postgres_changes',{event:'*',schema:'public',table:'leaderboard'},()=>refresh(container)).subscribe();
    }catch(error){console.error(error);}
  }
  window.Sky=window.Sky||{};
  Sky.onlineLeaderboard={submit,refresh,watch};
})();
