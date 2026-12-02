'use strict';

(() => {
  const SOURCES={
    juebie:'assets/audio/juebie.m4a',
    anthem:'assets/audio/buaa-anthem.m4a',
    kaze:'assets/audio/kaze.m4a',
    underground:'assets/audio/underground.m4a',
  };
  const CUES={
    silence:{track:null,gain:0,fade:.22},
    prologue:{track:'juebie',offset:0,duration:18,gain:.075,rate:1,fade:.8},
    explore:{track:null,gain:0,fade:.7},
    echo:{track:'juebie',offset:0,duration:7,gain:.14,rate:1,fade:.75},
    archive:{track:'juebie',offset:0,duration:4,gain:.09,rate:.84,fade:.45},
    hallEcho:{track:'juebie',offset:1.5,duration:9,gain:.16,rate:.93,fade:.7},
    boss:{track:'juebie',offset:0,duration:30,gain:.085,rate:.72,fade:.8},
    final:{track:null,gain:0,fade:.16},
    epilogue:{track:'anthem',offset:199,duration:26,gain:.05,rate:1,fade:1.2},
    resultComplete:{track:'juebie',tail:22,gain:.15,rate:1,fade:1.1},
    resultIncomplete:{track:'juebie',offset:0,duration:1.7,gain:.14,rate:1,fade:.35},
    exploreDynamic:{track:'kaze',offset:0,loop:true,gain:.2,rate:1,fade:1.4},
    combatDynamic:{track:'underground',offset:0,loop:true,gain:.1,rate:1,fade:.7},
  };
  const ECHO_MIX=[
    {gain:.13,rate:1,duration:7},
    {gain:.145,rate:.99,duration:7.5},
    {gain:.16,rate:.97,duration:8},
    {gain:.15,rate:.94,duration:8.5},
    {gain:.18,rate:.92,duration:9},
    {gain:.13,rate:.86,duration:7},
    {gain:.19,rate:.8,duration:5.5},
  ];

  class Music {
    constructor(options={}) {
      this.enabled=Boolean(options.enabled);
      this.volume=Number.isFinite(options.volume)?options.volume:.55;
      this.unlocked=false;
      this.pending=null;
      this.current=null;
      this.context=null;
      this.heartAt=0;
      this.channels={};
      this.AudioCtor=typeof Audio==='function'?Audio:null;
      if(this.AudioCtor) {
        const sources=options.sources?Object.entries(SOURCES).filter(([id])=>options.sources.includes(id)):
          Object.entries(SOURCES);
        for(const [id,source] of sources) {
          const element=new this.AudioCtor(source);
          element.preload='metadata';
          element.loop=false;
          element.volume=0;
          this.channels[id]={element,level:0,target:0,playing:false};
        }
      }
    }

    unlock() {
      this.unlocked=true;
      const AudioContext=globalThis.AudioContext||globalThis.webkitAudioContext;
      if(!this.context&&AudioContext) {
        try{this.context=new AudioContext();}catch{}
      }
      this.context?.resume?.();
      if(this.pending) {
        const pending=this.pending;
        this.pending=null;
        this.play(pending.name,pending.options);
      }
    }

    setEnabled(enabled) {
      this.enabled=Boolean(enabled);
      if(!this.enabled)this.stop(.12);
      else if(this.current)this.play(this.current.name,this.current.options,true);
    }

    setVolume(volume) {
      this.volume=Sky.clamp(Number(volume)||0,0,1);
      if(this.current)this.applyTarget(this.current.cue);
    }

    echo(stage) {
      const mix=ECHO_MIX[Sky.clamp(Number(stage)||0,0,ECHO_MIX.length-1)];
      this.play('echo',{...mix,echoStage:stage});
    }

    play(name,options={},resume=false) {
      const cue={...CUES[name],...options,name};
      if(!cue?.track) {
        this.stop(cue.fade??.3);
        this.current={name,cue,options};
        return;
      }
      if(!this.AudioCtor) {
        this.current={name,cue,options};
        return;
      }
      if(!this.enabled) {
        this.current={name,cue,options};
        this.pending=null;
        return;
      }
      if(!this.unlocked) {
        this.pending={name,options};
        this.current={name,cue,options};
        return;
      }
      const channel=this.channels[cue.track];
      if(!channel)return;
      for(const [id,item] of Object.entries(this.channels)) {
        if(id!==cue.track)item.target=0;
      }
      const audio=channel.element;
      audio.pause();
      audio.loop=Boolean(cue.loop);
      audio.playbackRate=cue.rate||1;
      audio.preservesPitch=true;
      audio.volume=0;
      channel.level=0;
      const offset=cue.tail&&Number.isFinite(audio.duration)?Math.max(0,audio.duration-cue.tail):cue.offset||0;
      try{audio.currentTime=offset;}catch{}
      if(!Number.isFinite(audio.duration))audio.addEventListener('loadedmetadata',()=>{
        try{audio.currentTime=cue.tail?Math.max(0,audio.duration-cue.tail):cue.offset||0;}catch{}
      },{once:true});
      channel.target=this.targetLevel(cue);
      channel.playing=true;
      this.current={name,cue,options,channel,started:performance.now()/1000};
      if(name==='boss')this.heartAt=0;
      const started=audio.play();
      if(started?.catch)started.catch(()=>{
        channel.target=0;
        channel.playing=false;
      });
    }

    targetLevel(cue) {
      return this.enabled?Sky.clamp((cue.gain||0)*this.volume,0,1):0;
    }

    applyTarget(cue) {
      if(!this.current?.channel)return;
      this.current.channel.target=this.targetLevel(cue);
    }

    update(dt) {
      for(const channel of Object.values(this.channels)) {
        const speed=channel.target>channel.level?4.5:7.5;
        channel.level+=(channel.target-channel.level)*(1-Math.exp(-dt*speed));
        if(channel.level<.001&&channel.target===0)channel.level=0;
        channel.element.volume=Sky.clamp(channel.level,0,1);
        if(channel.target===0&&channel.level===0&&channel.playing) {
          channel.element.pause();
          channel.playing=false;
        }
      }
      const current=this.current;
      if(!current?.channel||!current.started)return;
      const cue=current.cue,elapsed=performance.now()/1000-current.started;
      const now=performance.now()/1000;
      if(current.name==='boss'&&this.enabled&&this.context&&now>=this.heartAt) {
        this.heartbeat();
        this.heartAt=now+1.15;
      }
      if(cue.duration&&elapsed>=cue.duration) {
        current.channel.target=0;
        current.started=0;
      }
    }

    stop(fade=.35) {
      for(const channel of Object.values(this.channels))channel.target=0;
      this.current=null;
      if(fade<=.01) {
        for(const channel of Object.values(this.channels)) {
          channel.level=0;
          channel.element.volume=0;
          channel.element.pause();
          channel.playing=false;
        }
      }
    }

    heartbeat() {
      if(!this.context)return;
      const base=this.context.currentTime;
      for(const [offset,frequency,gain] of [[0,52,.028],[.17,43,.018]]) {
        const wave=this.context.createOscillator();
        const volume=this.context.createGain();
        wave.type='sine';
        wave.frequency.setValueAtTime(frequency,base+offset);
        volume.gain.setValueAtTime(.0001,base+offset);
        volume.gain.exponentialRampToValueAtTime(Math.max(.0002,gain*this.volume),base+offset+.025);
        volume.gain.exponentialRampToValueAtTime(.0001,base+offset+.2);
        wave.connect(volume);
        volume.connect(this.context.destination);
        wave.start(base+offset);
        wave.stop(base+offset+.22);
      }
    }

    snapshot() {
      return {
        enabled:this.enabled,volume:this.volume,unlocked:this.unlocked,
        cue:this.current?.name||null,track:this.current?.cue?.track||null,
        offset:this.current?.cue?.offset??null,duration:this.current?.cue?.duration??null,
      };
    }
  }

  Sky.Music=Music;
  Sky.MUSIC_CUES=CUES;
})();
